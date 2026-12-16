import { findKeys, guessProvider, maskKey } from '../src/core/keyDetect';
import { orderProviders, pace, providerInfo } from '../src/ai/providers';
import { generateImage } from '../src/core/images';
import { asksToContinue, openPlanSteps, startRun } from '../src/agent/agent';
import { GeminiEngine } from '../src/ai/gemini';
import * as repo from '../src/db/repo';
import { testDb, fakeGemini, textReply, callReply, fakeDevice } from './helpers';

const G1 = 'AIza' + 'a'.repeat(35), G2 = 'AIza' + 'b'.repeat(35);
const GROQ = 'gsk_' + 'c'.repeat(40), NV = 'nvapi-' + 'd'.repeat(40), OR = 'sk-or-v1-' + 'e'.repeat(40), ANT = 'sk-ant-' + 'f'.repeat(40);

test('pasted keys are recognised by their form, two of one service included', () => {
  const r = findKeys(`${G1}\n${G2}, ${GROQ}\nnvidia: ${NV}\n${OR} ${ANT}\n${G1}\nhttps://example.com/very/long/address/here`);
  expect(r.keys.map((k) => k.provider)).toEqual(['gemini', 'gemini', 'groq', 'nvidia', 'openrouter', 'anthropic']);
  expect(guessProvider('sk-' + '0'.repeat(32)).candidates).toEqual(['deepseek', 'openai']);
  expect(guessProvider('x'.repeat(33)).provider).toBeNull();
  expect(guessProvider('Ab_' + 'c'.repeat(37)).provider).toBe('cloudflare');
  expect(findKeys('Ab_' + 'c'.repeat(37) + '\n' + '0123456789abcdef'.repeat(2)).cloudflareAccount).toBe('0123456789abcdef'.repeat(2));
  expect(maskKey(G1)).toBe('AIzaaa…aaaa');
});

test('a cloudflare account id next to its key is picked up', () => {
  const r = findKeys(`cloudflare: ${'t'.repeat(40)}\ncloudflare account ${'0123456789abcdef'.repeat(2)}`);
  expect(r.keys[0].provider).toBe('cloudflare');
  expect(r.cloudflareAccount).toBe('0123456789abcdef'.repeat(2));
});

test('a second key of a service comes right after the first in the failover chain', () => {
  const chain = orderProviders([{ id: 'gemini', enabled: true, models: [], key: G1, extraKeys: [G2, G1] }, { id: 'groq', enabled: true, models: [], key: GROQ }], 'gemini');
  expect(chain.map((c) => `${c.id}:${c.key.slice(4, 5)}`)).toEqual(['gemini:a', 'gemini:b', `groq:${GROQ.slice(4, 5)}`]);
});

test('the slow free service is paced instead of failing on its limit', async () => {
  const p = providerInfo('pollinations')!;
  let now = 1_000_000; const waits: number[] = [];
  const clock = () => now, sleep = async (ms: number) => { waits.push(ms); now += ms; };
  await pace(p, clock, sleep);
  now += 10_000;
  await pace(p, clock, sleep);
  expect(waits).toEqual([35_000]);
});

function res(body: any, status = 200, type = 'application/json') {
  return { ok: status < 400, status, headers: { get: () => type }, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)), arrayBuffer: async () => new Uint8Array(5000).buffer } as any;
}

test('pictures come from NVIDIA when its key is saved, at a supported size', async () => {
  const calls: any[] = [];
  const f = (async (url: string, init: any) => { calls.push({ url, body: JSON.parse(init.body), auth: init.headers.Authorization }); return res({ artifacts: [{ base64: 'A'.repeat(4000), finishReason: 'SUCCESS' }] }); }) as any;
  const img = await generateImage('a red apple', { width: 720, height: 1280, fetchImpl: f, providers: [{ id: 'nvidia', key: NV }] });
  expect(img.source).toBe('NVIDIA');
  expect(calls[0].url).toContain('flux.1-schnell');
  expect([calls[0].body.width, calls[0].body.height]).toEqual([768, 1344]);
  expect(calls[0].auth).toBe(`Bearer ${NV}`);
});

test('when NVIDIA fails, Cloudflare is tried, then the free service, and each reason is told', async () => {
  const acct = '0123456789abcdef'.repeat(2);
  const f = (async (url: string) => (url.includes('nvidia') ? res('no', 429) : url.includes('cloudflare') ? res({ success: true, result: { image: 'B'.repeat(4000) } }) : res('x', 500))) as any;
  const img = await generateImage('cat', { fetchImpl: f, providers: [{ id: 'nvidia', key: NV }, { id: 'cloudflare', key: 't'.repeat(40), baseUrl: `https://api.cloudflare.com/client/v4/accounts/${acct}/ai/v1` }] });
  expect(img.source).toBe('Cloudflare');
  const g = (async () => res('<html>blocked</html>', 200, 'text/html')) as any;
  await expect(generateImage('cat', { fetchImpl: g, providers: [] })).rejects.toThrow(/Pollinations: .*מוסיפים מפתח NVIDIA או Cloudflare/);
});

test('open plan steps are found, and a "should I continue?" answer is recognised', () => {
  expect(openPlanSteps(JSON.stringify([{ title: 'א', status: 'done' }, { title: 'ב', status: 'pending' }, { title: 'ג', status: 'in_progress' }]))).toEqual([{ i: 1, title: 'ב' }, { i: 2, title: 'ג' }]);
  expect(openPlanSteps('not json')).toEqual([]);
  expect(asksToContinue('סיימתי את שלב 1. להמשיך לשלב הבא?')).toBe(true);
  expect(asksToContinue('הכול מוכן.')).toBe(false);
});

test('the agent goes on by itself when it stops to ask "continue?" with plan steps left', async () => {
  const db = await testDb();
  const f = fakeGemini([
    callReply('set_plan', { steps: ['משימה ראשונה', 'משימה שנייה'] }),
    callReply('create_task', { title: 'ראשונה' }),
    callReply('update_plan_step', { index: 0, status: 'done' }),
    textReply('סיימתי את השלב הראשון. להמשיך?'),
    callReply('create_task', { title: 'שנייה' }),
    callReply('update_plan_step', { index: 1, status: 'done' }),
    textReply('שתי המשימות נפתחו.'),
  ]);
  const engine = () => new GeminiEngine({ apiKey: 'K', fetchImpl: f.impl, sleep: async () => {} });
  const out = await startRun({ db, engine, device: fakeDevice(), phoneMode: 'approve', autoAllowed: [] } as any, null, 'פתח שתי משימות');
  expect(out.status).toBe('done');
  expect((await repo.listTasks(db)).map((t) => t.title).sort()).toEqual(['ראשונה', 'שנייה']);
  expect(out.text.startsWith('שתי המשימות נפתחו.')).toBe(true);
});

test('on the website, Cloudflare is left out of the chain and of pictures, and says why', async () => {
  const { setBrowserApp } = require('../src/ai/providers');
  setBrowserApp(true);
  try {
    const chain = orderProviders([{ id: 'cloudflare', enabled: true, models: [], key: 'k'.repeat(40) }, { id: 'groq', enabled: true, models: [], key: GROQ }], 'cloudflare');
    expect(chain.map((c) => c.id)).toEqual(['groq']);
    const f = (async () => res('<html>x</html>', 200, 'text/html')) as any;
    await expect(generateImage('cat', { fetchImpl: f, providers: [{ id: 'cloudflare', key: 'k'.repeat(40), baseUrl: 'https://api.cloudflare.com/client/v4/accounts/' + '0'.repeat(32) + '/ai/v1' }] })).rejects.toThrow(/עובד רק באפליקציה/);
  } finally { setBrowserApp(false); }
});

test('on the website, when the network reaches Cloudflare, chat and pictures go through the Cloudflare-only relay', async () => {
  const { setBrowserApp, setCloudflareRelay, cloudflareRelayUrl, makeEngine } = require('../src/ai/providers');
  const acct = 'abcdef0123456789'.repeat(2);
  const base = `https://api.cloudflare.com/client/v4/accounts/${acct}/ai/v1`;
  setBrowserApp(true); setCloudflareRelay(true);
  try {
    expect(cloudflareRelayUrl(base, 'run', '@cf/black-forest-labs/flux-1-schnell')).toBe(`https://buvsncngflediiunrkoa.supabase.co/functions/v1/cf-relay?account=${acct}&op=run&model=%40cf%2Fblack-forest-labs%2Fflux-1-schnell`);
    expect(orderProviders([{ id: 'cloudflare', enabled: true, models: [], key: 't'.repeat(40), baseUrl: base }], 'cloudflare').map((c) => c.id)).toEqual(['cloudflare']);
    const calls: any[] = [];
    const f = (async (url: string, init: any) => { calls.push({ url, headers: init.headers }); return { ok: true, status: 200, json: async () => ({ model: 'm', choices: [{ message: { content: 'תקין' } }] }) }; }) as any;
    const eng = makeEngine({ id: 'cloudflare', enabled: true, models: ['@cf/meta/llama-3.1-8b-instruct'], key: 't'.repeat(40), baseUrl: base }, { fetchImpl: f });
    const r = await eng.generate({ contents: [{ role: 'user', parts: [{ text: 'hi' }] }] });
    expect(r.text).toBe('תקין');
    expect(calls[0].url).toContain('/functions/v1/cf-relay?account=' + acct + '&op=chat');
    expect(calls[0].headers['x-cf-token']).toBe('t'.repeat(40));
    expect(calls[0].headers.Authorization).toBeUndefined();
    const g = (async (url: string, init: any) => { calls.push({ url, headers: init.headers }); return res({ success: true, result: { image: 'C'.repeat(4000) } }); }) as any;
    const img = await generateImage('cat', { fetchImpl: g, providers: [{ id: 'cloudflare', key: 't'.repeat(40), baseUrl: base }] });
    expect(img.source).toBe('Cloudflare');
    expect(calls[calls.length - 1].url).toContain('op=run');
  } finally { setCloudflareRelay(false); setBrowserApp(false); }
});
