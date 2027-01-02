import type { Client, Txn, Automation, Connection, ConnectorUsageRow, ConnectorUsageSummary } from './types';
import type {
  Db, Project, Task, TaskStatus, TaskLog, Conversation, Message, Memory, Approval, ApprovalStatus,
  AgentRun, AgentStep, RunStatus, Job, JobStatus, BuilderProject, BuilderFile, DocumentRow, ActivityRow,
} from './types';

export const now = () => new Date().toISOString();

// ---------- settings ----------
export async function getSetting(db: Db, key: string, fallback = ''): Promise<string> {
  const r = await db.get<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
  return r ? r.value : fallback;
}
export async function setSetting(db: Db, key: string, value: string): Promise<void> {
  await db.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, value]);
}

// ---------- activity log ----------
export async function logActivity(db: Db, kind: string, text: string): Promise<void> {
  await db.run('INSERT INTO activity (kind, text, created_at) VALUES (?, ?, ?)', [kind, text.slice(0, 1000), now()]);
}
export const listActivity = (db: Db, limit = 50) =>
  db.all<ActivityRow>('SELECT * FROM activity ORDER BY id DESC LIMIT ?', [limit]);

// ---------- projects & tasks ----------
export async function createProject(db: Db, name: string, goal = '', space = 'personal'): Promise<Project> {
  const t = now();
  const r = await db.run('INSERT INTO projects (name, goal, status, created_at, updated_at, space) VALUES (?, ?, ?, ?, ?, ?)', [name, goal, 'new', t, t, space]);
  return (await getProject(db, r.lastId))!;
}
export const getProject = (db: Db, id: number) => db.get<Project>('SELECT * FROM projects WHERE id = ?', [id]);
export const listProjects = (db: Db) => db.all<Project>('SELECT * FROM projects ORDER BY updated_at DESC');
export async function updateProject(db: Db, id: number, patch: Partial<Pick<Project, 'name' | 'goal' | 'status' | 'space'>>) {
  const p = await getProject(db, id);
  if (!p) return null;
  await db.run('UPDATE projects SET name = ?, goal = ?, status = ?, space = ?, updated_at = ? WHERE id = ?',
    [patch.name ?? p.name, patch.goal ?? p.goal, patch.status ?? p.status, patch.space ?? p.space, now(), id]);
  return getProject(db, id);
}

export async function createTask(db: Db, t: { title: string; details?: string; project_id?: number | null; priority?: number; depends_on?: number[]; due?: string | null; assignee?: string; success_criteria?: string; expected_result?: string; parent_id?: number | null; files?: string; milestone?: boolean }): Promise<Task> {
  const ts = now();
  let projectId = t.project_id ?? null;
  if (t.parent_id != null && projectId == null) projectId = (await getTask(db, t.parent_id))?.project_id ?? null;
  const r = await db.run(
    'INSERT INTO tasks (project_id, title, details, status, priority, depends_on, due, created_at, updated_at, assignee, success_criteria, expected_result, parent_id, files, milestone) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [projectId, t.title, t.details ?? '', 'todo', t.priority ?? 2, (t.depends_on ?? []).join(','), t.due ?? null, ts, ts, t.assignee ?? '', t.success_criteria ?? '', t.expected_result ?? '', t.parent_id ?? null, t.files ?? '', t.milestone ? 1 : 0]);
  await addTaskLog(db, r.lastId, t.parent_id != null ? `נוצרה כתת־משימה של #${t.parent_id}` : 'נוצרה');
  return (await getTask(db, r.lastId))!;
}
export const getTask = (db: Db, id: number) => db.get<Task>('SELECT * FROM tasks WHERE id = ?', [id]);
export async function listTasks(db: Db, opts: { project_id?: number | null; status?: TaskStatus | 'open' } = {}) {
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (Object.prototype.hasOwnProperty.call(opts, 'project_id')) {
    if (opts.project_id == null) where.push('project_id IS NULL');
    else { where.push('project_id = ?'); params.push(opts.project_id); }
  }
  if (opts.status === 'open') where.push("status NOT IN ('done','cancelled')");
  else if (opts.status) { where.push('status = ?'); params.push(opts.status); }
  return db.all<Task>(`SELECT * FROM tasks ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY priority ASC, id DESC`, params);
}
type TaskPatch = Partial<Pick<Task, 'title' | 'details' | 'status' | 'priority' | 'due' | 'assignee' | 'success_criteria' | 'expected_result' | 'actual_result' | 'files' | 'milestone'>>;
const FIELD_HE: Record<string, string> = { title: 'כותרת', details: 'תיאור', priority: 'עדיפות', due: 'מועד יעד', assignee: 'אחראי', success_criteria: 'תנאי הצלחה', expected_result: 'תוצאה צפויה', actual_result: 'תוצאה בפועל', files: 'קבצים', milestone: 'אבן דרך' };
export async function updateTask(db: Db, id: number, patch: TaskPatch, note?: string) {
  const t = await getTask(db, id);
  if (!t) return null;
  if (patch.status === 'doing' || patch.status === 'done') {
    const blockers = await openDependencies(db, t);
    if (blockers.length) throw new Error(`${patch.status === 'done' ? 'אי אפשר לסמן כהושלמה' : 'אי אפשר להתחיל'}: המשימה תלויה במשימות שעוד פתוחות (${blockers.map((b) => `#${b}`).join(', ')}).`);
  }
  if (patch.status === 'failed' && !(note ?? '').trim() && !(patch.actual_result ?? t.actual_result).trim())
    throw new Error('כדי לסמן משימה כנכשלה צריך לכתוב מה קרה (תוצאה בפועל או סיבה).');
  const next = { ...t, ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) } as Task;
  await db.run('UPDATE tasks SET title = ?, details = ?, status = ?, priority = ?, due = ?, assignee = ?, success_criteria = ?, expected_result = ?, actual_result = ?, files = ?, milestone = ?, updated_at = ? WHERE id = ?',
    [next.title, next.details, next.status, next.priority, next.due, next.assignee, next.success_criteria, next.expected_result, next.actual_result, next.files, next.milestone ? 1 : 0, now(), id]);
  const changes: string[] = [];
  if (patch.status !== undefined && patch.status !== t.status) changes.push(`סטטוס: ${STATUS_LOG[t.status] ?? t.status} ← ${STATUS_LOG[patch.status] ?? patch.status}`);
  for (const k of Object.keys(FIELD_HE)) if ((patch as any)[k] !== undefined && (patch as any)[k] !== (t as any)[k]) changes.push(`${FIELD_HE[k]} עודכן`);
  if (changes.length || note) await addTaskLog(db, id, [changes.join(' · '), note ? `הערה: ${note}` : ''].filter(Boolean).join(' · '));
  return getTask(db, id);
}
const STATUS_LOG: Record<string, string> = { todo: 'לביצוע', doing: 'בביצוע', paused: 'מושהה', done: 'הושלם', blocked: 'חסום', cancelled: 'בוטל', failed: 'נכשל' };
export async function addTaskLog(db: Db, taskId: number, text: string) {
  await db.run('INSERT INTO task_log (task_id, text, created_at) VALUES (?, ?, ?)', [taskId, text.slice(0, 500), now()]);
}
export const taskLog = (db: Db, taskId: number) => db.all<TaskLog>('SELECT * FROM task_log WHERE task_id = ? ORDER BY id DESC LIMIT 50', [taskId]);
export const subtasks = (db: Db, parentId: number) => db.all<Task>('SELECT * FROM tasks WHERE parent_id = ? ORDER BY id ASC', [parentId]);
export async function openDependencies(db: Db, t: Task): Promise<number[]> {
  const ids = t.depends_on.split(',').map(Number).filter(Boolean);
  const open: number[] = [];
  for (const id of ids) {
    const d = await getTask(db, id);
    if (d && d.status !== 'done' && d.status !== 'cancelled') open.push(id);
  }
  return open;
}
/** Tasks in progress with no update for `days`, or open tasks past their due date. */
export async function stuckTasks(db: Db, days = 2): Promise<(Task & { reason: string })[]> {
  const cutoff = new Date(Date.now() - days * 86400_000).toISOString();
  const today = new Date().toISOString().slice(0, 10);
  const open = await db.all<Task>("SELECT * FROM tasks WHERE status IN ('todo','doing','blocked','failed')");
  const out: (Task & { reason: string })[] = [];
  for (const t of open) {
    if (t.status === 'doing' && t.updated_at < cutoff) out.push({ ...t, reason: `בביצוע בלי עדכון יותר מ־${days} ימים` });
    else if (t.due && t.due.slice(0, 10) < today) out.push({ ...t, reason: `עבר מועד היעד (${t.due.slice(0, 10)})` });
    else if (t.status === 'blocked') out.push({ ...t, reason: 'מסומנת כחסומה' });
    else if (t.status === 'failed') out.push({ ...t, reason: `נכשלה${t.actual_result ? `: ${t.actual_result.slice(0, 120)}` : ''}` });
  }
  return out;
}
// ---------- task manager (section 18) ----------
const ROLE_HINTS: [string, RegExp][] = [
  ['security', /אבטח|הרשא|סיסמ|פרטיות|security|auth/i],
  ['qa', /בדיק|באג|שגיא|תקל|QA|test|bug/i],
  ['designer', /עיצוב|מסך|ממשק|לוגו|צבע|UX|UI|design/i],
  ['architect', /מסד נתונים|ארכיטקט|שרת|API|תשתית|database/i],
  ['developer', /קוד|פיתוח|לבנות|אפליקצי|פיצ׳ר|feature|code/i],
  ['researcher', /מחקר|לבדוק מה|להשוות|מידע על|research/i],
  ['business', /מחיר|תמחור|לקוח|הכנס|הוצא|עסק|חשבונית/i],
  ['content', /פוסט|שיווק|כתיב|מאמר|תוכן|מסמך|מצגת/i],
  ['automation', /אוטומצי|תזכורת|כל יום|כל שבוע|לתזמן/i],
  ['planner', /תוכנית|לתכנן|שלבים|plan/i],
];
/** The specialist role that fits a task's words best, or the project manager when nothing stands out. */
export function suggestRole(text: string): string {
  return ROLE_HINTS.find(([, re]) => re.test(text))?.[0] ?? 'pm';
}

export interface TaskQueue {
  ready: Task[];
  waiting: (Task & { blockers: number[] })[];
  unassigned: (Task & { suggested: string })[];
  stuck: (Task & { reason: string })[];
}
/** What to work on next: open tasks whose dependencies are done, by priority, then due date, then age. */
export async function taskQueue(db: Db, projectId?: number): Promise<TaskQueue> {
  const all = await db.all<Task>("SELECT * FROM tasks WHERE status IN ('todo','doing','paused','blocked')" + (projectId != null ? ' AND project_id = ?' : ''), projectId != null ? [projectId] : []);
  const ready: Task[] = []; const waiting: TaskQueue['waiting'] = [];
  for (const t of all) {
    const b = await openDependencies(db, t);
    if (b.length) waiting.push({ ...t, blockers: b });
    else if (t.status !== 'paused') ready.push(t);
  }
  const key = (t: Task) => [t.status === 'doing' ? 0 : 1, t.priority, t.due ? t.due.slice(0, 10) : '9999', t.created_at].join('|');
  ready.sort((a, b) => key(a).localeCompare(key(b)));
  const unassigned = ready.filter((t) => !t.assignee).map((t) => ({ ...t, suggested: suggestRole(`${t.title} ${t.details}`) }));
  const stuck = (await stuckTasks(db)).filter((t) => projectId == null || t.project_id === projectId);
  return { ready, waiting, unassigned, stuck };
}

export async function projectReport(db: Db, projectId: number) {
  const tasks = await listTasks(db, { project_id: projectId });
  const counted = tasks.filter((t) => t.status !== 'cancelled');
  const done = counted.filter((t) => t.status === 'done').length;
  const stuck = (await stuckTasks(db)).filter((t) => t.project_id === projectId);
  const failed = counted.filter((t) => t.status === 'failed').length;
  return { total: counted.length, done, failed, percent: counted.length ? Math.round((done / counted.length) * 100) : 0, open: counted.filter((t) => t.status !== 'done'), stuck };
}
export interface MilestoneInfo { task: Task; doneBefore: number; totalBefore: number; reached: boolean }
/** A project's milestones in order of due date, each with how many of the tasks it depends on are done. */
export async function projectMilestones(db: Db, projectId: number): Promise<MilestoneInfo[]> {
  const tasks = await listTasks(db, { project_id: projectId });
  const byId = new Map(tasks.map((t) => [t.id, t]));
  return tasks.filter((t) => t.milestone && t.status !== 'cancelled')
    .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.id - b.id)
    .map((m) => {
      const deps = m.depends_on.split(',').map((x) => parseInt(x, 10)).filter((x) => byId.has(x)).map((x) => byId.get(x)!);
      const doneBefore = deps.filter((d) => d.status === 'done').length;
      return { task: m, doneBefore, totalBefore: deps.length, reached: m.status === 'done' };
    });
}
export async function deleteTask(db: Db, id: number) {
  await db.run('DELETE FROM task_log WHERE task_id = ?', [id]);
  await db.run('UPDATE tasks SET parent_id = NULL WHERE parent_id = ?', [id]);
  return (await db.run('DELETE FROM tasks WHERE id = ?', [id])).changes;
}

// ---------- conversations ----------
export async function createConversation(db: Db, title: string, project_id: number | null = null): Promise<Conversation> {
  const t = now();
  const r = await db.run('INSERT INTO conversations (title, created_at, updated_at, project_id) VALUES (?, ?, ?, ?)', [title, t, t, project_id]);
  return (await db.get<Conversation>('SELECT * FROM conversations WHERE id = ?', [r.lastId]))!;
}
export const listConversations = (db: Db, archived = false) => db.all<Conversation>('SELECT * FROM conversations WHERE archived = ? ORDER BY updated_at DESC', [archived ? 1 : 0]);
export const getConversation = (db: Db, id: number) => db.get<Conversation>('SELECT * FROM conversations WHERE id = ?', [id]);
export async function renameConversation(db: Db, id: number, title: string) { await db.run('UPDATE conversations SET title = ? WHERE id = ?', [title.slice(0, 80), id]); }
export async function setConversationArchived(db: Db, id: number, archived: boolean) { await db.run('UPDATE conversations SET archived = ? WHERE id = ?', [archived ? 1 : 0, id]); }
export async function setConversationProject(db: Db, id: number, project_id: number | null) { await db.run('UPDATE conversations SET project_id = ? WHERE id = ?', [project_id, id]); }
export async function deleteConversation(db: Db, id: number) {
  await db.run('DELETE FROM messages WHERE conversation_id = ?', [id]);
  return (await db.run('DELETE FROM conversations WHERE id = ?', [id])).changes;
}
/** Conversations whose title or messages contain the text. */
export async function searchConversations(db: Db, q: string) {
  const like = `%${q}%`;
  return db.all<Conversation & { snippet: string | null }>(
    `SELECT c.*, (SELECT text FROM messages m WHERE m.conversation_id = c.id AND m.text LIKE ? ORDER BY m.id DESC LIMIT 1) AS snippet
     FROM conversations c WHERE c.title LIKE ? OR EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = c.id AND m.text LIKE ?) ORDER BY c.updated_at DESC LIMIT 50`, [like, like, like]);
}
export async function addMessage(db: Db, conversation_id: number, role: Message['role'], text: string, run_id: number | null = null): Promise<Message> {
  const t = now();
  const r = await db.run('INSERT INTO messages (conversation_id, role, text, run_id, created_at) VALUES (?, ?, ?, ?, ?)', [conversation_id, role, text, run_id, t]);
  await db.run('UPDATE conversations SET updated_at = ? WHERE id = ?', [t, conversation_id]);
  return (await db.get<Message>('SELECT * FROM messages WHERE id = ?', [r.lastId]))!;
}
export const listMessages = (db: Db, conversation_id: number, limit = 200) =>
  db.all<Message>('SELECT * FROM (SELECT * FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT ?) ORDER BY id ASC', [conversation_id, limit]);
/** Section 6: a short, free summary of what came before the last `keep` messages, so a long conversation is not forgotten. */
/**
 * A compact continuity brief for older turns. Preserve user decisions and constraints
 * separately from requests, and label assistant text as prior claims rather than verified facts.
 */
export async function earlierConversationDigest(db: Db, conversation_id: number, keep = 30): Promise<string> {
  const older = await db.all<Message>('SELECT * FROM messages WHERE conversation_id = ? AND id < (SELECT COALESCE(MIN(id), 0) FROM (SELECT id FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT ?)) ORDER BY id ASC', [conversation_id, conversation_id, keep]);
  if (!older.length) return '';
  const compact = (value: string, max: number) => String(value ?? '').replace(/\s+/g, ' ').slice(0, max);
  const unique = (values: string[]) => Array.from(new Set(values.filter(Boolean)));
  const userTurns = older.filter((m) => m.role === 'user').map((m) => compact(m.text, 240));
  const decisionPattern = /מאשר|אישרתי|בחרתי|החלטתי|חשוב לי|אני רוצה|אני לא רוצה|אל ת|בלי חיוב|ללא חיוב|ללא תשלום|תקציב|from now on|going forward|do not|don't/i;
  const decisions = unique(older.filter((m) => m.role === 'user' && decisionPattern.test(m.text)).map((m) => compact(m.text, 260))).slice(-10);
  const requests = unique(userTurns).slice(-12);
  const priorAnswers = unique(older.filter((m) => m.role === 'assistant').slice(-4).map((m) => compact(m.text, 220)));
  const sections = [`[תקציר רציפות שיחה: ${older.length} הודעות קודמות]`];
  if (decisions.length) sections.push(`החלטות, העדפות ומגבלות שהמשתמש ציין:\n${decisions.map((x, i) => `${i + 1}. ${x}`).join('\n')}`);
  if (requests.length) sections.push(`בקשות קודמות:\n${requests.map((x, i) => `${i + 1}. ${x}`).join(' ')}`);
  if (priorAnswers.length) sections.push(`תשובות קודמות של הסוכן (הקשר בלבד, לא הוכחה לביצוע):\n${priorAnswers.map((x, i) => `${i + 1}. ${x}`).join('\n')}`);
  return sections.join('\n\n').slice(0, 7000);
}
/** "What's new since your last visit": everything that changed after `since`, counted and named. */
export async function whatsNew(db: Db, since: string) {
  const done = await db.all<Task>("SELECT * FROM tasks WHERE status = 'done' AND updated_at > ? ORDER BY updated_at DESC LIMIT 10", [since]);
  const failedTasks = await db.all<Task>("SELECT * FROM tasks WHERE status = 'failed' AND updated_at > ? ORDER BY updated_at DESC LIMIT 10", [since]);
  const runs = await db.all<AgentRun>("SELECT * FROM agent_runs WHERE updated_at > ? AND status IN ('done','failed') ORDER BY id DESC LIMIT 10", [since]);
  const pending = await db.all<Approval>("SELECT * FROM approvals WHERE status = 'pending' ORDER BY id DESC LIMIT 10");
  const docs = await db.all<{ id: number; title: string }>('SELECT id, title FROM documents WHERE created_at > ? ORDER BY id DESC LIMIT 10', [since]);
  const builds = await db.all<{ id: number; name: string; status: string }>('SELECT id, name, status FROM builder_projects WHERE updated_at > ? ORDER BY updated_at DESC LIMIT 5', [since]);
  const activity = await db.all<ActivityRow>('SELECT * FROM activity WHERE created_at > ? ORDER BY id DESC LIMIT 8', [since]);
  return {
    done, failedTasks, pending, docs, builds, activity,
    runsDone: runs.filter((r) => r.status === 'done'), runsFailed: runs.filter((r) => r.status === 'failed'),
  };
}

// ---------- memory ----------
export async function addMemory(db: Db, content: string, kind = 'fact', project_id: number | null = null): Promise<Memory> {
  const r = await db.run('INSERT INTO memories (kind, content, created_at, project_id) VALUES (?, ?, ?, ?)', [kind, content.slice(0, 2000), now(), project_id]);
  return (await db.get<Memory>('SELECT * FROM memories WHERE id = ?', [r.lastId]))!;
}
export const listMemories = (db: Db) => db.all<Memory>('SELECT * FROM memories ORDER BY id DESC');
/** projectId: undefined = all memories; a number = that project's memories plus general ones (other projects are left out). */
export async function searchMemories(db: Db, query: string, limit = 8, projectId?: number | null): Promise<Memory[]> {
  const scope = projectId === undefined ? '' : projectId === null ? 'WHERE project_id IS NULL' : 'WHERE project_id IS NULL OR project_id = ' + Number(projectId);
  const normalize = (value: string) => value.toLocaleLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const normalizedQuery = normalize(query);
  const words = Array.from(new Set(normalizedQuery.split(/\s+/).filter((w) => w.length > 1))).slice(0, 12);
  if (!words.length) return db.all<Memory>(`SELECT * FROM memories ${scope} ORDER BY id DESC LIMIT ?`, [limit]);
  const all = await db.all<Memory>(`SELECT * FROM memories ${scope} ORDER BY id DESC LIMIT 500`);
  return all
    .map((m, index) => {
      const content = normalize(m.content);
      const tokens = new Set(content.split(/\s+/).filter(Boolean));
      const matched = words.filter((word) => tokens.has(word)).length;
      const phraseBonus = normalizedQuery.length > 3 && content.includes(normalizedQuery) ? 3 : 0;
      const kindBonus = m.kind === 'preference' ? 1.5 : m.kind === 'decision' ? 1 : 0;
      // Stable recency tie-breaker: newer records get a small bonus, never enough to outrank a real match.
      const recencyBonus = Math.max(0, 0.2 - index * 0.0004);
      return { m, matched, phraseBonus, score: matched * 2 + phraseBonus + kindBonus + recencyBonus };
    })
    .filter((x) => x.matched > 0 || x.phraseBonus > 0 || x.m.kind === 'preference')
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.m);
}
export async function deleteMemory(db: Db, id: number) { return (await db.run('DELETE FROM memories WHERE id = ?', [id])).changes; }

// ---------- approvals ----------
export async function createApproval(db: Db, a: { run_id: number | null; tool: string; args: unknown; summary: string; risk: string; level?: number; impact?: string }): Promise<Approval> {
  const r = await db.run('INSERT INTO approvals (run_id, tool, args, summary, risk, status, created_at, level, impact) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [a.run_id, a.tool, JSON.stringify(a.args ?? {}), a.summary, a.risk, 'pending', now(), a.level ?? 2, a.impact ?? '']);
  return (await getApproval(db, r.lastId))!;
}
export const getApproval = (db: Db, id: number) => db.get<Approval>('SELECT * FROM approvals WHERE id = ?', [id]);
export const listApprovals = (db: Db, status?: ApprovalStatus) =>
  status ? db.all<Approval>('SELECT * FROM approvals WHERE status = ? ORDER BY id DESC', [status])
    : db.all<Approval>('SELECT * FROM approvals ORDER BY id DESC LIMIT 100');
/** Atomically claim a pending approval so concurrent taps or cloud requests cannot execute it twice. */
export async function transitionApprovalStatus(db: Db, id: number, expected: ApprovalStatus, status: ApprovalStatus, result?: string, decidedBy?: string): Promise<boolean> {
  const r = await db.run('UPDATE approvals SET status = ?, result = COALESCE(?, result), decided_at = ?, decided_by = COALESCE(?, decided_by) WHERE id = ? AND status = ?',
    [status, result ?? null, now(), decidedBy ?? null, id, expected]);
  return r.changes === 1;
}
/** Atomically claim an approval only while its owning run remains active. */
export async function claimApprovalForExecution(db: Db, id: number, decidedBy: string): Promise<boolean> {
  const r = await db.run("UPDATE approvals SET status = 'approved', decided_at = ?, decided_by = ? WHERE id = ? AND status = 'pending' AND (run_id IS NULL OR EXISTS (SELECT 1 FROM agent_runs WHERE agent_runs.id = approvals.run_id AND agent_runs.status <> 'cancelled'))", [now(), decidedBy, id]);
  return r.changes === 1;
}
export async function setApprovalStatus(db: Db, id: number, status: ApprovalStatus, result?: string, decidedBy?: string) {
  await db.run('UPDATE approvals SET status = ?, result = COALESCE(?, result), decided_at = ?, decided_by = COALESCE(?, decided_by) WHERE id = ?', [status, result ?? null, now(), decidedBy ?? null, id]);
}

// ---------- agent runs ----------
export async function createRun(db: Db, goal: string, conversation_id: number | null): Promise<AgentRun> {
  const t = now();
  const r = await db.run('INSERT INTO agent_runs (conversation_id, goal, status, state, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [conversation_id, goal, 'running', '[]', '[]', t, t]);
  return (await getRun(db, r.lastId))!;
}
export const getRun = (db: Db, id: number) => db.get<AgentRun>('SELECT * FROM agent_runs WHERE id = ?', [id]);
export const listRuns = (db: Db, limit = 30) => db.all<AgentRun>('SELECT * FROM agent_runs ORDER BY id DESC LIMIT ?', [limit]);
export async function updateRun(db: Db, id: number, patch: Partial<{ status: RunStatus; state: string; plan: string; error: string | null }>) {
  const r = await getRun(db, id);
  if (!r) return;
  await db.run('UPDATE agent_runs SET status = ?, state = ?, plan = ?, error = ?, updated_at = ? WHERE id = ?',
    [patch.status ?? r.status, patch.state ?? r.state, patch.plan ?? r.plan, patch.error === undefined ? r.error : patch.error, now(), id]);
}
/** Mark process-interrupted runs as resumable failures, preserving their last complete model/tool checkpoint. */
export async function recoverInterruptedRuns(db: Db): Promise<number> {
  const r = await db.run("UPDATE agent_runs SET status = 'failed', error = 'האפליקציה נסגרה בזמן ריצה; אפשר לחדש מהנקודה השמורה.', updated_at = ? WHERE status = 'running'", [now()]);
  return r.changes;
}
/** Atomic claim prevents two UI taps/processes from resuming the same run concurrently. */
export async function claimRunForResume(db: Db, id: number, maxGenerations: number): Promise<boolean> {
  const r = await db.run("UPDATE agent_runs SET status = 'running', error = NULL, updated_at = ? WHERE id = ? AND status = 'failed' AND ai_generations < ? AND NOT EXISTS (SELECT 1 FROM approvals WHERE approvals.run_id = agent_runs.id AND approvals.status = 'pending')", [now(), id, maxGenerations]);
  return r.changes === 1;
}
/** A new allowance for a stopped run. Only for an explicit tap on "continue": nothing calls it on its own. */
export async function renewRunGenerations(db: Db, id: number): Promise<void> {
  await db.run("UPDATE agent_runs SET ai_generations = 0, updated_at = ? WHERE id = ? AND status = 'failed'", [now(), id]);
}
export async function claimRunGeneration(db: Db, id: number, maxGenerations: number): Promise<boolean> {
  const r = await db.run("UPDATE agent_runs SET ai_generations = ai_generations + 1, updated_at = ? WHERE id = ? AND status = 'running' AND ai_generations < ?", [now(), id, maxGenerations]);
  return r.changes === 1;
}
/** UTC-day, persisted cap for model generation attempts; this is not a monetary billing limit. */
export async function claimDailyGeneration(db: Db, maxPerUtcDay: number): Promise<boolean> {
  const day = new Date().toISOString().slice(0, 10);
  await db.run('INSERT OR IGNORE INTO daily_generation_budget(day, reserved) VALUES (?, 0)', [day]);
  const r = await db.run('UPDATE daily_generation_budget SET reserved = reserved + 1 WHERE day = ? AND reserved < ?', [day, maxPerUtcDay]);
  return r.changes === 1;
}
export async function dailyGenerationUsage(db: Db): Promise<number> {
  const day = new Date().toISOString().slice(0, 10);
  const row = await db.get<{ reserved: number }>('SELECT reserved FROM daily_generation_budget WHERE day = ?', [day]);
  return row?.reserved ?? 0;
}
export async function addStep(db: Db, s: Omit<AgentStep, 'id' | 'created_at'>): Promise<number> {
  const r = await db.run('INSERT INTO agent_steps (run_id, kind, tool, input, output, ok, verified, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [s.run_id, s.kind, s.tool, s.input.slice(0, 4000), s.output.slice(0, 4000), s.ok, s.verified, s.detail.slice(0, 1000), now()]);
  return r.lastId;
}
export const listSteps = (db: Db, run_id: number) => db.all<AgentStep>('SELECT * FROM agent_steps WHERE run_id = ? ORDER BY id ASC', [run_id]);

// ---------- jobs ----------
export async function enqueueJob(db: Db, type: string, payload: unknown, ref_id: number | null = null): Promise<Job> {
  const t = now();
  const r = await db.run('INSERT INTO jobs (type, payload, status, created_at, updated_at, ref_id) VALUES (?, ?, ?, ?, ?, ?)',
    [type, JSON.stringify(payload ?? {}), 'queued', t, t, ref_id]);
  return (await getJob(db, r.lastId))!;
}
export const getJob = (db: Db, id: number) => db.get<Job>('SELECT * FROM jobs WHERE id = ?', [id]);
export const listJobs = (db: Db, limit = 50) => db.all<Job>('SELECT * FROM jobs ORDER BY id DESC LIMIT ?', [limit]);
export async function updateJob(db: Db, id: number, patch: Partial<{ status: JobStatus; attempts: number; checkpoint: string; error: string | null }>) {
  const j = await getJob(db, id);
  if (!j) return;
  await db.run('UPDATE jobs SET status = ?, attempts = ?, checkpoint = ?, error = ?, updated_at = ? WHERE id = ?',
    [patch.status ?? j.status, patch.attempts ?? j.attempts, patch.checkpoint ?? j.checkpoint, patch.error === undefined ? j.error : patch.error, now(), id]);
}
export async function appendJobLog(db: Db, id: number, line: string) {
  await db.run("UPDATE jobs SET log = substr(log || ? , -20000), updated_at = ? WHERE id = ?", [`[${new Date().toLocaleTimeString('he-IL')}] ${line}\n`, now(), id]);
}

// ---------- app builder ----------
export async function createBuilderProject(db: Db, name: string, description: string): Promise<BuilderProject> {
  const t = now();
  const r = await db.run('INSERT INTO builder_projects (name, description, spec, status, current_version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [name, description, '{}', 'new', 0, t, t]);
  return (await getBuilderProject(db, r.lastId))!;
}
export const getBuilderProject = (db: Db, id: number) => db.get<BuilderProject>('SELECT * FROM builder_projects WHERE id = ?', [id]);
export const listBuilderProjects = (db: Db) => db.all<BuilderProject>('SELECT * FROM builder_projects ORDER BY updated_at DESC');
export async function updateBuilderProject(db: Db, id: number, patch: Partial<Pick<BuilderProject, 'name' | 'spec' | 'status' | 'current_version'>>) {
  const p = await getBuilderProject(db, id);
  if (!p) return;
  await db.run('UPDATE builder_projects SET name = ?, spec = ?, status = ?, current_version = ?, updated_at = ? WHERE id = ?',
    [patch.name ?? p.name, patch.spec ?? p.spec, patch.status ?? p.status, patch.current_version ?? p.current_version, now(), id]);
}
export async function saveBuilderFiles(db: Db, project_id: number, version: number, files: { path: string; content: string }[]) {
  for (const f of files) {
    await db.run('INSERT INTO builder_files (project_id, version, path, content) VALUES (?, ?, ?, ?) ON CONFLICT(project_id, version, path) DO UPDATE SET content = excluded.content',
      [project_id, version, f.path, f.content]);
  }
}
export const listBuilderFiles = (db: Db, project_id: number, version: number) =>
  db.all<BuilderFile>('SELECT * FROM builder_files WHERE project_id = ? AND version = ? ORDER BY path', [project_id, version]);
export async function listBuilderVersions(db: Db, project_id: number): Promise<number[]> {
  const rows = await db.all<{ version: number }>('SELECT DISTINCT version FROM builder_files WHERE project_id = ? ORDER BY version', [project_id]);
  return rows.map((r) => r.version);
}

// ---------- documents ----------
export async function createDocument(db: Db, title: string, format: string, content: string, project_id: number | null = null): Promise<DocumentRow> {
  const r = await db.run('INSERT INTO documents (title, format, content, created_at, project_id, version) VALUES (?, ?, ?, ?, ?, 1)', [title, format, content, now(), project_id]);
  await db.run('INSERT INTO document_versions (document_id, version, content, created_at) VALUES (?, 1, ?, ?)', [r.lastId, content, now()]);
  return (await getDocument(db, r.lastId))!;
}
/** Saves a new version; older versions stay available. */
export async function updateDocument(db: Db, id: number, content: string): Promise<DocumentRow | null> {
  const d = await getDocument(db, id);
  if (!d) return null;
  const v = d.version + 1;
  await db.run('UPDATE documents SET content = ?, version = ? WHERE id = ?', [content, v, id]);
  await db.run('INSERT INTO document_versions (document_id, version, content, created_at) VALUES (?, ?, ?, ?)', [id, v, content, now()]);
  return getDocument(db, id);
}
export const listDocumentVersions = (db: Db, id: number) =>
  db.all<{ version: number; created_at: string; content: string }>('SELECT version, created_at, content FROM document_versions WHERE document_id = ? ORDER BY version DESC', [id]);
export const searchDocuments = (db: Db, q: string) =>
  db.all<DocumentRow>("SELECT id, title, format, substr(content,1,200) AS content, created_at, project_id, version FROM documents WHERE title LIKE ? OR (format NOT IN ('image', 'audio') AND content LIKE ?) ORDER BY id DESC LIMIT 50", [`%${q}%`, `%${q}%`]);
export async function setDocumentProject(db: Db, id: number, project_id: number | null) { await db.run('UPDATE documents SET project_id = ? WHERE id = ?', [project_id, id]); }
export const getDocument = (db: Db, id: number) => db.get<DocumentRow>('SELECT * FROM documents WHERE id = ?', [id]);
/** The picture stored as document #id, or null when it isn't a picture. */
export async function imageDataUrl(db: Db, id: number): Promise<string | null> {
  const d = await db.get<{ format: string; content: string }>('SELECT format, content FROM documents WHERE id = ?', [id]);
  return d && d.format === 'image' ? d.content : null;
}
export const listDocuments = (db: Db) => db.all<DocumentRow>('SELECT id, title, format, substr(content,1,200) AS content, created_at, project_id, version FROM documents ORDER BY id DESC');
export async function deleteDocument(db: Db, id: number) { await db.run('DELETE FROM document_versions WHERE document_id = ?', [id]); return (await db.run('DELETE FROM documents WHERE id = ?', [id])).changes; }

// ---------- AI call metrics ----------
export async function recordAiCall(db: Db, model: string, ok: boolean, latency: number, errorKind: string | null, provider = 'gemini') {
  await db.run('INSERT INTO ai_calls (model, ok, latency_ms, error_kind, created_at, provider) VALUES (?, ?, ?, ?, ?, ?)', [model, ok ? 1 : 0, Math.round(latency), errorKind, now(), provider]);
}
/** Which models answered during a time window (one agent run), and how many attempts failed and moved on. */
export async function aiCallsBetween(db: Db, from: string, to: string) {
  const rows = await db.all<{ provider: string; model: string; ok: number }>('SELECT provider, model, ok FROM ai_calls WHERE created_at >= ? AND created_at <= ? ORDER BY id', [from, to]);
  return { answered: Array.from(new Set(rows.filter((r) => r.ok).map((r) => `${r.provider}|${r.model.replace(/^[a-z]+:/, '')}`))), failed: rows.filter((r) => !r.ok).length };
}
/** Today's requests per provider, with the last error, for the model manager. */
export async function aiUsageByProvider(db: Db) {
  const since = new Date(); since.setHours(0, 0, 0, 0);
  const rows = await db.all<{ provider: string; total: number; ok: number; avg: number | null }>(
    'SELECT provider, COUNT(*) AS total, COALESCE(SUM(ok),0) AS ok, AVG(CASE WHEN ok = 1 THEN latency_ms END) AS avg FROM ai_calls WHERE created_at >= ? GROUP BY provider', [since.toISOString()]);
  const out: Record<string, { total: number; ok: number; avgLatency: number | null; lastError: string | null; lastErrorAt: string | null }> = {};
  for (const r of rows) {
    const e = await db.get<{ error_kind: string | null; created_at: string }>('SELECT error_kind, created_at FROM ai_calls WHERE provider = ? AND ok = 0 AND created_at >= ? ORDER BY id DESC LIMIT 1', [r.provider, since.toISOString()]);
    out[r.provider] = { total: r.total, ok: r.ok, avgLatency: r.avg ? Math.round(r.avg) : null, lastError: e?.error_kind ?? null, lastErrorAt: e?.created_at ?? null };
  }
  return out;
}
/** Providers with a fresh successful live call/test and no newer auth/payment/no_key failure. */
export const FRESH_PROOF_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export async function freshProvenProviders(db: Db, maxAgeMs = FRESH_PROOF_MAX_AGE_MS): Promise<Record<string, { at: string; latencyMs: number; model: string }>> {
  const cutoff = new Date(Date.now() - maxAgeMs).toISOString();
  const rows = await db.all<{ provider: string; model: string; ok: number; latency_ms: number; error_kind: string | null; created_at: string }>(
    'SELECT provider, model, ok, latency_ms, error_kind, created_at FROM ai_calls WHERE created_at >= ? ORDER BY id DESC', [cutoff]);
  const blocked = new Set<string>();
  const out: Record<string, { at: string; latencyMs: number; model: string }> = {};
  for (const r of rows) {
    if (out[r.provider] || blocked.has(r.provider)) continue;
    if (r.ok === 1) out[r.provider] = { at: r.created_at, latencyMs: r.latency_ms, model: r.model.replace(/^[a-z0-9_]+:/i, '') };
    else if (r.error_kind === 'auth' || r.error_kind === 'payment' || r.error_kind === 'no_key') blocked.add(r.provider);
  }
  return out;
}

export async function aiStatsToday(db: Db) {
  const since = new Date(); since.setHours(0, 0, 0, 0);
  const r = await db.get<{ total: number; ok: number; avg: number | null }>(
    'SELECT COUNT(*) AS total, COALESCE(SUM(ok),0) AS ok, AVG(CASE WHEN ok = 1 THEN latency_ms END) AS avg FROM ai_calls WHERE created_at >= ?', [since.toISOString()]);
  const last = await db.get<{ model: string; ok: number; error_kind: string | null; created_at: string }>('SELECT model, ok, error_kind, created_at FROM ai_calls ORDER BY id DESC LIMIT 1');
  return { total: r?.total ?? 0, ok: r?.ok ?? 0, avgLatency: r?.avg ? Math.round(r.avg) : null, last };
}

// ---------- business ----------

export async function addClient(db: Db, c: { name: string; phone?: string; email?: string; notes?: string }): Promise<Client> {
  const r = await db.run('INSERT INTO clients (name, phone, email, notes, created_at) VALUES (?, ?, ?, ?, ?)', [c.name, c.phone ?? '', c.email ?? '', c.notes ?? '', now()]);
  return (await db.get<Client>('SELECT * FROM clients WHERE id = ?', [r.lastId]))!;
}
export const listClients = (db: Db, q = '') =>
  q ? db.all<Client>('SELECT * FROM clients WHERE name LIKE ? OR phone LIKE ? OR email LIKE ? ORDER BY name', [`%${q}%`, `%${q}%`, `%${q}%`])
    : db.all<Client>('SELECT * FROM clients ORDER BY name');
export const getClient = (db: Db, id: number) => db.get<Client>('SELECT * FROM clients WHERE id = ?', [id]);
export async function addTxn(db: Db, t: { kind: 'income' | 'expense'; amount: number; category?: string; client_id?: number | null; note?: string; date?: string }): Promise<Txn> {
  if (!(t.amount > 0) || !Number.isFinite(t.amount)) throw new Error('הסכום חייב להיות מספר חיובי');
  const r = await db.run('INSERT INTO transactions (kind, amount, category, client_id, note, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [t.kind, t.amount, t.category || 'כללי', t.client_id ?? null, t.note ?? '', (t.date ?? now()).slice(0, 10), now()]);
  return (await db.get<Txn>('SELECT * FROM transactions WHERE id = ?', [r.lastId]))!;
}
export const listTxns = (db: Db, limit = 100) => db.all<Txn>('SELECT * FROM transactions ORDER BY date DESC, id DESC LIMIT ?', [limit]);
export async function financeReport(db: Db, from?: string, to?: string) {
  const f = (from ?? '0000-01-01').slice(0, 10), t = (to ?? '9999-12-31').slice(0, 10);
  const rows = await db.all<{ kind: string; category: string; total: number; n: number }>(
    'SELECT kind, category, SUM(amount) AS total, COUNT(*) AS n FROM transactions WHERE date BETWEEN ? AND ? GROUP BY kind, category ORDER BY total DESC', [f, t]);
  const income = rows.filter((r) => r.kind === 'income').reduce((s, r) => s + r.total, 0);
  const expense = rows.filter((r) => r.kind === 'expense').reduce((s, r) => s + r.total, 0);
  return { from: f, to: t, income, expense, profit: income - expense, byCategory: rows };
}

// ---------- automations ----------
export async function addAutomation(db: Db, a: { name: string; kind: 'daily' | 'on_open'; time?: string; prompt: string }): Promise<Automation> {
  const r = await db.run('INSERT INTO automations (name, kind, time, prompt, enabled, created_at) VALUES (?, ?, ?, ?, 1, ?)', [a.name, a.kind, a.time ?? '08:00', a.prompt, now()]);
  return (await db.get<Automation>('SELECT * FROM automations WHERE id = ?', [r.lastId]))!;
}
export const listAutomations = (db: Db) => db.all<Automation>('SELECT * FROM automations ORDER BY id DESC');
export async function updateAutomation(db: Db, id: number, patch: Partial<Pick<Automation, 'enabled' | 'last_run' | 'notification_id' | 'time'>>) {
  const a = await db.get<Automation>('SELECT * FROM automations WHERE id = ?', [id]);
  if (!a) return;
  if (patch.time !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(patch.time)) throw new Error('השעה צריכה להיות בפורמט 08:00');
  await db.run('UPDATE automations SET enabled = ?, last_run = ?, notification_id = ?, time = ? WHERE id = ?',
    [patch.enabled ?? a.enabled, patch.last_run === undefined ? a.last_run : patch.last_run, patch.notification_id === undefined ? a.notification_id : patch.notification_id, patch.time ?? a.time, id]);
}
export async function deleteAutomation(db: Db, id: number) { return (await db.run('DELETE FROM automations WHERE id = ?', [id])).changes; }

// ---------- connections ----------
export const listConnections = (db: Db) => db.all<Connection>('SELECT * FROM connections ORDER BY service');
export const getConnection = (db: Db, service: string) => db.get<Connection>('SELECT * FROM connections WHERE service = ?', [service]);
export async function setConnection(db: Db, service: string, status: Connection['status'], account = '', error: string | null = null) {
  await db.run(`INSERT INTO connections (service, status, account, last_check, last_error) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(service) DO UPDATE SET status = excluded.status, account = excluded.account, last_check = excluded.last_check, last_error = excluded.last_error`, [service, status, account, now(), error]);
}

// ---------- connector usage log & honest status ----------
export async function recordConnectorUsage(db: Db, entry: { connector: string; kind?: string; action: string; ok?: boolean; latencyMs?: number; refId?: string; detail?: string }): Promise<void> {
  await db.run(
    'INSERT INTO connector_usage (connector, kind, action, ok, latency_ms, ref_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [entry.connector, entry.kind ?? 'connector', entry.action.slice(0, 120), entry.ok === false ? 0 : 1, Math.round(entry.latencyMs ?? 0), (entry.refId ?? '').slice(0, 120), (entry.detail ?? '').slice(0, 300), now()]
  );
}
export const listConnectorUsage = (db: Db, connector?: string, limit = 20) =>
  connector
    ? db.all<ConnectorUsageRow>('SELECT * FROM connector_usage WHERE connector = ? ORDER BY id DESC LIMIT ?', [connector, limit])
    : db.all<ConnectorUsageRow>('SELECT * FROM connector_usage ORDER BY id DESC LIMIT ?', [limit]);
export async function connectorUsageSummary(db: Db, connector: string): Promise<ConnectorUsageSummary> {
  const agg = await db.get<{ count: number; ok_count: number }>('SELECT COUNT(*) AS count, COALESCE(SUM(ok), 0) AS ok_count FROM connector_usage WHERE connector = ?', [connector]);
  const last = await db.get<ConnectorUsageRow>('SELECT * FROM connector_usage WHERE connector = ? ORDER BY id DESC LIMIT 1', [connector]);
  return { count: agg?.count ?? 0, okCount: agg?.ok_count ?? 0, lastAt: last?.created_at ?? null, lastAction: last?.action ?? null, lastRefId: last?.ref_id ?? null, lastLatencyMs: last ? last.latency_ms : null };
}
/** Guard: a blocked connector is NEVER counted as connected, even if a stale DB row says 'connected'. */
export function isConnectorConnected(status: Connection['status'] | string, healthStatus?: string): boolean {
  return status === 'connected' && healthStatus !== 'blocked';
}
/** Never fake "מחובר" for an unused connector: if verified but never used, report "מוכן, טרם שימש". */
export function connectorDisplayStatus(status: Connection['status'] | string, usageCount: number): { label: string; tone: 'good' | 'warn' | 'bad' | 'info' | 'neutral' } {
  if (status === 'error') return { label: 'שגיאה', tone: 'bad' };
  if (status !== 'connected') return { label: 'לא מחובר', tone: 'neutral' };
  if (usageCount <= 0) return { label: 'מוכן, טרם שימש', tone: 'info' };
  return { label: `פעיל · שימש ${usageCount} פעמים`, tone: 'good' };
}
