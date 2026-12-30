import { IncognitoSession, classifyDecision, decisionLabel, maySyncToCloud, needsApprovalGate, requireApprover, requireCloudConsent } from '../src/core/privacy';
import { decide, TOOL_MAP } from '../src/agent/tools';
import { testDb } from './helpers';
import * as repo from '../src/db/repo';
import { cancelApproval } from '../src/agent/agent';
import { APP_CLOUD_RPCS } from '../src/cloud/client';

test('incognito keeps nothing after end and forbids persist/sync/log', () => {
  const s = new IncognitoSession();
  s.add('סוד'); s.add('עוד סוד');
  expect(s.list()).toHaveLength(2);
  expect(s.mayPersist()).toBe(false);
  expect(s.maySync()).toBe(false);
  expect(s.mayLog()).toBe(false);
  expect(s.end()).toEqual({ wiped: 2 });
  expect(s.list()).toEqual([]);
  expect(() => s.add('אחרי הסוף')).toThrow();
});

test('cloud sync needs explicit consent with identity and time', () => {
  expect(maySyncToCloud(null)).toBe(false);
  expect(maySyncToCloud({ sync: false, decidedBy: { id: 'u1', label: 'נתנאל' }, at: new Date().toISOString() })).toBe(false);
  expect(() => requireCloudConsent({ sync: true, decidedBy: { id: '', label: '' }, at: new Date().toISOString() })).toThrow(/זהות/);
  expect(maySyncToCloud({ sync: true, decidedBy: { id: 'u1', label: 'נתנאל' }, at: new Date().toISOString() })).toBe(true);
});

test('cancelled is distinct from rejected and change request', () => {
  expect(classifyDecision(false)).toBe('rejected');
  expect(classifyDecision(false, 'שנה ניסוח')).toBe('change_requested');
  expect(decisionLabel('cancelled')).toBe('בוטל');
  expect(decisionLabel('rejected')).toBe('נדחה');
  expect(decisionLabel('cancelled')).not.toBe(decisionLabel('rejected'));
});

test('approver identity is required and the agent cannot approve itself', () => {
  expect(() => requireApprover('')).toThrow(/זהות/);
  expect(() => requireApprover({ id: 'agent', label: 'הסוכן' })).toThrow();
  expect(requireApprover({ id: 'u1', label: 'נתנאל' })).toEqual({ id: 'u1', label: 'נתנאל' });
});

test('external and sensitive tools ask even when marked safe or auto-allowed', () => {
  for (const name of ['web_research', 'fetch_url', 'github_repos', 'notion_search', 'schedule_night_work', 'calendar_read']) {
    expect(needsApprovalGate(TOOL_MAP[name])).toBe(true);
    expect(decide(TOOL_MAP[name], 'auto', [name])).toBe('ask');
  }
  expect(decide(TOOL_MAP.create_task, 'auto', [])).toBe('run');
});

test('cancelling an approval records cancelled (not rejected) with identity', async () => {
  const db = await testDb();
  const ap = await repo.createApproval(db, { run_id: null, tool: 'share_text', args: {}, summary: 'שיתוף', risk: 'always_approval' });
  expect(await cancelApproval(db, ap.id, { id: 'u1', label: 'נתנאל' })).toBe(true);
  const after = await repo.getApproval(db, ap.id);
  expect(after?.status).toBe('cancelled');
  expect(after?.decided_by).toContain('נתנאל');
  expect(await cancelApproval(db, ap.id, { id: 'u1', label: 'נתנאל' })).toBe(false);
});

test('cloud delete RPC is app-allowed; worker RPCs stay blocked', () => {
  expect(APP_CLOUD_RPCS).toContain('sa_delete_account_data');
  expect(APP_CLOUD_RPCS as readonly string[]).not.toContain('sa_worker_claim');
});
