import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, inspirationLibraryDir } from './db';
import { getAsset } from './assets';
import type { ProjectFull } from './projects';

export type InspirationIconRow = {
  id: string;
  name: string;
  name_norm: string;
  mime_type: string | null;
  size_bytes: number | null;
  storage_path: string | null;
  remote_url: string | null;
  /** Where the icon came from — "upload" (manual), "itunes", "play-store",
   *  "dalle", "concept", or null for legacy rows. */
  source: string | null;
  created_at: number;
  updated_at: number;
};

export function normalizeInspirationName(name: string): string {
  return name.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function listInspirationIcons(): InspirationIconRow[] {
  return db()
    .prepare(`SELECT * FROM inspiration_icons ORDER BY name COLLATE NOCASE ASC`)
    .all() as InspirationIconRow[];
}

export function findInspirationIconByName(name: string): InspirationIconRow | null {
  const norm = normalizeInspirationName(name);
  if (!norm) return null;
  const row = db()
    .prepare(`SELECT * FROM inspiration_icons WHERE name_norm = ?`)
    .get(norm) as InspirationIconRow | undefined;
  return row ?? null;
}

export function getInspirationIcon(id: string): InspirationIconRow | null {
  const row = db()
    .prepare(`SELECT * FROM inspiration_icons WHERE id = ?`)
    .get(id) as InspirationIconRow | undefined;
  return row ?? null;
}

/**
 * Returns a URL the client can load to display the icon. For locally-stored
 * uploads we route through the dedicated endpoint; remote refs return the URL
 * itself (the `proxy-image` route in the renderer handles CORS/referrer).
 */
export function inspirationIconUrl(row: InspirationIconRow): string {
  if (row.storage_path) return `/api/inspiration-icons/${row.id}`;
  return row.remote_url ?? '';
}

export function upsertUploadedInspirationIcon(
  name: string,
  bytes: Buffer,
  mimeType: string,
  source: string = 'upload',
): InspirationIconRow {
  const norm = normalizeInspirationName(name);
  if (!norm) throw new Error('inspiration name is required');

  const existing = findInspirationIconByName(name);
  const dir = inspirationLibraryDir();
  const ext = extFromMime(mimeType) ?? '.bin';
  const id = existing?.id ?? randomUUID();
  const storagePath = path.join(dir, `${id}${ext}`);

  // Drop the previous bytes — both the binary and any storage_path on disk
  // that may have used a different extension/mime.
  if (existing?.storage_path && existing.storage_path !== storagePath) {
    try {
      fs.unlinkSync(existing.storage_path);
    } catch {
      /* file already gone */
    }
  }

  fs.writeFileSync(storagePath, bytes);
  const now = Date.now();

  if (existing) {
    db()
      .prepare(
        `UPDATE inspiration_icons
            SET name = ?, mime_type = ?, size_bytes = ?, storage_path = ?, remote_url = NULL, source = ?, updated_at = ?
          WHERE id = ?`,
      )
      .run(name, mimeType, bytes.length, storagePath, source, now, existing.id);
    return {
      ...existing,
      name,
      mime_type: mimeType,
      size_bytes: bytes.length,
      storage_path: storagePath,
      remote_url: null,
      source,
      updated_at: now,
    };
  }

  db()
    .prepare(
      `INSERT INTO inspiration_icons (id, name, name_norm, mime_type, size_bytes, storage_path, remote_url, source, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
    )
    .run(id, name, norm, mimeType, bytes.length, storagePath, source, now, now);

  return {
    id,
    name,
    name_norm: norm,
    mime_type: mimeType,
    size_bytes: bytes.length,
    storage_path: storagePath,
    remote_url: null,
    source,
    created_at: now,
    updated_at: now,
  };
}

export function upsertRemoteInspirationIcon(
  name: string,
  url: string,
): InspirationIconRow | null {
  const norm = normalizeInspirationName(name);
  if (!norm || !url) return null;

  const existing = findInspirationIconByName(name);
  // Don't downgrade an upload to a remote ref.
  if (existing?.storage_path) return existing;
  const now = Date.now();

  if (existing) {
    db()
      .prepare(
        `UPDATE inspiration_icons SET name = ?, remote_url = ?, source = ?, updated_at = ? WHERE id = ?`,
      )
      .run(name, url, 'remote', now, existing.id);
    return { ...existing, name, remote_url: url, source: 'remote', updated_at: now };
  }

  const id = randomUUID();
  db()
    .prepare(
      `INSERT INTO inspiration_icons (id, name, name_norm, mime_type, size_bytes, storage_path, remote_url, source, created_at, updated_at)
       VALUES (?, ?, ?, NULL, NULL, NULL, ?, ?, ?, ?)`,
    )
    .run(id, name, norm, url, 'remote', now, now);

  return {
    id,
    name,
    name_norm: norm,
    mime_type: null,
    size_bytes: null,
    storage_path: null,
    remote_url: url,
    source: 'remote',
    created_at: now,
    updated_at: now,
  };
}

export function deleteInspirationIcon(id: string): boolean {
  const row = getInspirationIcon(id);
  if (!row) return false;
  if (row.storage_path) {
    try {
      fs.unlinkSync(row.storage_path);
    } catch {
      /* ignore */
    }
  }
  const info = db().prepare(`DELETE FROM inspiration_icons WHERE id = ?`).run(id);
  return info.changes > 0;
}

/* ---------- one-shot backfill from existing project state ---------- */

const SEED_FLAG_KEY = 'inspiration_library_seeded_v1';

function isSeeded(): boolean {
  const row = db()
    .prepare(`SELECT value FROM app_meta WHERE key = ?`)
    .get(SEED_FLAG_KEY) as { value: string } | undefined;
  return row?.value === '1';
}

function markSeeded(): void {
  db()
    .prepare(`INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, '1')`)
    .run(SEED_FLAG_KEY);
}

/**
 * Walks every project's saved state and ingests each inspiration icon into
 * the library, keyed by inspiration name. Idempotent and safe to call more
 * than once — existing rows are kept (uploads beat remote refs).
 *
 * Returns the number of rows inserted/updated.
 */
export function backfillInspirationLibraryFromProjects(): {
  scanned: number;
  added: number;
  updated: number;
} {
  type ProjectStateRow = { id: string; state_json: string };
  const projects = db()
    .prepare(`SELECT id, state_json FROM projects`)
    .all() as ProjectStateRow[];

  let scanned = 0;
  let added = 0;
  let updated = 0;

  for (const proj of projects) {
    let state: ProjectFull['state'];
    try {
      state = JSON.parse(proj.state_json);
    } catch {
      continue;
    }
    for (const game of state.games ?? []) {
      for (const ins of game.inspirations ?? []) {
        if (!ins.name || !ins.iconSrc) continue;
        scanned++;
        const before = findInspirationIconByName(ins.name);
        const ok = ingestIconRef(ins.name, ins.iconSrc);
        if (!ok) continue;
        if (before) updated++;
        else added++;
      }
    }
  }

  markSeeded();
  return { scanned, added, updated };
}

/**
 * Walks a list of games and fills any missing inspiration `iconSrc` from
 * the library by name. Returns a *new* array — does not mutate. Inspirations
 * with no library entry are left blank so the slide UI shows an empty
 * placeholder rather than a wrong icon.
 */
export function enrichGamesFromLibrary<
  G extends { inspirations?: Array<{ name?: string; iconSrc?: string }> },
>(games: G[]): G[] {
  ensureLibrarySeeded();
  return games.map((g) => {
    if (!g.inspirations?.length) return g;
    let mutated = false;
    const next = g.inspirations.map((ins) => {
      if (ins.iconSrc || !ins.name) return ins;
      const row = findInspirationIconByName(ins.name);
      if (!row) return ins;
      const url = inspirationIconUrl(row);
      if (!url) return ins;
      mutated = true;
      return { ...ins, iconSrc: url };
    });
    return mutated ? { ...g, inspirations: next } : g;
  });
}

/**
 * Lazy-seed: triggered the first time the library is read in this app
 * lifetime. No-op once the flag is set.
 */
export function ensureLibrarySeeded(): void {
  if (isSeeded()) return;
  try {
    backfillInspirationLibraryFromProjects();
  } catch {
    // Best-effort. A failure here shouldn't block reads of the library.
  }
}

/**
 * Routes a single iconSrc value (data URL, local /api/assets/{id} ref, or
 * remote URL) into the library under the given name.
 */
function ingestIconRef(name: string, iconSrc: string): boolean {
  // data:image/png;base64,...
  const dataMatch = /^data:([^;]+);base64,(.+)$/i.exec(iconSrc);
  if (dataMatch) {
    try {
      const buf = Buffer.from(dataMatch[2], 'base64');
      upsertUploadedInspirationIcon(name, buf, dataMatch[1]);
      return true;
    } catch {
      return false;
    }
  }

  // /api/assets/<id> — copy the bytes off disk via the assets table.
  const assetMatch = /^\/api\/assets\/([^/?#]+)/.exec(iconSrc);
  if (assetMatch) {
    const asset = getAsset(assetMatch[1]);
    if (!asset) return false;
    try {
      const bytes = fs.readFileSync(asset.storage_path);
      upsertUploadedInspirationIcon(name, bytes, asset.mime_type);
      return true;
    } catch {
      return false;
    }
  }

  // Remote URL fallback.
  if (/^https?:\/\//i.test(iconSrc)) {
    return !!upsertRemoteInspirationIcon(name, iconSrc);
  }

  return false;
}

function extFromMime(mime: string): string | null {
  const map: Record<string, string> = {
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/webp': '.webp',
    'image/gif': '.gif',
    'image/svg+xml': '.svg',
  };
  return map[mime] ?? null;
}
