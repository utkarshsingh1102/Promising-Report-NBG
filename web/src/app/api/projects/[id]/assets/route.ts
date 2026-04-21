import { NextRequest } from 'next/server';
import { createAsset, listAssets, type AssetKind } from '@/lib/assets';
import { getProject } from '@/lib/projects';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_KINDS: AssetKind[] = ['icon', 'screenshot', 'inspiration', 'docx', 'other'];

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!getProject(id)) return Response.json({ error: 'project not found' }, { status: 404 });
  return Response.json({ assets: listAssets(id) });
}

export async function POST(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await ctx.params;
  if (!getProject(projectId)) return Response.json({ error: 'project not found' }, { status: 404 });

  const form = await request.formData();
  const file = form.get('file');
  const kindRaw = String(form.get('kind') ?? 'other');
  const gameId = form.get('gameId') ? String(form.get('gameId')) : null;
  const inspirationIdxRaw = form.get('inspirationIndex');
  const inspirationIndex = inspirationIdxRaw != null ? Number(inspirationIdxRaw) : null;

  if (!(file instanceof File)) {
    return Response.json({ error: 'file required' }, { status: 400 });
  }
  if (!ALLOWED_KINDS.includes(kindRaw as AssetKind)) {
    return Response.json({ error: `invalid kind: ${kindRaw}` }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const asset = await createAsset({
    projectId,
    kind: kindRaw as AssetKind,
    gameId,
    inspirationIndex: Number.isFinite(inspirationIndex) ? inspirationIndex : null,
    filename: file.name || 'upload',
    mimeType: file.type || 'application/octet-stream',
    bytes: buffer,
  });

  return Response.json({ asset, url: `/api/assets/${asset.id}` });
}
