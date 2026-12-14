import * as repo from '../src/db/repo';
import { testDb } from './helpers';
import { TOOL_MAP } from '../src/agent/tools';

test('task manager: order, waiting on dependencies, role suggestion, and no start before dependencies', async () => {
  const db = await testDb();
  const design = await repo.createTask(db, { title: 'עיצוב מסך הלקוחות', priority: 2 });
  const code = await repo.createTask(db, { title: 'פיתוח מסך הלקוחות', priority: 1, depends_on: [design.id] });
  const urgent = await repo.createTask(db, { title: 'בדיקת באג בהתחברות', priority: 1, assignee: 'qa' });
  const later = await repo.createTask(db, { title: 'מחקר מתחרים', priority: 3, due: '2026-12-20' });
  const q = await repo.taskQueue(db);
  expect(q.ready.map((t) => t.id)).toEqual([urgent.id, design.id, later.id]);
  expect(q.waiting).toEqual([expect.objectContaining({ id: code.id, blockers: [design.id] })]);
  expect(Object.fromEntries(q.unassigned.map((t) => [t.id, t.suggested]))).toEqual({ [design.id]: 'designer', [later.id]: 'researcher' });
  await expect(repo.updateTask(db, code.id, { status: 'doing' })).rejects.toThrow('אי אפשר להתחיל');
  await repo.updateTask(db, design.id, { status: 'done' });
  expect((await repo.taskQueue(db)).waiting).toHaveLength(0);
  expect((await repo.updateTask(db, code.id, { status: 'doing' }))!.status).toBe('doing');
  expect((await repo.taskQueue(db)).ready[0].id).toBe(code.id);
});

test('hand_task_to_specialist runs the right role, logs the 7-part report and does not mark it done', async () => {
  const db = await testDb();
  const t = await repo.createTask(db, { title: 'עיצוב מסך הבית', expected_result: 'שרטוט של 3 אזורים' });
  let system = '';
  const report = 'מה בדקתי: את המסך\nמה ביצעתי: שרטוט\nקבצים ששיניתי: אין\nהתוצאה: 3 אזורים\nבדיקות שעברו: אין\nמה נכשל: כלום\nמה עדיין חסר: אישור';
  const ctx: any = { db, device: {}, runId: null, engine: () => ({ generate: async (r: any) => { system = r.system; return { text: report }; } }) };
  const r = await TOOL_MAP.hand_task_to_specialist.execute({ id: t.id }, ctx);
  expect(r.ok && r.verified).toBe(true);
  expect(system).toContain('מעצב');
  const after = await repo.getTask(db, t.id);
  expect(after).toMatchObject({ status: 'doing', assignee: 'designer' });
  expect((await repo.taskLog(db, t.id)).some((l) => l.text.includes('מה עדיין חסר: אישור'))).toBe(true);
  const review = await TOOL_MAP.task_manager_review.execute({}, ctx);
  expect((review.data as any).next[0]).toMatchObject({ id: t.id, status: 'doing' });
});

test('milestones: marked by the agent or by hand, ordered by date, with progress of the tasks before them', async () => {
  const db = await testDb();
  const p = await repo.createProject(db, 'חנות אונליין', 'לפתוח חנות');
  const ctx: any = { db };
  const a = await repo.createTask(db, { title: 'עיצוב', project_id: p.id });
  const b = await repo.createTask(db, { title: 'פיתוח', project_id: p.id });
  const r = await TOOL_MAP.create_task.execute({ title: 'גרסה ראשונה באוויר', project_id: p.id, depends_on: [a.id, b.id], due: '2026-12-17', milestone: true }, ctx);
  expect(r.ok).toBe(true);
  const late = await repo.createTask(db, { title: 'השקה', project_id: p.id, due: '2026-12-30' });
  await repo.updateTask(db, late.id, { milestone: 1 });
  await repo.updateTask(db, a.id, { status: 'done' });
  const ms = await repo.projectMilestones(db, p.id);
  expect(ms.map((m) => m.task.title)).toEqual(['גרסה ראשונה באוויר', 'השקה']);
  expect(ms[0]).toEqual(expect.objectContaining({ doneBefore: 1, totalBefore: 2, reached: false }));
  expect((await repo.taskLog(db, late.id))[0].text).toContain('אבן דרך');
  await TOOL_MAP.update_task.execute({ id: late.id, milestone: false }, ctx);
  expect(await repo.projectMilestones(db, p.id)).toHaveLength(1);
});

test('a specialist answers with the model chosen for its role', async () => {
  const db = await testDb();
  const used: string[] = [];
  const ctx: any = { db, engine: () => ({ generate: async () => { used.push('chat'); return { text: 'מודל הצ׳אט' }; } }), engineFor: (r: string) => ({ generate: async () => { used.push(r); return { text: `תשובה של ${r}` }; } }) };
  const r = await TOOL_MAP.consult_specialist.execute({ role: 'designer', request: 'צבעים למסך הבית' }, ctx);
  expect(r.ok).toBe(true);
  expect(used).toEqual(['designer']);
  await TOOL_MAP.team_review.execute({ task: 'תכנון', roles: ['planner', 'qa'] }, ctx);
  expect(used.slice(1).sort()).toEqual(['manager', 'planner', 'qa']);
});
