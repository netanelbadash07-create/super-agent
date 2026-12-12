import type { Db } from '../db/types';
import { SYNCED_TABLES } from '../db/schema';
import * as repo from '../db/repo';
import type { CloudClient } from './client';

export interface SyncResult { pushed: number; pulled: number; at: string }
type Row = { kind: string; local_id: number; data: Record<string, unknown>; deleted: boolean; updated_at: string };

const BATCH = 200;

function stamp(r: Record<string, any>): string {
  return String(r.updated_at ?? r.created_at ?? new Date().toISOString());
}

/** Collect local changes since the last push. The first time, everything is sent. */
export async function collectChanges(db: Db): Promise<{ rows: Row[]; lastSeq: number }> {
  const full = (await repo.getSetting(db, 'cloud_full_pushed', '0')) !== '1';
  const lastSeq = Number(await repo.getSetting(db, 'cloud_push_seq', '0')) || 0;
  const maxRow = await db.get<{ m: number | null }>('SELECT MAX(seq) AS m FROM sync_changes');
  const maxSeq = maxRow?.m ?? 0;
  const rows: Row[] = [];
  if (full) {
    for (const t of SYNCED_TABLES) {
      for (const r of await db.all<any>(`SELECT * FROM ${t}`)) rows.push({ kind: t, local_id: r.id, data: r, deleted: false, updated_at: stamp(r) });
    }
    return { rows, lastSeq: maxSeq };
  }
  const changes = await db.all<{ kind: string; local_id: number; deleted: number; changed_at: string }>(
    'SELECT kind, local_id, MAX(deleted) AS deleted, MAX(changed_at) AS changed_at FROM sync_changes WHERE seq > ? AND seq <= ? GROUP BY kind, local_id', [lastSeq, maxSeq]);
  for (const c of changes) {
    if (!(SYNCED_TABLES as readonly string[]).includes(c.kind)) continue;
    const r = await db.get<any>(`SELECT * FROM ${c.kind} WHERE id = ?`, [c.local_id]);
    if (r) rows.push({ kind: c.kind, local_id: c.local_id, data: r, deleted: false, updated_at: c.changed_at });
    else rows.push({ kind: c.kind, local_id: c.local_id, data: {}, deleted: true, updated_at: c.changed_at });
  }
  return { rows, lastSeq: maxSeq };
}

export async function push(db: Db, cloud: CloudClient): Promise<number> {
  const { rows, lastSeq } = await collectChanges(db);
  for (let i = 0; i < rows.length; i += BATCH) await cloud.rpc('sa_push', { p_rows: rows.slice(i, i + BATCH) });
  await repo.setSetting(db, 'cloud_full_pushed', '1');
  await repo.setSetting(db, 'cloud_push_seq', String(lastSeq));
  await db.run('DELETE FROM sync_changes WHERE seq <= ?', [lastSeq]);
  return rows.length;
}

/** Apply rows from the cloud into local tables without echoing them back. */
export async function applyRemote(db: Db, rows: Row[]): Promise<number> {
  let n = 0;
  await db.run('UPDATE sync_flag SET applying = 1');
  try {
    for (const r of rows) {
      if (!(SYNCED_TABLES as readonly string[]).includes(r.kind)) continue;
      if (r.deleted) { n += (await db.run(`DELETE FROM ${r.kind} WHERE id = ?`, [r.local_id])).changes; continue; }
      const cols = await tableColumns(db, r.kind);
      const local = await db.get<any>(`SELECT * FROM ${r.kind} WHERE id = ?`, [r.local_id]);
      if (local && stamp(local) > r.updated_at) continue; // local copy is newer: keep it
      const data: Record<string, any> = { ...r.data, id: r.local_id };
      const keys = Object.keys(data).filter((k) => cols.includes(k));
      const vals = keys.map((k) => { const v = data[k]; return v === null || v === undefined ? null : typeof v === 'object' ? JSON.stringify(v) : typeof v === 'boolean' ? (v ? 1 : 0) : v; });
      await db.run(`INSERT OR REPLACE INTO ${r.kind} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`, vals);
      n++;
    }
  } finally { await db.run('UPDATE sync_flag SET applying = 0'); }
  return n;
}

const colCache: Record<string, string[]> = {};
async function tableColumns(db: Db, t: string): Promise<string[]> {
  if (!colCache[t]) colCache[t] = (await db.all<{ name: string }>(`PRAGMA table_info(${t})`)).map((c) => c.name);
  return colCache[t];
}

export async function pull(db: Db, cloud: CloudClient): Promise<number> {
  let since: string | null = (await repo.getSetting(db, 'cloud_pull_at', '')) || null;
  let total = 0;
  for (let guard = 0; guard < 50; guard++) {
    const r = await cloud.rpc<{ rows: Row[]; until: string | null }>('sa_pull', { p_since: since, p_limit: 500 });
    if (!r.rows.length) break;
    total += await applyRemote(db, r.rows);
    since = r.until;
    await repo.setSetting(db, 'cloud_pull_at', since ?? '');
    if (r.rows.length < 500) break;
  }
  return total;
}

export async function syncNow(db: Db, cloud: CloudClient): Promise<SyncResult> {
  const pushed = await push(db, cloud);
  const pulled = await pull(db, cloud);
  const at = new Date().toISOString();
  await repo.setSetting(db, 'cloud_last_sync', at);
  await repo.logActivity(db, 'cloud', `סנכרון לענן: נשלחו ${pushed}, התקבלו ${pulled}`);
  return { pushed, pulled, at };
}

/** Restore everything from the cloud into this phone (new install or after reset). */
export async function restoreAll(db: Db, cloud: CloudClient): Promise<number> {
  await repo.setSetting(db, 'cloud_pull_at', '');
  const n = await pull(db, cloud);
  await repo.setSetting(db, 'cloud_full_pushed', '1');
  return n;
}
