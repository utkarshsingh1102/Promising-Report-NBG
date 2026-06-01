import { NextRequest } from 'next/server';
import {
  ensureLibrarySeeded,
  findInspirationIconByName,
  inspirationIconUrl,
  listInspirationIcons,
  upsertRemoteInspirationIcon,
  upsertUploadedInspirationIcon,
  type InspirationIconRow,
} from '@/lib/inspiration-library';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function shape(row: InspirationIconRow) {
  return {
    id: row.id,
    name: row.name,
    nameNorm: row.name_norm,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    source: row.storage_path ? 'upload' : 'remote',
    url: inspirationIconUrl(row),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function GET(request: NextRequest) {
  ensureLibrarySeeded();
  const name = request.nextUrl.searchParams.get('name');
  if (name) {
    const row = findInspirationIconByName(name);
    return Response.json({ icon: row ? shape(row) : null });
  }
  return Response.json({ icons: listInspirationIcons().map(shape) });
}

/**
 * Body forms:
 *   multipart/form-data with `name` + `file`           → uploaded copy
 *   application/json `{ name, url }`                   → remote reference
 */
export async function POST(request: NextRequest) {
  const ct = request.headers.get('content-type') ?? '';
  try {
    if (ct.includes('multipart/form-data')) {
      const form = await request.formData();
      const name = String(form.get('name') ?? '').trim();
      const file = form.get('file');
      if (!name) return Response.json({ error: 'name is required' }, { status: 400 });
      if (!(file instanceof File)) {
        return Response.json({ error: 'file is required' }, { status: 400 });
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      const row = upsertUploadedInspirationIcon(
        name,
        buffer,
        file.type || 'application/octet-stream',
      );
      return Response.json({ icon: shape(row) });
    }

    const body = (await request.json().catch(() => ({}))) as { name?: string; url?: string };
    const name = (body.name ?? '').trim();
    const url = (body.url ?? '').trim();
    if (!name || !url) {
      return Response.json({ error: 'name and url are required' }, { status: 400 });
    }
    const row = upsertRemoteInspirationIcon(name, url);
    if (!row) return Response.json({ error: 'invalid input' }, { status: 400 });
    return Response.json({ icon: shape(row) });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'failed to save icon' },
      { status: 500 },
    );
  }
}
