import { JobRunner } from '../src/jobs/runner';
import * as repo from '../src/db/repo';
import { testDb } from './helpers';

test('runs jobs, saves checkpoints, retries once, then fails honestly', async () => {
  const db = await testDb();
  let calls = 0;
  const finished: string[] = [];
  const r = new JobRunner({ db, handlers: {
    ok: async (_j, h) => { await h.log('שלב 1'); await h.saveCheckpoint({ stage: 'x' }); return 'סיום'; },
    flaky: async () => { calls++; throw new Error('תקלה זמנית'); },
  }, onFinished: (j, ok, res) => finished.push(`${j.type}:${ok}:${res}`) });
  const a = await repo.enqueueJob(db, 'ok', {});
  const b = await repo.enqueueJob(db, 'flaky', {});
  await r.drain();
  expect((await repo.getJob(db, a.id))!.status).toBe('done');
  expect(JSON.parse((await repo.getJob(db, a.id))!.checkpoint)).toEqual({ stage: 'x' });
  const fb = (await repo.getJob(db, b.id))!;
  expect(fb.status).toBe('failed');
  expect(calls).toBe(2);
  expect(finished).toEqual(['ok:true:סיום', 'flaky:false:תקלה זמנית']);
});

test('jobs interrupted by a restart go back to the queue and resume from checkpoint', async () => {
  const db = await testDb();
  const j = await repo.enqueueJob(db, 't', {});
  await repo.updateJob(db, j.id, { status: 'running', checkpoint: JSON.stringify({ stage: 'qa' }) });
  let seen: any = null;
  const r = new JobRunner({ db, handlers: { t: async (_j, h) => { seen = h.checkpoint; return 'ok'; } } });
  expect(await r.recover()).toBe(1);
  await r.drain();
  expect(seen).toEqual({ stage: 'qa' });
  expect((await repo.getJob(db, j.id))!.status).toBe('done');
});

test('a cancelled job stays cancelled', async () => {
  const db = await testDb();
  const j = await repo.enqueueJob(db, 'slow', {});
  let r: JobRunner;
  r = new JobRunner({ db, handlers: { slow: async (job, h) => { await r.cancel(job.id); if (await h.isCancelled()) throw new Error('cancelled'); return 'x'; } } });
  await r.drain();
  expect((await repo.getJob(db, j.id))!.status).toBe('cancelled');
});

test('cancelling an active job aborts its signal and prevents late success', async () => {
  const db = await testDb();
  const j = await repo.enqueueJob(db, 'abortable', {});
  let started!: () => void;
  const hasStarted = new Promise<void>((resolve) => { started = resolve; });
  const observedSignal: { current: AbortSignal | null } = { current: null };
  let lateSuccess = false;
  const r = new JobRunner({ db, handlers: {
    abortable: async (_job, h) => {
      observedSignal.current = h.signal;
      started();
      await new Promise<void>((resolve) => h.signal.addEventListener('abort', () => resolve(), { once: true }));
      if (h.signal.aborted) throw new Error('aborted');
      lateSuccess = true;
      return 'late success';
    },
  } });
  const draining = r.drain();
  await hasStarted;
  await r.cancel(j.id);
  await draining;
  expect(observedSignal.current?.aborted).toBe(true);
  expect(lateSuccess).toBe(false);
  expect((await repo.getJob(db, j.id))!.status).toBe('cancelled');
});
