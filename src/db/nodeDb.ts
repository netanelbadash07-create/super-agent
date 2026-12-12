// Test-only adapter over node:sqlite (Node 22+). Not bundled into the app.
import type { Db, SqlValue } from './types';

export function openNodeDb(): Db {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { DatabaseSync } = require('node:sqlite');
  const d = new DatabaseSync(':memory:');
  const norm = (row: any) => (row ? { ...row } : null);
  return {
    async exec(sql) { d.exec(sql); },
    async run(sql, params: SqlValue[] = []) {
      const r = d.prepare(sql).run(...params);
      return { lastId: Number(r.lastInsertRowid), changes: Number(r.changes) };
    },
    async all(sql, params: SqlValue[] = []) { return d.prepare(sql).all(...params).map(norm); },
    async get(sql, params: SqlValue[] = []) { return norm(d.prepare(sql).get(...params)); },
  };
}
