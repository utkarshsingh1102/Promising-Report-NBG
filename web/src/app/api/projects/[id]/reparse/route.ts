import { NextRequest } from 'next/server';
import fs from 'node:fs';
import { getProject, updateProject } from '@/lib/projects';
import { listAssets } from '@/lib/assets';
import { parseDocx } from '@/lib/parse-docx';
import type { Game } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Re-runs the docx parser for a project using the source file saved as an
 * asset. Merges parser output into the stored state in a non-destructive
 * way — keeps any manually-uploaded iconSrc/screenshotSrc and scraped data
 * on the existing games, only pulls in newly-parsed fields like
 * `versionsNote`, `versions`, `description`, etc. where the existing field
 * is empty.
 *
 * Matches existing games to parsed games by `index` + `title` to preserve
 * game IDs and their asset references.
 */
export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const project = getProject(id);
  if (!project) return Response.json({ error: 'project not found' }, { status: 404 });

  const docxAsset = listAssets(id).find((a) => a.kind === 'docx');
  if (!docxAsset) {
    return Response.json({ error: 'no source docx tracked for this project' }, { status: 400 });
  }

  let buffer: Buffer;
  try {
    buffer = await fs.promises.readFile(docxAsset.storage_path);
  } catch {
    return Response.json({ error: 'source docx file missing from disk' }, { status: 410 });
  }

  const parsed = await parseDocx(buffer);

  // Build lookup keyed by normalized title.
  const byTitle = new Map<string, Game>();
  for (const g of parsed.games) byTitle.set(normalize(g.title), g);

  const mergedGames: Game[] = project.state.games.map((existing) => {
    const fresh = byTitle.get(normalize(existing.title));
    if (!fresh) return existing;
    return {
      ...existing,
      // Re-sync parser-authoritative fields.
      publisher: existing.publisher || fresh.publisher,
      description: existing.description || fresh.description,
      appMagicLink: existing.appMagicLink || fresh.appMagicLink,
      categoryName: existing.categoryName ?? fresh.categoryName,
      // Only replace versions if the existing list is empty.
      versions: existing.versions.length > 0 ? existing.versions : fresh.versions,
      versionsNote: existing.versionsNote ?? fresh.versionsNote,
      // Inspirations: merge names from parser, preserve any iconSrc we have.
      inspirations:
        existing.inspirations.length >= fresh.inspirations.length
          ? existing.inspirations
          : fresh.inspirations.map((ins, i) => ({
              name: ins.name,
              iconSrc: existing.inspirations[i]?.iconSrc,
            })),
    };
  });

  // Also append any parsed games that aren't in the existing project.
  const existingTitles = new Set(project.state.games.map((g) => normalize(g.title)));
  for (const fresh of parsed.games) {
    if (!existingTitles.has(normalize(fresh.title))) {
      mergedGames.push(fresh);
    }
  }

  const updated = updateProject(id, {
    state: { ...project.state, games: mergedGames },
  });
  if (!updated) return Response.json({ error: 'update failed' }, { status: 500 });

  return Response.json({
    project: updated,
    reparsed: parsed.games.length,
    mergedCount: mergedGames.length,
  });
}

function normalize(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, ' ');
}
