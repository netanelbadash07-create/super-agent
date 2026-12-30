import {
  PREVIEW_AI_BRIDGE_TAG,
  PREVIEW_AI_BRIDGE_SCRIPT,
  PREVIEW_AI_CHANNEL,
  PREVIEW_AI_MAX_ENVELOPE_CHARS,
  PREVIEW_AI_MAX_PROMPT_CHARS,
  nativePreviewAiReplyScript,
  parsePreviewAiEnvelope,
  parsePreviewAiRequest,
} from '../src/builder/previewAi';
import { bundle } from '../src/builder/files';
import { normalizePreviewStorage, PREVIEW_STORAGE_CHANNEL, previewStorageKey, sandboxHtml, updatePreviewStorage } from '../src/ui/sandbox';

describe('isolated preview AI bridge', () => {
  test('accepts only bounded plain-text requests with a scoped request id', () => {
    expect(parsePreviewAiRequest({
      channel: PREVIEW_AI_CHANNEL,
      type: 'request',
      requestId: 'sa-123-1',
      prompt: '  תן הצעה אחת  ',
    })).toEqual({
      channel: PREVIEW_AI_CHANNEL,
      type: 'request',
      requestId: 'sa-123-1',
      prompt: 'תן הצעה אחת',
    });
    expect(parsePreviewAiRequest({ channel: PREVIEW_AI_CHANNEL, type: 'request', requestId: 'bad-id', prompt: 'שאלה' })).toBeNull();
    expect(parsePreviewAiRequest({ channel: PREVIEW_AI_CHANNEL, type: 'request', requestId: 'sa-1', prompt: ' '.repeat(2) })).toBeNull();
    expect(parsePreviewAiRequest({ channel: PREVIEW_AI_CHANNEL, type: 'request', requestId: 'sa-1', prompt: 'x'.repeat(PREVIEW_AI_MAX_PROMPT_CHARS + 1) })).toBeNull();
    expect(parsePreviewAiRequest({ channel: 'other', type: 'request', requestId: 'sa-1', prompt: 'שאלה' })).toBeNull();
    expect(parsePreviewAiRequest(null)).toBeNull();
  });

  test('strips control characters without corrupting Hebrew or newlines', () => {
    expect(parsePreviewAiRequest({
      channel: PREVIEW_AI_CHANNEL,
      type: 'request',
      requestId: 'sa-2',
      prompt: '  שלום\u0000\nעולם  ',
    })?.prompt).toBe('שלום\nעולם');
  });

  test('rejects oversized native envelopes before parsing and accepts a bounded request', () => {
    const request = { channel: PREVIEW_AI_CHANNEL, type: 'request', requestId: 'sa-safe', prompt: 'שלום' };
    expect(parsePreviewAiEnvelope(JSON.stringify(request))).toEqual(request);
    expect(parsePreviewAiEnvelope('{"ignored":"' + 'x'.repeat(PREVIEW_AI_MAX_ENVELOPE_CHARS) + '"}')).toBeNull();
    expect(parsePreviewAiEnvelope({ ...request })).toBeNull();
  });

  test('bridge never exposes a provider key or direct network API', () => {
    expect(PREVIEW_AI_BRIDGE_SCRIPT).toContain('window.SuperAgentAI');
    expect(PREVIEW_AI_BRIDGE_SCRIPT).toContain('postMessage');
    expect(PREVIEW_AI_BRIDGE_SCRIPT).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|AIza|apiKey/i);
  });

  test('preview bundle injects the bridge while preserving its no-network CSP', () => {
    const html = bundle([{
      path: 'index.html',
      content: '<!doctype html><html dir="rtl"><head></head><body><main>בדיקה</main></body></html>',
    }], PREVIEW_AI_BRIDGE_TAG);
    expect(html).toContain("connect-src 'none'");
    expect(html).toContain('window.SuperAgentAI');
    expect(html).toContain('super-agent-preview-ai');
  });

  test('AI request crosses the isolated preview boundary and resolves only from a host reply', async () => {
    const { JSDOM } = require('jsdom');
    const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only', url: 'https://p1.superagent.invalid/' });
    const sent: any[] = [];
    (dom.window as any).ReactNativeWebView = { postMessage: (raw: string) => sent.push(JSON.parse(raw)) };
    dom.window.eval(PREVIEW_AI_BRIDGE_SCRIPT);
    const pending = (dom.window as any).SuperAgentAI.ask('מה ההצעה?');
    expect(sent).toHaveLength(1);
    expect(parsePreviewAiRequest(sent[0])?.prompt).toBe('מה ההצעה?');
    (dom.window as any).__saPreviewAiReply({
      channel: PREVIEW_AI_CHANNEL,
      type: 'reply',
      requestId: sent[0].requestId,
      text: 'ההצעה נשמרה.',
    });
    await expect(pending).resolves.toBe('ההצעה נשמרה.');
    dom.window.close();
  });

  test('web iframe replies only through the transferred MessagePort', async () => {
    const { MessageChannel } = require('worker_threads');
    const { JSDOM } = require('jsdom');
    const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only', url: 'https://p1.superagent.invalid/' });
    const sent: any[] = [];
    (dom.window as any).MessageChannel = MessageChannel;
    Object.defineProperty(dom.window, 'parent', { configurable: true, value: { postMessage: (message: unknown, _target: string, ports: any[]) => sent.push({ message, port: ports[0] }) } });
    dom.window.eval(PREVIEW_AI_BRIDGE_SCRIPT);
    const pending = (dom.window as any).SuperAgentAI.ask('שאלה דרך דף המקור');
    expect(sent).toHaveLength(1);
    const request = parsePreviewAiEnvelope(sent[0].message);
    expect(request?.prompt).toBe('שאלה דרך דף המקור');
    sent[0].port.postMessage({ channel: PREVIEW_AI_CHANNEL, type: 'reply', requestId: request!.requestId, text: 'תשובה בערוץ הפרטי' });
    await expect(pending).resolves.toBe('תשובה בערוץ הפרטי');
    sent[0].port.close();
    dom.window.close();
  });

  test('web sandbox storage round-trips a bounded per-project snapshot without sharing sessionStorage', () => {
    const seed = normalizePreviewStorage({ saved: 'התקדמות', malformed: 42, huge: 'x'.repeat(100_001) });
    expect(seed).toEqual({ saved: 'התקדמות' });
    const html = sandboxHtml('<!doctype html><html><head></head><body></body></html>', seed);
    expect(html).toContain("var data={\"saved\":\"התקדמות\"}");
    expect(html).toContain(`channel='${PREVIEW_STORAGE_CHANNEL}'`);
    const next = updatePreviewStorage(seed, { channel: PREVIEW_STORAGE_CHANNEL, type: 'set', key: 'saved', value: 'נשמר אחרי רענון' });
    expect(next).toEqual({ saved: 'נשמר אחרי רענון' });
    expect(updatePreviewStorage(seed, { channel: PREVIEW_STORAGE_CHANNEL, type: 'set', key: 'other', value: 9 })).toBeNull();
    expect(updatePreviewStorage(seed, { channel: PREVIEW_STORAGE_CHANNEL, type: 'clear' })).toEqual({});
    expect(previewStorageKey(7)).not.toBe(previewStorageKey(8));
    const special = updatePreviewStorage({}, { channel: PREVIEW_STORAGE_CHANNEL, type: 'set', key: '__proto__', value: 'safe value' });
    expect(Object.prototype.hasOwnProperty.call(special, '__proto__')).toBe(true);
    expect(special?.['__proto__']).toBe('safe value');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  test('native reply serialization cannot terminate the injected script', () => {
    const script = nativePreviewAiReplyScript({
      channel: PREVIEW_AI_CHANNEL,
      type: 'reply',
      requestId: 'sa-123',
      text: '</script><script>steal()</script>',
    });
    expect(script).toContain('\\u003c/script\\u003e');
    expect(script).not.toMatch(/<\/script/i);
  });
});
