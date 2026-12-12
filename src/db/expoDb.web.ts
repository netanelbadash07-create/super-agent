// Web preview storage: SQLite compiled to plain JS (sql.js), saved in the browser's localStorage.
import type { Db, SqlValue } from './types';
import { migrate } from './schema';

let instance: Promise<Db> | null = null;
const KEY = 'superagent.db.v1';

function toB64(u8: Uint8Array) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); }
function fromB64(b64: string) { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }

export function getDb(): Promise<Db> {
  if (!instance) instance = open().catch((e) => { instance = null; throw e; });
  return instance;
}

async function open(): Promise<Db> {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const initSqlJs = require('sql.js/dist/sql-asm.js');
  const SQL = await initSqlJs();
  let saved: string | null = null;
  try { saved = localStorage.getItem(KEY); } catch { saved = null; }
  const raw = saved ? new SQL.Database(fromB64(saved)) : new SQL.Database();
  let timer: any = null;
  const persist = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { try { localStorage.setItem(KEY, toB64(raw.export())); } catch { /* storage full */ } }, 300);
  };
  const rows = (sql: string, params: SqlValue[]) => {
    const st = raw.prepare(sql); st.bind(params);
    const out: any[] = []; while (st.step()) out.push(st.getAsObject()); st.free(); return out;
  };
  const db: Db = {
    async exec(sql) { raw.exec(sql); persist(); },
    async run(sql, params: SqlValue[] = []) {
      raw.run(sql, params);
      const lastId = Number(raw.exec('SELECT last_insert_rowid() AS id')[0]?.values[0][0] ?? 0);
      const changes = raw.getRowsModified();
      persist();
      return { lastId, changes };
    },
    async all(sql, params: SqlValue[] = []) { return rows(sql, params); },
    async get(sql, params: SqlValue[] = []) { return rows(sql, params)[0] ?? null; },
  };
  await migrate(db);
  return db;
}
