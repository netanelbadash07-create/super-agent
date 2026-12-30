import type { Db } from '../db/types';
import * as repo from '../db/repo';
import type { CloudClient } from './client';

export interface CloudJob {
  id: number; type: string; title: string; status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
  attempts: number; max_attempts: number; result: { summary?: string; deliverable?: string; actions?: { action: string; detail: string; risk: string }[] } | null;
  error: string | null; run_after: string; created_at: string; updated_at: string; log: string[];
}
export interface MorningReport { day: string; content: string; stats: Record<string, number>; created_at: string }
export interface CloudStatus { server_time: string; records: number; jobs_queued: number; jobs_done: number; approvals_pending: number; ai_key_set: boolean; night_enabled: boolean; last_worker: string | null }

/** Tonight at 22:00 Israel time (or now, if it's already night). Returns ISO. */
export function nextNightStart(now = new Date()): string {
  const israel = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Jerusalem' }));
  const h = israel.getHours();
  if (h >= 22 || h < 6) return now.toISOString();
  const diffMs = ((22 - h) * 60 - israel.getMinutes()) * 60000;
  return new Date(now.getTime() + diffMs).toISOString();
}

export async function enqueueNight(cloud: CloudClient, goal: string, opts: { type?: 'agent_goal' | 'research' | 'summary'; now?: boolean; context?: string } = {}): Promise<number> {
  const title = goal.split('\n')[0].slice(0, 120);
  return cloud.rpc<number>('sa_enqueue', {
    p_type: opts.type ?? 'agent_goal', p_title: title,
    p_payload: { goal, context: opts.context ?? '' },
    p_run_after: opts.now ? null : nextNightStart(),
  });
}

export const listCloudJobs = (cloud: CloudClient) => cloud.rpc<CloudJob[]>('sa_jobs', { p_limit: 30 });
export const cancelCloudJob = (cloud: CloudClient, id: number) => cloud.rpc<boolean>('sa_cancel_job', { p_job: id });
export const cloudStatus = (cloud: CloudClient) => cloud.rpc<CloudStatus>('sa_status', {});
export const latestMorningReport = (cloud: CloudClient) => cloud.rpc<MorningReport | null>('sa_morning_report', { p_day: null });
export interface CloudApproval { id: number; job_id: number | null; action: string; detail: string; risk: string; status: string; created_at: string }
export const cloudApprovals = (cloud: CloudClient) => cloud.rpc<CloudApproval[]>('sa_approvals', {});
export const decideCloudApproval = (cloud: CloudClient, id: number, approve: boolean) => cloud.rpc<boolean>('sa_decide', { p_id: id, p_approve: approve });

/** Decide a cloud approval only with a named human approver; the agent can never decide its own request.
 *  The server flips pending->approved/rejected atomically and returns false if already decided. */
export async function decideCloudApprovalAs(cloud: CloudClient, id: number, approve: boolean, decidedBy: string,
  log?: (text: string) => Promise<void>): Promise<boolean> {
  const who = String(decidedBy ?? '').trim();
  if (!who || /^(agent|ai|סוכן|הסוכן)$/i.test(who)) throw new Error('אישור ענן דורש שם של אדם מחליט. הסוכן לא מאשר את עצמו.');
  const ok = await decideCloudApproval(cloud, id, approve);
  if (ok && log) await log(`אישור ענן #${id} ${approve ? 'אושר' : 'נדחה'} על ידי ${who}`);
  return ok;
}

/** Bring finished night work into the phone: each deliverable becomes a document, each proposed outside action a task. */
export async function importResults(db: Db, jobs: CloudJob[]): Promise<number> {
  const done = JSON.parse(await repo.getSetting(db, 'cloud_imported_jobs', '[]')) as number[];
  let n = 0;
  for (const j of jobs) {
    if (j.status !== 'done' || done.includes(j.id) || !j.result) continue;
    if (j.result.deliverable) await repo.createDocument(db, `עבודת לילה: ${j.title}`, 'md', j.result.deliverable);
    // Outside actions are never done at night: each one becomes a task that waits for her decision.
    for (const a of j.result.actions ?? []) {
      await repo.createTask(db, { title: a.action.slice(0, 120), details: `הוצע בעבודת הלילה "${j.title}". ${a.detail} (סיכון: ${a.risk === 'high' ? 'גבוה' : a.risk === 'low' ? 'נמוך' : 'בינוני'}). לא בוצע; מחכה להחלטה שלך.`, priority: a.risk === 'high' ? 1 : 2 });
    }
    await repo.logActivity(db, 'night', `עבודת לילה הסתיימה: ${j.title}`);
    done.push(j.id); n++;
  }
  await repo.setSetting(db, 'cloud_imported_jobs', JSON.stringify(done.slice(-500)));
  return n;
}
