import type { Db } from './types';

// Each entry runs once, in order. Never edit an entry that has shipped: add a new one.
export const MIGRATIONS: string[] = [
  `
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, goal TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER, title TEXT NOT NULL, details TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'todo', priority INTEGER NOT NULL DEFAULT 2, depends_on TEXT NOT NULL DEFAULT '',
    due TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT, conversation_id INTEGER NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL,
    run_id INTEGER, created_at TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, id);
  CREATE TABLE IF NOT EXISTS memories (
    id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL DEFAULT 'fact', content TEXT NOT NULL, created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS approvals (
    id INTEGER PRIMARY KEY AUTOINCREMENT, run_id INTEGER, tool TEXT NOT NULL, args TEXT NOT NULL, summary TEXT NOT NULL,
    risk TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', result TEXT, created_at TEXT NOT NULL, decided_at TEXT);
  CREATE TABLE IF NOT EXISTS agent_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, conversation_id INTEGER, goal TEXT NOT NULL, status TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT '[]', plan TEXT NOT NULL DEFAULT '[]', error TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS agent_steps (
    id INTEGER PRIMARY KEY AUTOINCREMENT, run_id INTEGER NOT NULL, kind TEXT NOT NULL, tool TEXT, input TEXT NOT NULL DEFAULT '',
    output TEXT NOT NULL DEFAULT '', ok INTEGER NOT NULL DEFAULT 1, verified INTEGER NOT NULL DEFAULT 0,
    detail TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS idx_steps_run ON agent_steps(run_id, id);
  CREATE TABLE IF NOT EXISTS jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, payload TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued',
    attempts INTEGER NOT NULL DEFAULT 0, checkpoint TEXT NOT NULL DEFAULT '{}', log TEXT NOT NULL DEFAULT '',
    error TEXT, ref_id INTEGER, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS builder_projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, description TEXT NOT NULL, spec TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'new', current_version INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS builder_files (
    id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER NOT NULL, version INTEGER NOT NULL, path TEXT NOT NULL,
    content TEXT NOT NULL, UNIQUE(project_id, version, path));
  CREATE TABLE IF NOT EXISTS documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, format TEXT NOT NULL, content TEXT NOT NULL, created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS activity (
    id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS ai_calls (
    id INTEGER PRIMARY KEY AUTOINCREMENT, model TEXT NOT NULL, ok INTEGER NOT NULL, latency_ms INTEGER NOT NULL,
    error_kind TEXT, created_at TEXT NOT NULL);
  `,
  `
  CREATE TABLE IF NOT EXISTS clients (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL CHECK (kind IN ('income','expense')), amount REAL NOT NULL,
    category TEXT NOT NULL DEFAULT 'כללי', client_id INTEGER, note TEXT NOT NULL DEFAULT '', date TEXT NOT NULL, created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS automations (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, kind TEXT NOT NULL, time TEXT NOT NULL DEFAULT '08:00',
    prompt TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, last_run TEXT, notification_id TEXT, created_at TEXT NOT NULL);
  `,
  `
  ALTER TABLE approvals ADD COLUMN level INTEGER NOT NULL DEFAULT 2;
  ALTER TABLE approvals ADD COLUMN impact TEXT NOT NULL DEFAULT '';
  ALTER TABLE approvals ADD COLUMN decided_by TEXT;
  ALTER TABLE tasks ADD COLUMN assignee TEXT NOT NULL DEFAULT '';
  ALTER TABLE tasks ADD COLUMN success_criteria TEXT NOT NULL DEFAULT '';
  ALTER TABLE conversations ADD COLUMN project_id INTEGER;
  ALTER TABLE conversations ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE documents ADD COLUMN project_id INTEGER;
  ALTER TABLE documents ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
  CREATE TABLE IF NOT EXISTS document_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, document_id INTEGER NOT NULL, version INTEGER NOT NULL, content TEXT NOT NULL, created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS connections (
    service TEXT PRIMARY KEY, status TEXT NOT NULL, account TEXT NOT NULL DEFAULT '', last_check TEXT, last_error TEXT);
  `,
];

export async function migrate(db: Db): Promise<void> {
  await db.exec('CREATE TABLE IF NOT EXISTS schema_version (v INTEGER NOT NULL)');
  const row = await db.get<{ v: number }>('SELECT v FROM schema_version LIMIT 1');
  let v = row ? row.v : 0;
  if (!row) await db.run('INSERT INTO schema_version (v) VALUES (0)');
  while (v < MIGRATIONS.length) {
    await db.exec(MIGRATIONS[v]);
    v += 1;
    await db.run('UPDATE schema_version SET v = ?', [v]);
  }
}
