import * as SQLite from 'expo-sqlite';
import type { Db, SqlValue } from './types';
import { migrate } from './schema';

let instance: Promise<Db> | null = null;

export function getDb(): Promise<Db> {
  if (!instance) instance = open().catch((e) => { instance = null; throw e; });
  return instance;
}

async function open(): Promise<Db> {
  const raw = await SQLite.openDatabaseAsync('superagent.db');
  await raw.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const db: Db = {
    exec: (sql) => raw.execAsync(sql),
    async run(sql, params: SqlValue[] = []) {
      const r = await raw.runAsync(sql, params);
      return { lastId: r.lastInsertRowId, changes: r.changes };
    },
    all: (sql, params: SqlValue[] = []) => raw.getAllAsync(sql, params) as any,
    get: async (sql, params: SqlValue[] = []) => ((await raw.getFirstAsync(sql, params)) as any) ?? null,
  };
  await migrate(db);
  return db;
}
