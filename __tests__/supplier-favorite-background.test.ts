import { testDb } from './helpers';
import { backgroundTick } from '../src/core/backgroundTick';

test('favorite supplier scan is scheduled no more than once per 24 hours', async () => {
  const db = await testDb();
  const now = () => new Date('2026-12-30T12:00:00.000Z');
  const scan = jest.fn(async () => {
    await db.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', ['supplier_favorites_scan_last', now().toISOString()]);
    return { checked: 2, verified: 2, alerts: 1, failed: 0, checkedAt: now().toISOString() };
  });
  const deps = {
    db,
    runDueAutomations: jest.fn().mockResolvedValue(0),
    syncCloud: jest.fn().mockResolvedValue(null),
    scanFavoriteSuppliers: scan,
    now,
  };

  await backgroundTick(deps);
  await backgroundTick(deps);

  expect(scan).toHaveBeenCalledTimes(1);
});
