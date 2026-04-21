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

// ---------- URL upscaling ----------
// AppMagic serves mzstatic images as `.../<file>/0x255h.jpg` (height-255)
// and Google Play icons as `....png=s48-c`. Rewrite both to higher res.
function upscale(url: string | null | undefined, target: 'icon' | 'screenshot'): string | null {
  if (!url) return null;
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
const CACHE_FILE = path.join(CACHE_DIR, 'appmagic.json');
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
  try {
    const body = await request.json();
    url = body.url;
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  if (!url || !/^https?:\/\/[^ ]*appmagic\.rocks\//.test(url)) {
    return Response.json({ error: 'url must be an appmagic.rocks link' }, { status: 400 });
  }

  // Cache hit?
  const cache = await readCache();
  const hit = cache[url];
  if (hit && Date.now() - hit.savedAt < CACHE_TTL_MS) {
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
      .waitForSelector('.app-img-wrap img, .app-info-main-icon img', { timeout: 45_000 })
      .catch(() => null);
    await page.waitForTimeout(3500);

    const raw = await page.evaluate<ScrapeResult>(() => {
      const mainIconEl = document.querySelector('.app-img-wrap img') as HTMLImageElement | null;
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
        document.querySelectorAll<HTMLImageElement>('.apps-wrap .app-icon-wrap img'),
      )
        .map((img) => ({
          name: (img.closest('a, [routerlink], .app-icon-wrap')?.getAttribute('title') ??
            img.getAttribute('alt') ??
            '') as string,
          icon: img.getAttribute('src'),
        }))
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
