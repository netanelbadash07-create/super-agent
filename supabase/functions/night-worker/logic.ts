// Night worker core. Plain TypeScript with injected dependencies so it runs in the
// Supabase Edge runtime (Deno) and in the app's jest tests.

export interface WorkerJob {
  id: number; account_id: string; type: string; title: string;
  payload: { goal?: string; context?: string; mock?: boolean; mockFail?: number };
  attempts: number; max_attempts: number;
  checkpoint: { plan?: string[]; outputs?: string[]; final?: unknown };
}
export interface Rpc { <T = any>(fn: string, args: Record<string, unknown>): Promise<T> }
export type Ai = (apiKey: string, prompt: string, json: boolean) => Promise<string>;
export class AiFailure extends Error { constructor(public retryable: boolean, msg: string) { super(msg); } }

export interface Deps { rpc: Rpc; ai: Ai; now: () => number; worker: string; budgetMs: number }

const MAX_STEPS = 5;

function parseJson<T>(text: string, fallback: T): T {
  const m = text.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
  try { return m ? JSON.parse(m[0]) : fallback; } catch { return fallback; }
}

/** Deterministic stand-in model used by self-tests (payload.mock). */
const mockAi: Ai = async (_k, prompt, json) => {
  if (prompt.includes('PLAN')) return JSON.stringify({ steps: ['לאסוף מידע', 'לנתח', 'לסכם'] });
  if (prompt.includes('FINAL')) return JSON.stringify({ summary: 'בדיקת עובד הלילה עברה', deliverable: '# דוח בדיקה\n\nכל השלבים בוצעו.', actions: [{ action: 'לשלוח את הדוח במייל', detail: 'פעולה חיצונית לדוגמה, מחכה לאישור', risk: 'medium' }] });
  return json ? '{}' : 'תוצאת שלב לדוגמה';
};

export async function runJob(job: WorkerJob, deps: Deps, deadline: number): Promise<'done' | 'yield' | 'retry' | 'failed'> {
  const { rpc } = deps;
  const log = (line: string) => rpc('sa_worker_log', { p_job: job.id, p_line: line });
  const goal = String(job.payload.goal ?? job.title ?? '').slice(0, 4000);
  const mock = job.type === 'selftest' || job.payload.mock === true;
  let key = '';
  if (!mock) {
    key = (await rpc<string | null>('sa_worker_ai_key', { p_account: job.account_id })) ?? '';
    if (!key) {
      await log('אין מפתח Gemini לעבודת לילה. מפעילים את זה בהגדרות האפליקציה, באזור "ענן".');
      await rpc('sa_worker_finish', { p_job: job.id, p_worker: deps.worker, p_outcome: 'failed', p_result: null, p_error: 'no_ai_key' });
      return 'failed';
    }
  }
  const ai = mock ? mockAi : deps.ai;
  if (mock && job.payload.mockFail && job.attempts <= job.payload.mockFail) {
    await log(`תקלה מדומה בניסיון ${job.attempts}`);
    const st = await rpc<string>('sa_worker_finish', { p_job: job.id, p_worker: deps.worker, p_outcome: 'retry', p_result: null, p_error: 'mock_failure' });
    return st === 'failed' ? 'failed' : 'retry';
  }
  const cp = { plan: job.checkpoint?.plan, outputs: [...(job.checkpoint?.outputs ?? [])] };
  const save = async () => {
    const ok = await rpc<boolean>('sa_worker_checkpoint', { p_job: job.id, p_worker: deps.worker, p_checkpoint: cp });
    if (!ok) throw new Error('cancelled');
  };
  const header = `מטרה: ${goal}\n${job.payload.context ? `הקשר: ${String(job.payload.context).slice(0, 4000)}\n` : ''}` +
    'אתה SUPER AGENT שעובד בלילה בשביל המשתמשת. כתוב בעברית. מותר רק עבודה פנימית: מחקר, ניתוח, כתיבה ותכנון. ' +
    'אסור לשלוח, לפרסם, לקנות או לפנות לאנשים. כל פעולה כזו מוחזרת כבקשת אישור.';
  try {
    if (!cp.plan) {
      const t = await ai(key, `${header}\nPLAN: החזר JSON בצורה {"steps": ["..."]} עם עד ${MAX_STEPS} שלבים קצרים לביצוע המטרה.`, true);
      cp.plan = (parseJson<{ steps?: string[] }>(t, {}).steps ?? []).map(String).filter(Boolean).slice(0, MAX_STEPS);
      if (!cp.plan.length) cp.plan = ['לבצע את המטרה'];
      await save();
      await log(`תוכנית: ${cp.plan.join(' · ')}`);
    }
    while (cp.outputs.length < cp.plan.length) {
      if (deps.now() > deadline) {
        await log(`נשמר אחרי ${cp.outputs.length} מתוך ${cp.plan.length} שלבים; ממשיך בסבב הבא`);
        await rpc('sa_worker_finish', { p_job: job.id, p_worker: deps.worker, p_outcome: 'yield', p_result: null, p_error: null });
        return 'yield';
      }
      const i = cp.outputs.length;
      const prev = cp.outputs.map((o, k) => `שלב ${k + 1} (${cp.plan![k]}):\n${o}`).join('\n\n').slice(-6000);
      const out = await ai(key, `${header}\nשלבים שבוצעו:\n${prev || '(אין)'}\n\nבצע עכשיו את שלב ${i + 1}: ${cp.plan[i]}. החזר את התוצר עצמו.`, false);
      cp.outputs.push(out.slice(0, 8000));
      await save();
      await log(`שלב ${i + 1} הושלם: ${cp.plan[i]}`);
    }
    const t = await ai(key, `${header}\nתוצרי השלבים:\n${cp.outputs.join('\n\n').slice(-12000)}\n\nFINAL: החזר JSON בצורה {"summary":"משפט אחד","deliverable":"מסמך Markdown מלא","actions":[{"action":"...","detail":"...","risk":"low|medium|high"}]}. ` +
      'ב-actions רק פעולות חיצוניות שהמשתמשת צריכה לאשר (שליחה, פרסום, תשלום, פנייה לאנשים). אם אין, החזר רשימה ריקה.', true);
    const fin = parseJson<{ summary?: string; deliverable?: string; actions?: { action: string; detail?: string; risk?: string }[] }>(t, {});
    const result = {
      summary: String(fin.summary ?? '').slice(0, 500) || 'העבודה הסתיימה',
      deliverable: String(fin.deliverable ?? cp.outputs.join('\n\n')).slice(0, 60000),
      actions: (fin.actions ?? []).slice(0, 10).map((a) => ({ action: String(a.action ?? '').slice(0, 300), detail: String(a.detail ?? '').slice(0, 1000), risk: ['low', 'medium', 'high'].includes(String(a.risk)) ? String(a.risk) : 'medium' })).filter((a) => a.action),
    };
    for (const a of result.actions) await rpc('sa_worker_approval', { p_job: job.id, p_action: a.action, p_detail: a.detail, p_risk: a.risk });
    await log(`הסתיים: ${result.summary}${result.actions.length ? ` · ${result.actions.length} פעולות מחכות לאישור` : ''}`);
    await rpc('sa_worker_finish', { p_job: job.id, p_worker: deps.worker, p_outcome: 'done', p_result: result, p_error: null });
    return 'done';
  } catch (e: any) {
    if (String(e?.message) === 'cancelled') return 'failed';
    const retryable = e instanceof AiFailure ? e.retryable : true;
    await log(`תקלה: ${String(e?.message ?? e).slice(0, 300)}${retryable ? ' · ננסה שוב מנקודת השמירה' : ''}`);
    const st = await rpc<string>('sa_worker_finish', { p_job: job.id, p_worker: deps.worker, p_outcome: retryable ? 'retry' : 'failed', p_result: null, p_error: String(e?.message ?? e).slice(0, 500) });
    return st === 'failed' ? 'failed' : 'retry';
  }
}

export async function workRound(deps: Deps): Promise<{ claimed: number; outcomes: string[] }> {
  const start = deps.now();
  const deadline = start + deps.budgetMs;
  const outcomes: string[] = [];
  let claimed = 0;
  while (deps.now() < deadline) {
    const jobs = await deps.rpc<WorkerJob[]>('sa_worker_claim', { p_worker: deps.worker, p_limit: 1 });
    if (!jobs.length) break;
    claimed += jobs.length;
    for (const j of jobs) outcomes.push(`${j.id}:${await runJob(j, deps, deadline)}`);
  }
  await deps.rpc('sa_worker_run', { p_kind: 'work', p_claimed: claimed, p_note: outcomes.join(',') });
  return { claimed, outcomes };
}

interface ReportInput {
  account: string; approvals_pending: number; has_ai: boolean;
  jobs: { title: string; status: string; type: string; result: { summary?: string } | null; error: string | null; attempts?: number }[];
  open_tasks: { title: string; status: string; due: string | null; updated_at?: string | null; project_id?: string | null; priority?: string | null }[];
  projects?: { id: number; name: string; status: string | null }[];
  tasks_done_since?: number; worker_runs?: number;
}

/** Night checks without AI: overdue, stuck, blocked tasks and projects with nothing left to do. */
export function nightChecks(r: ReportInput, now: number): { checks: string[]; problems: string[]; recommendations: string[] } {
  const today = new Date(now).toISOString().slice(0, 10);
  const stuckCut = new Date(now - 2 * 86400000).toISOString();
  const overdue = r.open_tasks.filter((t) => t.due && t.due.slice(0, 10) < today);
  const stuck = r.open_tasks.filter((t) => t.status === 'doing' && t.updated_at && t.updated_at < stuckCut);
  const blocked = r.open_tasks.filter((t) => t.status === 'blocked');
  const active = (r.projects ?? []).filter((p) => (p.status ?? 'active') === 'active');
  const empty = active.filter((p) => !r.open_tasks.some((t) => Number(t.project_id) === p.id));
  const failedJobs = r.jobs.filter((j) => j.status === 'failed');
  const checks = [
    `${r.open_tasks.length} משימות פתוחות נבדקו (איחורים, תקיעות וחסימות)`,
    `${active.length} פרויקטים פעילים נבדקו`,
    `${r.jobs.length} עבודות בענן נבדקו`,
  ];
  const problems = [
    ...overdue.map((t) => `באיחור: ${t.title} (היה עד ${t.due!.slice(0, 10)})`),
    ...stuck.map((t) => `תקועה: ${t.title} (בביצוע בלי עדכון יותר מיומיים)`),
    ...blocked.map((t) => `חסומה: ${t.title}`),
    ...failedJobs.map((j) => `עבודה נכשלה: ${j.title}: ${j.error === 'no_ai_key' ? 'חסר מפתח Gemini לעבודת לילה' : (j.error ?? 'תקלה')}`),
  ];
  const recommendations: string[] = [];
  if (overdue.length) recommendations.push(`לקבוע מועד חדש או לסגור ${overdue.length} משימות באיחור`);
  if (stuck.length) recommendations.push(`לבדוק מה עוצר את "${stuck[0].title}"${stuck.length > 1 ? ` ועוד ${stuck.length - 1}` : ''}`);
  if (blocked.length) recommendations.push('לשחרר את המשימות החסומות או לבטל אותן');
  for (const p of empty.slice(0, 3)) recommendations.push(`להגדיר את המשימה הבאה בפרויקט "${p.name}" (אין בו משימות פתוחות)`);
  if (failedJobs.some((j) => j.error === 'no_ai_key')) recommendations.push('להפעיל עבודת לילה עם Gemini בהגדרות › ענן ועבודת לילה');
  if (r.approvals_pending) recommendations.push(`לעבור על ${r.approvals_pending} הפעולות שמחכות לאישור`);
  const urgent = r.open_tasks.filter((t) => t.priority === '1' && !overdue.includes(t));
  if (urgent.length) recommendations.push(`להתחיל היום ב"${urgent[0].title}" (עדיפות גבוהה)`);
  return { checks, problems, recommendations };
}

export function composeReport(r: ReportInput, dayLabel: string, now = Date.now(), aiAdvice?: string): { content: string; stats: Record<string, number> } {
  const done = r.jobs.filter((j) => j.status === 'done');
  const failed = r.jobs.filter((j) => j.status === 'failed');
  const waiting = r.jobs.filter((j) => j.status === 'queued' || j.status === 'running');
  const retried = done.filter((j) => (j.attempts ?? 1) > 1);
  const c = nightChecks(r, now);
  const L: string[] = [`# דוח בוקר · ${dayLabel}`, ''];
  const quiet = !r.jobs.length && !r.open_tasks.length && !r.approvals_pending && !c.problems.length;
  L.push(quiet ? 'הלילה עבר בשקט: לא היו משימות בתור הלילה ואין משהו שמחכה לך.'
    : `הלילה הסתיימו ${done.length} עבודות${failed.length ? `, ${failed.length} נכשלו` : ''}${waiting.length ? `, ו־${waiting.length} עדיין בתור` : ''}.${r.approvals_pending ? ` ${r.approvals_pending} פעולות מחכות לאישור שלך.` : ''}`);
  L.push('', '## מה נעשה', `- עובד הלילה רץ ${r.worker_runs ?? 0} פעמים`, `- ${r.tasks_done_since ?? 0} משימות סומנו כהושלמו ב־24 השעות האחרונות`);
  if (done.length) { L.push('', '## מה הושלם'); for (const j of done.slice(0, 10)) L.push(`- ${j.title}: ${j.result?.summary ?? 'הושלם'}`); }
  if (retried.length) { L.push('', '## מה השתפר'); for (const j of retried.slice(0, 5)) L.push(`- ${j.title}: נכשל בניסיון הראשון והצליח בניסיון ${j.attempts}`); }
  L.push('', '## אילו בדיקות רצו', ...c.checks.map((x) => `- ${x}`));
  if (c.problems.length) { L.push('', '## תקלות ובעיות'); for (const p of c.problems.slice(0, 10)) L.push(`- ${p}`); }
  if (r.approvals_pending) L.push('', '## מחכה לאישור שלך', `- ${r.approvals_pending} פעולות חיצוניות שהוצעו בלילה. שום דבר לא בוצע בלי אישור.`);
  if (r.open_tasks.length) {
    const sorted = [...r.open_tasks].sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'));
    L.push('', '## משימות פתוחות להיום'); for (const t of sorted.slice(0, 7)) L.push(`- ${t.title}${t.due ? ` (עד ${t.due.slice(0, 10)})` : ''}`);
  }
  if (c.recommendations.length || aiAdvice) { L.push('', '## מה מומלץ'); for (const x of c.recommendations.slice(0, 6)) L.push(`- ${x}`); if (aiAdvice) L.push(`- ${aiAdvice.trim().replace(/\n+/g, ' ').slice(0, 400)}`); }
  return { content: L.join('\n'), stats: { done: done.length, failed: failed.length, waiting: waiting.length, approvals: r.approvals_pending, open_tasks: r.open_tasks.length, problems: c.problems.length } };
}

export async function morningRound(deps: Deps, today: string): Promise<number> {
  const since = new Date(deps.now() - 24 * 3600 * 1000).toISOString();
  const inputs = await deps.rpc<ReportInput[]>('sa_worker_report_inputs', { p_since: since });
  for (const r of inputs) {
    let advice: string | undefined;
    if (r.has_ai && (r.open_tasks.length || r.jobs.length)) {
      try {
        const key = await deps.rpc<string | null>('sa_worker_ai_key', { p_account: r.account });
        if (key) advice = await deps.ai(key, `את SUPER AGENT. כתבי בעברית משפט אחד או שניים: מה הדבר הכי חשוב לעשות היום, לפי המשימות הפתוחות: ${r.open_tasks.slice(0, 15).map((t) => `${t.title}${t.due ? ` (עד ${t.due.slice(0, 10)})` : ''}`).join('; ')}. בלי הקדמה.`, false);
      } catch { advice = undefined; }
    }
    const rep = composeReport(r, today, deps.now(), advice);
    await deps.rpc('sa_worker_save_report', { p_account: r.account, p_day: today, p_content: rep.content, p_stats: rep.stats });
  }
  await deps.rpc('sa_worker_run', { p_kind: 'morning', p_claimed: inputs.length, p_note: today });
  return inputs.length;
}

/** Gemini REST call with model fallback. */
export function geminiAi(fetchImpl: typeof fetch, models = ['gemini-flash-latest', 'gemini-flash-lite-latest']): Ai {
  return async (apiKey, prompt, json) => {
    let last: AiFailure | null = null;
    for (const m of models) {
      const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: json ? { responseMimeType: 'application/json' } : {} }),
      });
      if (res.ok) {
        const b: any = await res.json();
        const text = (b?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? '').join('');
        if (text) return text;
        last = new AiFailure(true, 'empty answer'); continue;
      }
      const body = await res.text();
      if (res.status === 400 || res.status === 401 || res.status === 403) throw new AiFailure(false, `gemini ${res.status}: ${body.slice(0, 200)}`);
      last = new AiFailure(true, `gemini ${res.status}`);
    }
    throw last ?? new AiFailure(true, 'no model answered');
  };
}
