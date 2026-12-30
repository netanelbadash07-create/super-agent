import { testDb } from './helpers';
import * as repo from '../src/db/repo';
import { backgroundTick } from '../src/core/backgroundTick';
import { countConnectedPublicConnectors, checkAllPublicConnectors } from '../src/core/connectorHealth';
import type { TokenStore } from '../src/core/connections';

test('backgroundTick runs scheduled connector check and reports blocked connectors honestly', async () => {
  const db = await testDb();
  const done = await backgroundTick({
    db,
    runDueAutomations: async () => 0,
    syncCloud: async () => null,
    checkConnectors: async () => ({
      skipped: false,
      working: 1,
      waiting: 0,
      blocked: [{ name: 'Notion', reason: 'חסום על ידי סינון (418)' }],
    }),
    now: () => new Date('2026-12-30T10:00:00.000Z'),
  });
  expect(done.some((l) => l.includes('מחברים חסומים') && l.includes('Notion') && l.includes('418'))).toBe(true);
});

test('backgroundTick skips connector check when paused_all is active', async () => {
  const db = await testDb();
  await repo.setSetting(db, 'paused_all', '1');
  let called = false;
  await backgroundTick({
    db,
    runDueAutomations: async () => 0,
    syncCloud: async () => null,
    checkConnectors: async () => {
      called = true;
      return { skipped: false, working: 2, waiting: 0, blocked: [] };
    },
  });
  expect(called).toBe(false);
});

test('blocked connector is never counted as connected anywhere, even with stale connected row', async () => {
  const db = await testDb();
  // Seed a stale 'connected' row for github
  await repo.setConnection(db, 'github', 'connected', 'netanel');
  expect(repo.isConnectorConnected('connected', 'blocked')).toBe(false);
  expect(repo.isConnectorConnected('connected', 'working')).toBe(true);

  const blockedFetch: any = async () => ({
    ok: false,
    status: 418,
    headers: { get: () => 'text/html' },
    text: async () => '<html>netfree blocked</html>',
  });
  const s: TokenStore = { get: async () => 'ghp_tok', set: async () => {} };
  const res = await checkAllPublicConnectors(db, s, { force: true, fetchImpl: blockedFetch });
  expect(res.summary.working).toBe(0);
  expect(res.summary.blocked).toBe(2);

  const counts = await countConnectedPublicConnectors(db);
  expect(counts.working).toBe(0);
  expect(counts.blocked).toBe(2);
  expect((await repo.getConnection(db, 'github'))?.status).toBe('error');
});
