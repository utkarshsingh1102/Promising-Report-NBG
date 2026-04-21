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
    report: { label: 'Promising Games Report', title: 'Weekly Release Digest' },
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
  | { kind: 'games'; games: Game[]; categoryName?: string };

/**
 * Content-derived key that identifies a slide for the lifetime of its
 * pagination layout. Stable across edits that don't change the slide's
 * contents (edit a description, change a font size, upload an image).
 * Does NOT survive adding/removing games since that reshuffles pagination.
 */
export function slideKey(slide: Slide): string {
  if (slide.kind === 'title') return `title:${slide.categoryName}`;
  return `games:${slide.games.map((g) => g.id).join('|')}`;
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
