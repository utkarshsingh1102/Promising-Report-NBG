import { createHash } from 'node:crypto';
import fs from 'node:fs';
import {
  findInspirationIconByName,
  upsertUploadedInspirationIcon,
} from './inspiration-library';

/**
 * Layered inspiration-icon resolver. Tries cheaper, higher-quality sources
 * first and degrades gracefully:
 *
 *   1. inspiration library cache  (SQLite-backed, written by every resolver)
 *   2. external game-icon API     (sibling Node service, gated on GAME_ICON_API_URL)
 *   3. iTunes Search API          (App Store, free, ~300 ms)
 *   4. Play Store search          (free HTML scrape, ~500 ms)
 *   5. DALL-E 3                   (gated on OPENAI_API_KEY, ~10 s, $0.04)
 *   6. SVG concept placeholder    (always succeeds)
 *
 * The orchestrator persists every successful resolution back into the
 * library so the same name is never re-fetched. iTunes / Play Store top
 * results are also similarity-checked against the query — bare-text
 * matches like "Pixel Flow" → "Pixel Adventures" are dropped rather than
 * cached.
 */
export type ResolveResult = {
  bytes: Buffer;
  mime: string;
  source:
    | 'cache'
    | 'game-icon-api'
    | 'itunes'
    | 'play-store'
    | 'dalle'
    | 'concept'
    | 'library-remote';
};

export type ResolveOptions = {
  /** Skip the optional DALL-E step. Default: false. */
  skipDalle?: boolean;
  /** Skip the SVG fallback so the resolver returns null on miss. Default: false. */
  skipPlaceholder?: boolean;
  /**
   * Force a re-fetch even if the library already has an entry. Defaults
   * to false — the cache check is the whole point.
   */
  force?: boolean;
};

/* ---------- 0. library cache ---------- */

function checkCache(name: string, force: boolean): ResolveResult | null {
  if (force) return null;
  const row = findInspirationIconByName(name);
  if (!row) return null;
  if (row.storage_path) {
    try {
      const bytes = fs.readFileSync(row.storage_path);
      return { bytes, mime: row.mime_type ?? 'image/png', source: 'cache' };
    } catch {
      return null;
    }
  }
  // remote_url-only entries are surfaced via inspirationIconUrl elsewhere;
  // the resolver only deals in bytes, so we treat remote refs as a cache
  // miss here and let the chain re-fetch a local copy.
  return null;
}

/* ---------- 1. External game-icon API ---------- */
// Runs ahead of iTunes / Play / DALL-E because the sibling service is a
// curated, name → icon map that has already done its own match selection
// (game-genre filter + Dice-bigram similarity), so a hit here is the
// strongest signal available.
//
// Gated entirely on GAME_ICON_API_URL — without that env var the resolver
// short-circuits and the next step takes over. 404 from the upstream means
// "not found on either store" and we fall through.

async function resolveGameIconApi(query: string): Promise<ResolveResult | null> {
  const base = (process.env.GAME_ICON_API_URL ?? '').replace(/\/+$/, '');
  if (!base) return null;
  try {
    const url = `${base}/api/game/${encodeURIComponent(query)}/icon.png`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12_000);
    let res: Response;
    try {
      res = await fetch(url, { signal: ctrl.signal });
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 404) return null;
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') ?? 'image/png';
    return {
      bytes: Buffer.from(await res.arrayBuffer()),
      mime: ct,
      source: 'game-icon-api',
    };
  } catch {
    return null;
  }
}

/* ---------- 2. iTunes Search API ---------- */

const ITUNES_RPM = 18; // sliding-window cap; iTunes documents ~20/min/IP.
const itunesTimestamps: number[] = [];
async function waitForItunesSlot(): Promise<void> {
  const now = Date.now();
  // Drop timestamps older than 60 s.
  while (itunesTimestamps.length && now - itunesTimestamps[0] > 60_000) {
    itunesTimestamps.shift();
  }
  if (itunesTimestamps.length < ITUNES_RPM) {
    itunesTimestamps.push(now);
    return;
  }
  const sleepFor = 60_000 - (now - itunesTimestamps[0]) + 100;
  await new Promise((r) => setTimeout(r, sleepFor));
  return waitForItunesSlot();
}

async function resolveItunes(query: string): Promise<ResolveResult | null> {
  await waitForItunesSlot();
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
      query,
    )}&entity=software&limit=5&country=us`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'PromisingReport/1.0' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      results?: Array<{
        trackName?: string;
        sellerName?: string;
        artworkUrl100?: string;
        artworkUrl512?: string;
      }>;
    };
    const top = (data.results ?? []).find(
      (r) => similar(query, [r.trackName, r.sellerName].filter(Boolean).join(' ')) >= 0.34,
    );
    if (!top) return null;
    const iconUrl =
      top.artworkUrl512 ??
      top.artworkUrl100?.replace(/\/\d+x\d+(bb)?\.(jpg|png)$/i, '/512x512bb.$2');
    if (!iconUrl) return null;
    const iconRes = await fetch(iconUrl);
    if (!iconRes.ok) return null;
    return {
      bytes: Buffer.from(await iconRes.arrayBuffer()),
      mime: iconRes.headers.get('content-type') ?? 'image/png',
      source: 'itunes',
    };
  } catch {
    return null;
  }
}

/* ---------- 2. Play Store search ---------- */

async function resolvePlayStore(query: string): Promise<ResolveResult | null> {
  try {
    const searchUrl = `https://play.google.com/store/search?q=${encodeURIComponent(
      query,
    )}&c=apps&hl=en&gl=us`;
    const res = await fetch(searchUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PromisingReportBot/1.0)' },
    });
    if (!res.ok) return null;
    const html = await res.text();
    // Find the first /store/apps/details?id=<pkg> link in the search HTML.
    const m = /\/store\/apps\/details\?id=([\w.]+)/.exec(html);
    if (!m) return null;
    const pkg = m[1];

    const appUrl = `https://play.google.com/store/apps/details?id=${pkg}&hl=en&gl=us`;
    const appRes = await fetch(appUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PromisingReportBot/1.0)' },
    });
    if (!appRes.ok) return null;
    const appHtml = await appRes.text();

    // Validate: check the page title looks roughly like our query.
    const titleMatch =
      /<meta\s+(?:property|name)="(?:og:title|application-name)"\s+content="([^"]+)"/i.exec(
        appHtml,
      ) ?? /<title>([^<]+)<\/title>/i.exec(appHtml);
    const title = titleMatch?.[1] ?? '';
    if (similar(query, title) < 0.34) return null;

    const og = /<meta\s+property="og:image"\s+content="([^"]+)"/i.exec(appHtml);
    if (!og) return null;
    const iconRes = await fetch(og[1]);
    if (!iconRes.ok) return null;
    return {
      bytes: Buffer.from(await iconRes.arrayBuffer()),
      mime: iconRes.headers.get('content-type') ?? 'image/png',
      source: 'play-store',
    };
  } catch {
    return null;
  }
}

/* ---------- 3. DALL-E 3 (optional) ---------- */

async function resolveDalle(query: string): Promise<ResolveResult | null> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  try {
    const prompt =
      `Mobile game icon for "${query}". Single hero subject, restrained 2-3 ` +
      `color palette, full-bleed background, no text, no UI elements, no ` +
      `borders, no rounded corners (the OS adds those itself). Vibrant, ` +
      `high contrast, simple shapes, clean composition.`;
    const res = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: 'dall-e-3',
        prompt,
        size: '1024x1024',
        n: 1,
        response_format: 'url',
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { data?: Array<{ url?: string }> };
    const url = data.data?.[0]?.url;
    if (!url) return null;
    const imgRes = await fetch(url);
    if (!imgRes.ok) return null;
    return {
      bytes: Buffer.from(await imgRes.arrayBuffer()),
      mime: 'image/png',
      source: 'dalle',
    };
  } catch {
    return null;
  }
}

/* ---------- 4. SVG concept placeholder ---------- */

const PLACEHOLDER_PALETTE = [
  '#2a7df0', '#e75a3c', '#3cae5a', '#9b51e0',
  '#f0b400', '#e91e63', '#00bcd4', '#795548',
  '#ff5722', '#607d8b', '#4caf50', '#ff9800',
];

function resolveConceptPlaceholder(query: string): ResolveResult {
  const initials = (query
    .replace(/\bby\b.*$/i, '')
    .split(/\s+/)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('')
    .slice(0, 2) || '?').padEnd(1, ' ');
  const hash = createHash('md5').update(query.toLowerCase()).digest();
  const color = PLACEHOLDER_PALETTE[hash[0] % PLACEHOLDER_PALETTE.length];
  const svg =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">` +
    `<rect width="512" height="512" rx="100" fill="${color}"/>` +
    `<text x="50%" y="50%" font-family="system-ui, -apple-system, sans-serif" ` +
    `font-size="220" font-weight="900" fill="white" text-anchor="middle" ` +
    `dominant-baseline="central">${escapeXml(initials)}</text></svg>`;
  return {
    bytes: Buffer.from(svg, 'utf8'),
    mime: 'image/svg+xml',
    source: 'concept',
  };
}

/* ---------- orchestrator ---------- */

export async function resolveIcon(
  rawName: string,
  opts: ResolveOptions = {},
): Promise<ResolveResult | null> {
  const name = rawName?.trim();
  if (!name) return null;

  const cached = checkCache(name, !!opts.force);
  if (cached) return cached;

  const gameApi = await resolveGameIconApi(name);
  if (gameApi) return persist(name, gameApi);

  const itunes = await resolveItunes(name);
  if (itunes) return persist(name, itunes);

  const play = await resolvePlayStore(name);
  if (play) return persist(name, play);

  if (!opts.skipDalle) {
    const dalle = await resolveDalle(name);
    if (dalle) return persist(name, dalle);
  }

  if (opts.skipPlaceholder) return null;

  return persist(name, resolveConceptPlaceholder(name));
}

function persist(name: string, result: ResolveResult): ResolveResult {
  // 'cache' is already on disk; everything else gets stored under the
  // inspiration's name so the next call short-circuits.
  if (result.source === 'cache') return result;
  upsertUploadedInspirationIcon(name, result.bytes, result.mime, result.source);
  return result;
}

/* ---------- helpers ---------- */

const STOP = new Set([
  'by', 'and', 'the', 'a', 'an', 'of', 'with', 'for', 'in', 'on',
  '3d', '2d', 'game', 'games', 'app', 'apps', 'inc', 'ltd', 'limited',
  'studios', 'studio', 'corp', 'corporation',
]);

function tokens(s: string): Set<string> {
  return new Set(
    (s ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2 && !STOP.has(t)),
  );
}

function similar(a: string, b: string): number {
  const ta = tokens(a);
  const tb = tokens(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let inter = 0;
  for (const x of ta) if (tb.has(x)) inter++;
  const union = ta.size + tb.size - inter;
  return union === 0 ? 0 : inter / union;
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
