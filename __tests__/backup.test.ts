import { testDb } from './helpers';
import * as repo from '../src/db/repo';
import { buildBackup, restoreBackup } from '../src/core/backupData';

test('backup holds everything and restores into an empty phone', async () => {
  const db = await testDb();
  const p = await repo.createProject(db, 'עסק');
  await repo.createTask(db, { title: 'משימה', project_id: p.id, success_criteria: 'נשלח' });
  const d = await repo.createDocument(db, 'הצעה', 'md', 'v1');
  await repo.updateDocument(db, d.id, 'v2');
  await repo.addClient(db, { name: 'דנה' });
  await repo.setSetting(db, 'phone_mode', 'auto');
  await repo.setSetting(db, 'cloud_push_seq', '99');
  const b = await buildBackup(db);
  expect(JSON.stringify(b)).not.toMatch(/AIza|gemini_key/);
  expect(b.settings.cloud_push_seq).toBeUndefined();

  const fresh = await testDb();
  const r = await restoreBackup(fresh, JSON.stringify(b));
  expect(r.rows).toBeGreaterThanOrEqual(6);
  expect((await repo.listTasks(fresh))[0]).toMatchObject({ title: 'משימה', success_criteria: 'נשלח' });
  expect((await repo.listDocumentVersions(fresh, d.id)).map((v) => v.content)).toEqual(['v2', 'v1']);
  expect(await repo.getSetting(fresh, 'phone_mode')).toBe('auto');
  // restoring twice changes nothing
  await restoreBackup(fresh, JSON.stringify(b));
  expect(await repo.listTasks(fresh)).toHaveLength(1);
});

test('a wrong file is refused with a clear reason', async () => {
  const db = await testDb();
  await expect(restoreBackup(db, 'not json')).rejects.toThrow('לא JSON');
  await expect(restoreBackup(db, '{"app":"other"}')).rejects.toThrow('אינו גיבוי של SUPER AGENT');
  await expect(restoreBackup(db, JSON.stringify({ app: 'SUPER AGENT', version: 1, tables: { 'sqlite_master; DROP': [{ a: 1 }] }, settings: {} }))).resolves.toMatchObject({ rows: 0 });
});
