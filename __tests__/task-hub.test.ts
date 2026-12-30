import { runTaskHub, HUB_STATUS_HE } from '../src/core/taskHub';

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
