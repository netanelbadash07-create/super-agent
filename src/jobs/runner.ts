import type { Db, Job } from '../db/types';
import * as repo from '../db/repo';

export type JobHandler = (job: Job, h: {
  log: (line: string) => Promise<void>;
  isCancelled: () => Promise<boolean>;
  saveCheckpoint: (cp: unknown) => Promise<void>;
  checkpoint: any;
  signal: AbortSignal;
}) => Promise<string>; // returns a short Hebrew result line

export interface RunnerOptions {
  db: Db;
  handlers: Record<string, JobHandler>;
  onChange?: () => void;
  onFinished?: (job: Job, ok: boolean, result: string) => void;
  maxAttempts?: number;
}

/** In-app job queue. Jobs persist in SQLite, survive restarts (resume from checkpoint) and can be cancelled. */
export class JobRunner {
  private busy = false;
  private stopped = false;
  private activeControllers = new Map<number, AbortController>();
  constructor(private o: RunnerOptions) {}

  /** Call once at startup: jobs that were running when the app closed go back to the queue. */
  async recover(): Promise<number> {
    const running = await this.o.db.all<Job>("SELECT * FROM jobs WHERE status = 'running'");
    for (const j of running) {
      await repo.updateJob(this.o.db, j.id, { status: 'queued' });
      await repo.appendJobLog(this.o.db, j.id, 'האפליקציה נסגרה באמצע; העבודה ממשיכה מנקודת השמירה האחרונה');
    }
    return running.length;
  }

  stop() { this.stopped = true; }

  async cancel(jobId: number) {
    const j = await repo.getJob(this.o.db, jobId);
    if (j && (j.status === 'queued' || j.status === 'running')) {
      await repo.updateJob(this.o.db, jobId, { status: 'cancelled' });
      this.activeControllers.get(jobId)?.abort();
      await repo.appendJobLog(this.o.db, jobId, 'בוטל על ידי המשתמשת');
      this.o.onChange?.();
    }
  }

  /** Process queued jobs one by one until the queue is empty. Safe to call often. */
  async drain(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      while (!this.stopped) {
        const job = await this.o.db.get<Job>("SELECT * FROM jobs WHERE status = 'queued' ORDER BY id ASC LIMIT 1");
        if (!job) break;
        await this.runOne(job);
      }
    } finally { this.busy = false; }
  }

  private async runOne(job: Job) {
    const db = this.o.db;
    const handler = this.o.handlers[job.type];
    const max = this.o.maxAttempts ?? 2;
    if (!handler) {
      await repo.updateJob(db, job.id, { status: 'failed', error: `אין מטפל לסוג ${job.type}` });
      return;
    }
    const controller = new AbortController();
    this.activeControllers.set(job.id, controller);
    await repo.updateJob(db, job.id, { status: 'running', attempts: job.attempts + 1 });
    this.o.onChange?.();
    const h = {
      log: async (line: string) => { await repo.appendJobLog(db, job.id, line); this.o.onChange?.(); },
      isCancelled: async () => (await repo.getJob(db, job.id))?.status === 'cancelled',
      saveCheckpoint: async (cp: unknown) => { await repo.updateJob(db, job.id, { checkpoint: JSON.stringify(cp) }); },
      checkpoint: JSON.parse(job.checkpoint || '{}'),
      signal: controller.signal,
    };
    try {
      const result = await handler(job, h);
      if (await h.isCancelled()) return;
      await repo.updateJob(db, job.id, { status: 'done', error: null });
      await repo.appendJobLog(db, job.id, `הסתיים: ${result}`);
      await repo.logActivity(db, 'job', `עבודה #${job.id} הסתיימה: ${result}`);
      this.o.onFinished?.(job, true, result);
    } catch (e: any) {
      if (await h.isCancelled()) return;
      const msg = String(e?.hebrew ?? e?.message ?? e);
      const attempts = job.attempts + 1;
      if (attempts < max && e?.kind !== 'auth' && e?.kind !== 'no_key') {
        await repo.updateJob(db, job.id, { status: 'queued', error: msg });
        await repo.appendJobLog(db, job.id, `נכשל (${msg}); מנסה שוב מנקודת השמירה`);
      } else {
        await repo.updateJob(db, job.id, { status: 'failed', error: msg });
        await repo.appendJobLog(db, job.id, `נכשל: ${msg}`);
        await repo.logActivity(db, 'job', `עבודה #${job.id} נכשלה: ${msg}`);
        this.o.onFinished?.(job, false, msg);
      }
    } finally {
      this.activeControllers.delete(job.id);
      this.o.onChange?.();
    }
  }
}
