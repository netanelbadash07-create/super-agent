import { hebrewError } from './hebrewError';
import * as repo from '../db/repo';
import { cancelRun } from '../agent/agent';
import type { Db } from '../db/types';
import type { CloudClient } from '../cloud/client';
import { listCloudJobs, cancelCloudJob } from '../cloud/night';

export const PAUSE_KEY = 'paused_all';

export interface StopResult { runs: number; jobs: number; cloudJobs: number; cloudError: string | null; phoneControlOff?: boolean }

/** Section 29: one button stops all work. Running agent tasks are cancelled (their pending approvals rejected),
 *  background jobs are cancelled, queued night work in the cloud is cancelled, and automations stay paused until resumed. */
export async function stopEverything(db: Db, cancelJob: (id: number) => Promise<void>, cloud: CloudClient | null, disablePhoneControl?: () => boolean): Promise<StopResult> {
  let runs = 0; let jobs = 0; let cloudJobs = 0; let cloudError: string | null = null;
  for (const r of await db.all<{ id: number }>("SELECT id FROM agent_runs WHERE status IN ('running','waiting_approval')")) { await cancelRun(db, r.id); runs++; }
  for (const j of await db.all<{ id: number }>("SELECT id FROM jobs WHERE status IN ('queued','running')")) { await cancelJob(j.id); jobs++; }
  if (cloud) {
    try {
      for (const j of await listCloudJobs(cloud)) if (j.status === 'queued' || j.status === 'running') { if (await cancelCloudJob(cloud, j.id)) cloudJobs++; }
    } catch (e: any) { cloudError = hebrewError(e); }
  }
  const phoneControlOff = disablePhoneControl ? disablePhoneControl() : false;
  await repo.setSetting(db, PAUSE_KEY, new Date().toISOString());
  await repo.logActivity(db, 'stop', `עצירת כל העבודה: ${runs} משימות סוכן, ${jobs} עבודות רקע, ${cloudJobs} עבודות לילה. האוטומציות מושהות עד שתמשיכי.${phoneControlOff ? ' השליטה בטלפון כובתה.' : ''}`);
  return { runs, jobs, cloudJobs, cloudError, phoneControlOff };
}

export async function resumeEverything(db: Db) {
  await repo.setSetting(db, PAUSE_KEY, '');
  await repo.logActivity(db, 'stop', 'העבודה חודשה. האוטומציות פועלות שוב.');
}

export const pausedSince = async (db: Db) => (await repo.getSetting(db, PAUSE_KEY)) || null;
