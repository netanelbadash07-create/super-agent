import { testDb } from './helpers';
import * as repo from '../src/db/repo';
import { ChainEngine, orderProvidersWithProof, listUnprovenBackups, type ProviderConfig } from '../src/ai/providers';
import { buildConnectorCatalog, searchConnectors, countCatalogStatuses } from '../src/core/connectorCatalog';
import { githubIssues, type TokenStore } from '../src/core/connections';

test('connector catalog is deduplicated, real-only, and supports exact Hebrew search', () => {
  const catalog = buildConnectorCatalog();
  const ids = catalog.map((c) => c.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids).toContain('cohere');
  expect(ids).toContain('github');
  expect(ids).toContain('notion');

  expect(searchConnectors(catalog, 'קוהיר').map((c) => c.id)).toEqual(['cohere']);
  expect(searchConnectors(catalog, 'גיטהאב').map((c) => c.id)).toEqual(['github']);
  expect(searchConnectors(catalog, 'נושן').map((c) => c.id)).toEqual(['notion']);
  expect(searchConnectors(catalog, 'nonexistent-service-xyz')).toEqual([]);
  expect(searchConnectors(catalog, '', 'ai_public').every((c) => c.keyless && c.cost !== 'paid')).toBe(true);
});

test('countCatalogStatuses separates connected, ready_unused, waiting, and blocked without inflating counts', () => {
  const counts = countCatalogStatuses(['connected', 'ready_unused', 'ready_unused', 'waiting', 'blocked']);
  expect(counts).toEqual({ connected: 1, readyUnused: 2, waiting: 1, blocked: 1, total: 5 });
});

test('no usage is logged when validation fails before a real call, and offline errors are in Hebrew', async () => {
  const db = await testDb();
  const s: TokenStore = { get: async () => 'ghp_tok', set: async () => {} };
  const offlineFetch: any = async () => { throw new TypeError('Network request failed'); };
  await expect(githubIssues(s, '../../bad-repo', offlineFetch, { db })).rejects.toThrow('שם מאגר לא תקין');
  expect((await repo.connectorUsageSummary(db, 'github')).count).toBe(0);

  await expect(githubIssues(s, 'owner/repo', offlineFetch, { db })).rejects.toThrow('אין חיבור לרשת');
  const after = await repo.connectorUsageSummary(db, 'github');
  expect(after.count).toBe(1);
  expect(after.okCount).toBe(0);
});

test('failover under HTTP 429 and 403 switches only to freshly proven free backup with Hebrew-only error text', async () => {
  const list: ProviderConfig[] = [
    { id: 'gemini', enabled: true, models: ['gemini-flash-latest'], key: 'AIza' + 'x'.repeat(35) },
    { id: 'cohere', enabled: true, models: ['command-a-03-2025'], key: 'c'.repeat(40) },
    { id: 'groq', enabled: true, models: ['llama-3.3-70b-versatile'], key: 'gsk_' + 'y'.repeat(30) },
  ];
  // Only groq is freshly proven; cohere is unproven and must be skipped
  const chain = orderProvidersWithProof(list, 'gemini', new Set(['groq']));
  const skipped = listUnprovenBackups(list, 'gemini', new Set(['groq'])).map((c) => c.id);
  expect(chain.map((c) => c.id)).toEqual(['gemini', 'groq']);
  expect(skipped).toEqual(['cohere']);

  const f429: any = async (url: string) => {
    if (url.includes('generativelanguage')) return { ok: false, status: 429, json: async () => ({ error: { message: 'rate limit' } }) };
    return { ok: true, status: 200, json: async () => ({ model: 'llama-3.3-70b-versatile', choices: [{ message: { content: 'תשובת גיבוי' } }] }) };
  };
  const r = await new ChainEngine(chain, { fetchImpl: f429, skippedUnproven: skipped }).generate({
    contents: [{ role: 'user', parts: [{ text: 'hi' }] }],
  });
  expect(r.text).toBe('תשובת גיבוי');

  const f403: any = async () => ({ ok: false, status: 403, json: async () => ({ error: { message: 'Forbidden' } }) });
  await expect(new ChainEngine(chain, { fetchImpl: f403, skippedUnproven: skipped }).generate({
    contents: [{ role: 'user', parts: [{ text: 'hi' }] }],
  })).rejects.toThrow(/הוכחה חיה טרייה/);
});
