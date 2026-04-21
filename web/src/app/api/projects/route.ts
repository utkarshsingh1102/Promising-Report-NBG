import { NextRequest } from 'next/server';
import { createProject, listProjects, emptyState } from '@/lib/projects';
import { createAsset } from '@/lib/assets';
import { parseDocx } from '@/lib/parse-docx';
import type { ReportState } from '@/lib/types';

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

  let state: ReportState = emptyState();
  let name = 'Untitled Report';
  let docxBytes: Buffer | null = null;
  let docxFilename: string | null = null;
  let docxMime: string | null = null;

  if (contentType.includes('multipart/form-data')) {
    const form = await request.formData();
    name = String(form.get('name') ?? '').trim() || 'Untitled Report';
    const docx = form.get('docx');
    if (docx instanceof File && docx.size > 0) {
      docxBytes = Buffer.from(await docx.arrayBuffer());
      docxFilename = docx.name || 'source.docx';
      docxMime = docx.type || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      try {
        const parsed = await parseDocx(docxBytes);
        state = { ...state, games: parsed.games };
      } catch (err) {
        return Response.json(
          { error: `Failed to parse docx: ${err instanceof Error ? err.message : String(err)}` },
          { status: 400 },
        );
      }
    }
  } else {
    let body: { name?: string; seedSample?: boolean } = {};
    try {
      body = await request.json();
    } catch {
      /* optional */
    }
    name = (body.name ?? '').trim() || 'Untitled Report';
    if (body.seedSample) {
      const { initialReport } = await import('@/lib/initial-data');
      state = initialReport();
    }
  }

  const project = createProject(name, state);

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
