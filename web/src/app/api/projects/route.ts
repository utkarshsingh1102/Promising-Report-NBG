import { NextRequest } from 'next/server';
import { createProject, listProjects, emptyState } from '@/lib/projects';
import { createAsset } from '@/lib/assets';
import { parseDocx, parseDocxText } from '@/lib/parse-docx';
import { parseMarketDocx, parseMarketDocxText } from '@/lib/parse-market-docx';
import { enrichGamesFromLibrary } from '@/lib/inspiration-library';
import { resolveIcon } from '@/lib/icon-resolver';
import type { Game, ReportState, TemplateKind } from '@/lib/types';

function coerceTemplate(raw: unknown): TemplateKind {
  if (raw === 'promising' || raw === 'failure' || raw === 'market') return raw;
  return 'promising';
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json({ projects: listProjects() });
}

/**
 * Accepts two shapes:
 *   (a) JSON body  { name, seedSample? }      — legacy / empty projects
 *   (b) multipart  name, docx=<File>          — parses the docx and seeds
 *                                               games + categories.
 *
 * Returns { project } where project.state already contains the parsed games
 * (no images yet — the client then runs AppMagic scraping with progress).
 */
export async function POST(request: NextRequest) {
  const contentType = request.headers.get('content-type') ?? '';

  let template: TemplateKind = 'promising';
  let state: ReportState = emptyState(template);
  let name = 'Untitled Report';
  let docxBytes: Buffer | null = null;
  let docxFilename: string | null = null;
  let docxMime: string | null = null;

  if (contentType.includes('multipart/form-data')) {
    const form = await request.formData();
    name = String(form.get('name') ?? '').trim() || 'Untitled Report';
    template = coerceTemplate(form.get('template'));
    state = emptyState(template);
    const docx = form.get('docx');
    if (docx instanceof File && docx.size > 0) {
      docxBytes = Buffer.from(await docx.arrayBuffer());
      docxFilename = docx.name || 'source.docx';
      docxMime = docx.type || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      try {
        const parsed =
          template === 'market'
            ? await parseMarketDocx(docxBytes)
            : await parseDocx(docxBytes);
        state = { ...state, games: parsed.games };
      } catch (err) {
        return Response.json(
          { error: `Failed to parse docx: ${err instanceof Error ? err.message : String(err)}` },
          { status: 400 },
        );
      }
    }
  } else {
    let body: { name?: string; seedSample?: boolean; template?: string; content?: string } = {};
    try {
      body = await request.json();
    } catch {
      /* optional */
    }
    template = coerceTemplate(body.template);
    name = (body.name ?? '').trim() || 'Untitled Report';
    state = emptyState(template);
    if (body.seedSample) {
      const { initialReport } = await import('@/lib/initial-data');
      const seeded = initialReport();
      state = { ...seeded, template };
    }
    if (typeof body.content === 'string' && body.content.trim()) {
      try {
        const parsed =
          template === 'market'
            ? parseMarketDocxText(body.content)
            : parseDocxText(body.content);
        const enriched = enrichGamesFromLibrary(parsed.games);
        state = { ...state, games: enriched };
      } catch (err) {
        return Response.json(
          { error: `Failed to parse pasted content: ${err instanceof Error ? err.message : String(err)}` },
          { status: 400 },
        );
      }
    }
  }

  // Apply the same library enrichment to the docx-parsed branch too.
  if (state.games?.length) {
    state = { ...state, games: enrichGamesFromLibrary(state.games) };
  }

  const project = createProject(name, state);

  // Fire-and-forget: warm the library for any inspirations this project
  // introduces but the library doesn't know yet — only fires when
  // GAME_ICON_API_URL is set, so it stays opt-in. Existing projects are
  // never touched by this path; only newly-created ones.
  void backgroundResolveMissing(state.games ?? []);

  // Persist the source docx as a tracked asset.
  if (docxBytes && docxFilename && docxMime) {
    try {
      await createAsset({
        projectId: project.id,
        kind: 'docx',
        filename: docxFilename,
        mimeType: docxMime,
        bytes: docxBytes,
        replaceMatching: false,
      });
    } catch {
      /* non-fatal */
    }
  }

  return Response.json({ project });
}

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
        /* swallow */
      }
    }
  });
  await Promise.all(workers);
}
