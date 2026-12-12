import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { initServices, device } from './services';
import { buildBackup, restoreBackup } from './backupData';
import * as repo from '../db/repo';
import { emitChange } from './bus';

export async function exportBackupFile(): Promise<string> {
  const db = await initServices();
  const b = await buildBackup(db);
  const name = `super-agent-backup-${b.created_at.slice(0, 10)}.json`;
  const uri = await device.writeFile(name, JSON.stringify(b));
  if (!(await device.fileExists(uri))) throw new Error('הקובץ לא נשמר');
  await device.shareFile(uri, 'application/json');
  const n = Object.values(b.tables).reduce((a, t) => a + t.length, 0);
  await repo.logActivity(db, 'backup', `נוצר גיבוי: ${n} רשומות`);
  return `נוצר גיבוי עם ${n} רשומות (${name}). אפשר לשמור אותו ב־Drive או לשלוח לעצמך.`;
}

export async function importBackupFile(): Promise<string | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/*', '*/*'], copyToCacheDirectory: true, multiple: false });
  if (r.canceled || !r.assets?.length) return null;
  const a: any = r.assets[0];
  const text = a.file ? await a.file.text() : await FileSystem.readAsStringAsync(a.uri);
  const db = await initServices();
  const res = await restoreBackup(db, text);
  await repo.logActivity(db, 'backup', `שוחזר גיבוי: ${res.rows} רשומות`);
  emitChange();
  return `שוחזרו ${res.rows} רשומות מ־${res.tables} סוגי נתונים.`;
}
