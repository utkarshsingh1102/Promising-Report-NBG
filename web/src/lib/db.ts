import Database from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';

const DATA_DIR = path.join(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'app.db');

fs.mkdirSync(DATA_DIR, { recursive: true });

let _db: Database.Database | null = null;

export function db(): Database.Database {
  if (_db) return _db;
  _db = new Database(DB_PATH);
  _db.pragma('journal_mode = WAL');
  _db.pragma('foreign_keys = ON');
  migrate(_db);
  return _db;
}

function migrate(conn: Database.Database) {
  conn.exec(`
    CREATE TABLE IF NOT EXISTS projects (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      state_json  TEXT NOT NULL,
      created_at  INTEGER NOT NULL,
      updated_at  INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS assets (
      id                TEXT PRIMARY KEY,
      project_id        TEXT NOT NULL,
      kind              TEXT NOT NULL,
      game_id           TEXT,
      inspiration_index INTEGER,
      filename          TEXT NOT NULL,
      mime_type         TEXT NOT NULL,
      size_bytes        INTEGER NOT NULL,
      storage_path      TEXT NOT NULL,
      created_at        INTEGER NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_assets_project ON assets(project_id);
    CREATE INDEX IF NOT EXISTS idx_assets_game    ON assets(project_id, game_id);

    -- Project-agnostic library of inspiration icons, keyed by normalized name.
    -- Lets a fresh project auto-pick up icons that an earlier project already
    -- supplied (uploaded or scraped) for the same inspiration name.
    CREATE TABLE IF NOT EXISTS inspiration_icons (
      id            TEXT PRIMARY KEY,
      name          TEXT NOT NULL,
      name_norm     TEXT NOT NULL UNIQUE,
      mime_type     TEXT,
      size_bytes    INTEGER,
      storage_path  TEXT,
      remote_url    TEXT,
      source        TEXT,
      created_at    INTEGER NOT NULL,
      updated_at    INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_inspiration_icons_norm ON inspiration_icons(name_norm);

    -- Tiny key/value bag for one-shot flags (e.g. "library backfill done").
    CREATE TABLE IF NOT EXISTS app_meta (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // Forward-compat: add `source` to inspiration_icons on databases that
  // were created before the column existed. SQLite has no
  // "ADD COLUMN IF NOT EXISTS", so we sniff the schema first.
  const cols = conn
    .prepare(`PRAGMA table_info(inspiration_icons)`)
    .all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === 'source')) {
    conn.exec(`ALTER TABLE inspiration_icons ADD COLUMN source TEXT`);
  }
}

/** Absolute path where a project's assets live on disk. */
export function projectAssetDir(projectId: string): string {
  const dir = path.join(DATA_DIR, 'projects', projectId);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Absolute path where the cross-project inspiration icons live on disk. */
export function inspirationLibraryDir(): string {
  const dir = path.join(DATA_DIR, 'inspiration-icons');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
