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
  `
  CREATE TABLE IF NOT EXISTS sync_changes (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, local_id INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, changed_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sync_flag (applying INTEGER NOT NULL);
  INSERT INTO sync_flag (applying) SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM sync_flag);
  CREATE TRIGGER IF NOT EXISTS sync_projects_insert AFTER INSERT ON projects WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('projects', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_projects_update AFTER UPDATE ON projects WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('projects', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_projects_delete AFTER DELETE ON projects WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('projects', OLD.id, 1, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_tasks_insert AFTER INSERT ON tasks WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('tasks', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_tasks_update AFTER UPDATE ON tasks WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('tasks', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_tasks_delete AFTER DELETE ON tasks WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('tasks', OLD.id, 1, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_conversations_insert AFTER INSERT ON conversations WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('conversations', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_conversations_update AFTER UPDATE ON conversations WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('conversations', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_conversations_delete AFTER DELETE ON conversations WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('conversations', OLD.id, 1, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_messages_insert AFTER INSERT ON messages WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('messages', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_messages_update AFTER UPDATE ON messages WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('messages', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_messages_delete AFTER DELETE ON messages WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('messages', OLD.id, 1, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_memories_insert AFTER INSERT ON memories WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('memories', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_memories_update AFTER UPDATE ON memories WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('memories', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_memories_delete AFTER DELETE ON memories WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('memories', OLD.id, 1, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_documents_insert AFTER INSERT ON documents WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('documents', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_documents_update AFTER UPDATE ON documents WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('documents', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_documents_delete AFTER DELETE ON documents WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('documents', OLD.id, 1, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_clients_insert AFTER INSERT ON clients WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('clients', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_clients_update AFTER UPDATE ON clients WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('clients', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_clients_delete AFTER DELETE ON clients WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('clients', OLD.id, 1, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_transactions_insert AFTER INSERT ON transactions WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('transactions', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_transactions_update AFTER UPDATE ON transactions WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('transactions', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_transactions_delete AFTER DELETE ON transactions WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('transactions', OLD.id, 1, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_automations_insert AFTER INSERT ON automations WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('automations', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_automations_update AFTER UPDATE ON automations WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('automations', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_automations_delete AFTER DELETE ON automations WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('automations', OLD.id, 1, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_builder_projects_insert AFTER INSERT ON builder_projects WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('builder_projects', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_builder_projects_update AFTER UPDATE ON builder_projects WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('builder_projects', NEW.id, 0, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  CREATE TRIGGER IF NOT EXISTS sync_builder_projects_delete AFTER DELETE ON builder_projects WHEN (SELECT applying FROM sync_flag) = 0
    BEGIN INSERT INTO sync_changes(kind, local_id, deleted, changed_at) VALUES ('builder_projects', OLD.id, 1, strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
  `,
  `
  ALTER TABLE memories ADD COLUMN project_id INTEGER;
  `,
  `
  ALTER TABLE tasks ADD COLUMN expected_result TEXT NOT NULL DEFAULT '';
  ALTER TABLE tasks ADD COLUMN actual_result TEXT NOT NULL DEFAULT '';
  ALTER TABLE tasks ADD COLUMN files TEXT NOT NULL DEFAULT '';
  ALTER TABLE tasks ADD COLUMN parent_id INTEGER;
  CREATE TABLE IF NOT EXISTS task_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, task_id INTEGER NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS idx_task_log ON task_log(task_id, id);
  UPDATE projects SET status = 'in_progress' WHERE status = 'active';
  ALTER TABLE ai_calls ADD COLUMN provider TEXT NOT NULL DEFAULT 'gemini';
  `,
  `
  ALTER TABLE projects ADD COLUMN space TEXT NOT NULL DEFAULT 'personal';
  `,
  `
  ALTER TABLE tasks ADD COLUMN milestone INTEGER NOT NULL DEFAULT 0;
  `,
  `
  ALTER TABLE agent_runs ADD COLUMN ai_generations INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE IF NOT EXISTS daily_generation_budget (
    day TEXT PRIMARY KEY, reserved INTEGER NOT NULL DEFAULT 0
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS connector_usage (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    connector TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'connector',
    action TEXT NOT NULL,
    ok INTEGER NOT NULL DEFAULT 1,
    latency_ms INTEGER NOT NULL DEFAULT 0,
    ref_id TEXT NOT NULL DEFAULT '',
    detail TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_connector_usage_conn ON connector_usage(connector, id);
  `,

  `
  CREATE TABLE IF NOT EXISTS supplier_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    search_id TEXT NOT NULL,
    product TEXT NOT NULL,
    source_title TEXT NOT NULL DEFAULT '',
    url TEXT NOT NULL,
    listed_price TEXT NOT NULL DEFAULT 'לא ידוע',
    currency TEXT NOT NULL DEFAULT 'לא ידוע',
    quantity TEXT NOT NULL DEFAULT 'לא ידוע',
    unit TEXT NOT NULL DEFAULT 'לא ידוע',
    verified INTEGER NOT NULL DEFAULT 0,
    checked_at TEXT NOT NULL,
    favorite INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_supplier_history_url ON supplier_history(url, id);
  CREATE INDEX IF NOT EXISTS idx_supplier_history_search ON supplier_history(search_id, id);
  CREATE TABLE IF NOT EXISTS supplier_price_alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    history_id INTEGER NOT NULL,
    product TEXT NOT NULL,
    url TEXT NOT NULL,
    previous_price TEXT NOT NULL,
    current_price TEXT NOT NULL,
    currency TEXT NOT NULL,
    detected_at TEXT NOT NULL,
    read_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_supplier_alerts_date ON supplier_price_alerts(id DESC);
  `,
  `
  ALTER TABLE supplier_history ADD COLUMN unit_price TEXT NOT NULL DEFAULT 'לא ידוע';
  ALTER TABLE supplier_history ADD COLUMN shipping TEXT NOT NULL DEFAULT 'לא ידוע';
  ALTER TABLE supplier_history ADD COLUMN tax TEXT NOT NULL DEFAULT 'לא ידוע';
  ALTER TABLE supplier_history ADD COLUMN fees TEXT NOT NULL DEFAULT 'לא ידוע';
  ALTER TABLE supplier_history ADD COLUMN final_total TEXT NOT NULL DEFAULT 'לא ידוע';
  ALTER TABLE supplier_history ADD COLUMN moq TEXT NOT NULL DEFAULT 'לא ידוע';
  ALTER TABLE supplier_history ADD COLUMN lead_time TEXT NOT NULL DEFAULT 'לא ידוע';
  ALTER TABLE supplier_history ADD COLUMN evidence TEXT NOT NULL DEFAULT '';
  `,
];

 // Tables that are copied to the cloud (see src/cloud/sync.ts).
export const SYNCED_TABLES = ["projects", "tasks", "conversations", "messages", "memories", "documents", "clients", "transactions", "automations", "builder_projects"] as const;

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
