import type { Inspiration } from './types';

/**
 * Matches scraped inspiration icons (which may or may not carry names) to
 * the parsed inspiration list by name. We deliberately *do not* match by
 * positional index any more — AppMagic returns inspiration cards in a
 * different order than the .docx/.md `Inspirations:` field, which used to
 * mis-assign roughly nine out of ten icons.
 *
 * Algorithm:
 *   1. Normalize names — lowercase, collapse whitespace, drop "by …"
 *      publisher tails, strip non-alphanumerics.
 *   2. For each parsed inspiration without an iconSrc, find the scraped
 *      entry whose normalized name shares any non-trivial token with the
 *      parsed name (or is a substring of it / vice versa). Each scraped
 *      icon is consumed at most once.
 *   3. If no match is found, the inspiration's iconSrc is left untouched
 *      — better blank than wrong.
 */
export function matchInspirationIcons(
  parsed: Inspiration[],
  scraped: { name: string; icon: string | null }[],
): Inspiration[] {
  const usable = scraped.filter((s) => s.icon && (s.name?.trim()?.length ?? 0) > 0);
  const used = new Set<number>();

  return parsed.map((ins) => {
    if (ins.iconSrc || !ins.name) return ins;
    const target = tokens(ins.name);
    if (target.size === 0) return ins;

    let bestIdx = -1;
    let bestScore = 0;
    for (let i = 0; i < usable.length; i++) {
      if (used.has(i)) continue;
      const cand = tokens(usable[i].name);
      const score = jaccard(target, cand);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    // 0.34 ≈ "share at least one meaningful word out of three on each
    // side" — strict enough to drop noise, loose enough to match
    // "Pixel Flow" against "Pixel Flow by Loom Games".
    if (bestIdx >= 0 && bestScore >= 0.34) {
      used.add(bestIdx);
      return { ...ins, iconSrc: usable[bestIdx].icon ?? undefined };
    }
    return ins;
  });
}

const STOP = new Set([
  'by',
  'and',
  'the',
  'a',
  'an',
  'of',
  'with',
  'for',
  'in',
  'on',
  '3d',
  '2d',
  'game',
  'games',
  'app',
  'apps',
  'inc',
  'ltd',
  'limited',
  'studios',
  'studio',
  'corp',
  'corporation',
]);

function tokens(s: string): Set<string> {
  return new Set(
    (s ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, ' ')
      .split(/\s+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2 && !STOP.has(t)),
  );
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}
