import { NextRequest } from 'next/server';
import fs from 'node:fs';
import { deleteAsset, getAsset } from '@/lib/assets';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const asset = getAsset(id);
  if (!asset) return new Response('not found', { status: 404 });
  try {
    const bytes = await fs.promises.readFile(asset.storage_path);
    return new Response(bytes, {
      status: 200,
      headers: {
        'Content-Type': asset.mime_type,
        'Content-Length': String(asset.size_bytes),
        'Cache-Control': 'private, max-age=300',
      },
    });
  } catch {
    return new Response('file missing', { status: 410 });
  }
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const ok = deleteAsset(id);
  if (!ok) return Response.json({ error: 'not found' }, { status: 404 });
  return Response.json({ ok: true });
}
