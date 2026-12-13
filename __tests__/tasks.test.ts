import * as repo from '../src/db/repo';
import { testDb } from './helpers';

test('new projects start as "new" and accept every plan status', async () => {
  const db = await testDb();
  const p = await repo.createProject(db, 'אתר');
  expect(p.status).toBe('new');
  for (const s of ['planning', 'waiting_approval', 'in_progress', 'testing', 'stuck', 'done', 'failed', 'paused'])
    expect((await repo.updateProject(db, p.id, { status: s }))!.status).toBe(s);
});

test('task keeps expected and actual result, files, subtasks and an activity log', async () => {
  const db = await testDb();
  const p = await repo.createProject(db, 'אתר');
  const t = await repo.createTask(db, { title: 'דף בית', project_id: p.id, expected_result: 'דף עם טופס' });
  const s = await repo.createTask(db, { title: 'טופס', parent_id: t.id });
  expect(s.project_id).toBe(p.id);
  expect((await repo.subtasks(db, t.id)).map((x) => x.id)).toEqual([s.id]);
  await repo.updateTask(db, t.id, { status: 'doing', files: 'home.html' });
  await repo.updateTask(db, t.id, { actual_result: 'דף עלה בלי טופס' });
  const log = (await repo.taskLog(db, t.id)).map((l) => l.text);
  expect(log.some((x) => x.includes('לביצוע ← בביצוע'))).toBe(true);
  expect(log.some((x) => x.includes('קבצים עודכן'))).toBe(true);
  expect(log.some((x) => x.includes('תוצאה בפועל עודכן'))).toBe(true);
  expect(log[log.length - 1]).toBe('נוצרה');
});

test('a failed task needs a reason and stays visible as stuck', async () => {
  const db = await testDb();
  const t = await repo.createTask(db, { title: 'חיבור ל־Gmail' });
  await expect(repo.updateTask(db, t.id, { status: 'failed' })).rejects.toThrow(/מה קרה/);
  await repo.updateTask(db, t.id, { status: 'failed' }, 'אין הרשאה');
  expect((await repo.getTask(db, t.id))!.status).toBe('failed');
  expect((await repo.listTasks(db, { status: 'open' })).some((x) => x.id === t.id)).toBe(true);
  expect((await repo.stuckTasks(db)).find((x) => x.id === t.id)?.reason).toMatch(/נכשלה/);
  expect((await repo.taskLog(db, t.id))[0].text).toMatch(/הערה: אין הרשאה/);
});

test('model manager usage is counted per provider with the last error', async () => {
  const db = await testDb();
  await repo.recordAiCall(db, 'gemini-flash-latest', true, 1200, null, 'gemini');
  await repo.recordAiCall(db, 'gemini-flash-latest', false, 300, 'quota', 'gemini');
  await repo.recordAiCall(db, 'groq:llama', true, 800, null, 'groq');
  const u = await repo.aiUsageByProvider(db);
  expect(u.gemini).toMatchObject({ total: 2, ok: 1, lastError: 'quota', avgLatency: 1200 });
  expect(u.groq).toMatchObject({ total: 1, ok: 1, lastError: null });
});

test('a run shows which models answered and how many attempts moved on', async () => {
  const db = await testDb();
  const from = new Date(Date.now() - 1000).toISOString();
  await repo.recordAiCall(db, 'gemini-flash-latest', false, 100, 'quota', 'gemini');
  await repo.recordAiCall(db, 'groq:llama-3.3-70b-versatile', true, 900, null, 'groq');
  const r = await repo.aiCallsBetween(db, from, new Date(Date.now() + 1000).toISOString());
  expect(r).toEqual({ answered: ['groq|llama-3.3-70b-versatile'], failed: 1 });
});

test('a long conversation keeps a summary of its earlier part', async () => {
  const db = await testDb();
  const c = await repo.createConversation(db, 'ארוכה');
  for (let i = 1; i <= 40; i++) await repo.addMessage(db, c.id, i % 2 ? 'user' : 'assistant', `הודעה ${i}`);
  const d = await repo.earlierConversationDigest(db, c.id, 30);
  expect(d).toContain('10 הודעות');
  expect(d).toContain('הודעה 1 ');
  expect(d).not.toContain('הודעה 11');
  const short = await repo.createConversation(db, 'קצרה');
  await repo.addMessage(db, short.id, 'user', 'שלום');
  expect(await repo.earlierConversationDigest(db, short.id, 30)).toBe('');
});

test("what's new lists only what changed since the last visit", async () => {
  const db = await testDb();
  const old = await repo.createTask(db, { title: 'ישנה' });
  await repo.updateTask(db, old.id, { status: 'done' });
  await new Promise((r) => setTimeout(r, 5));
  const since = new Date().toISOString();
  await new Promise((r) => setTimeout(r, 5));
  const t = await repo.createTask(db, { title: 'להתקשר לספק' });
  await repo.updateTask(db, t.id, { status: 'done' });
  await repo.createDocument(db, 'הצעת מחיר', 'md', 'x');
  await repo.createApproval(db, { run_id: null, tool: 'share_text', args: {}, summary: 'שיתוף סיכום', risk: 'always_approval' });
  const n = await repo.whatsNew(db, since);
  expect(n.done.map((x) => x.title)).toEqual(['להתקשר לספק']);
  expect(n.docs.map((d) => d.title)).toEqual(['הצעת מחיר']);
  expect(n.pending.map((a) => a.summary)).toEqual(['שיתוף סיכום']);
});

test('projects belong to a space: personal, work or business', async () => {
  const db = await testDb();
  const a = await repo.createProject(db, 'בית');
  const b = await repo.createProject(db, 'לקוח', '', 'work');
  expect(a.space).toBe('personal');
  expect(b.space).toBe('work');
  expect((await repo.updateProject(db, a.id, { space: 'business' }))!.space).toBe('business');
});
