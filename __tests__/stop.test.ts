import * as repo from '../src/db/repo';
import { testDb } from './helpers';
import { stopEverything, resumeEverything, pausedSince } from '../src/core/stop';

test('stop everything cancels runs, jobs and cloud night work, then resume clears the pause', async () => {
  const db = await testDb();
  const run = await repo.createRun(db, 'משימה ארוכה', null);
  await repo.createApproval(db, { run_id: run.id, tool: 'share_text', args: {}, summary: 'שיתוף', risk: 'always_approval' });
  const job = await repo.enqueueJob(db, 'builder_build', {}, 1);
  const cancelled: number[] = [];
  const cloud = { rpc: async (fn: string, a: any) => (fn === 'sa_jobs' ? [{ id: 7, status: 'queued' }, { id: 8, status: 'done' }] : (cancelled.push(a.p_job), true)) } as any;
  const r = await stopEverything(db, async (id) => { await repo.updateJob(db, id, { status: 'cancelled' }); }, cloud);
  expect(r).toMatchObject({ runs: 1, jobs: 1, cloudJobs: 1, cloudError: null });
  expect(cancelled).toEqual([7]);
  expect((await repo.getRun(db, run.id))!.status).toBe('cancelled');
  expect((await repo.listApprovals(db, 'pending')).length).toBe(0);
  expect((await repo.getJob(db, job.id))!.status).toBe('cancelled');
  expect(await pausedSince(db)).toBeTruthy();
  await resumeEverything(db);
  expect(await pausedSince(db)).toBeNull();
});
