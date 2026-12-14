import type { Db, AgentStep } from '../db/types';
import * as repo from '../db/repo';
import { AiError, trimHistory, type Content, type Part } from '../ai/gemini';
import { MAIN_AGENT_SYSTEM } from './roles';
import { TOOL_MAP, declarations, decide, levelOf, type ToolContext, type ToolResult } from './tools';
import type { PhoneMode } from './device';

export interface AgentDeps extends Omit<ToolContext, 'runId'> {
  phoneMode: PhoneMode;
  autoAllowed: string[];
  maxSteps?: number;
  onUpdate?: (runId: number) => void;
}

export interface RunOutcome { runId: number; status: 'done' | 'waiting_approval' | 'failed' | 'cancelled'; text: string }

async function systemPrompt(db: Db, goal: string, conversationId: number | null = null): Promise<string> {
  const conv = conversationId != null ? await repo.getConversation(db, conversationId) : null;
  const projectId = conv?.project_id ?? undefined;
  const project = projectId != null ? await repo.getProject(db, projectId) : null;
  const mems = await repo.searchMemories(db, goal, 8, projectId);
  const prefs = (await repo.listMemories(db)).filter((m) => m.kind === 'preference' && (projectId == null || m.project_id == null || m.project_id === projectId)).slice(0, 10);
  const all = [...new Map([...prefs, ...mems].map((m) => [m.id, m])).values()];
  const openTasks = (await repo.listTasks(db, projectId != null ? { status: 'open', project_id: projectId } : { status: 'open' })).slice(0, 15);
  const projects = (await repo.listProjects(db)).slice(0, 10);
  const today = new Date();
  return [
    MAIN_AGENT_SYSTEM,
    project ? `\nהשיחה הזו שייכת לפרויקט #${project.id} "${project.name}" (מרחב: ${({ personal: 'אישי', work: 'עבודה', business: 'עסק' } as Record<string, string>)[project.space] ?? 'אישי'})${project.goal ? ` (מטרה: ${project.goal})` : ''}. אל תערבב מידע ממרחב אחר. התמקד בו; זיכרון ששייך רק לפרויקט הזה שומרים עם project_id=${project.id}.` : '',
    `\nהיום: ${today.toLocaleDateString('he-IL', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })} ${today.toTimeString().slice(0, 5)}.`,
    all.length ? `\nזיכרון רלוונטי:\n${all.map((m) => `- (${m.kind}) ${m.content}`).join('\n')}` : '',
    projects.length ? `\nפרויקטים: ${projects.map((p) => `#${p.id} ${p.name}`).join(', ')}` : '',
    openTasks.length ? `\nמשימות פתוחות: ${openTasks.map((t) => `#${t.id} ${t.title} (${t.status})`).join('; ')}` : '',
  ].join('');
}

function toolResultPayload(r: ToolResult): Record<string, unknown> {
  const data = r.data === undefined ? undefined : JSON.parse(JSON.stringify(r.data, (_k, v) => (typeof v === 'string' && v.length > 6000 ? v.slice(0, 6000) + '…' : v)));
  return { ok: r.ok, message: r.message, verified: r.verified, verify_detail: r.verifyDetail, data };
}

/** Start a new run for a user request. */
export async function startRun(deps: AgentDeps, conversationId: number | null, userText: string, attachments: Part[] = []): Promise<RunOutcome> {
  const run = await repo.createRun(deps.db, userText, conversationId);
  const history: Content[] = [];
  if (conversationId != null) {
    const msgs = await repo.listMessages(deps.db, conversationId, 30);
    const digest = await repo.earlierConversationDigest(deps.db, conversationId, 30);
    if (digest) history.push({ role: 'user', parts: [{ text: digest }] }, { role: 'model', parts: [{ text: 'הבנתי את ההקשר הקודם.' }] });
    for (const m of msgs) {
      if (m.role === 'system') continue;
      history.push({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.text }] });
    }
    // The newest user message is the request itself; it is added below with attachments.
    if (history.length && history[history.length - 1].role === 'user' && msgs[msgs.length - 1]?.text === userText) history.pop();
  }
  history.push({ role: 'user', parts: [...attachments, { text: userText }] });
  await repo.updateRun(deps.db, run.id, { state: JSON.stringify(trimHistory(mergeRoles(history), 50000)) });
  return continueRun(deps, run.id);
}

// Gemini wants alternating turns; merge consecutive same-role text turns.
function mergeRoles(cs: Content[]): Content[] {
  const out: Content[] = [];
  for (const c of cs) {
    const last = out[out.length - 1];
    if (last && last.role === c.role && !c.parts.some((p) => p.functionResponse || p.functionCall) && !last.parts.some((p) => p.functionResponse || p.functionCall)) {
      last.parts.push(...c.parts);
    } else out.push({ role: c.role, parts: [...c.parts] });
  }
  return out;
}

/** Run the loop until the model gives a final answer, needs approval, fails or is cancelled. Safe to call again after a restart. */
export async function continueRun(deps: AgentDeps, runId: number): Promise<RunOutcome> {
  const db = deps.db;
  const maxSteps = deps.maxSteps ?? 12;
  const ctx: ToolContext = { ...deps, runId };
  const run = await repo.getRun(db, runId);
  if (!run) throw new Error('run not found');
  let state: Content[] = JSON.parse(run.state || '[]');
  await repo.updateRun(db, runId, { status: 'running', error: null });
  const system = await systemPrompt(db, run.goal, run.conversation_id);

  for (let step = 0; step < maxSteps; step++) {
    const fresh = await repo.getRun(db, runId);
    if (fresh?.status === 'cancelled' || deps.signal?.aborted) {
      await repo.updateRun(db, runId, { status: 'cancelled' });
      return { runId, status: 'cancelled', text: 'המשימה בוטלה.' };
    }
    let res;
    try {
      res = await deps.engine().generate({ system, contents: trimHistory(state, 60000), tools: declarations(), temperature: 0.3 });
    } catch (e) {
      const msg = e instanceof AiError ? e.hebrew : 'תקלה לא צפויה במנוע ה־AI.';
      await repo.addStep(db, { run_id: runId, kind: 'error', tool: null, input: '', output: msg, ok: 0, verified: 0, detail: e instanceof AiError ? `${e.kind} ${e.detail}`.slice(0, 500) : String(e) });
      const status = e instanceof AiError && e.kind === 'cancelled' ? 'cancelled' : 'failed';
      await repo.updateRun(db, runId, { status, error: msg, state: JSON.stringify(state) });
      deps.onUpdate?.(runId);
      return { runId, status, text: msg };
    }
    state.push(res.content);

    if (!res.functionCalls.length) {
      const pending = (await repo.listApprovals(db, 'pending')).filter((a) => a.run_id === runId);
      const status = pending.length ? 'waiting_approval' : 'done';
      // Work of several steps always ends with the report, built from what the tools actually returned.
      const text = withRunReport(res.text, run.goal, await repo.listSteps(db, runId), pending.map((a) => a.summary));
      await repo.addStep(db, { run_id: runId, kind: 'answer', tool: null, input: '', output: text, ok: 1, verified: 0, detail: res.model });
      await repo.updateRun(db, runId, { status, state: JSON.stringify(state) });
      deps.onUpdate?.(runId);
      return { runId, status, text };
    }

    const responses: Part[] = [];
    for (const call of res.functionCalls) {
      const tool = TOOL_MAP[call.name];
      const input = JSON.stringify(call.args).slice(0, 4000);
      let payload: Record<string, unknown>;
      if (!tool) {
        payload = { ok: false, message: `אין כלי בשם ${call.name}` };
        await repo.addStep(db, { run_id: runId, kind: 'tool', tool: call.name, input, output: String(payload.message), ok: 0, verified: 0, detail: '' });
      } else {
        const d = decide(tool, deps.phoneMode, deps.autoAllowed);
        if (d === 'blocked') {
          payload = { ok: false, status: 'blocked', message: 'השליטה בטלפון במצב צפייה בלבד. המשתמשת יכולה לשנות זאת בהגדרות.' };
          await repo.addStep(db, { run_id: runId, kind: 'blocked', tool: call.name, input, output: String(payload.message), ok: 0, verified: 0, detail: '' });
        } else if (d === 'ask') {
          const summary = tool.summarize ? tool.summarize(call.args) : tool.label;
          const ap = await repo.createApproval(db, { run_id: runId, tool: call.name, args: call.args, summary, risk: tool.risk, level: levelOf(tool), impact: tool.impact ? tool.impact(call.args) : '' });
          payload = { ok: true, status: 'waiting_approval', approval_id: ap.id, message: `הפעולה "${summary}" ממתינה לאישור המשתמשת ולא בוצעה עדיין.` };
          await repo.addStep(db, { run_id: runId, kind: 'approval', tool: call.name, input, output: summary, ok: 1, verified: 0, detail: `approval #${ap.id}` });
        } else {
          let r: ToolResult;
          try { r = await tool.execute(call.args, ctx); } catch (e: any) { r = { ok: false, message: e instanceof AiError ? e.hebrew : `הכלי נכשל: ${e?.message ?? e}`, verified: false, verifyDetail: '' }; }
          payload = toolResultPayload(r);
          await repo.addStep(db, { run_id: runId, kind: 'tool', tool: call.name, input, output: r.message, ok: r.ok ? 1 : 0, verified: r.verified ? 1 : 0, detail: r.verifyDetail });
        }
      }
      responses.push({ functionResponse: { name: call.name, response: payload, ...(call.id ? { id: call.id } : {}) } });
    }
    state.push({ role: 'user', parts: responses });
    await repo.updateRun(db, runId, { state: JSON.stringify(state) });
    deps.onUpdate?.(runId);
  }
  const msg = 'הגעתי למספר הצעדים המרבי למשימה הזו. אפשר לבקש ממני להמשיך.';
  await repo.updateRun(db, runId, { status: 'failed', error: msg, state: JSON.stringify(state) });
  return { runId, status: 'failed', text: msg };
}

/** The user approved or rejected an action. Approved actions run now; then the agent continues. */
export async function decideApproval(deps: AgentDeps, approvalId: number, approve: boolean, decidedBy = 'מיטל', changeRequest?: string): Promise<RunOutcome | null> {
  const db = deps.db;
  const ap = await repo.getApproval(db, approvalId);
  if (!ap || ap.status !== 'pending') return null;
  const tool = TOOL_MAP[ap.tool];
  let note: string;
  if (!approve || !tool) {
    const change = (changeRequest ?? '').trim();
    await repo.setApprovalStatus(db, approvalId, 'rejected', change ? `ביקשה שינוי: ${change}` : undefined, decidedBy);
    note = change
      ? `[מערכת] המשתמשת לא אישרה את "${ap.summary}" כמו שהוא וביקשה שינוי: "${change}". הפעולה לא בוצעה. הכן את הפעולה מחדש עם השינוי ובקש אישור שוב.`
      : `[מערכת] המשתמשת דחתה את הפעולה "${ap.summary}". היא לא בוצעה.`;
    if (ap.run_id) await repo.addStep(db, { run_id: ap.run_id, kind: 'rejected', tool: ap.tool, input: ap.args, output: ap.summary, ok: 0, verified: 0, detail: '' });
  } else {
    await repo.setApprovalStatus(db, approvalId, 'approved', undefined, decidedBy);
    let r: ToolResult;
    try { r = await tool.execute(JSON.parse(ap.args), { ...deps, runId: ap.run_id }); } catch (e: any) { r = { ok: false, message: String(e?.message ?? e), verified: false, verifyDetail: '' }; }
    await repo.setApprovalStatus(db, approvalId, r.ok ? 'executed' : 'failed', r.message);
    if (ap.run_id) await repo.addStep(db, { run_id: ap.run_id, kind: 'tool', tool: ap.tool, input: ap.args, output: r.message, ok: r.ok ? 1 : 0, verified: r.verified ? 1 : 0, detail: r.verifyDetail });
    note = `[מערכת] המשתמשת אישרה את "${ap.summary}". תוצאה: ${r.ok ? 'הצליח' : 'נכשל'} - ${r.message}${r.verified ? ' (אומת)' : ''}.`;
  }
  await repo.logActivity(db, 'approval', `${approve ? 'אושר' : (changeRequest ?? '').trim() ? 'התבקש שינוי' : 'נדחה'}: ${ap.summary}`);
  if (!ap.run_id) return null;
  const run = await repo.getRun(db, ap.run_id);
  if (!run || run.status === 'cancelled') return null;
  const stillPending = (await repo.listApprovals(db, 'pending')).some((a) => a.run_id === ap.run_id);
  const state: Content[] = JSON.parse(run.state || '[]');
  state.push({ role: 'user', parts: [{ text: note + (stillPending ? ' יש עוד פעולות שממתינות לאישור.' : ' המשך את המשימה ודווח.') }] });
  await repo.updateRun(db, ap.run_id, { state: JSON.stringify(state) });
  if (stillPending) return { runId: ap.run_id, status: 'waiting_approval', text: '' };
  return continueRun(deps, ap.run_id);
}

export async function cancelRun(db: Db, runId: number) {
  await repo.updateRun(db, runId, { status: 'cancelled' });
  for (const a of await repo.listApprovals(db, 'pending')) if (a.run_id === runId) await repo.setApprovalStatus(db, a.id, 'rejected', 'בוטל עם המשימה');
}


const INTERNAL = new Set(['set_plan', 'update_plan_step']);
/** The 9-line report from the run's own records: done-and-verified, partial, failed, waiting for approval.
 *  Added only when the work took two tools or more and the model did not write the report itself. */
export function withRunReport(answer: string, goal: string, steps: AgentStep[], pending: string[]): string {
  const tools = steps.filter((s) => (s.kind === 'tool' || s.kind === 'approval' || s.kind === 'blocked') && s.tool && !INTERNAL.has(s.tool));
  if (tools.length < 2 || (/מה בוצע:/.test(answer) && /הצעד הבא:/.test(answer))) return answer;
  const name = (s: AgentStep) => TOOL_MAP[s.tool!]?.label ?? s.tool!;
  const line = (s: AgentStep) => `${name(s)}${s.output ? ` (${s.output.replace(/\s+/g, ' ').slice(0, 80)})` : ''}`;
  const verified = tools.filter((s) => s.kind === 'tool' && s.ok && s.verified);
  const partial = tools.filter((s) => s.kind === 'tool' && s.ok && !s.verified);
  const failed = tools.filter((s) => (s.kind === 'tool' && !s.ok) || s.kind === 'blocked');
  const join = (xs: AgentStep[]) => (xs.length ? xs.map(line).join('; ') : 'אין');
  const report = [
    `מטרה: ${goal.replace(/\s+/g, ' ').slice(0, 160)}`,
    `מה בוצע: ${tools.filter((s) => s.kind === 'tool' && s.ok).map(name).join(', ') || 'שום פעולה לא הושלמה'}`,
    `הושלם ונבדק: ${join(verified)}`,
    `חלקי: ${join(partial)}`,
    `נכשל: ${join(failed)}`,
    `נשאר: ${pending.length || failed.length ? [...pending.map((p) => `לאשר: ${p}`), ...failed.map((s) => `לטפל ב${name(s)}`)].join('; ') : 'אין'}`,
    `נדרש אישור: ${pending.length ? `כן, ${pending.join('; ')}` : 'לא'}`,
    'עלות: 0 ש״ח',
    `הצעד הבא: ${pending.length ? 'לאשר או לדחות את מה שממתין במסך הבקרה' : failed.length ? 'לבדוק מה נכשל ולנסות שוב' : 'אין צורך בפעולה'}`,
  ];
  return `${answer.trim()}\n\n${report.join('\n')}`.trim();
}
