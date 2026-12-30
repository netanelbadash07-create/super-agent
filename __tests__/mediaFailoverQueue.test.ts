import {
  MEDIA_PROVIDERS,
  deduplicateMediaProviders,
  filterMediaProviders,
  mediaCatalogSummary,
} from '../src/core/mediaProviders';
import {
  ResumableQueue,
  classifyProviderErrorHe,
  runWithFailover,
  type QueueStorage,
} from '../src/core/resumableQueue';

function memoryStorage(initial: string | null = null): QueueStorage & { dump: () => string | null } {
  let value = initial;
  return {
    async load() { return value; },
    async save(s) { value = s; },
    dump() { return value; },
  };
}

describe('mediaProviders catalog', () => {
  test('has no duplicate ids or api base urls and only valid https urls', () => {
    const deduped = deduplicateMediaProviders(MEDIA_PROVIDERS);
    expect(deduped.length).toBe(MEDIA_PROVIDERS.length);
    for (const p of MEDIA_PROVIDERS) {
      expect(p.docsUrl.startsWith('https://')).toBe(true);
      expect(p.apiBaseUrl.startsWith('https://')).toBe(true);
      expect(p.proofStatus).not.toBe('live_verified');
    }
  });

  test('filters by no-key and media kind accurately', () => {
    const noKeyImages = filterMediaProviders({ kind: 'image', noKeyOnly: true });
    expect(noKeyImages.length).toBeGreaterThan(0);
    expect(noKeyImages.every((p) => !p.requiresKey && p.kind.includes('image'))).toBe(true);

    const summary = mediaCatalogSummary();
    expect(summary.total).toBe(MEDIA_PROVIDERS.length);
    expect(summary.noKey + summary.requiresKey).toBe(summary.total);
    expect(summary.liveVerified).toBe(0);
  });
});

describe('runWithFailover and Hebrew error classification', () => {
  test('translates 429, 403 and timeout into Hebrew', () => {
    expect(classifyProviderErrorHe(new Error('HTTP 429 rate limit'), 429)).toContain('429');
    expect(classifyProviderErrorHe(new Error('HTTP 403 forbidden'), 403)).toContain('403');
    expect(classifyProviderErrorHe(new Error('timeout after 50ms'))).toContain('פסק זמן');
  });

  test('skips paid providers and fails over from 429 and slow provider to healthy free provider', async () => {
    const cooldowns: Record<string, number> = {};
    const calls: string[] = [];
    const res = await runWithFailover({
      candidates: [
        { id: 'paid-only', trulyFree: false },
        { id: 'rate-limited', trulyFree: true },
        { id: 'too-slow', trulyFree: true },
        { id: 'healthy', trulyFree: true },
      ],
      timeoutMs: 30,
      cooldownUntil: cooldowns,
      execute: async (id) => {
        calls.push(id);
        if (id === 'rate-limited') {
          const e: any = new Error('Too many requests');
          e.status = 429;
          throw e;
        }
        if (id === 'too-slow') {
          await new Promise((r) => setTimeout(r, 120));
          return 'late';
        }
        return `ok:${id}`;
      },
    });

    expect(res.ok).toBe(true);
    expect(res.providerId).toBe('healthy');
    expect(res.value).toBe('ok:healthy');
    expect(calls).toEqual(['rate-limited', 'too-slow', 'healthy']);
    expect(cooldowns['rate-limited']).toBeGreaterThan(Date.now());
  });
});

describe('ResumableQueue persistence', () => {
  test('resumes from exact stopped step after simulated crash/restart without rerunning finished steps', async () => {
    const storage = memoryStorage();
    const q1 = new ResumableQueue<{ title: string }>(storage);
    await q1.enqueue('job-1', { title: 'media batch' }, 3);

    const executed: string[] = [];
    const firstRun = await q1.runPending({
      candidates: [{ id: 'p1', trulyFree: true }],
      runStep: async (task, step) => {
        executed.push(`${task.id}:${step}`);
        if (step === 1) throw Object.assign(new Error('HTTP 403 denied'), { status: 403 });
      },
    });
    expect(firstRun.failed).toEqual(['job-1']);
    expect(executed).toEqual(['job-1:0', 'job-1:1']);

    // Simulate app restart with persisted storage
    const q2 = new ResumableQueue<{ title: string }>(storage);
    await q2.load();
    const executedAfterRestart: string[] = [];
    const secondRun = await q2.runPending({
      candidates: [{ id: 'p2', trulyFree: true }],
      runStep: async (task, step) => {
        executedAfterRestart.push(`${task.id}:${step}`);
      },
    });

    expect(secondRun.completed).toEqual(['job-1']);
    expect(executedAfterRestart).toEqual(['job-1:1', 'job-1:2']);
  });
});
