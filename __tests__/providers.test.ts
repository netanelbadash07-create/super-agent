import { sanitizeKey, AiError } from '../src/ai/gemini';
import { keyProblem, providerInfo, OpenAICompatEngine, AnthropicEngine, ChainEngine, orderProviders, makeEngine, testProvider, diagnoseNetwork, type ProviderConfig } from '../src/ai/providers';

const resp = (status: number, body: any) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) }) as any;
const GOOD = 'AIzaSyA1234567890abcdefghijklmnopqrstuv';

test('keys pasted from a Hebrew keyboard are cleaned', () => {
  expect(sanitizeKey(`‏ ${GOOD}‎\n`)).toBe(GOOD);
  expect(sanitizeKey(`"${GOOD}"`)).toBe(GOOD);
  expect(keyProblem(providerInfo('gemini')!, `‏${GOOD}`)).toBeNull();
  expect(keyProblem(providerInfo('gemini')!, 'sk-abc')).toContain('AIza');
  expect(keyProblem(providerInfo('gemini')!, '')).toContain('להדביק');
  expect(keyProblem(providerInfo('ollama')!, '')).toBeNull();
});

test('a Gemini key with an invisible mark reaches the API clean', async () => {
  const calls: any[] = [];
  const f = (async (_u: string, init: any) => { calls.push(init.headers); return resp(200, { candidates: [{ content: { parts: [{ text: 'תקין' }] } }] }); }) as any;
  const e = makeEngine({ id: 'gemini', enabled: true, models: ['gemini-flash-latest'], key: `‏${GOOD}‎` }, { fetchImpl: f });
  const r = await e.generate({ contents: [{ role: 'user', parts: [{ text: 'x' }] }] });
  expect(r.text).toBe('תקין');
  expect(calls[0]['x-goog-api-key']).toBe(GOOD);
});

test('OpenAI-compatible engine: tools, tool results and replies round-trip', async () => {
  const bodies: any[] = [];
  const replies = [
    resp(200, { model: 'llama', choices: [{ message: { content: null, tool_calls: [{ id: 'abc', type: 'function', function: { name: 'create_task', arguments: '{"title":"לקנות חלב"}' } }] }, finish_reason: 'tool_calls' }] }),
    resp(200, { model: 'llama', choices: [{ message: { content: 'נוצרה משימה' }, finish_reason: 'stop' }] }),
  ];
  const f = (async (url: string, init: any) => { bodies.push({ url, headers: init.headers, body: JSON.parse(init.body) }); return replies.shift(); }) as any;
  const p = providerInfo('groq')!;
  const e = new OpenAICompatEngine({ apiKey: 'gsk_x', models: ['llama'], baseUrl: p.baseUrl, provider: p, fetchImpl: f });
  const tools = [{ name: 'create_task', description: 'd', parameters: { type: 'object', properties: { title: { type: 'string' } } } }];
  const r1 = await e.generate({ system: 'sys', contents: [{ role: 'user', parts: [{ text: 'תוסיף משימה' }] }], tools });
  expect(r1.functionCalls).toEqual([{ id: 'abc', name: 'create_task', args: { title: 'לקנות חלב' } }]);
  expect(bodies[0].url).toBe('https://api.groq.com/openai/v1/chat/completions');
  expect(bodies[0].headers.Authorization).toBe('Bearer gsk_x');
  expect(bodies[0].body.messages[0]).toEqual({ role: 'system', content: 'sys' });
  expect(bodies[0].body.tools[0].function.name).toBe('create_task');
  const r2 = await e.generate({ contents: [
    { role: 'user', parts: [{ text: 'תוסיף משימה' }] }, r1.content,
    { role: 'user', parts: [{ functionResponse: { name: 'create_task', response: { ok: true }, id: 'abc' } }] }], tools });
  expect(r2.text).toBe('נוצרה משימה');
  const m = bodies[1].body.messages;
  expect(m[1].tool_calls[0]).toEqual({ id: 'abc', type: 'function', function: { name: 'create_task', arguments: '{"title":"לקנות חלב"}' } });
  expect(m[2]).toEqual({ role: 'tool', tool_call_id: 'abc', content: '{"ok":true}' });
});

test('old Gemini history without ids still pairs calls and results', () => {
  const p = providerInfo('openai')!;
  const e = new OpenAICompatEngine({ apiKey: 'k', models: ['m'], baseUrl: p.baseUrl, provider: p });
  const m = e.toMessages({ contents: [
    { role: 'user', parts: [{ text: 'a' }] },
    { role: 'model', parts: [{ functionCall: { name: 'x', args: {} } }, { functionCall: { name: 'y', args: {} } }] },
    { role: 'user', parts: [{ functionResponse: { name: 'y', response: { v: 2 } } }, { functionResponse: { name: 'x', response: { v: 1 } } }] }] });
  const ids = m[1].tool_calls.map((t: any) => t.id);
  expect(m[2].tool_call_id).toBe(ids[1]);
  expect(m[3].tool_call_id).toBe(ids[0]);
});

test('Anthropic engine: messages, tool use and headers', async () => {
  const bodies: any[] = [];
  const f = (async (url: string, init: any) => { bodies.push({ url, headers: init.headers, body: JSON.parse(init.body) }); return resp(200, { model: 'claude-haiku-5-5', content: [{ type: 'text', text: 'אעשה' }, { type: 'tool_use', id: 't1', name: 'create_task', input: { title: 'x' } }], stop_reason: 'tool_use' }); }) as any;
  const p = providerInfo('anthropic')!;
  const e = new AnthropicEngine({ apiKey: 'sk-ant-x', models: ['claude-haiku-5-5'], baseUrl: p.baseUrl, provider: p, fetchImpl: f });
  const r = await e.generate({ system: 's', contents: [{ role: 'user', parts: [{ text: 'hi' }] }], tools: [{ name: 'create_task', description: 'd' }] });
  expect(r.text).toBe('אעשה');
  expect(r.functionCalls[0]).toEqual({ id: 't1', name: 'create_task', args: { title: 'x' } });
  expect(bodies[0].url).toBe('https://api.anthropic.com/v1/messages');
  expect(bodies[0].headers['x-api-key']).toBe('sk-ant-x');
  expect(bodies[0].body.system).toBe('s');
  expect(bodies[0].body.tools[0].input_schema).toEqual({ type: 'object', properties: {} });
  const m = e.toMessages({ contents: [{ role: 'user', parts: [{ text: 'a' }] }, r.content, { role: 'user', parts: [{ functionResponse: { name: 'create_task', response: { ok: 1 }, id: 't1' } }] }] });
  expect(m[2].content[0]).toEqual({ type: 'tool_result', tool_use_id: 't1', content: '{"ok":1}' });
});

test('errors are clear: quota, payment, bad key, model', async () => {
  const p = providerInfo('openai')!;
  const run = async (status: number, body: any) => {
    const e = new OpenAICompatEngine({ apiKey: 'k', models: ['m'], baseUrl: p.baseUrl, provider: p, fetchImpl: (async () => resp(status, body)) as any });
    try { await e.generate({ contents: [{ role: 'user', parts: [{ text: 'x' }] }] }); return null; } catch (err: any) { return err as AiError; }
  };
  expect((await run(429, { error: { message: 'Rate limit' } }))!.kind).toBe('quota');
  const pay = (await run(429, { error: { message: 'You exceeded your current quota', code: 'insufficient_quota' } }))!;
  expect(pay.kind).toBe('payment');
  expect(pay.hebrew).toContain('OpenAI');
  expect((await run(401, { error: { message: 'Incorrect API key' } }))!.kind).toBe('auth');
  expect((await run(404, { error: { message: 'The model `x` does not exist' } }))!.kind).toBe('model_not_found');
  expect((await run(402, { error: 'Insufficient credits' }))!.kind).toBe('payment');
});

test('a failing free provider never falls back to a paid one', async () => {
  const list: ProviderConfig[] = [
    { id: 'gemini', enabled: true, models: ['g'], key: GOOD },
    { id: 'openai', enabled: true, models: ['m'], key: 'sk-x' },
    { id: 'groq', enabled: true, models: ['l'], key: 'gsk_x' },
    { id: 'mistral', enabled: false, models: ['s'], key: 'k' },
  ];
  expect(orderProviders(list, 'gemini').map((c) => c.id)).toEqual(['gemini', 'groq']);
  expect(orderProviders(list, 'openai').map((c) => c.id)).toEqual(['openai', 'gemini', 'groq']);
  const hosts: string[] = [];
  const f = (async (url: string) => { hosts.push(new URL(url).host); if (url.includes('googleapis')) return resp(429, { error: { message: 'quota' } }); return resp(200, { model: 'l', choices: [{ message: { content: 'מגרוק' } }] }); }) as any;
  const r = await new ChainEngine(orderProviders(list, 'gemini'), { fetchImpl: f }).generate({ contents: [{ role: 'user', parts: [{ text: 'x' }] }] });
  expect(r.text).toBe('מגרוק');
  expect(hosts).not.toContain('api.openai.com');
  // Any failure moves on: a rejected key at Gemini still lets Groq answer.
  const tried: string[] = [];
  const badAuth = (async (url: string) => { tried.push(new URL(url).host); return url.includes('googleapis') ? resp(400, { error: { message: 'API key not valid' } }) : resp(200, { model: 'l', choices: [{ message: { content: 'גיבוי' } }] }); }) as any;
  expect((await new ChainEngine(orderProviders(list, 'gemini'), { fetchImpl: badAuth }).generate({ contents: [{ role: 'user', parts: [{ text: 'x' }] }] })).text).toBe('גיבוי');
  expect(tried).not.toContain('api.openai.com');
  // A paid provider joins the chain only when she allowed it as a backup.
  expect(orderProviders(list.map((c) => (c.id === 'openai' ? { ...c, paidBackup: true } : c)), 'gemini').map((c) => c.id)).toEqual(['gemini', 'openai', 'groq']);
  // When every provider fails, the last error comes back.
  const down = (async () => resp(503, { error: { message: 'overloaded' } })) as any;
  await expect(new ChainEngine(orderProviders(list, 'gemini'), { fetchImpl: down, sleep: async () => {} } as any).generate({ contents: [{ role: 'user', parts: [{ text: 'x' }] }] })).rejects.toBeTruthy();
});

test('web search goes to Gemini when it is on', async () => {
  const hosts: string[] = [];
  const f = (async (url: string) => { hosts.push(new URL(url).host); return resp(200, { candidates: [{ content: { parts: [{ text: 'נמצא' }] } }] }); }) as any;
  const list: ProviderConfig[] = [{ id: 'groq', enabled: true, models: ['l'], key: 'gsk_x' }, { id: 'gemini', enabled: true, models: ['g'], key: GOOD }];
  const r = await new ChainEngine(orderProviders(list, 'groq'), { fetchImpl: f }).generate({ contents: [{ role: 'user', parts: [{ text: 'x' }] }], builtinTools: [{ google_search: {} }] });
  expect(r.text).toBe('נמצא');
  expect(hosts).toEqual(['generativelanguage.googleapis.com']);
});

test('test button gives a real result and a network diagnosis', async () => {
  const ok = (async (url: string) => url.endsWith('/models') ? resp(200, { data: [{ id: 'llama-3.3-70b-versatile' }, { id: 'x' }] }) : resp(200, { model: 'llama-3.3-70b-versatile', choices: [{ message: { content: 'תקין' } }] })) as any;
  const r = await testProvider({ id: 'groq', enabled: true, models: ['llama-3.3-70b-versatile'], key: 'gsk_abcdefghijklmnopqrstuvwxyz' }, ok);
  expect(r.ok).toBe(true);
  expect(r.text).toContain('מחובר');
  expect(r.models).toEqual(['llama-3.3-70b-versatile', 'x']);
  const blocked = (async (url: string) => { if (url.includes('google.com/generate_204')) return resp(204, {}); throw new TypeError('Network request failed'); }) as any;
  const b = await testProvider({ id: 'gemini', enabled: true, models: ['g'], key: GOOD }, blocked);
  expect(b.ok).toBe(false);
  expect(b.text).toContain('לפתוח את generativelanguage.googleapis.com');
  expect(b.text).toContain('Network request failed');
  const offline = (async () => { throw new TypeError('Network request failed'); }) as any;
  expect(await diagnoseNetwork('https://api.groq.com/openai/v1', offline)).toContain('לא מגיעה לאף אתר');
});

test('each model of a provider is tried before moving on', async () => {
  const seen: string[] = [];
  const f = (async (_u: string, init: any) => { const m = JSON.parse(init.body).model; seen.push(m); return m === 'a' ? resp(404, { error: { message: 'model not found' } }) : resp(200, { model: m, choices: [{ message: { content: 'ok' } }] }); }) as any;
  const r = await new ChainEngine([{ id: 'groq', enabled: true, models: ['a', 'b'], key: 'gsk_abcdefghijklmnopqrstuvwxyz' }], { fetchImpl: f }).generate({ contents: [{ role: 'user', parts: [{ text: 'x' }] }] });
  expect(seen).toEqual(['a', 'b']);
  expect(r.model).toBe('b');
});

test('a filter block page is named as the filter, with the host to open', async () => {
  const { probeHost, explainProbe } = require('../src/ai/providers');
  const page = (async () => ({ status: 418, headers: { get: () => 'text/html' }, text: async () => '<html>האתר חסום על ידי נטפרי</html>' })) as any;
  const p = await probeHost('https://buvsncngflediiunrkoa.supabase.co', page);
  expect(p).toMatchObject({ ok: false, reason: 'filter_page', host: 'buvsncngflediiunrkoa.supabase.co' });
  expect(explainProbe(p)).toContain('נחסם על ידי סינון');
  const fine = (async () => ({ status: 404, headers: { get: () => 'application/json' }, text: async () => '{}' })) as any;
  expect((await probeHost('https://buvsncngflediiunrkoa.supabase.co', fine)).ok).toBe(true);
});

test('when every provider fails, the chat says why for each one and names the blocked host', async () => {
  const net = (async (url: string) => {
    if (url.includes('generate_204') || url.includes('cdn-cgi')) return resp(204, {});
    if (url.includes('googleapis.com') && !url.includes(':generateContent')) return { status: 418, headers: { get: () => 'text/html' }, text: async () => 'האתר חסום', json: async () => ({}) } as any;
    if (url.includes('googleapis.com')) throw new TypeError('Network request failed');
    return resp(401, { error: { message: 'invalid api key' } });
  }) as any;
  const chain = [{ id: 'gemini', enabled: true, models: ['g'], key: GOOD }, { id: 'groq', enabled: true, models: ['l'], key: 'gsk_abcdefghijklmnopqrstuvwxyz' }];
  const err: any = await new ChainEngine(chain, { fetchImpl: net, sleep: async () => {} } as any).generate({ contents: [{ role: 'user', parts: [{ text: 'x' }] }] }).catch((e) => e);
  expect(err.hebrew).toContain('ניסיתי 2 ספקים');
  expect(err.hebrew).toContain('generativelanguage.googleapis.com נחסם על ידי סינון');
  expect(err.hebrew).toContain('Groq');
});

test('network check: open, blocked by a filter page, and unreachable services are told apart', async () => {
  const { checkOpenServices } = require('../src/ai/providers');
  const fetchImpl = async (url: string) => {
    if (url.includes('api.groq.com') || url.includes('google.com')) return { status: 404, headers: { get: () => 'application/json' }, text: async () => '{}' };
    if (url.includes('generativelanguage')) return { status: 403, headers: { get: () => 'text/html' }, text: async () => '<h1>האתר חסום על ידי רימון</h1>' };
    throw new Error('Network request failed');
  };
  const r = await checkOpenServices('https://abc.supabase.co', 'image.pollinations.ai', fetchImpl as any, 500);
  const by = Object.fromEntries(r.services.map((s: any) => [s.id, s]));
  expect(r.internet).toBe(true);
  expect(by.groq).toEqual(expect.objectContaining({ ok: true, kind: 'ai', keyUrl: 'https://console.groq.com/keys' }));
  expect(by.gemini).toEqual(expect.objectContaining({ ok: false, reason: 'filter_page' }));
  expect(by.cloud).toEqual(expect.objectContaining({ ok: false, host: 'abc.supabase.co' }));
  expect(by.images.host).toBe('image.pollinations.ai');
  expect(r.services.some((s: any) => s.id === 'openai' || s.id === 'ollama')).toBe(false);
});

test('keyless services: usable with no key, last in the chain, and long requests are cut to fit', () => {
  const { orderProviders, fitToLimit, providerInfo } = require('../src/ai/providers');
  const chain = orderProviders([{ id: 'gemini', enabled: true, models: [], key: 'AIza' + 'x'.repeat(35) }, { id: 'kilo', enabled: true, models: [], key: '' }, { id: 'pollinations', enabled: true, models: [], key: '' }, { id: 'groq', enabled: true, models: [], key: '' }], 'gemini');
  expect(chain.map((c: any) => c.id)).toEqual(['gemini', 'kilo', 'pollinations']);
  expect(providerInfo('pollinations').keyless).toBe(true);
  const body: any = { messages: [{ role: 'system', content: 'S'.repeat(9000) }, { role: 'user', content: 'ישן '.repeat(2000) }, { role: 'assistant', content: 'תשובה' }, { role: 'tool', content: '{}' }, { role: 'user', content: 'מה השעה?' }], tools: [{ type: 'function' }], max_tokens: 8000 };
  fitToLimit(body, 15000);
  expect(body.tools).toBeUndefined();
  expect(JSON.stringify(body).length).toBeLessThan(15000);
  expect(body.messages[body.messages.length - 1].content).toBe('מה השעה?');
  expect(body.messages[1].role).toBe('user');
  expect(body.max_tokens).toBe(1500);
});
