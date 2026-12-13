import * as repo from '../src/db/repo';
import { testDb } from './helpers';
import { PhoneController, safeNotification, type PhoneControlNative } from '../src/agent/phoneControl';
import { backgroundTick, lastUsageSnapshot, lastBackgroundRun } from '../src/core/backgroundTick';
import { ANDROID_LIMITS } from '../src/core/androidLimits';

function native(over: Partial<PhoneControlNative> = {}): PhoneControlNative {
  return {
    isEnabled: () => true, openAccessibilitySettings: () => true, readScreen: async () => ({ package: 'x', nodes: [] }),
    tap: async () => 'clicked', typeText: async () => '', scroll: async () => true, globalAction: async () => true,
    listApps: () => [{ package: 'com.whatsapp', label: 'WhatsApp' }], launchApp: () => true,
    hasUsageAccess: () => true,
    usageToday: async () => [{ package: 'com.whatsapp', label: 'WhatsApp', minutes: 95 }, { package: 'com.youtube', label: 'YouTube', minutes: 30 }],
    hasNotificationAccess: () => true,
    recentNotifications: () => [
      { key: 'a', package: 'com.whatsapp', app: 'WhatsApp', title: 'דנה', text: 'נפגשות ב־8?', time: 1765650000000 },
      { key: 'b', package: 'com.google.android.apps.messaging', app: 'Messages', title: 'קוד אימות', text: 'הקוד שלך הוא 482913', time: 1765650000000 },
      { key: 'c', package: 'com.leumi.leumiwallet', app: 'Leumi', title: 'חיוב', text: 'חויבת 120 ₪', time: 1765650000000 },
    ],
    openAppInfo: () => true, openStorePage: () => true,
    ...over,
  };
}

test('background round runs due automations, syncs, saves screen time and records the round', async () => {
  const db = await testDb();
  const notes: string[] = [];
  const done = await backgroundTick({ db, runDueAutomations: async () => 2, syncCloud: async () => ({ ok: true }), control: new PhoneController(native()), notifyNow: async (_t, b) => { notes.push(b); }, now: () => new Date('2026-12-14T08:00:00Z') });
  expect(done).toEqual(['רצו 2 אוטומציות', 'סונכרן עם הענן', 'זמן המסך עודכן', 'אין עדיין אפליקציות בסטודיו לבדיקה']);
  expect(notes[0]).toContain('2 אוטומציות רצו ברקע');
  const snap = await lastUsageSnapshot(db);
  expect(snap).toMatchObject({ at: '2026-12-14T08:00:00.000Z', total: 125 });
  expect((await lastBackgroundRun(db))!.done).toHaveLength(4);
});

test('background round does nothing while "stop everything" is on, and survives failures', async () => {
  const db = await testDb();
  await repo.setSetting(db, 'paused_all', new Date().toISOString());
  let ran = false;
  expect(await backgroundTick({ db, runDueAutomations: async () => { ran = true; return 1; }, syncCloud: async () => null })).toEqual(['הכול עצור, לא בוצע כלום']);
  expect(ran).toBe(false);
  await repo.setSetting(db, 'paused_all', '');
  const done = await backgroundTick({ db, runDueAutomations: async () => { throw new Error('אין רשת'); }, syncCloud: async () => { throw new Error('x'); }, control: new PhoneController(native({ hasUsageAccess: () => false })) });
  expect(done).toEqual(['אוטומציות נכשלו: אין רשת', 'הענן לא זמין עכשיו', 'אין עדיין אפליקציות בסטודיו לבדיקה']);
  expect(await lastUsageSnapshot(db)).toBeNull();
});

test('notifications hide money apps and mask one-time codes', () => {
  const list = new PhoneController(native()).notifications();
  expect(list[0]).toMatchObject({ app: 'WhatsApp', title: 'דנה', text: 'נפגשות ב־8?' });
  expect(list[1].text).toBe('הקוד שלך הוא ••••');
  expect(list[1].text).not.toContain('482913');
  expect(list[2]).toMatchObject({ hidden: true, title: '' });
  expect(list[2].text).not.toContain('120');
  expect(safeNotification({ key: 'd', package: 'com.x', app: 'X', title: 'משלוח', text: 'הזמנה 12345 בדרך', time: 0 }).text).toBe('הזמנה 12345 בדרך');
});

test('without the Android switch the agent explains where to turn it on', async () => {
  const c = new PhoneController(native({ hasUsageAccess: () => false, hasNotificationAccess: () => false }));
  await expect(c.usageToday()).rejects.toThrow('גישה לזמן מסך');
  expect(() => c.notifications()).toThrow('גישה להתראות');
  expect(() => new PhoneController(null).notifications()).toThrow('Android');
});

test('every Android limit has a workaround or says plainly that there is none', () => {
  expect(ANDROID_LIMITS.length).toBeGreaterThanOrEqual(8);
  for (const l of ANDROID_LIMITS) expect(l.how.length).toBeGreaterThan(20);
});

test('agent tools: screen time falls back to the background snapshot, app page opens settings or the store', async () => {
  const { TOOL_MAP } = require('../src/agent/tools');
  const db = await testDb();
  const opened: string[] = [];
  const nat = native({ openAppInfo: (p) => (opened.push('settings:' + p), true), openStorePage: (p) => (opened.push('store:' + p), true) });
  const ctx: any = { db, device: { control: new PhoneController(nat) }, engine: () => null, runId: null };
  const live = await TOOL_MAP.phone_usage_today.execute({}, ctx);
  expect(live.message).toBe('היום: 2 שעות ו־5 דקות במסך');
  await backgroundTick({ db, runDueAutomations: async () => 0, syncCloud: async () => null, control: new PhoneController(nat) });
  ctx.device.control = new PhoneController(native({ hasUsageAccess: () => false }));
  const snap = await TOOL_MAP.phone_usage_today.execute({}, ctx);
  expect(snap.ok).toBe(true);
  expect(snap.message).toContain('לפי העדכון האחרון');
  ctx.device.control = new PhoneController(nat);
  expect((await TOOL_MAP.phone_app_page.execute({ app: 'WhatsApp', where: 'settings' }, ctx)).ok).toBe(true);
  expect((await TOOL_MAP.phone_app_page.execute({ app: 'com.spotify.music', where: 'store' }, ctx)).ok).toBe(true);
  expect((await TOOL_MAP.phone_app_page.execute({ app: 'משהו', where: 'store' }, ctx)).ok).toBe(false);
  expect(opened).toEqual(['settings:com.whatsapp', 'store:com.spotify.music']);
  const n = await TOOL_MAP.phone_notifications.execute({ max: 2 }, ctx);
  expect(n.message).toBe('2 התראות אחרונות');
  const status = await TOOL_MAP.phone_control_status.execute({}, ctx);
  expect(status.data).toMatchObject({ usage: true, notifications: true });
});

test('release notes list every version after the installed one', () => {
  const { notesBetween, newer } = require('../src/core/releaseNotes');
  expect(newer('1.6.1', '1.6.0')).toBe(true);
  expect(newer('1.10.0', '1.9.9')).toBe(true);
  const fromOld = notesBetween('1.5.1', '1.6.1');
  expect(fromOld[0]).toContain('שליטה בטלפון');
  expect(fromOld.some((l: string) => l.includes('15 דקות'))).toBe(true);
  expect(notesBetween('1.6.0', '1.6.1').some((l: string) => l.includes('שליטה בטלפון: קריאת'))).toBe(false);
});


test('daily studio check makes one fix task per broken app, once a day, and never duplicates it', async () => {
  const { checkStudioApps } = require('../src/core/backgroundTick');
  const db = await testDb();
  const good = await repo.createBuilderProject(db, 'טובה', '');
  await repo.saveBuilderFiles(db, good.id, 1, [{ path: 'index.html', content: '<!doctype html><html dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body>שלום</body></html>' }]);
  await repo.updateBuilderProject(db, good.id, { current_version: 1 });
  const bad = await repo.createBuilderProject(db, 'שבורה', '');
  await repo.saveBuilderFiles(db, bad.id, 1, [{ path: 'index.html', content: '<html dir="rtl"><body><script src="app.js"></script></body></html>' }, { path: 'app.js', content: 'const k = "AIzaSyA1234567890abcdefghijklmnopqrstu"; eval("1")' }]);
  await repo.updateBuilderProject(db, bad.id, { current_version: 1 });
  const r = await checkStudioApps(db);
  expect(r).toMatchObject({ apps: 2, newTasks: 1 });
  const tasks = await repo.listTasks(db, { status: 'open' });
  expect(tasks).toHaveLength(1);
  expect(tasks[0]).toMatchObject({ title: 'לתקן באפליקציה "שבורה"', priority: 1, assignee: 'security' });
  expect(tasks[0].details).toContain('מפתח סודי');
  expect((await checkStudioApps(db)).newTasks).toBe(0);
  const first = await backgroundTick({ db, runDueAutomations: async () => 0, syncCloud: async () => null, now: () => new Date('2026-12-14T01:00:00Z') });
  expect(first.some((l: string) => l.startsWith('נבדקו 2 אפליקציות'))).toBe(true);
  const again = await backgroundTick({ db, runDueAutomations: async () => 0, syncCloud: async () => null, now: () => new Date('2026-12-14T01:15:00Z') });
  expect(again.some((l: string) => l.includes('אפליקציות'))).toBe(false);
});

test('a studio app gets a home-screen icon that opens it straight on its preview', () => {
  const calls: string[][] = [];
  const c = new PhoneController(native({ canPinShortcut: () => true, pinShortcut: (id: string, label: string, url: string) => (calls.push([id, label, url]), true) }));
  expect(c.canPinShortcut()).toBe(true);
  expect(c.pinStudioApp(7, 'ניהול לקוחות')).toBe(true);
  expect(calls).toEqual([['studio-7', 'ניהול לקוחות', 'superagent://studio/7?run=1']]);
  expect(new PhoneController(native()).canPinShortcut()).toBe(false);
  expect(() => new PhoneController(null).pinStudioApp(1, 'x')).toThrow('Android');
});
