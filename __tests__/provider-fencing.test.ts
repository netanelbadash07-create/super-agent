import { ChainEngine, PROVIDERS, orderProviders, testProvider, type ProviderConfig, orderProvidersWithProof } from '../src/ai/providers';

const resp = (status: number, body: any, headers: Record<string, string> = {}) => ({ ok: status < 300, status, headers: { get: (k: string) => headers[k] ?? null }, json: async () => body, text: async () => JSON.stringify(body) }) as any;
const ok = (text: string) => resp(200, { choices: [{ message: { content: text } }] });
const ask = { contents: [{ role: 'user' as const, parts: [{ text: 'x' }] }] };
const cfg = (id: string, models: string[] = []): ProviderConfig => ({ id, enabled: true, models, key: `key-${id}-abcdefghijklmnop` });

test('a used-up quota stops every model of that provider and the next provider answers', async () => {
  const asked: string[] = [];
  const f = (async (url: string, o: any) => { const host = new URL(url).host; asked.push(`${host}:${JSON.parse(o.body).model}`); return host === 'api.z.ai' ? resp(429, {}, { 'retry-after': '600' }) : ok('שלום'); }) as any;
  const fences = new Map<string, number>();
  const chain = [cfg('zai', ['a', 'b']), cfg('merkium', ['c'])];
  expect((await new ChainEngine(chain, { fetchImpl: f, fences }).generate(ask)).text).toBe('שלום');
  expect(asked).toEqual(['api.z.ai:a', 'chat.merkium.nl:c']);
  asked.length = 0;
  await new ChainEngine(chain, { fetchImpl: f, fences }).generate(ask); // fenced: not asked again
  expect(asked).toEqual(['chat.merkium.nl:c']);
});

test('when every provider is fenced they are still tried, never a dead end', async () => {
  let calls = 0;
  const f = (async () => (++calls === 1 ? resp(429, {}) : ok('חזרתי'))) as any;
  const fences = new Map<string, number>();
  await new ChainEngine([cfg('clod')], { fetchImpl: f, fences }).generate(ask).catch(() => null);
  expect((await new ChainEngine([cfg('clod')], { fetchImpl: f, fences }).generate(ask)).text).toBe('חזרתי');
});

test('cost-blocked providers stay out of the chain unless she allowed them', () => {
  const blocked = ['cerebras', 'siliconflow', 'opencode', 'openai'];
  const list = [cfg('zai'), ...blocked.map((id) => cfg(id))];
  expect(orderProviders(list, 'zai').map((c) => c.id)).toEqual(['zai']);
});

test('every new provider has a key link and an https address', () => {
  for (const id of ['zai', 'agnes', 'clod', 'unorouter', 'requesty', 'anyapi', 'merkium', 'opencode', 'siliconflow']) {
    const p = PROVIDERS.find((x) => x.id === id)!;
    expect(p.keyUrl).toMatch(/^https:\/\//);
    expect(p.baseUrl).toMatch(/^https:\/\//);
  }
});

test('live proof needs an answer in Hebrew', async () => {
  expect((await testProvider(cfg('merkium'), (async () => ok('OK')) as any)).ok).toBe(false);
  expect((await testProvider(cfg('merkium'), (async () => ok('תקין')) as any)).ok).toBe(true);
});

test('a free-tier limit that mentions billing is a quota, not an empty balance', async () => {
  const body = [{ error: { code: 429, message: 'You exceeded your current quota, please check your plan and billing details.', status: 'RESOURCE_EXHAUSTED' } }];
  const err: any = await new ChainEngine([cfg('merkium')], { fetchImpl: (async () => resp(429, body)) as any }).generate(ask).catch((e) => e);
  expect(err.kind).toBe('quota');
});

test('a reasoning-only empty answer fails over to the next provider, never shown blank', async () => {
  const asked: string[] = [];
  const f = (async (url: string) => {
    const host = new URL(url).host; asked.push(host);
    return host === 'ai-gateway.kilo.ai'
      ? resp(200, { choices: [{ finish_reason: 'length', message: { content: null, reasoning: 'thinking…' } }] })
      : ok('שלומי טוב');
  }) as any;
  const chain = [{ id: 'kilo', enabled: true, models: [] }, cfg('merkium')];
  expect((await new ChainEngine(chain as any, { fetchImpl: f }).generate(ask)).text).toBe('שלומי טוב');
  expect(asked).toEqual(['ai-gateway.kilo.ai', 'chat.merkium.nl']);
});

test('a keyless free backup is tried even before it has live proof', () => {
  const ids = orderProvidersWithProof([{ id: 'gemini', enabled: true, key: 'k', models: [] }, { id: 'kilo', enabled: true, key: '', models: [] }], 'gemini', new Set()).map((c) => c.id);
  expect(ids).toEqual(['gemini', 'kilo']);
});
