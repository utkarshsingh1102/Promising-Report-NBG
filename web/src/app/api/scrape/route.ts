import { NextRequest } from 'next/server';
import { chromium, type Browser } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

let cachedBrowser: Browser | null = null;
async function getBrowser(): Promise<Browser> {
  if (cachedBrowser && cachedBrowser.isConnected()) return cachedBrowser;
  cachedBrowser = await chromium.launch({ headless: true });
  return cachedBrowser;
}

type ScrapeResult = {
  icon: string | null;
  screenshots: string[];
  releaseDate: string | null;
  inspirations?: { name: string; icon: string | null }[];
};

// ---------- URL normalization ----------
// AppMagic now wraps icon/screenshot URLs through its own proxy:
//   https://images.appmagic.rocks/?uri=<actual cdn url>
// That proxy requires AppMagic auth and won't load from our origin, so we
// unwrap it and use the inner Google Play / mzstatic URL directly.
function unwrapAppmagicProxy(url: string): string {
  const m = /^https?:\/\/images\.appmagic\.rocks\/\??uri=(.+)$/i.exec(url);
  if (m) {
    const inner = m[1];
    try {
      // The inner URL is sometimes percent-encoded, sometimes raw.
      const decoded = decodeURIComponent(inner);
      // If decoding produced a valid http(s) URL, use it; otherwise fall
      // back to the raw inner value (which is itself a URL).
      if (/^https?:\/\//i.test(decoded)) return decoded;
    } catch {
      /* not encoded — fall through */
    }
    return inner;
  }
  return url;
}

// ---------- URL upscaling ----------
// AppMagic serves mzstatic images as `.../<file>/0x255h.jpg` (height-255)
// and Google Play icons as `....png=s48-c`. Rewrite both to higher res.
function upscale(url: string | null | undefined, target: 'icon' | 'screenshot'): string | null {
  if (!url) return null;
  url = unwrapAppmagicProxy(url);
  const h = target === 'icon' ? 300 : 1024;
  const s = target === 'icon' ? 300 : 1024;

  // mzstatic-style: replace trailing /NxMh.jpg (or w.jpg) with /0x<h>h.jpg.
  url = url.replace(/\/(\d+)x(\d+)([hw])\.(jpg|jpeg|png|webp)(\?[^#]*)?$/i, `/0x${h}h.$4$5`);

  // Google Play: ...=s48-c / ...=h255 -> bump to higher.
  url = url.replace(/=s\d+(-c)?(\?[^#]*)?$/i, `=s${s}$1$2`);
  url = url.replace(/=h\d+(\?[^#]*)?$/i, `=h${h}$1`);

  return url;
}

// ---------- Server-side scrape cache ----------
// Persisted to disk so a dev-server restart doesn't invalidate everything.
// Keys: exact AppMagic URL. Values: full ScrapeResult.
const CACHE_DIR = path.join(process.cwd(), '.scrape-cache');
// v3 — bumped after the inspiration scraper started capturing names; v2
// entries store empty names which made downstream icon assignment fall
// back to broken positional matching.
const CACHE_FILE = path.join(CACHE_DIR, 'appmagic-v3.json');
const CACHE_TTL_MS = 1000 * 60 * 60 * 24; // 24h

type CacheEntry = { savedAt: number; data: ScrapeResult };
type CacheMap = Record<string, CacheEntry>;

let memoryCache: CacheMap | null = null;

async function readCache(): Promise<CacheMap> {
  if (memoryCache) return memoryCache;
  try {
    const raw = await fs.readFile(CACHE_FILE, 'utf8');
    memoryCache = JSON.parse(raw) as CacheMap;
  } catch {
    memoryCache = {};
  }
  return memoryCache;
}

async function writeCache(cache: CacheMap): Promise<void> {
  memoryCache = cache;
  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    await fs.writeFile(CACHE_FILE, JSON.stringify(cache, null, 2), 'utf8');
  } catch {
    /* best-effort; non-fatal */
  }
}

export async function POST(request: NextRequest) {
  let url: string;
  let force = false;
  try {
    const body = await request.json();
    url = body.url;
    force = body.force === true;
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  if (!url || !/^https?:\/\/[^ ]*appmagic\.rocks\//.test(url)) {
    return Response.json({ error: 'url must be an appmagic.rocks link' }, { status: 400 });
  }

  // Cache hit? Skip when caller explicitly asked for a forced refresh.
  const cache = await readCache();
  const hit = cache[url];
  if (!force && hit && Date.now() - hit.savedAt < CACHE_TTL_MS) {
    return Response.json({ ...hit.data, _cached: true });
  }

  const browser = await getBrowser();
  const ctx = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    viewport: { width: 1400, height: 1200 },
  });
  const page = await ctx.newPage();
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await page
      .waitForSelector(
        'img.app-info-main-icon, .app-info-main-icon img, .app-info-dialog .app-img-wrap img',
        { timeout: 45_000 },
      )
      .catch(() => null);
    await page.waitForTimeout(3500);

    const raw = await page.evaluate<ScrapeResult>(() => {
      // The main app icon lives inside the `.app-info-dialog` panel and has
      // the unambiguous `app-info-main-icon` class. Other parts of the page
      // (e.g. the "Native Apps" / similar-apps strip) reuse `.app-img-wrap`,
      // so an unscoped `.app-img-wrap img` selector grabs the wrong icon
      // depending on DOM order.
      const mainIconEl =
        (document.querySelector('img.app-info-main-icon') as HTMLImageElement | null) ??
        (document.querySelector('.app-info-main-icon img') as HTMLImageElement | null) ??
        (document.querySelector('.app-info-dialog .app-img-wrap img') as HTMLImageElement | null) ??
        (document.querySelector('.app-info-dialog img') as HTMLImageElement | null);
      const icon = mainIconEl?.getAttribute('src') ?? null;

      const screenshots = Array.from(
        document.querySelectorAll<HTMLImageElement>('.gallery-item.gallery-item-image img'),
      )
        .map((i) => i.getAttribute('src') || i.getAttribute('data-src') || '')
        .filter(Boolean)
        .slice(0, 10);

      let releaseDate: string | null = null;
      const bodyText = document.body.innerText;
      const m = bodyText.match(/Release Date[\s:]+([A-Z][a-z]{2,}\s+\d{1,2},\s*\d{4})/);
      if (m) releaseDate = m[1];

      const inspirations = Array.from(
        document.querySelectorAll<HTMLElement>('.apps-wrap .app-icon-wrap'),
      )
        .map((wrap) => {
          // Walk every parent up to the surrounding link/card and look for
          // a non-empty title/alt/aria-label, plus any sibling text node
          // carrying the app name (AppMagic renders that as a separate
          // <span class="name">…</span>).
          const img = wrap.querySelector<HTMLImageElement>('img');
          const link = wrap.closest('a, [routerlink]') as HTMLElement | null;
          const candidates: (string | null | undefined)[] = [
            link?.getAttribute('title'),
            link?.getAttribute('aria-label'),
            wrap.getAttribute('title'),
            wrap.getAttribute('aria-label'),
            wrap.getAttribute('data-tooltip'),
            img?.getAttribute('alt'),
            img?.getAttribute('title'),
          ];
          // Sibling/descendant text — try the standard places AppMagic
          // renders an app name next to its icon.
          const textNode =
            wrap.querySelector('.name, .app-name, [class*="name"]') ||
            link?.querySelector('.name, .app-name, [class*="name"]') ||
            link?.parentElement?.querySelector('.name, .app-name, [class*="name"]');
          if (textNode) candidates.push((textNode as HTMLElement).textContent);
          // Fall back to the link's own innerText, stripped of whitespace.
          if (link) candidates.push(link.innerText);
          let name = '';
          for (const c of candidates) {
            const v = (c ?? '').replace(/\s+/g, ' ').trim();
            if (v && v.length < 80) {
              name = v;
              break;
            }
          }
          return { name, icon: img?.getAttribute('src') ?? null };
        })
        .slice(0, 10);

      return { icon, screenshots, releaseDate, inspirations };
    });

    // Upscale image URLs.
    const data: ScrapeResult = {
      ...raw,
      icon: upscale(raw.icon, 'icon'),
      screenshots: raw.screenshots.map((s) => upscale(s, 'screenshot')!).filter(Boolean),
      inspirations: (raw.inspirations ?? []).map((i) => ({
        name: i.name,
        icon: upscale(i.icon, 'icon'),
      })),
    };

    // Persist.
    cache[url] = { savedAt: Date.now(), data };
    await writeCache(cache);

    return Response.json(data);
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'scrape failed' },
      { status: 500 },
    );
  } finally {
    await ctx.close();
  }
}
