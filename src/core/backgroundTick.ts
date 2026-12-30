import { hebrewError } from './hebrewError';
// The work Android lets SUPER AGENT do while the app is closed: about every 15 minutes
// (Android's shortest interval for background work, and it may stretch it to save battery).
// Kept free of native imports so it can be tested.
import * as repo from '../db/repo';
import type { Db } from '../db/types';
import type { PhoneController, AppUsage } from '../agent/phoneControl';
import { staticCheck, securityCheck } from '../builder/files';
import { FAVORITE_SCAN_INTERVAL_MS, type FavoriteScanResult } from './supplierFavoriteScan';

export interface TickDeps {
  db: Db;
  runDueAutomations(): Promise<number>;
  syncCloud(): Promise<unknown>;
  checkConnectors?: () => Promise<{ skipped: boolean; working: number; waiting: number; blocked: { name: string; reason: string }[] }>;
  control?: PhoneController;
  notifyNow?(title: string, body: string): Promise<void>;
  now?: () => Date;
  scanFavoriteSuppliers?: () => Promise<FavoriteScanResult>;
}

const atMs = (now?: () => Date) => (now ? now() : new Date()).getTime();

export interface UsageSnapshot { at: string; apps: AppUsage[]; total: number }

/** One background round. Returns what it did, in Hebrew, for the log. */
export async function backgroundTick(d: TickDeps): Promise<string[]> {
  const done: string[] = [];
  const at = (d.now ? d.now() : new Date()).toISOString();
  if (await repo.getSetting(d.db, 'paused_all')) {
    await repo.setSetting(d.db, 'bg_last', JSON.stringify({ at, done: ['הכול עצור, לא בוצע כלום'] }));
    return ['הכול עצור, לא בוצע כלום'];
  }
  // 1. Automations that are due.
  try {
    const ran = await d.runDueAutomations();
    if (ran > 0) {
      done.push(`רצו ${ran} אוטומציות`);
      await d.notifyNow?.('SUPER AGENT', ran === 1 ? 'אוטומציה אחת רצה ברקע. התוצאה בשיחה "אוטומציות".' : `${ran} אוטומציות רצו ברקע. התוצאות בשיחה "אוטומציות".`).catch(() => {});
    }
  } catch (e: any) { done.push(`אוטומציות נכשלו: ${hebrewError(e)}`); }
  // 2. Cloud backup and sync.
  try { const r = await d.syncCloud(); if (r) done.push('סונכרן עם הענן'); } catch { done.push('הענן לא זמין עכשיו'); }
  // 3. Screen time, refreshed so it is ready when she asks (Android gives no live feed of it).
  if (d.control?.usageAllowed()) {
    try {
      const apps = await d.control.usageToday();
      const snap: UsageSnapshot = { at, apps, total: apps.reduce((s, a) => s + a.minutes, 0) };
      await repo.setSetting(d.db, 'usage_snapshot', JSON.stringify(snap));
      done.push('זמן המסך עודכן');
    } catch { /* access was turned off meanwhile */ }
  }
  // 4. Once a day: check every studio app's code (structure and security rules) and prepare a task for each problem.
  const day = at.slice(0, 10);
  if ((await repo.getSetting(d.db, 'apps_checked_day')) !== day) {
    try {
      const r = await checkStudioApps(d.db);
      await repo.setSetting(d.db, 'apps_checked_day', day);
      done.push(r.apps ? `נבדקו ${r.apps} אפליקציות מהסטודיו${r.newTasks ? `, ${r.newTasks} משימות תיקון חדשות` : ', בלי בעיות חדשות'}` : 'אין עדיין אפליקציות בסטודיו לבדיקה');
    } catch (e: any) { done.push(`בדיקת אפליקציות נכשלה: ${String(e?.message ?? e).slice(0, 100)}`); }
  }
  // 5. Recheck favorite supplier pages at most once every 24 hours. No AI/search API is called.
  if (d.scanFavoriteSuppliers) {
    try {
      const last = await repo.getSetting(d.db, 'supplier_favorites_scan_last');
      const lastMs = last ? new Date(last).getTime() : 0;
      if (!Number.isFinite(lastMs) || atMs(d.now) - lastMs >= FAVORITE_SCAN_INTERVAL_MS) {
        const scan = await d.scanFavoriteSuppliers();
        done.push(`נסרקו ${scan.checked} ספקים מועדפים: ${scan.verified} מחירים אומתו, ${scan.alerts} שינויים זוהו, ${scan.failed} מקורות לא אומתו`);
        if (scan.alerts > 0) await d.notifyNow?.('SUPER AGENT: שינוי במחיר ספק מועדף', `נמצאו ${scan.alerts} שינויי מחיר מאומתים. פתח את מסך הספקים לפרטים.`).catch(() => {});
      }
    } catch (e: any) { done.push(`סריקת ספקים מועדפים נכשלה: ${String(e?.message ?? e).slice(0, 120)}`); }
  }
  // 6. Periodic health check for public connectors (honest status: working / waiting / blocked with reason).
  if (d.checkConnectors) {
    try {
      const c = await d.checkConnectors();
      if (!c.skipped) {
        if (c.blocked.length) {
          done.push(`מחברים חסומים: ${c.blocked.map((b) => `${b.name} (${b.reason})`).join('; ')}`);
        } else {
          done.push(`נבדקו מחברים ציבוריים: ${c.working} עובדים, ${c.waiting} ממתינים`);
        }
      }
    } catch (e: any) { done.push(`בדיקת מחברים נכשלה: ${String(e?.message ?? e).slice(0, 120)}`); }
  }
  await repo.setSetting(d.db, 'bg_last', JSON.stringify({ at, done }));
  return done;
}

/** Runs the studio's code checks on the current version of every app. A critical or major problem becomes one task
 *  ("לתקן באפליקציה …"), only if an open task for that app doesn't already exist. Nothing in the app is changed. */
export async function checkStudioApps(db: Db): Promise<{ apps: number; problems: number; newTasks: number }> {
  const apps = await repo.listBuilderProjects(db);
  let problems = 0, newTasks = 0;
  const open = await repo.listTasks(db, { status: 'open' });
  for (const a of apps) {
    if (!a.current_version) continue;
    const files = await repo.listBuilderFiles(db, a.id, a.current_version);
    if (!files.length) continue;
    const issues = [...staticCheck(files), ...securityCheck(files)].filter((i) => i.severity !== 'minor');
    problems += issues.length;
    const title = `לתקן באפליקציה "${a.name}"`;
    if (!issues.length || open.some((t) => t.title === title)) continue;
    await repo.createTask(db, { title, details: `נמצא בבדיקה הלילית של גרסה ${a.current_version}:\n${issues.slice(0, 8).map((i) => `• ${i.file}: ${i.message}`).join('\n')}`, priority: issues.some((i) => i.severity === 'critical') ? 1 : 2, assignee: issues.some((i) => i.message.startsWith('אבטחה')) ? 'security' : 'developer', expected_result: 'הבדיקה עוברת בלי בעיות חמורות', success_criteria: 'בבנייה הבאה אין בעיות קריטיות או חמורות' });
    newTasks++;
  }
  await repo.logActivity(db, 'night', `בדיקת קוד לאפליקציות הסטודיו: ${apps.length} אפליקציות, ${problems} בעיות, ${newTasks} משימות חדשות`);
  return { apps: apps.length, problems, newTasks };
}

export async function lastUsageSnapshot(db: Db): Promise<UsageSnapshot | null> {
  const raw = await repo.getSetting(db, 'usage_snapshot');
  try { return raw ? (JSON.parse(raw) as UsageSnapshot) : null; } catch { return null; }
}

export async function lastBackgroundRun(db: Db): Promise<{ at: string; done: string[] } | null> {
  const raw = await repo.getSetting(db, 'bg_last');
  try { return raw ? JSON.parse(raw) : null; } catch { return null; }
}
