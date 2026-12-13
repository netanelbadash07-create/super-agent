// The work Android lets SUPER AGENT do while the app is closed: about every 15 minutes
// (Android's shortest interval for background work, and it may stretch it to save battery).
// Kept free of native imports so it can be tested.
import * as repo from '../db/repo';
import type { Db } from '../db/types';
import type { PhoneController, AppUsage } from '../agent/phoneControl';

export interface TickDeps {
  db: Db;
  runDueAutomations(): Promise<number>;
  syncCloud(): Promise<unknown>;
  control?: PhoneController;
  notifyNow?(title: string, body: string): Promise<void>;
  now?: () => Date;
}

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
  } catch (e: any) { done.push(`אוטומציות נכשלו: ${String(e?.message ?? e).slice(0, 120)}`); }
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
  await repo.setSetting(d.db, 'bg_last', JSON.stringify({ at, done }));
  return done;
}

export async function lastUsageSnapshot(db: Db): Promise<UsageSnapshot | null> {
  const raw = await repo.getSetting(db, 'usage_snapshot');
  try { return raw ? (JSON.parse(raw) as UsageSnapshot) : null; } catch { return null; }
}

export async function lastBackgroundRun(db: Db): Promise<{ at: string; done: string[] } | null> {
  const raw = await repo.getSetting(db, 'bg_last');
  try { return raw ? JSON.parse(raw) : null; } catch { return null; }
}
