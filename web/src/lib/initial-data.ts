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
