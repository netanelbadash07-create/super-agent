import * as repo from '../db/repo';
import { startRun, resumeRun, decideApproval, cancelApproval } from '../agent/agent';
import { requireApprover } from './privacy';
import type { Part } from '../ai/gemini';
import { agentDeps, incognitoEngine, initServices, kickJobs, loadSettings } from './services';
import { emitChange } from './bus';

const controllers = new Map<number, AbortController>();

/** Send a user message and let the agent work. The answer is written into the conversation. */
export async function sendToAgent(conversationId: number, text: string, attachments: Part[] = [], attachmentNames: string[] = []) {
  const db = await initServices();
  const shown = attachmentNames.length ? `${text}\n📎 ${attachmentNames.join(', ')}` : text;
  await repo.addMessage(db, conversationId, 'user', shown);
  emitChange();
  const ctrl = new AbortController();
  try {
    const out = await startRun(await agentDeps(ctrl.signal), conversationId, text, attachments);
    controllers.set(out.runId, ctrl);
    await repo.addMessage(db, conversationId, 'assistant', out.text || '(אין תשובה)', out.runId);
    await repo.logActivity(db, 'agent', `${out.status === 'done' ? 'הושלמה' : he(out.status)} משימה: ${text.slice(0, 80)}`);
    return out;
  } finally {
    emitChange();
    kickJobs();
  }
}

const he = (s: string) => ({ waiting_approval: 'ממתינה לאישור', failed: 'נכשלה', cancelled: 'בוטלה' } as Record<string, string>)[s] ?? s;

/** Resume a failed run from its saved state; the DB claim prevents duplicate workers. */
export async function resumeAgentRun(runId: number, opts: { renew?: boolean } = {}) {
  const db = await initServices();
  if (opts.renew) await repo.renewRunGenerations(db, runId);
  const ctrl = new AbortController();
  try {
    const out = await resumeRun(await agentDeps(ctrl.signal), runId);
    if (!out) return null;
    controllers.set(runId, ctrl);
    const run = await repo.getRun(db, runId);
    if (run?.conversation_id && out.text) await repo.addMessage(db, run.conversation_id, 'assistant', out.text, runId);
    await repo.logActivity(db, 'agent', `${out.status === 'done' ? 'הושלמה' : he(out.status)} חידוש ריצה #${runId}: ${run?.goal.slice(0, 80) ?? ''}`);
    return out;
  } finally {
    emitChange();
    kickJobs();
  }
}

/** Approve or reject an action; the agent then continues and its answer is added to the conversation. */
export async function resolveApproval(approvalId: number, approve: boolean, decidedBy: string, changeRequest?: string) {
  const db = await initServices();
  const ap = await repo.getApproval(db, approvalId);
  if (changeRequest?.trim() && ap?.run_id) {
    const run = await repo.getRun(db, ap.run_id);
    if (run?.conversation_id) await repo.addMessage(db, run.conversation_id, 'user', `שינוי לפני אישור: ${changeRequest.trim()}`);
  }
  const out = await decideApproval(await agentDeps(), approvalId, approve, decidedBy, changeRequest);
  if (out?.text && ap?.run_id) {
    const run = await repo.getRun(db, ap.run_id);
    if (run?.conversation_id) await repo.addMessage(db, run.conversation_id, 'assistant', out.text, ap.run_id);
  }
  emitChange();
  kickJobs();
  return out;
}

/** Who is deciding. Stored locally only (settings are not synced); required, never defaulted. */
export async function rememberApprover(name: string): Promise<string> {
  const who = requireApprover(name);
  await repo.setSetting(await initServices(), 'approver_name', who.label);
  return who.label;
}
export async function savedApprover(): Promise<string> {
  return repo.getSetting(await initServices(), 'approver_name', '');
}

/** Cancel a pending approval (distinct from rejecting it). */
export async function cancelPendingApproval(approvalId: number, decidedBy: string) {
  const db = await initServices();
  const ok = await cancelApproval(db, approvalId, decidedBy);
  emitChange();
  return ok;
}

/** Incognito: one direct model call. No message, run, step, memory, activity or sync row is written.
 *  The text still goes to the chosen AI provider to get an answer; tools are not offered. */
export async function sendIncognito(history: { role: 'user' | 'assistant'; text: string }[], text: string): Promise<string> {
  await loadSettings();
  const contents = [...history.map((m) => ({ role: m.role === 'user' ? 'user' as const : 'model' as const, parts: [{ text: m.text }] })),
    { role: 'user' as const, parts: [{ text }] }];
  const res = await incognitoEngine().generate({ system: 'מצב חסוי: ענה ישירות. אין כלים, אין זיכרון ואין שמירה.', contents, tools: [], temperature: 0.35, maxOutputTokens: 3000 });
  return res.text;
}
