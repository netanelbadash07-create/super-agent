import type { Db } from '../db/types';
import { SYNCED_TABLES } from '../db/schema';

// Full backup of her data as one JSON file. Keys and passwords are not in the database, so they are never in a backup.
const EXTRA_TABLES = ['document_versions', 'builder_files', 'connections'] as const;
const SKIP_SETTINGS = /^cloud_(push_seq|pull_at|full_pushed|imported_jobs|last_error)$/;

export interface Backup { app: 'SUPER AGENT'; version: 1; created_at: string; tables: Record<string, Record<string, unknown>[]>; settings: Record<string, string> }

export async function buildBackup(db: Db): Promise<Backup> {
  const tables: Backup['tables'] = {};
  for (const t of [...SYNCED_TABLES, ...EXTRA_TABLES]) tables[t] = await db.all(`SELECT * FROM ${t}`);
  const settings: Record<string, string> = {};
  for (const r of await db.all<{ key: string; value: string }>('SELECT key, value FROM settings')) if (!SKIP_SETTINGS.test(r.key)) settings[r.key] = r.value;
  return { app: 'SUPER AGENT', version: 1, created_at: new Date().toISOString(), tables, settings };
}

/** Restore a backup into this phone. Rows with the same id are replaced; nothing else is deleted. */
export async function restoreBackup(db: Db, raw: string): Promise<{ rows: number; tables: number }> {
  let b: Backup;
  try { b = JSON.parse(raw); } catch { throw new Error('הקובץ אינו גיבוי תקין (לא JSON).'); }
  if (b?.app !== 'SUPER AGENT' || b.version !== 1 || typeof b.tables !== 'object') throw new Error('הקובץ אינו גיבוי של SUPER AGENT.');
  const allowed = new Set<string>([...SYNCED_TABLES, ...EXTRA_TABLES]);
  let rows = 0; let tables = 0;
  for (const [t, list] of Object.entries(b.tables)) {
    if (!allowed.has(t) || !Array.isArray(list)) continue;
    const cols = (await db.all<{ name: string }>(`PRAGMA table_info(${t})`)).map((c) => c.name);
    tables++;
    for (const r of list) {
      const keys = Object.keys(r).filter((k) => cols.includes(k));
      if (!keys.length) continue;
      await db.run(`INSERT OR REPLACE INTO ${t} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`, keys.map((k) => { const v = (r as any)[k]; return v === undefined ? null : typeof v === 'object' && v !== null ? JSON.stringify(v) : v; }));
      rows++;
    }
  }
  for (const [k, v] of Object.entries(b.settings ?? {})) if (!SKIP_SETTINGS.test(k) && typeof v === 'string') await db.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [k, v]);
  return { rows, tables };
}
