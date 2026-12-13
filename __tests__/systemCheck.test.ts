import { testDb } from './helpers';
import * as repo from '../src/db/repo';
import { systemCheck, checkSummary } from '../src/core/systemCheck';
test('system check reports database, AI, cloud and connections honestly', async () => {
  const db = await testDb();
  await repo.createTask(db, { title: 'x' });
  let items = await systemCheck(db, { hasAiKey: false, cloud: async () => null });
  expect(items[0]).toMatchObject({ name: 'מסד הנתונים בטלפון', ok: true });
  expect(items.find((i) => i.name.includes('מנוע ה־AI'))).toMatchObject({ ok: null });
  expect(checkSummary(items)).toContain('עוד לא הוגדרו');
  await repo.setConnection(db, 'github', 'error', '', 'ה־token לא תקין');
  items = await systemCheck(db, { hasAiKey: true, pingAi: async () => { throw Object.assign(new Error('x'), { hebrew: 'המפתח לא תקין' }); }, cloud: async () => '3 רשומות' });
  expect(items.find((i) => i.name.includes('מנוע ה־AI'))).toMatchObject({ ok: false, detail: 'המפתח לא תקין' });
  expect(items.find((i) => i.name === 'חיבור github')).toMatchObject({ ok: false });
  expect(checkSummary(items)).toBe('2 בעיות נמצאו');
});
