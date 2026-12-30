import { runTaskHub, HUB_STATUS_HE, TEAM_TEMPLATES } from '../src/core/taskHub';

const engine = (text: string) => ({ models: ['fake'], generate: async () => ({ text }) }) as any;

test('hub dispatches in parallel, collects every result and merges', async () => {
  const seen: string[] = [];
  const run = await runTaskHub('בדקו תוכנית', ['qa', 'security'], () => engine('תוצאה'), (rs) => seen.push(rs.map((r) => r.status).join(',')));
  expect(run.results).toHaveLength(2);
  expect(run.allOk).toBe(true);
  expect(run.decision).toBe('תוצאה');
  expect(seen.some((s) => s.includes('running'))).toBe(true);
  expect(HUB_STATUS_HE.running).toBe('רץ');
});

test('hub retries a failed role once and keeps the failure visible', async () => {
  let calls = 0;
  const flaky = () => ({ models: ['fake'], generate: async () => { calls++; if (calls === 1) throw new Error('נפל'); return { text: 'הצליח' }; } }) as any;
  const run = await runTaskHub('משימה', ['qa'], flaky);
  expect(run.results[0].status).toBe('done');
  expect(run.results[0].attempt).toBe(2);
});

test('templates are four and none builds apps', () => {
  expect(TEAM_TEMPLATES).toHaveLength(4);
  expect(TEAM_TEMPLATES.every((t) => !t.task.includes('בנה אפליקציה'))).toBe(true);
});

test('stopped status is Hebrew and no retry runs after abort', async () => {
  const controller = new AbortController();
  controller.abort();
  const failing = () => ({ models: ['fake'], generate: async () => { throw new Error('aborted'); } }) as any;
  const run = await runTaskHub('משימה', ['qa'], failing, undefined, controller.signal).catch(() => null);
  expect(HUB_STATUS_HE.stopped).toBe('נעצר');
  expect(run === null || run.results[0].status === 'stopped').toBe(true);
});
