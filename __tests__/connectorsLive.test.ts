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

test('unproven backups are listed and reported in explainChainFailure with no generic dead-end message', async () => {
  const { listUnprovenBackups, explainChainFailure } = require('../src/ai/providers');
  const { AiError } = require('../src/ai/gemini');
  const list: ProviderConfig[] = [
    { id: 'gemini', enabled: true, models: [], key: 'AIza' + 'x'.repeat(35) },
    { id: 'cohere', enabled: true, models: [], key: 'c'.repeat(40) },
    { id: 'groq', enabled: true, models: [], key: 'gsk_' + 'y'.repeat(30) },
  ];
  expect(listUnprovenBackups(list, 'gemini', new Set(['groq'])).map((c: ProviderConfig) => c.id)).toEqual(['cohere']);
  const msg = await explainChainFailure(
    [{ c: list[0], err: new AiError('quota', '429', 429, 0, 'Google Gemini') }],
    undefined,
    ['cohere'],
  );
  expect(msg).toContain('Cohere');
  expect(msg).toContain('הוכחה חיה טרייה');
  expect(msg).not.toContain('ה-AI לא זמין כרגע');
});

test('periodic public connector health check reports working, waiting, and blocked with reason', async () => {
  const { checkConnectorHealth, checkAllPublicConnectors, HEALTH_LABEL } = require('../src/core/connectorHealth');
  const db = await testDb();

  // Blocked (NetFree/filter page 418): must NOT be marked connected
  const blockedFetch: any = async () => ({
    ok: false,
    status: 418,
    headers: { get: () => 'text/html' },
    text: async () => '<html>האתר חסום - netfree</html>',
  });
  const sWithToken: TokenStore = { get: async () => 'ghp_tok', set: async () => {} };
  const blocked = await checkConnectorHealth(db, sWithToken, 'github', blockedFetch);
  expect(blocked.status).toBe('blocked');
  expect(HEALTH_LABEL[blocked.status]).toBe('חסום');
  expect(blocked.reason).toContain('סינון');
  expect((await repo.getConnection(db, 'github'))?.status).toBe('error');

  // Reachable but no token -> waiting
  const okReachFetch: any = async () => ({
    ok: true,
    status: 200,
    headers: { get: () => 'application/json' },
    text: async () => JSON.stringify({ login: 'netanel', bot: { workspace_name: 'WS' } }),
  });
  const sEmpty: TokenStore = { get: async () => null, set: async () => {} };
  const waiting = await checkConnectorHealth(db, sEmpty, 'notion', okReachFetch);
  expect(waiting.status).toBe('waiting');
  expect(HEALTH_LABEL[waiting.status]).toBe('ממתין');

  // Periodic run saves results and skips redundant run within interval
  const run1 = await checkAllPublicConnectors(db, sEmpty, { force: true, fetchImpl: okReachFetch, nowMs: 1_000_000 });
  expect(run1.skipped).toBe(false);
  expect(run1.entries).toHaveLength(2);
  const run2 = await checkAllPublicConnectors(db, sEmpty, { fetchImpl: okReachFetch, nowMs: 1_000_000 + 60_000 });
  expect(run2.skipped).toBe(true);

  // systemCheck shows honest blocked reason for blocked connector
  await checkConnectorHealth(db, sWithToken, 'github', blockedFetch);
  const checks = await systemCheck(db, { hasAiKey: false });
  expect(checks.find((i) => i.name === 'חיבור github')?.ok).toBe(false);
  expect(checks.find((i) => i.name === 'חיבור github')?.detail).toContain('חסום');
});

test('githubCreateIssue records created issue ref_id in connector_usage', async () => {
  const { githubCreateIssue } = require('../src/core/connections');
  const db = await testDb();
  const s: TokenStore = { get: async () => 'ghp_tok', set: async () => {} };
  const fakeFetch: any = async () => ({ ok: true, status: 201, text: async () => JSON.stringify({ number: 99, html_url: 'https://github.com/o/r/issues/99' }) });
  await githubCreateIssue(s, 'o/r', 'title', 'body', fakeFetch, { db, refId: 'run:7' });
  const summary = await repo.connectorUsageSummary(db, 'github');
  expect(summary.count).toBe(1);
  expect(summary.lastRefId).toContain('issue:o/r#99');
});
