import mammoth from 'mammoth';
import { randomUUID } from 'node:crypto';
import type { Game, MarketMetricPoint, MarketMetricSeries, MarketMetrics } from './types';

/**
 * Parses a .docx in the Overall Market Report format:
 *
 *   PART 1: PUZZLE GAME TRENDS
 *
 *   Trend 1: Pixel Flow and This is Blast Inspired Games
 *   The pixel flow blast category maintained strong March performance...
 *
 *   Color Blast: Block Shooter by XGame HK
 *   Welcome to Color Blast, the most satisfying colorful block puzzle...
 *   https://appmagic.rocks/google-play/color-blast-block-shooter/...
 *   IAPs: Jan $125k → Feb $230k → Mar $460k
 *   Downloads: Jan 181k → Feb 200k → Mar 250k
 *   Growth Rate: 100% revenue increase (Feb-Mar)
 *
 *   Jelly Busters: Puzzle Game by Moon Active
 *   ...
 *
 *   Trend 2: ...
 */
export async function parseMarketDocx(buffer: Buffer): Promise<{ games: Game[] }> {
  const { value: text } = await mammoth.extractRawText({ buffer });
  return parseMarketDocxText(text);
}

/**
 * Same grammar as `parseMarketDocx`, but accepts text directly — used for
 * the "paste content" flows where there's no .docx file.
 */
export function parseMarketDocxText(text: string): { games: Game[] } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  type Block = {
    trendName?: string;
    trendSubtitle?: string;
    partName?: string;
    title: string;
    description: string;
    appMagicLink: string;
    iap?: MarketMetricSeries;
    downloads?: MarketMetricSeries;
    growthNote?: string;
  };

  const blocks: Block[] = [];
  /** Persists across all games inside a trend. Reset on a new `Trend N:` header. */
  let activeTrendName: string | null = null;
  /** Consumed by the *first* game of a trend only. */
  let pendingTrendSubtitle: string | null = null;
  /** Consumed by the *first* game of a new PART only. */
  let pendingPartName: string | null = null;
  let current: Block | null = null;

  const isTrendHeader = (l: string) => /^Trend\s+\d+\s*:\s*/i.test(l);
  const isPartHeader = (l: string) => /^PART\s+\d+\s*:\s*/i.test(l);
  const isUrl = (l: string) => /^https?:\/\//.test(l);
  const isIap = (l: string) => /^IAPs?\s*:\s*/i.test(l);
  const isDl = (l: string) => /^Downloads\s*:\s*/i.test(l);
  const isGrowth = (l: string) => /^Growth\s*Rate\s*:\s*/i.test(l);

  const commit = () => {
    if (current) blocks.push(current);
    current = null;
  };

  // Walk the paragraphs. Each game block is a sequence of paragraphs;
  // the end of one block is signaled by the arrival of the next title or
  // a Trend/PART header.
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (isPartHeader(line)) {
      commit();
      pendingPartName = line.replace(/\s+/g, ' ').trim();
      continue;
    }

    if (isTrendHeader(line)) {
      commit();
      activeTrendName = line.replace(/\s+/g, ' ').trim();
      pendingTrendSubtitle = null;
      // Expect the subtitle on the next non-empty line.
      if (i + 1 < lines.length) {
        const next = lines[i + 1];
        if (
          !isUrl(next) &&
          !isIap(next) &&
          !isDl(next) &&
          !isGrowth(next) &&
          !isPartHeader(next) &&
          !isTrendHeader(next)
        ) {
          pendingTrendSubtitle = next;
          i++;
        }
      }
      continue;
    }

    // Is this a "metric" line? → attach to current block.
    if (current && isIap(line)) {
      current.iap = buildSeries('IAP Revenue', 'green', stripLabel(line));
      continue;
    }
    if (current && isDl(line)) {
      current.downloads = buildSeries('Downloads', 'orange', stripLabel(line));
      continue;
    }
    if (current && isGrowth(line)) {
      current.growthNote = stripLabel(line);
      continue;
    }

    if (current && isUrl(line)) {
      current.appMagicLink = line;
      continue;
    }

    // If no current block AND previous block has "seen" metrics/growth, this
    // new line is the next game's title. Also, if the current block is still
    // waiting for a description (no desc yet), treat this line as description.
    if (current && !current.description) {
      current.description = line;
      continue;
    }
    if (current && current.description && !current.appMagicLink && !current.iap && !current.downloads) {
      // Line before the URL but after desc — probably continuation of desc.
      current.description += ' ' + line;
      continue;
    }

    // Otherwise this line starts a new game block.
    commit();
    current = {
      trendName: activeTrendName ?? undefined,
      trendSubtitle: pendingTrendSubtitle ?? undefined,
      partName: pendingPartName ?? undefined,
      title: line,
      description: '',
      appMagicLink: '',
    };
    // Subtitle is consumed by the *first* game of a trend; the trend name
    // persists across all games until the next `Trend N:` header.
    pendingTrendSubtitle = null;
    // PART name is consumed by the first game after a PART header.
    pendingPartName = null;
  }
  commit();

  // Convert to Game[].
  const games: Game[] = blocks.map((b, i) => {
    const marketMetrics: MarketMetrics = {};
    if (b.iap) marketMetrics.iap = b.iap;
    if (b.downloads) marketMetrics.downloads = b.downloads;
    if (b.growthNote) marketMetrics.growthNote = b.growthNote;

    const g: Game = {
      id: `m-${randomUUID().slice(0, 8)}`,
      index: i + 1,
      title: b.title,
      publisher: publisherFromTitle(b.title),
      description: b.description.trim(),
      inspirations: [],
      appMagicLink: b.appMagicLink,
      versions: [],
      categoryName: b.trendName,
      marketMetrics: Object.keys(marketMetrics).length ? marketMetrics : undefined,
    };
    // Attach trend banner to only the first game of a trend.
    if (b.trendName && b.trendSubtitle) {
      g.trend = { name: b.trendName, subtitle: b.trendSubtitle };
    }
    // Attach part name to only the first game of a new PART.
    if (b.partName) {
      g.partName = b.partName;
    }
    return g;
  });

  return { games };
}

function stripLabel(line: string): string {
  return line.replace(/^[^:]*:\s*/, '').trim();
}

/**
 * Turns a series literal like `Jan $125k → Feb $230k → Mar $460k` into
 * a MarketMetricSeries with numeric values parsed for chart rendering.
 */
function buildSeries(
  label: string,
  tone: 'green' | 'orange',
  body: string,
): MarketMetricSeries {
  // Split on → (unicode) or -> (ascii).
  const parts = body.split(/\s*(?:→|->)\s*/);
  const points: MarketMetricPoint[] = [];
  for (const p of parts) {
    const m = /^([A-Z][a-z]{2,})\s+(.*)$/.exec(p.trim());
    if (m) {
      points.push({ month: m[1], value: m[2].trim() });
    }
  }

  const numeric = points.map((p) => parseNumeric(p.value));
  const niceMax = niceRound(Math.max(1e-9, ...numeric));
  const yTicks = niceTicks(niceMax);

  return { label, tone, points, numeric, yMax: niceMax, yTicks };
}

/**
 * Parses a display value like "$125k", "1.6M", "4k", "250K", "$16m", "100k"
 * into its absolute number for chart scaling.
 */
function parseNumeric(s: string): number {
  const m = /[\$€£]?\s*([\d.]+)\s*([KMkmB]?)/.exec(s);
  if (!m) return 0;
  const n = Number(m[1]);
  const suffix = (m[2] || '').toLowerCase();
  if (suffix === 'k') return n * 1_000;
  if (suffix === 'm') return n * 1_000_000;
  if (suffix === 'b') return n * 1_000_000_000;
  return n;
}

function niceRound(v: number): number {
  if (v <= 0) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(v)));
  const frac = v / pow;
  let nice;
  if (frac <= 1) nice = 1;
  else if (frac <= 1.5) nice = 1.5;
  else if (frac <= 2) nice = 2;
  else if (frac <= 3) nice = 3;
  else if (frac <= 5) nice = 5;
  else nice = 10;
  return nice * pow;
}

function niceTicks(max: number): string[] {
  const steps = 5;
  const out: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const v = (i / steps) * max;
    out.push(formatAxis(v));
  }
  return out;
}

function formatAxis(v: number): string {
  if (v === 0) return '0';
  if (v >= 1_000_000_000) return stripZero(v / 1_000_000_000) + 'B';
  if (v >= 1_000_000) return stripZero(v / 1_000_000) + 'M';
  if (v >= 1_000) return stripZero(v / 1_000) + 'K';
  return String(Math.round(v));
}

function stripZero(n: number): string {
  return (Math.round(n * 10) / 10).toString();
}

function publisherFromTitle(title: string): string {
  const m = /\bby\s+(.+)$/i.exec(title);
  return m ? m[1].trim() : '';
}
