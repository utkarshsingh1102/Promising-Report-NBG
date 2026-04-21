export type Version = {
  version: string;
  date: string;
  note: string;
  color?: 'green' | 'orange' | 'red' | 'violet' | 'blue';
};

export type Inspiration = {
  name: string;
  iconSrc?: string;
};

export type Game = {
  id: string;
  index: number;
  title: string;
  publisher: string;
  description: string;
  inspirations: Inspiration[];
  appMagicLink: string;
  versions: Version[];
  /** base64 data URL or remote URL */
  iconSrc?: string;
  /** base64 data URL or remote URL */
  screenshotSrc?: string;
  releaseDate?: string;
  accent?: 'amber' | 'sand' | 'mint' | 'sky' | 'rose';
  /** Optional grouping — renders a title slide when a new category starts. */
  categoryName?: string;
  /**
   * Free-form note shown in the Version History panel when the docx's
   * Update History section has no parseable version rows (e.g. "< 5,000
   * downloads" for unreleased/low-download apps).
   */
  versionsNote?: string;
  /**
   * Per-text font-size overrides (in px). Any omitted key falls back to
   * the stylesheet default.
   */
  fontOverrides?: GameFontOverrides;
};

export type GameFontOverrides = {
  title?: number;
  description?: number;
  pillReleaseDate?: number;
  pillPublisher?: number;
  inspirationName?: number;
  versionEntry?: number;
  versionsNote?: number;
};

export type ReportFontOverrides = {
  reportLabel?: number;
  reportTitle?: number;
  brandName?: number;
  brandTagline?: number;
  categoryTitle?: number;
  categoryMeta?: number;
};

export type Brand = {
  name: string;
  monogram: string;
  tagline: string;
};

export type Report = {
  label: string;
  title: string;
};

/**
 * Font overrides scoped to a single slide. When present, they are applied
 * only when that specific slide is rendered — other slides keep their
 * defaults (or their own independent overrides).
 *
 * Slide keys are content-derived in `initial-data.ts#slideKey()`:
 *   title slide:  "title:<categoryName>"
 *   games slide:  "games:<gameId1>|<gameId2>"
 */
export type SlideOverrides = {
  /** Report-level text on this slide (meta, title, brand, category title). */
  report?: ReportFontOverrides;
  /** Per-game overrides keyed by game.id, applied only on this slide. */
  games?: Record<string, GameFontOverrides>;
};

export type ReportState = {
  brand: Brand;
  report: Report;
  games: Game[];
  /** Per-slide, isolated font-size overrides. Keyed by slide content. */
  slideOverrides?: Record<string, SlideOverrides>;
  /** @deprecated kept for backwards compat — use slideOverrides instead. */
  reportFontOverrides?: ReportFontOverrides;
};

export type ScrapeResult = {
  icon: string | null;
  screenshots: string[];
  releaseDate: string | null;
  inspirations?: { name: string; icon: string | null }[];
};
