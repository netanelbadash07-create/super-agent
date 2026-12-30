import { testDb } from './helpers';
import * as repo from '../src/db/repo';
import { providerInfo, orderProvidersWithProof, type ProviderConfig } from '../src/ai/providers';
import { findKeys } from '../src/core/keyDetect';
import { testConnection, githubIssues, type TokenStore } from '../src/core/connections';
import { systemCheck } from '../src/core/systemCheck';

test('Cohere is registered as free_limited OpenAI-compatible provider and detected by label', () => {
  const cohere = providerInfo('cohere');
  expect(cohere).toBeDefined();
  expect(cohere!.cost).toBe('free_limited');
  expect(cohere!.kind).toBe('openai');
  expect(cohere!.baseUrl).toBe('https://api.cohere.ai/compatibility/v1');
  const found = findKeys('cohere: ' + 'a'.repeat(40));
  expect(found.keys[0]?.provider).toBe('cohere');
});

test('orderProvidersWithProof keeps primary first and fails over only to freshly proven free backups', () => {
  const list: ProviderConfig[] = [
    { id: 'gemini', enabled: true, models: [], key: 'AIza' + 'x'.repeat(35) },
    { id: 'groq', enabled: true, models: [], key: 'gsk_' + 'y'.repeat(30) },
    { id: 'cohere', enabled: true, models: [], key: 'c'.repeat(40) },
    { id: 'openai', enabled: true, models: [], key: 'sk-' + 'z'.repeat(30) },
  ];
  expect(orderProvidersWithProof(list, 'gemini', new Set()).map((c) => c.id)).toEqual(['gemini']);
  expect(orderProvidersWithProof(list, 'gemini', new Set(['cohere'])).map((c) => c.id)).toEqual(['gemini', 'cohere']);
  expect(orderProvidersWithProof(list, 'gemini', new Set(['cohere', 'openai'])).map((c) => c.id)).toEqual(['gemini', 'cohere']);
});

test('freshProvenProviders excludes stale proofs and newer auth/payment failures', async () => {
  const db = await testDb();
  await repo.recordAiCall(db, 'cohere:command-a-03-2025', true, 420, null, 'cohere');
  await repo.recordAiCall(db, 'groq:llama-3.3-70b-versatile', true, 300, null, 'groq');
  await repo.recordAiCall(db, 'groq:llama-3.3-70b-versatile', false, 150, 'auth', 'groq');
  const proven = await repo.freshProvenProviders(db);
  expect(proven.cohere).toBeDefined();
  expect(proven.cohere.latencyMs).toBe(420);
  expect(proven.groq).toBeUndefined();
});

test('connector shows "מוכן, טרם שימש" before first use and logs real usage afterwards', async () => {
  const db = await testDb();
  const s: TokenStore = { get: async () => 'ghp_x', set: async () => {} };
  const fakeFetch: any = async (url: string) => {
    if (url.includes('/user')) return { ok: true, status: 200, text: async () => JSON.stringify({ login: 'netanel' }) };
    return { ok: true, status: 200, text: async () => JSON.stringify([{ number: 7, title: 'check', html_url: 'u7' }]) };
  };
  await testConnection(db, s, 'github', fakeFetch);
  const before = await systemCheck(db, { hasAiKey: false });
  expect(before.find((i) => i.name === 'חיבור github')?.detail).toContain('מוכן, טרם שימש');
  expect(repo.connectorDisplayStatus('connected', 0).label).toBe('מוכן, טרם שימש');

  await githubIssues(s, 'owner/repo', fakeFetch, { db, refId: 'run:42' });
  const summary = await repo.connectorUsageSummary(db, 'github');
  expect(summary.count).toBe(1);
  expect(summary.lastAction).toBe('github_issues');
  expect(summary.lastRefId).toBe('run:42');
  const after = await systemCheck(db, { hasAiKey: false });
  expect(after.find((i) => i.name === 'חיבור github')?.detail).toContain('פעיל · שימש 1 פעמים');
});
