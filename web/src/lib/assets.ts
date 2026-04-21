import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, projectAssetDir } from './db';

export type AssetKind = 'icon' | 'screenshot' | 'inspiration' | 'docx' | 'other';

export type AssetRow = {
  id: string;
  project_id: string;
  kind: AssetKind;
  game_id: string | null;
  inspiration_index: number | null;
  filename: string;
  mime_type: string;
  size_bytes: number;
  storage_path: string;
  created_at: number;
};

export function listAssets(projectId: string): AssetRow[] {
  return db()
    .prepare(`SELECT * FROM assets WHERE project_id = ? ORDER BY created_at DESC`)
    .all(projectId) as AssetRow[];
}

export function getAsset(id: string): AssetRow | null {
  const row = db().prepare(`SELECT * FROM assets WHERE id = ?`).get(id) as AssetRow | undefined;
  return row ?? null;
}

export async function createAsset(params: {
  projectId: string;
  kind: AssetKind;
  gameId?: string | null;
  inspirationIndex?: number | null;
  filename: string;
  mimeType: string;
  bytes: Buffer;
  /** If true, replaces any existing asset matching the same (gameId, kind, inspirationIndex). */
  replaceMatching?: boolean;
}): Promise<AssetRow> {
  const {
    projectId,
    kind,
    gameId = null,
    inspirationIndex = null,
    filename,
    mimeType,
    bytes,
    replaceMatching = true,
  } = params;

  if (replaceMatching) {
    const existing = db()
      .prepare(
        `SELECT * FROM assets
         WHERE project_id = ?
           AND kind = ?
           AND (game_id IS ? OR game_id = ?)
           AND (inspiration_index IS ? OR inspiration_index = ?)`,
      )
      .all(
        projectId,
        kind,
        gameId,
        gameId,
        inspirationIndex,
        inspirationIndex,
      ) as AssetRow[];
    for (const row of existing) {
      try {
        fs.unlinkSync(row.storage_path);
      } catch {
        /* file may already be gone */
      }
      db().prepare(`DELETE FROM assets WHERE id = ?`).run(row.id);
    }
  }

  const id = randomUUID();
  const ext = extFromMime(mimeType) || path.extname(filename) || '.bin';
  const dir = projectAssetDir(projectId);
  const storagePath = path.join(dir, `${id}${ext}`);
  await fs.promises.writeFile(storagePath, bytes);

  const now = Date.now();
  db()
    .prepare(
      `INSERT INTO assets (id, project_id, kind, game_id, inspiration_index, filename, mime_type, size_bytes, storage_path, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, projectId, kind, gameId, inspirationIndex, filename, mimeType, bytes.length, storagePath, now);

  return {
    id,
    project_id: projectId,
    kind,
    game_id: gameId,
    inspiration_index: inspirationIndex,
    filename,
    mime_type: mimeType,
    size_bytes: bytes.length,
    storage_path: storagePath,
    created_at: now,
  };
}

export function deleteAsset(id: string): boolean {
  const row = getAsset(id);
  if (!row) return false;
  try {
    fs.unlinkSync(row.storage_path);
  } catch {
    /* ignore */
  }
  const info = db().prepare(`DELETE FROM assets WHERE id = ?`).run(id);
  return info.changes > 0;
}

export function assetUrl(assetId: string): string {
  return `/api/assets/${assetId}`;
}

function extFromMime(mime: string): string | null {
  const map: Record<string, string> = {
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/webp': '.webp',
    'image/gif': '.gif',
    'image/svg+xml': '.svg',
    'application/pdf': '.pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  };
  return map[mime] ?? null;
}
