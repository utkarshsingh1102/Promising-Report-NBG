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

export type ReportState = {
  brand: Brand;
  report: Report;
  games: Game[];
};

export type ScrapeResult = {
  icon: string | null;
  screenshots: string[];
  releaseDate: string | null;
  inspirations?: { name: string; icon: string | null }[];
};
