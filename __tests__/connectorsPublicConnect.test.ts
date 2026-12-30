import { publicKeylessProviders, connectPublicConnectors, formatConnectorStatusLine } from '../src/core/connectorHealth';

test('publicKeylessProviders returns ONLY keyless free providers and never personal or paid services', () => {
  const list = publicKeylessProviders();
  const ids = list.map((p) => p.id);
  expect(ids.length).toBeGreaterThan(0);
  expect(ids).toContain('kilo');
  expect(ids).toContain('pollinations');
  for (const forbidden of ['github', 'notion', 'openai', 'anthropic', 'gemini', 'cohere', 'deepseek', 'together']) {
    expect(ids).not.toContain(forbidden);
  }
  expect(list.every((p) => p.keyless && p.cost !== 'paid')).toBe(true);
});

test('connectPublicConnectors enables only reachable public providers and reports blocked with Hebrew reason', async () => {
  const enabled: string[] = [];
  const fakeFetch: any = async (url: string) => {
    if (url.includes('pollinations')) {
      return { ok: false, status: 418, headers: { get: () => 'text/html' }, text: async () => '<html>האתר חסום - netfree</html>' };
    }
    return { ok: true, status: 200, headers: { get: () => 'application/json' }, text: async () => '{}' };
  };
  const res = await connectPublicConnectors({
    enableProvider: async (id) => { enabled.push(id); },
    fetchImpl: fakeFetch,
    now: () => new Date('2026-12-30T12:00:00.000Z'),
  });
  expect(enabled).toEqual(['kilo']);
  expect(res.enabledCount).toBe(1);
  expect(res.blockedCount).toBe(1);
  const blocked = res.results.find((r) => r.id === 'pollinations')!;
  expect(blocked.status).toBe('blocked');
  expect(blocked.enabled).toBe(false);
  expect(blocked.reason).toContain('סינון');
});

test('formatConnectorStatusLine includes honest status, check time, and Hebrew block reason', () => {
  const blockedLine = formatConnectorStatusLine({
    status: 'blocked',
    reason: 'נחסם על ידי סינון',
    checkedAt: '2026-12-30T12:00:00.000Z',
  });
  expect(blockedLine).toContain('חסום');
  expect(blockedLine).toContain('נחסם על ידי סינון');
  expect(blockedLine).toContain('נבדק:');

  const waitingLine = formatConnectorStatusLine({
    status: 'waiting',
    reason: 'ממתין לטוקן',
    checkedAt: null,
  });
  expect(waitingLine).toContain('ממתין');
  expect(waitingLine).toContain('טרם נבדק');
});
