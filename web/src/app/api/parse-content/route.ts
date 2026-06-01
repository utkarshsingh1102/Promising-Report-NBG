import { NextRequest } from 'next/server';
import { parseDocxText } from '@/lib/parse-docx';
import { parseMarketDocxText } from '@/lib/parse-market-docx';
import { enrichGamesFromLibrary } from '@/lib/inspiration-library';
import { resolveIcon } from '@/lib/icon-resolver';
import type { Game, TemplateKind } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function coerceTemplate(raw: unknown): TemplateKind {
  if (raw === 'promising' || raw === 'failure' || raw === 'market') return raw;
  return 'promising';
}

/**
 * Parses pasted text content using the same grammar as the docx parsers.
 * Returns the parsed Game[] without persisting anything — the client merges
 * them into the project's state and lets the existing auto-save flow
 * persist the result.
 */
export async function POST(request: NextRequest) {
  let body: { content?: string; template?: string } = {};
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'invalid JSON body' }, { status: 400 });
  }
  const content = (body.content ?? '').trim();
  if (!content) {
    return Response.json({ error: 'content is required' }, { status: 400 });
  }
  const template = coerceTemplate(body.template);
  try {
    const parsed =
      template === 'market'
        ? parseMarketDocxText(content)
        : parseDocxText(content);
    const games = enrichGamesFromLibrary(parsed.games);
    // Fire-and-forget: pre-fetch icons for inspirations the library doesn't
    // know about via the external game-icon API. Results land in the
    // library; the next project page load picks them up via
    // enrichGamesFromLibrary. Failures here never affect the response.
    void backgroundResolveMissing(games);
    return Response.json({ games });
  } catch (err) {
    return Response.json(
      { error: `Failed to parse content: ${err instanceof Error ? err.message : String(err)}` },
      { status: 400 },
    );
  }
}

/**
 * Resolves every blank inspiration name in the parsed games via the
 * resolver chain (game-icon API first). Runs with a small concurrency
 * pool so a 200-name report doesn't fan out hundreds of upstream calls
 * at once. Errors are swallowed — this is best-effort warm-up.
 */
async function backgroundResolveMissing(games: Game[]): Promise<void> {
  if (!process.env.GAME_ICON_API_URL) return;
  const seen = new Set<string>();
  const queue: string[] = [];
  for (const g of games) {
    for (const ins of g.inspirations ?? []) {
      if (ins.iconSrc) continue;
      const n = (ins.name ?? '').trim();
      if (!n) continue;
      const k = n.toLowerCase().replace(/\s+/g, ' ');
      if (seen.has(k)) continue;
      seen.add(k);
      queue.push(n);
    }
  }
  if (queue.length === 0) return;
  const concurrency = 4;
  const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    while (queue.length > 0) {
      const name = queue.shift();
      if (!name) break;
      try {
        await resolveIcon(name, { skipPlaceholder: true });
      } catch {
        /* swallow — this is fire-and-forget warm-up */
      }
    }
  });
  await Promise.all(workers);
}
