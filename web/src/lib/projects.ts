import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, projectAssetDir } from './db';
import type { ReportState, TemplateKind } from './types';

export type ProjectRow = {
  id: string;
  name: string;
  created_at: number;
  updated_at: number;
};

export type ProjectSummary = ProjectRow & {
  game_count: number;
  asset_count: number;
};

export type ProjectFull = ProjectRow & {
  state: ReportState;
};

export function listProjects(): ProjectSummary[] {
  const rows = db()
    .prepare(
      `SELECT id, name, created_at, updated_at, state_json,
              (SELECT COUNT(*) FROM assets WHERE assets.project_id = projects.id) AS asset_count
       FROM projects
       ORDER BY updated_at DESC`,
    )
    .all() as (ProjectRow & { state_json: string; asset_count: number })[];
  return rows.map((r) => {
    let gameCount = 0;
    try {
      const state = JSON.parse(r.state_json) as ReportState;
      gameCount = state.games?.length ?? 0;
    } catch {
      /* tolerate bad JSON */
    }
    return {
      id: r.id,
      name: r.name,
      created_at: r.created_at,
      updated_at: r.updated_at,
      game_count: gameCount,
      asset_count: r.asset_count,
    };
  });
}

export function getProject(id: string): ProjectFull | null {
  const row = db()
    .prepare(`SELECT id, name, created_at, updated_at, state_json FROM projects WHERE id = ?`)
    .get(id) as (ProjectRow & { state_json: string }) | undefined;
  if (!row) return null;
  let state: ReportState;
  try {
    state = JSON.parse(row.state_json) as ReportState;
  } catch {
    state = emptyState();
  }
  return { id: row.id, name: row.name, created_at: row.created_at, updated_at: row.updated_at, state };
}

export function createProject(name: string, state?: ReportState): ProjectFull {
  const id = randomUUID();
  const now = Date.now();
  const initial = state ?? emptyState();
  db()
    .prepare(
      `INSERT INTO projects (id, name, state_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(id, name, JSON.stringify(initial), now, now);
  projectAssetDir(id);
  return { id, name, state: initial, created_at: now, updated_at: now };
}

export function updateProject(
  id: string,
  patch: { name?: string; state?: ReportState },
): ProjectFull | null {
  const existing = getProject(id);
  if (!existing) return null;
  const name = patch.name ?? existing.name;
  const state = patch.state ?? existing.state;
  const now = Date.now();
  db()
    .prepare(`UPDATE projects SET name = ?, state_json = ?, updated_at = ? WHERE id = ?`)
    .run(name, JSON.stringify(state), now, id);
  return { ...existing, name, state, updated_at: now };
}

export function deleteProject(id: string): boolean {
  // Remove files first, then row (FK cascade handles asset rows).
  const dir = path.join(process.cwd(), 'data', 'projects', id);
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    /* best-effort */
  }
  const info = db().prepare(`DELETE FROM projects WHERE id = ?`).run(id);
  return info.changes > 0;
}

export function emptyState(template: TemplateKind = 'promising'): ReportState {
  const copy = templateCopy(template);
  return {
    brand: { name: 'NEXTBIGGAMES', monogram: 'N', tagline: copy.tagline },
    report: { label: copy.label, title: copy.title },
    games: [],
    template,
  };
}

function templateCopy(t: TemplateKind): { tagline: string; label: string; title: string } {
  switch (t) {
    case 'failure':
      return { tagline: 'Failure Report', label: '', title: 'PROBABLE FAILURE Premium Reports' };
    case 'market':
      return { tagline: 'Market Report', label: 'Overall Market Report', title: 'Market Snapshot' };
    case 'promising':
    default:
      return { tagline: 'Promising Report', label: '', title: 'Promising Premium Report 2026' };
  }
}
