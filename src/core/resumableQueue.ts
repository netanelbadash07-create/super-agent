export type QueueItemStatus = 'pending' | 'running' | 'completed' | 'failed';

export interface ProviderAttempt {
  providerId: string;
  ok: boolean;
  statusCode?: number;
  durationMs: number;
  errorHe?: string;
}

export interface FailoverResult<T> {
  ok: boolean;
  providerId?: string;
  value?: T;
  attempts: ProviderAttempt[];
  errorHe?: string;
}

export interface QueueTask<TPayload = unknown> {
  id: string;
  payload: TPayload;
  status: QueueItemStatus;
  completedStep: number;
  totalSteps: number;
  providerId?: string;
  attempts: number;
  lastErrorHe?: string;
  updatedAt: number;
}

export interface QueueState<TPayload = unknown> {
  version: 1;
  tasks: QueueTask<TPayload>[];
  cooldownUntil: Record<string, number>;
}

export interface QueueStorage {
  load(): Promise<string | null>;
  save(serialized: string): Promise<void>;
}

export function classifyProviderErrorHe(err: unknown, statusCode?: number): string {
  const code = statusCode ?? (typeof err === 'object' && err && 'status' in err ? Number((err as any).status) : undefined);
  const raw = String((err as any)?.message ?? err ?? '');
  if (code === 429 || /\b429\b|rate.?limit|quota/i.test(raw)) {
    return 'חרגת ממגבלת הקצב אצל הספק (429). המערכת תעבור לספק חלופי ותמתין לפני ניסיון חוזר.';
  }
  if (code === 403 || /\b403\b|forbidden|permission|denied/i.test(raw)) {
    return 'אין הרשאה או שהגישה נחסמה אצל הספק (403). בדוק את ההגדרות או עבור לספק חלופי.';
  }
  if (/timeout|timed out|abort/i.test(raw)) {
    return 'הספק לא הגיב בזמן (פסק זמן). המערכת עוברת לספק החלופי.';
  }
  return 'הספק נכשל כרגע. המערכת מנסה את הספק הבא בתור.';
}

export function isRateLimitError(err: unknown, statusCode?: number): boolean {
  const code = statusCode ?? (typeof err === 'object' && err && 'status' in err ? Number((err as any).status) : undefined);
  const raw = String((err as any)?.message ?? err ?? '');
  return code === 429 || /\b429\b|rate.?limit/i.test(raw);
}

export async function runWithTimeout<T>(fn: () => Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      fn(),
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`timeout after ${timeoutMs}ms`)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface FailoverCandidate {
  id: string;
  trulyFree: boolean;
}

export async function runWithFailover<T>(opts: {
  candidates: FailoverCandidate[];
  execute: (providerId: string) => Promise<T>;
  timeoutMs?: number;
  cooldownUntil?: Record<string, number>;
  now?: () => number;
  rateLimitCooldownMs?: number;
  freeOnly?: boolean;
}): Promise<FailoverResult<T>> {
  const now = opts.now ?? Date.now;
  const timeoutMs = opts.timeoutMs ?? 8000;
  const cooldownMs = opts.rateLimitCooldownMs ?? 60_000;
  const freeOnly = opts.freeOnly ?? true;
  const cooldowns = opts.cooldownUntil ?? {};
  const attempts: ProviderAttempt[] = [];

  const eligible = opts.candidates.filter((c) => (!freeOnly || c.trulyFree));
  if (eligible.length === 0) {
    return {
      ok: false,
      attempts,
      errorHe: 'לא נמצא ספק חינמי זמין ברשימה.',
    };
  }

  for (const c of eligible) {
    const blockedUntil = cooldowns[c.id] ?? 0;
    if (blockedUntil > now()) {
      attempts.push({
        providerId: c.id,
        ok: false,
        durationMs: 0,
        errorHe: 'הספק נמצא בהשהיה זמנית עקב עומס (429).',
      });
      continue;
    }

    const started = now();
    try {
      const value = await runWithTimeout(() => opts.execute(c.id), timeoutMs);
      attempts.push({
        providerId: c.id,
        ok: true,
        durationMs: Math.max(0, now() - started),
      });
      return {
        ok: true,
        providerId: c.id,
        value,
        attempts,
      };
    } catch (err: any) {
      const statusCode = typeof err?.status === 'number' ? err.status : undefined;
      const errorHe = classifyProviderErrorHe(err, statusCode);
      if (isRateLimitError(err, statusCode)) {
        cooldowns[c.id] = now() + cooldownMs;
      }
      attempts.push({
        providerId: c.id,
        ok: false,
        statusCode,
        durationMs: Math.max(0, now() - started),
        errorHe,
      });
    }
  }

  return {
    ok: false,
    attempts,
    errorHe: attempts[attempts.length - 1]?.errorHe ?? 'כל הספקים הזמינים נכשלו.',
  };
}

export class ResumableQueue<TPayload = unknown> {
  private state: QueueState<TPayload> = { version: 1, tasks: [], cooldownUntil: {} };
  private readonly storage: QueueStorage;
  private readonly now: () => number;

  constructor(storage: QueueStorage, now: () => number = Date.now) {
    this.storage = storage;
    this.now = now;
  }

  async load(): Promise<QueueState<TPayload>> {
    const raw = await this.storage.load();
    if (!raw) return this.state;
    try {
      const parsed = JSON.parse(raw) as QueueState<TPayload>;
      if (parsed && parsed.version === 1 && Array.isArray(parsed.tasks)) {
        // משימה שנתקעה במצב running בזמן נפילה חוזרת למצב pending וממשיכה מהשלב האחרון שנשמר.
        for (const t of parsed.tasks) {
          if (t.status === 'running') t.status = 'pending';
        }
        this.state = {
          version: 1,
          tasks: parsed.tasks,
          cooldownUntil: parsed.cooldownUntil ?? {},
        };
      }
    } catch {
      // שמירת מצב ריק תקין במקרה של JSON פגום
      this.state = { version: 1, tasks: [], cooldownUntil: {} };
    }
    return this.state;
  }

  private async persist(): Promise<void> {
    await this.storage.save(JSON.stringify(this.state));
  }

  getState(): QueueState<TPayload> {
    return this.state;
  }

  async enqueue(id: string, payload: TPayload, totalSteps = 1): Promise<QueueTask<TPayload>> {
    const existing = this.state.tasks.find((t) => t.id === id);
    if (existing) return existing;
    const task: QueueTask<TPayload> = {
      id,
      payload,
      status: 'pending',
      completedStep: 0,
      totalSteps: Math.max(1, totalSteps),
      attempts: 0,
      updatedAt: this.now(),
    };
    this.state.tasks.push(task);
    await this.persist();
    return task;
  }

  async runPending(opts: {
    candidates: FailoverCandidate[];
    runStep: (task: QueueTask<TPayload>, stepIndex: number, providerId: string) => Promise<void>;
    timeoutMs?: number;
  }): Promise<{ completed: string[]; failed: string[] }> {
    const completed: string[] = [];
    const failed: string[] = [];

    for (const task of this.state.tasks) {
      if (task.status === 'completed') continue;
      task.status = 'running';
      task.updatedAt = this.now();
      await this.persist();

      let taskOk = true;
      for (let step = task.completedStep; step < task.totalSteps; step++) {
        task.attempts += 1;
        const res = await runWithFailover({
          candidates: opts.candidates,
          timeoutMs: opts.timeoutMs,
          cooldownUntil: this.state.cooldownUntil,
          now: this.now,
          freeOnly: true,
          execute: (providerId) => opts.runStep(task, step, providerId),
        });
        if (!res.ok) {
          task.status = 'failed';
          task.lastErrorHe = res.errorHe;
          task.updatedAt = this.now();
          await this.persist();
          failed.push(task.id);
          taskOk = false;
          break;
        }
        task.providerId = res.providerId;
        task.completedStep = step + 1;
        task.lastErrorHe = undefined;
        task.updatedAt = this.now();
        await this.persist();
      }

      if (taskOk) {
        task.status = 'completed';
        task.updatedAt = this.now();
        await this.persist();
        completed.push(task.id);
      }
    }

    return { completed, failed };
  }
}
