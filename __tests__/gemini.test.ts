import { GeminiEngine, AiError, trimHistory, pickDefaultModels, classifyHttp } from '../src/ai/gemini';
import { fakeGemini, textReply, callReply } from './helpers';

const noSleep = async () => {};

test('sends key in header, system prompt and tools, and parses text', async () => {
  const f = fakeGemini([textReply('שלום')]);
  const e = new GeminiEngine({ apiKey: 'K', fetchImpl: f.impl, sleep: noSleep });
  const r = await e.generate({ system: 'S', contents: [{ role: 'user', parts: [{ text: 'hi' }] }], tools: [{ name: 't', description: 'd' }] });
  expect(r.text).toBe('שלום');
  expect(f.calls[0].headers['x-goog-api-key']).toBe('K');
  expect(f.calls[0].url).not.toContain('key=');
  expect(f.calls[0].body.systemInstruction.parts[0].text).toBe('S');
  expect(f.calls[0].body.tools[0].functionDeclarations[0].name).toBe('t');
});

test('parses function calls and keeps the model turn verbatim (thought signatures)', async () => {
  const body = { candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'x', args: { a: 1 } }, thoughtSignature: 'sig' }] } }] };
  const e = new GeminiEngine({ apiKey: 'K', fetchImpl: fakeGemini([{ body }]).impl, sleep: noSleep });
  const r = await e.generate({ contents: [{ role: 'user', parts: [{ text: 'q' }] }] });
  expect(r.functionCalls).toEqual([{ name: 'x', args: { a: 1 }, id: undefined }]);
  expect(r.content.parts[0].thoughtSignature).toBe('sig');
});

test('retries 503 then succeeds', async () => {
  const f = fakeGemini([{ status: 503, body: { error: { message: 'overloaded' } } }, textReply('ok')]);
  const e = new GeminiEngine({ apiKey: 'K', fetchImpl: f.impl, sleep: noSleep });
  expect((await e.generate({ contents: [{ role: 'user', parts: [{ text: 'q' }] }] })).text).toBe('ok');
  expect(f.calls.length).toBe(2);
});

test('falls back to the next free model when the first is overloaded, never to another provider', async () => {
  const f = fakeGemini([
    { status: 503, body: {} }, { status: 503, body: {} }, { status: 503, body: {} },
    textReply('from lite'),
  ]);
  const e = new GeminiEngine({ apiKey: 'K', models: ['m1', 'm2'], fetchImpl: f.impl, sleep: noSleep });
  const r = await e.generate({ contents: [{ role: 'user', parts: [{ text: 'q' }] }] });
  expect(r.model).toBe('m2');
  expect(f.calls.every((c) => c.url.startsWith('https://generativelanguage.googleapis.com/'))).toBe(true);
});

test('timeout is reported as timeout in Hebrew after retries', async () => {
  const hang: typeof fetch = ((_u: string, init: any) => new Promise((_r, rej) => init.signal.addEventListener('abort', () => rej(new Error('aborted'))))) as any;
  const e = new GeminiEngine({ apiKey: 'K', models: ['m1'], timeoutMs: 20, maxRetries: 1, fetchImpl: hang, sleep: noSleep });
  await expect(e.generate({ contents: [{ role: 'user', parts: [{ text: 'q' }] }] })).rejects.toMatchObject({ kind: 'timeout' });
});

test('invalid key fails fast without retry', async () => {
  const f = fakeGemini([{ status: 400, body: { error: { message: 'API key not valid. Please pass a valid API key.' } } }]);
  const e = new GeminiEngine({ apiKey: 'bad', fetchImpl: f.impl, sleep: noSleep });
  const err = await e.generate({ contents: [{ role: 'user', parts: [{ text: 'q' }] }] }).catch((x) => x);
  expect(err).toBeInstanceOf(AiError);
  expect(err.kind).toBe('auth');
  expect(err.hebrew).toMatch(/מפתח/);
  expect(f.calls.length).toBe(1);
});

test('no key → no network call', async () => {
  const f = fakeGemini([]);
  const e = new GeminiEngine({ apiKey: '', fetchImpl: f.impl });
  await expect(e.generate({ contents: [] })).rejects.toMatchObject({ kind: 'no_key' });
  expect(f.calls.length).toBe(0);
});

test('429 with short retryDelay waits and retries; quota message says nothing was charged', async () => {
  const waits: number[] = [];
  const f = fakeGemini([{ status: 429, body: { error: { message: 'quota', details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '2s' }] } } }, textReply('ok')]);
  const e = new GeminiEngine({ apiKey: 'K', models: ['m1'], fetchImpl: f.impl, sleep: async (ms) => { waits.push(ms); } });
  await e.generate({ contents: [{ role: 'user', parts: [{ text: 'q' }] }] });
  expect(waits).toEqual([2000]);
  expect(classifyHttp(429, {}).hebrew).toMatch(/לא חויב/);
});

test('safety block and empty answers are classified', async () => {
  const e1 = new GeminiEngine({ apiKey: 'K', models: ['m'], maxRetries: 0, fetchImpl: fakeGemini([{ body: { promptFeedback: { blockReason: 'SAFETY' } } }]).impl });
  await expect(e1.generate({ contents: [{ role: 'user', parts: [{ text: 'q' }] }] })).rejects.toMatchObject({ kind: 'blocked' });
  const e2 = new GeminiEngine({ apiKey: 'K', models: ['m'], maxRetries: 0, fetchImpl: fakeGemini([{ body: { candidates: [{ content: { parts: [] }, finishReason: 'MAX_TOKENS' }] } }]).impl });
  await expect(e2.generate({ contents: [{ role: 'user', parts: [{ text: 'q' }] }] })).rejects.toMatchObject({ kind: 'empty' });
});

test('records metrics for every call', async () => {
  const seen: any[] = [];
  const e = new GeminiEngine({ apiKey: 'K', fetchImpl: fakeGemini([textReply('x')]).impl, onCall: (m) => seen.push(m) });
  await e.generate({ contents: [{ role: 'user', parts: [{ text: 'q' }] }] });
  expect(seen[0]).toMatchObject({ ok: true, errorKind: null });
});

test('trimHistory keeps newest turns and starts on a plain user turn', () => {
  const big = 'א'.repeat(1000);
  const cs: any[] = [];
  for (let i = 0; i < 50; i++) { cs.push({ role: 'user', parts: [{ text: big }] }); cs.push({ role: 'model', parts: [{ text: big }] }); }
  cs.push({ role: 'model', parts: [{ functionCall: { name: 'x', args: {} } }] });
  cs.push({ role: 'user', parts: [{ functionResponse: { name: 'x', response: {} } }] });
  const t = trimHistory(cs, 5000);
  expect(t.length).toBeLessThan(cs.length);
  expect(t[0].role).toBe('user');
  expect(t[0].parts[0].text).toBeDefined();
  expect(t[t.length - 1]).toBe(cs[cs.length - 1]);
});

test('trimHistory cuts a single huge message instead of dropping it', () => {
  const t = trimHistory([{ role: 'user', parts: [{ text: 'x'.repeat(100000) }] }], 1000);
  expect(t[0].parts[0].text!.length).toBe(1000);
});

test('pickDefaultModels prefers latest flash aliases and newest versions', () => {
  expect(pickDefaultModels(['gemini-2.0-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-pro'])).toEqual(['gemini-2.5-flash', 'gemini-2.5-flash-lite']);
  expect(pickDefaultModels(['gemini-flash-latest', 'gemini-flash-lite-latest', 'gemini-3-flash'])[0]).toBe('gemini-flash-latest');
});
