import { NextRequest } from 'next/server';
import {
  findInspirationIconByName,
  inspirationIconUrl,
} from '@/lib/inspiration-library';
import { resolveIcon } from '@/lib/icon-resolver';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type ResolveBody =
  | { name: string; force?: boolean; skipDalle?: boolean; skipPlaceholder?: boolean }
  | { names: string[]; force?: boolean; skipDalle?: boolean; skipPlaceholder?: boolean };

/**
 * Resolves an inspiration name to a stored icon, persisting to the
 * cross-project library on success.
 *
 * Two body shapes:
 *   { name }                       → single name
 *   { names: [string, …] }         → batch (sequential to respect rate limits)
 *
 * Optional flags: `skipDalle`, `skipPlaceholder`, `force` (re-fetch even if
 * the library already has an entry).
 */
export async function POST(request: NextRequest) {
  let body: ResolveBody;
  try {
    body = (await request.json()) as ResolveBody;
  } catch {
    return Response.json({ error: 'invalid JSON body' }, { status: 400 });
  }

  const skipDalle = (body as { skipDalle?: boolean }).skipDalle ?? false;
  const skipPlaceholder = (body as { skipPlaceholder?: boolean }).skipPlaceholder ?? false;
  const force = (body as { force?: boolean }).force ?? false;

  if ('names' in body && Array.isArray(body.names)) {
    const out: Array<{
      name: string;
      url: string | null;
      source: string | null;
      ok: boolean;
    }> = [];
    for (const raw of body.names) {
      const name = (raw ?? '').trim();
      if (!name) {
        out.push({ name: raw, url: null, source: null, ok: false });
        continue;
      }
      const result = await safeResolve(name, { skipDalle, skipPlaceholder, force });
      out.push(result);
    }
    return Response.json({ results: out });
  }

  if ('name' in body && typeof body.name === 'string') {
    const result = await safeResolve(body.name.trim(), {
      skipDalle,
      skipPlaceholder,
      force,
    });
    return Response.json(result);
  }

  return Response.json({ error: 'name or names is required' }, { status: 400 });
}

async function safeResolve(
  name: string,
  opts: { skipDalle: boolean; skipPlaceholder: boolean; force: boolean },
): Promise<{ name: string; url: string | null; source: string | null; ok: boolean }> {
  if (!name) {
    return { name, url: null, source: null, ok: false };
  }
  try {
    const result = await resolveIcon(name, opts);
    if (!result) return { name, url: null, source: null, ok: false };
    // Library always holds the canonical URL after a successful resolve.
    const row = findInspirationIconByName(name);
    const url = row ? inspirationIconUrl(row) : null;
    return { name, url, source: result.source, ok: !!url };
  } catch {
    return { name, url: null, source: null, ok: false };
  }
}
