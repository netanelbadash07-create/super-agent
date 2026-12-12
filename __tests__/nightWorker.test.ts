import { runJob, workRound, composeReport, morningRound, geminiAi, AiFailure, type WorkerJob, type Deps } from '../supabase/functions/night-worker/logic';

/** Minimal in-memory version of the worker RPCs. */
function fakeServer(jobs: (Partial<WorkerJob> & Record<string, any>)[], aiKey: string | null = 'k') {
  const state = jobs.map((j, i) => ({ id: i + 1, account_id: 'a', type: 'agent_goal', title: `job${i + 1}`, payload: {}, attempts: 0, max_attempts: 3, checkpoint: {}, status: 'queued', locked_by: null as string | null, result: null as any, error: null as any, ...j }));
  const logs: string[] = []; const approvals: any[] = []; const reports: any[] = [];
  const rpc: any = async (fn: string, a: any) => {
    const j = state.find((x) => x.id === a.p_job);
    switch (fn) {
      case 'sa_worker_claim': { const q = state.filter((x) => x.status === 'queued').slice(0, a.p_limit); q.forEach((x) => { x.status = 'running'; x.locked_by = a.p_worker; x.attempts++; }); return q.map((x) => ({ ...x, checkpoint: JSON.parse(JSON.stringify(x.checkpoint)) })); }
      case 'sa_worker_ai_key': return aiKey;
      case 'sa_worker_log': logs.push(a.p_line); return null;
      case 'sa_worker_checkpoint': if (j!.status !== 'running') return false; j!.checkpoint = JSON.parse(JSON.stringify(a.p_checkpoint)); return true;
      case 'sa_worker_approval': approvals.push(a); return approvals.length;
      case 'sa_worker_finish': {
        const st = a.p_outcome === 'done' ? 'done' : a.p_outcome === 'yield' ? 'queued' : a.p_outcome === 'retry' && j!.attempts < j!.max_attempts ? 'queued' : 'failed';
        if (a.p_outcome === 'yield') j!.attempts--;
        Object.assign(j!, { status: st, result: a.p_result ?? j!.result, error: a.p_error, locked_by: null }); return st;
      }
      case 'sa_worker_run': return null;
      case 'sa_worker_report_inputs': return [{ account: 'a', approvals_pending: approvals.length, has_ai: true, jobs: state.map((x) => ({ title: x.title, status: x.status, type: x.type, result: x.result, error: x.error })), open_tasks: [{ title: 'להגיש דוח', status: 'todo', due: '2026-12-13' }] }];
      case 'sa_worker_save_report': reports.push(a); return null;
    }
    throw new Error(`unexpected rpc ${fn}`);
  };
  return { rpc, state, logs, approvals, reports };
}

const scriptedAi = (calls: string[]) => async (_k: string, prompt: string) => {
  calls.push(prompt);
  if (prompt.includes('PLAN')) return '{"steps":["א","ב","ג"]}';
  if (prompt.includes('FINAL')) return '```json\n{"summary":"סוכם","deliverable":"# תוצר","actions":[{"action":"לפרסם פוסט","detail":"באינסטגרם","risk":"high"}]}\n```';
  return 'תוצר שלב';
};

describe('night worker', () => {
  test('plans, runs every step with checkpoints, and turns outside actions into approvals', async () => {
    const s = fakeServer([{ payload: { goal: 'לחקור מתחרים' } }]);
    const calls: string[] = [];
    let t = 0;
    const deps: Deps = { rpc: s.rpc, ai: scriptedAi(calls), now: () => t, worker: 'w1', budgetMs: 1000 };
    const r = await workRound(deps);
    expect(r.outcomes).toEqual(['1:done']);
    expect(s.state[0].status).toBe('done');
    expect(s.state[0].result.deliverable).toBe('# תוצר');
    expect(s.approvals).toEqual([expect.objectContaining({ p_action: 'לפרסם פוסט', p_risk: 'high' })]);
    expect(calls).toHaveLength(5); // plan + 3 steps + final
    expect(calls[0]).toContain('אסור לשלוח');
  });

  test('when time runs out it saves and continues from the same step next round', async () => {
    const s = fakeServer([{ payload: { goal: 'מטרה ארוכה' } }]);
    const calls: string[] = [];
    let t = 0;
    const ai = async (k: string, p: string, j: boolean) => { t += 400; return scriptedAi(calls)(k, p); };
    const deps: Deps = { rpc: s.rpc, ai: ai as any, now: () => t, worker: 'w1', budgetMs: 1000 };
    expect((await workRound(deps)).outcomes).toEqual(['1:yield']);
    expect(s.state[0].status).toBe('queued');
    const doneSteps = (s.state[0].checkpoint as any).outputs.length;
    expect(doneSteps).toBeGreaterThan(0);
    t = 0;
    expect((await workRound({ ...deps, worker: 'w2' })).outcomes).toEqual(['1:done']);
    // the plan was made once and no step ran twice
    expect(calls.filter((c) => c.includes('PLAN'))).toHaveLength(1);
    expect(calls.filter((c) => c.includes('בצע עכשיו'))).toHaveLength(3);
    expect(s.state[0].attempts).toBe(1);
  });

  test('temporary AI errors retry, a bad key fails at once, no key fails with a clear reason', async () => {
    const s = fakeServer([{ payload: { goal: 'x' } }]);
    const flaky = async () => { throw new AiFailure(true, 'gemini 503'); };
    const deps: Deps = { rpc: s.rpc, ai: flaky as any, now: () => 0, worker: 'w', budgetMs: 1000 };
    expect(await runJob((await s.rpc('sa_worker_claim', { p_worker: 'w', p_limit: 1 }))[0], deps, 1000)).toBe('retry');
    expect(s.state[0].status).toBe('queued');

    const s2 = fakeServer([{ payload: { goal: 'x' } }]);
    const bad = async () => { throw new AiFailure(false, 'gemini 400: API key not valid'); };
    await workRound({ ...deps, rpc: s2.rpc, ai: bad as any });
    expect(s2.state[0].status).toBe('failed');

    const s3 = fakeServer([{ payload: { goal: 'x' } }], null);
    await workRound({ ...deps, rpc: s3.rpc });
    expect(s3.state[0]).toMatchObject({ status: 'failed', error: 'no_ai_key' });
    expect(s3.logs.join(' ')).toContain('אין מפתח Gemini');
  });

  test('a cancelled job stops at the next checkpoint', async () => {
    const s = fakeServer([{ payload: { goal: 'x' } }]);
    const ai = async (k: string, p: string) => { s.state[0].status = 'cancelled'; return scriptedAi([])(k, p); };
    await workRound({ rpc: s.rpc, ai: ai as any, now: () => 0, worker: 'w', budgetMs: 1000 });
    expect(s.state[0].status).toBe('cancelled');
    expect(s.state[0].result).toBeNull();
  });

  test('morning report in Hebrew with what finished, what failed and today\'s tasks', async () => {
    const s = fakeServer([{ status: 'done', result: { summary: 'נמצאו 5 מתחרים' }, title: 'מחקר מתחרים' }, { status: 'failed', error: 'no_ai_key', title: 'סיכום' }]);
    s.approvals.push({});
    expect(await morningRound({ rpc: s.rpc, ai: null as any, now: () => Date.parse('2026-12-13T05:00:00Z'), worker: 'w', budgetMs: 1 }, '2026-12-13')).toBe(1);
    const c = s.reports[0].p_content as string;
    expect(c).toContain('דוח בוקר · 2026-12-13');
    expect(c).toContain('מחקר מתחרים: נמצאו 5 מתחרים');
    expect(c).toContain('חסר מפתח Gemini');
    expect(c).toContain('1 פעולות מחכות לאישור');
    expect(c).toContain('להגיש דוח (עד 2026-12-13)');
    for (const h of ['## מה נעשה', '## מה הושלם', '## אילו בדיקות רצו', '## תקלות ובעיות', '## מחכה לאישור שלך', '## מה מומלץ']) expect(c).toContain(h);
    expect(composeReport({ account: 'a', approvals_pending: 0, has_ai: false, jobs: [], open_tasks: [] }, 'd').content).toContain('הלילה עבר בשקט');
    const now = Date.parse('2026-12-13T05:00:00Z');
    const r = composeReport({ account: 'a', approvals_pending: 0, has_ai: false, projects: [{ id: 1, name: 'מאפייה', status: 'active' }, { id: 2, name: 'אתר', status: 'active' }],
      jobs: [{ title: 'מחקר', status: 'done', type: 'agent_goal', result: { summary: 'הושלם' }, error: null, attempts: 2 }],
      open_tasks: [{ title: 'לשלוח חשבונית', status: 'todo', due: '2026-12-10', project_id: '1' }, { title: 'לעצב לוגו', status: 'doing', due: null, updated_at: '2026-12-09T00:00:00Z', project_id: '1' }, { title: 'דחוף', status: 'todo', due: null, priority: '1', project_id: '1' }] }, 'd', now, 'להתחיל בחשבונית');
    expect(r.content).toContain('באיחור: לשלוח חשבונית');
    expect(r.content).toContain('תקועה: לעצב לוגו');
    expect(r.content).toContain('להגדיר את המשימה הבאה בפרויקט "אתר"');
    expect(r.content).toContain('## מה השתפר');
    expect(r.content).toContain('להתחיל היום ב"דחוף"');
    expect(r.content).toContain('להתחיל בחשבונית');
    expect(r.stats.problems).toBe(2);
  });

  test('Gemini adapter falls back to the second model on overload', async () => {
    const seen: string[] = [];
    const f: any = async (url: string) => { seen.push(url); return url.includes('lite') ? { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'שלום' }] } }] }) } : { ok: false, status: 503, text: async () => 'busy' }; };
    expect(await geminiAi(f)('k', 'p', false)).toBe('שלום');
    expect(seen).toHaveLength(2);
  });
});
