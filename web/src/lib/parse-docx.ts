import mammoth from 'mammoth';
import { randomUUID } from 'node:crypto';
import type { Game, Version } from './types';

export type ParsedCategory = {
  name: string;
  games: Game[];
};

export type ParseResult = {
  categories: ParsedCategory[];
  /** Flat list of games in declaration order, with categoryName populated. */
  games: Game[];
};

const ACCENT_CYCLE: NonNullable<Game['accent']>[] = ['amber', 'sand', 'mint', 'sky', 'rose'];

/**
 * Parses a .docx buffer into categorized games.
 *
 * Grammar (line-based):
 *   CATEGORY <n>: <name>           — starts a new category
 *   <n>) <game title>              — starts a new game
 *   Publisher: ...
 *   Inspirations: A + B + C
 *   Description: ...
 *   AppMagic Link: <url>
 *   Update History:                — following lines are version rows
 *   Version <v> - Mon DD, YYYY: <note>
 *   Mon DD, YYYY: <note>           — version-less update row
 */
export async function parseDocx(buffer: Buffer): Promise<ParseResult> {
  const { value: text } = await mammoth.extractRawText({ buffer });
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const categories: ParsedCategory[] = [];
  const allGames: Game[] = [];

  let currentCategory: ParsedCategory | null = null;
  let currentGame: Game | null = null;
  let seenUpdateHeader = false;
  // Buffer the big inline "Publisher: … Inspirations: … Description: …" paragraph
  // so we can split it in one pass once the paragraph ends.
  let inlineBuffer = '';
  // Non-version content inside the Update History section (e.g. "< 5,000 downloads").
  let versionsNoteBuffer: string[] = [];

  const flushGame = () => {
    if (!currentGame) return;
    if (inlineBuffer) {
      applyInlineFields(currentGame, inlineBuffer);
      inlineBuffer = '';
    }
    if (currentGame.versions.length === 0 && versionsNoteBuffer.length > 0) {
      currentGame.versionsNote = versionsNoteBuffer.join(' ').trim();
    }
    versionsNoteBuffer = [];
    allGames.push(currentGame);
    if (!currentCategory) {
      // No category declared — park under a synthetic group.
      currentCategory = { name: 'Games', games: [] };
      categories.push(currentCategory);
    }
    currentCategory.games.push(currentGame);
    currentGame = null;
    seenUpdateHeader = false;
  };

  for (const line of lines) {
    const catMatch = /^CATEGORY\s+\d+\s*:\s*(.*)$/i.exec(line);
    if (catMatch) {
      flushGame();
      currentCategory = { name: titleCase(catMatch[1].trim()), games: [] };
      categories.push(currentCategory);
      continue;
    }

    const gameMatch = /^(\d+)\)\s*(.*)$/.exec(line);
    if (gameMatch) {
      flushGame();
      const index = Number(gameMatch[1]);
      const title = gameMatch[2].trim();
      currentGame = {
        id: `g-${randomUUID().slice(0, 8)}`,
        index,
        title,
        publisher: '',
        description: '',
        inspirations: [],
        appMagicLink: '',
        versions: [],
        categoryName: currentCategory?.name,
        accent: ACCENT_CYCLE[(index - 1 + (categories.length - 1)) % ACCENT_CYCLE.length],
      };
      continue;
    }

    if (!currentGame) continue;

    // Detect the start of the version list — ONLY when the line is
    // literally the header by itself. Lines that end with "Update History:"
    // but contain the inline fields before it are handled by the split
    // branch below.
    if (/^Update History\s*:?\s*$/i.test(line)) {
      if (inlineBuffer) {
        applyInlineFields(currentGame, inlineBuffer);
        inlineBuffer = '';
      }
      seenUpdateHeader = true;
      continue;
    }

    // Some exports squish "Update History:" at the tail of the inline block.
    if (!seenUpdateHeader && /Update History\s*:/i.test(line)) {
      // split there.
      const [before, after] = line.split(/Update History\s*:/i);
      if (before.trim()) inlineBuffer += (inlineBuffer ? ' ' : '') + before.trim();
      if (inlineBuffer) {
        applyInlineFields(currentGame, inlineBuffer);
        inlineBuffer = '';
      }
      seenUpdateHeader = true;
      if (after && after.trim()) {
        const v = parseVersionLine(after.trim());
        if (v) currentGame.versions.push(v);
      }
      continue;
    }

    if (seenUpdateHeader) {
      const v = parseVersionLine(line);
      if (v) currentGame.versions.push(v);
      else versionsNoteBuffer.push(line);
      continue;
    }

    // Otherwise we're still in the inline metadata paragraph(s).
    inlineBuffer += (inlineBuffer ? ' ' : '') + line;
  }
  flushGame();

  // Post-process: set releaseDate from oldest version if not set.
  for (const g of allGames) {
    if (!g.releaseDate && g.versions.length > 0) {
      g.releaseDate = g.versions[g.versions.length - 1].date;
    }
  }

  return { categories, games: allGames };
}

function applyInlineFields(game: Game, text: string) {
  const labels = ['Publisher:', 'Inspirations:', 'Description:', 'AppMagic Link:'];
  const positions: { label: string; idx: number }[] = [];
  for (const lab of labels) {
    const i = text.indexOf(lab);
    if (i >= 0) positions.push({ label: lab, idx: i });
  }
  positions.sort((a, b) => a.idx - b.idx);
  for (let i = 0; i < positions.length; i++) {
    const { label, idx } = positions[i];
    const start = idx + label.length;
    const end = i + 1 < positions.length ? positions[i + 1].idx : text.length;
    const value = text.slice(start, end).trim();
    switch (label) {
      case 'Publisher:':
        game.publisher = value;
        break;
      case 'Inspirations:':
        game.inspirations = value
          .split(/\s*\+\s*/)
          .map((s) => s.trim())
          .filter(Boolean)
          .map((name) => ({ name }));
        break;
      case 'Description:':
        game.description = value;
        break;
      case 'AppMagic Link:': {
        const m = /(https?:\/\/\S+)/.exec(value);
        game.appMagicLink = m ? m[1] : value;
        break;
      }
    }
  }
}

function parseVersionLine(line: string): Version | null {
  // Pattern A: "Version 1.2.2 - Mar 06, 2026: note"
  let m = /^Version\s+([\w.\-]+)\s*-\s*([A-Z][a-z]{2}\s+\d{1,2},\s*\d{4})\s*:\s*(.*)$/.exec(line);
  if (m) {
    return {
      version: m[1].trim(),
      date: m[2].trim(),
      note: m[3].trim() || 'No release description',
      color: 'orange',
    };
  }
  // Pattern B: "Mar 05, 2026: No release description" (no version label)
  m = /^([A-Z][a-z]{2}\s+\d{1,2},\s*\d{4})\s*:\s*(.*)$/.exec(line);
  if (m) {
    return {
      version: '',
      date: m[1].trim(),
      note: m[2].trim() || 'No release description',
      color: 'orange',
    };
  }
  return null;
}

function titleCase(s: string): string {
  return s.replace(/\w\S*/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase());
}
