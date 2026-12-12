import { testDb } from './helpers';
import * as repo from '../src/db/repo';
import { nextAt } from '../src/core/automations';

jest.mock('../src/core/services', () => ({ initServices: jest.fn(), agentDeps: jest.fn() }));

test('next run time is later today or tomorrow', () => {
  const from = new Date(2026, 11, 13, 9, 30);
  expect(nextAt('10:00', from).getDate()).toBe(13);
  expect(nextAt('10:00', from).getHours()).toBe(10);
  expect(nextAt('08:00', from).getDate()).toBe(14);
  expect(nextAt('09:30', from).getDate()).toBe(14);
});

test('automation time can change, and a bad time is refused', async () => {
  const db = await testDb();
  const a = await repo.addAutomation(db, { name: 'דוח', kind: 'daily', time: '08:00', prompt: 'x' });
  await repo.updateAutomation(db, a.id, { time: '21:15', enabled: 0, notification_id: null });
  const b = (await repo.listAutomations(db))[0];
  expect(b.time).toBe('21:15');
  expect(b.enabled).toBe(0);
  await expect(repo.updateAutomation(db, a.id, { time: '25:00' })).rejects.toThrow('בפורמט');
  await expect(repo.updateAutomation(db, a.id, { time: '8:00' })).rejects.toThrow('בפורמט');
});
