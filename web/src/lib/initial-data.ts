import rawGames from '@/data/games.json';
import type { Game, ReportState } from './types';

type RawVersion = { version: string; date: string; note: string };
type RawGame = {
  index: number;
  title: string;
  publisher: string;
  inspirations: string[];
  description: string;
  appMagicLink: string;
  versions: RawVersion[];
};

const COLOR_CYCLE: NonNullable<Game['accent']>[] = ['amber', 'sand', 'mint', 'sky', 'rose'];

export function initialReport(): ReportState {
  const games: Game[] = (rawGames as RawGame[]).map((g, i) => {
    const versions = g.versions.map((v) => ({
      ...v,
      color: (v.note.toLowerCase().includes('bug')
        ? 'red'
        : v.version.startsWith('1.0.1') || v.version.startsWith('1.0.0') || v.version === ''
          ? 'orange'
          : 'green') as NonNullable<Game['versions'][number]['color']>,
    }));
    // Oldest entry (last in list) = initial release date.
    const releaseDate = versions[versions.length - 1]?.date;
    return {
      id: `g-${g.index}-${g.title.replace(/\W+/g, '-').toLowerCase()}`,
      index: g.index,
      title: g.title,
      publisher: g.publisher,
      description: g.description,
      inspirations: g.inspirations.map((name) => ({ name })),
      appMagicLink: g.appMagicLink,
      versions,
      releaseDate,
      accent: COLOR_CYCLE[i % COLOR_CYCLE.length],
    };
  });
  return {
    brand: { name: 'NEXTBIGGAMES', monogram: 'N', tagline: 'Promising Report' },
    report: { label: '', title: 'Promising Premium Report 2026' },
    games,
  };
}

export function paginate<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/**
 * Slide emitted by the category-aware paginator.
 *  - `title`: a full-bleed category title slide (brand color, name centered).
 *  - `games`: a 1- or 2-game content slide.
 */
export type Slide =
  | { kind: 'title'; categoryName: string }
  | { kind: 'games'; games: Game[]; categoryName?: string }
  | { kind: 'market'; games: Game[]; trend?: { name: string; subtitle: string }; wide?: boolean }
  | { kind: 'market-title'; variant: 'part' | 'trend'; title: string; subtitle?: string };

/**
 * Content-derived key that identifies a slide for the lifetime of its
 * pagination layout. Stable across edits that don't change the slide's
 * contents (edit a description, change a font size, upload an image).
 * Does NOT survive adding/removing games since that reshuffles pagination.
 */
export function slideKey(slide: Slide): string {
  if (slide.kind === 'title') return `title:${slide.categoryName}`;
  if (slide.kind === 'market-title') return `market-title:${slide.variant}:${slide.title}`;
  if (slide.kind === 'market') return `market:${slide.games.map((g) => g.id).join('|')}`;
  return `games:${slide.games.map((g) => g.id).join('|')}`;
}

/* ----- Overall Market (Premium) report pagination ----- */

/**
 * Groups games by `categoryName` (= trendName), emits:
 *  - 2-up slides within a trend;
 *  - the first slide of each trend carries the trend banner;
 *  - games whose IAP *and* Downloads series have >3 points are emitted as
 *    solo "wide" slides (layout 4 / 5 of the reference design).
 */
export function paginateMarket(games: Game[]): Slide[] {
  const out: Slide[] = [];

  const isWide = (g: Game) => {
    const m = g.marketMetrics;
    return !!(
      m &&
      (m.iap?.points?.length ?? 0) > 3 &&
      (m.downloads?.points?.length ?? 0) > 3
    );
  };

  /** Emit content slides for the currently buffered trend's games. */
  let trendGames: Game[] = [];
  function flushTrend() {
    let i = 0;
    while (i < trendGames.length) {
      const g = trendGames[i];
      if (isWide(g)) {
        out.push({ kind: 'market', games: [g], wide: true });
        i += 1;
      } else {
        const g2 = trendGames[i + 1];
        if (g2 && !isWide(g2)) {
          out.push({ kind: 'market', games: [g, g2] });
          i += 2;
        } else {
          out.push({ kind: 'market', games: [g] });
          i += 1;
        }
      }
    }
    trendGames = [];
  }

  let currentPart: string | null = null;
  let currentTrend: string | null = null;

  for (const g of games) {
    // PART boundary → dedicated separator slide, also resets the trend.
    if (g.partName && g.partName !== currentPart) {
      flushTrend();
      currentPart = g.partName;
      currentTrend = null;
      out.push({ kind: 'market-title', variant: 'part', title: g.partName });
    }
    // TREND boundary → dedicated separator slide.
    const trendName = g.categoryName ?? null;
    if (trendName !== currentTrend) {
      flushTrend();
      currentTrend = trendName;
      if (trendName) {
        out.push({
          kind: 'market-title',
          variant: 'trend',
          title: trendName,
          subtitle: g.trend?.subtitle,
        });
      }
    }
    trendGames.push(g);
  }
  flushTrend();

  return out;
}

/** Picks the right paginator for a given template. */
export function paginateForTemplate(template: 'promising' | 'failure' | 'market' | undefined, games: Game[]): Slide[] {
  if (template === 'market') return paginateMarket(games);
  return paginateWithCategories(games);
}

/**
 * Walks games in declaration order. Whenever a new `categoryName` appears
 * it first emits a title slide, then pairs games within that category
 * (never spilling across categories) into 2-up content slides.
 *
 * If no games have categoryName set, behavior falls back to plain pairing.
 */
export function paginateWithCategories(games: Game[]): Slide[] {
  const out: Slide[] = [];
  const anyHasCategory = games.some((g) => !!g.categoryName);
  if (!anyHasCategory) {
    for (let i = 0; i < games.length; i += 2) out.push({ kind: 'games', games: games.slice(i, i + 2) });
    return out;
  }

  // Group games by contiguous categoryName (preserving order).
  type Group = { name: string; games: Game[] };
  const groups: Group[] = [];
  for (const g of games) {
    const name = g.categoryName ?? 'Games';
    const last = groups[groups.length - 1];
    if (last && last.name === name) last.games.push(g);
    else groups.push({ name, games: [g] });
  }

  for (const group of groups) {
    out.push({ kind: 'title', categoryName: group.name });
    for (let i = 0; i < group.games.length; i += 2) {
      out.push({
        kind: 'games',
        games: group.games.slice(i, i + 2),
        categoryName: group.name,
      });
    }
  }
  return out;
}
