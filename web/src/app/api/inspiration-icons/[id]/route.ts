import { NextRequest } from 'next/server';
import fs from 'node:fs';
import { deleteInspirationIcon, getInspirationIcon } from '@/lib/inspiration-library';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const row = getInspirationIcon(id);
  if (!row) return new Response('not found', { status: 404 });

  // Remote-ref entries don't have local bytes; bounce the caller to the
  // remote URL (the renderer pipes that through proxy-image).
  if (!row.storage_path) {
    if (row.remote_url) {
      return Response.redirect(row.remote_url, 302);
    }
    return new Response('no payload', { status: 410 });
  }

  try {
    const bytes = await fs.promises.readFile(row.storage_path);
    return new Response(bytes, {
      status: 200,
      headers: {
        'Content-Type': row.mime_type ?? 'application/octet-stream',
        'Content-Length': String(row.size_bytes ?? bytes.length),
        'Cache-Control': 'private, max-age=300',
      },
    });
  } catch {
    return new Response('file missing', { status: 410 });
  }
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const ok = deleteInspirationIcon(id);
  if (!ok) return Response.json({ error: 'not found' }, { status: 404 });
  return Response.json({ ok: true });
}
