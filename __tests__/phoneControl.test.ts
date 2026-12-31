import { APK_RUNTIME_PERMISSIONS } from '../src/core/phoneControlGuard';
import { PhoneController, isSensitiveApp, type PhoneControlNative, type ScreenRead } from '../src/agent/phoneControl';
import { TOOL_MAP } from '../src/agent/tools';
import { testDb, fakeDevice } from './helpers';

function fakeNative(screens: ScreenRead[]) {
  let cur = 0;
  const log: string[] = [];
  const n: PhoneControlNative & { log: string[]; next: () => void } = {
    log, next: () => { cur = Math.min(cur + 1, screens.length - 1); },
    isEnabled: () => true,
    openAccessibilitySettings: () => true,
    readScreen: async () => screens[cur],
    tap: async (i) => { log.push(`tap:${i}`); cur = Math.min(cur + 1, screens.length - 1); return 'clicked'; },
    typeText: async (i, t) => { log.push(`type:${i}:${t}`); return t; },
    scroll: async (f) => { log.push(`scroll:${f}`); return true; },
    globalAction: async (b) => { log.push(`button:${b}`); return true; },
    listApps: () => [{ package: 'com.whatsapp', label: 'WhatsApp' }, { package: 'com.google.android.gm', label: 'Gmail' }, { package: 'com.google.android.apps.maps', label: 'מפות' }],
    launchApp: (p) => { log.push(`launch:${p}`); return true; },
  };
  return n;
}
const node = (i: number, text: string, extra: Partial<ScreenRead['nodes'][0]> = {}) => ({ i, text, desc: '', id: '', cls: 'Button', clickable: true, editable: false, scrollable: false, password: false, checked: null, bounds: [0, 0, 10, 10], ...extra });
const chatScreen: ScreenRead = { package: 'com.whatsapp', nodes: [node(0, 'דנה'), node(1, '', { editable: true, clickable: false, desc: 'הקלדת הודעה', cls: 'EditText' }), node(2, 'שליחה'), node(3, '', { password: true, editable: true })] };
const sentScreen: ScreenRead = { package: 'com.whatsapp', nodes: [node(0, 'דנה'), node(4, 'שלום דנה')] };

test('the APK declares every permission it asks for, and never acts inside supervision or filter apps', async () => {
  const declared: string[] = require('../app.json').expo.android.permissions;
  for (const p of APK_RUNTIME_PERMISSIONS) expect(declared).toContain(p);
  for (const pkg of ['com.google.android.apps.kids.familylink', 'com.netspark.mobile']) {
    const c = new PhoneController(fakeNative([{ package: pkg, nodes: [node(0, 'כיבוי')] }]));
    await c.read();
    await expect(c.tap(0)).rejects.toThrow(/פיקוח|סינון/);
  }
});

test('the screen is read as a numbered list without passwords', async () => {
  const c = new PhoneController(fakeNative([chatScreen]));
  const s = await c.read();
  const text = PhoneController.describe(s);
  expect(text).toContain('[2] כפתור: שליחה');
  expect(text).toContain('[1] שדה טקסט: הקלדת הודעה');
  expect(text).toContain('[3] שדה סיסמה (לא נקרא)');
});

test('typing and tapping go through approval-free helpers only after a read, and never into passwords', async () => {
  const nat = fakeNative([chatScreen, sentScreen]);
  const c = new PhoneController(nat);
  await expect(c.tap(2)).rejects.toThrow(/לקרוא את המסך/);
  await c.read();
  await expect(c.type(3, 'secret')).rejects.toThrow(/סיסמ/);
  expect((await c.type(1, 'שלום דנה')).value).toBe('שלום דנה');
  await c.tap(2);
  expect(nat.log).toEqual(['type:1:שלום דנה', 'tap:2']);
});

test('money, code and password apps are never acted in', async () => {
  expect(isSensitiveApp('com.ideomobile.hapoalim')).toBe(true);
  expect(isSensitiveApp('com.paybox.app')).toBe(true);
  expect(isSensitiveApp('com.google.android.apps.authenticator2')).toBe(true);
  expect(isSensitiveApp('com.whatsapp')).toBe(false);
  const c = new PhoneController(fakeNative([{ package: 'com.leumi.leumiwallet', nodes: [node(0, 'העברה')] }]));
  await c.read();
  await expect(c.tap(0)).rejects.toThrow(/כסף, קודים או סיסמאות/);
});

test('agent tools: tap re-checks the item by its label and reports the new screen', async () => {
  const db = await testDb();
  const device = fakeDevice();
  const nat = fakeNative([chatScreen, sentScreen]);
  device.control = new PhoneController(nat);
  const ctx = { db, device, engine: () => null as any, runId: null };
  const read = await TOOL_MAP.phone_read_screen.execute({}, ctx as any);
  expect(read.ok && read.verified).toBe(true);
  const typed = await TOOL_MAP.phone_type.execute({ index: 1, label: 'הקלדת הודעה', text: 'שלום דנה' }, ctx as any);
  expect(typed.verified).toBe(true);
  const wrong = await TOOL_MAP.phone_tap.execute({ index: 2, label: 'מחיקה' }, ctx as any);
  expect(wrong.ok).toBe(false);
  expect(wrong.message).toMatch(/המסך השתנה/);
  const tap = await TOOL_MAP.phone_tap.execute({ index: 2, label: 'שליחה' }, ctx as any);
  expect(tap.ok).toBe(true);
  expect(tap.verified).toBe(true);
  expect(JSON.stringify(tap.data)).toContain('שלום דנה');
  const open = await TOOL_MAP.phone_open_app.execute({ app: 'gmail' }, ctx as any);
  expect(open.ok).toBe(true);
  expect(nat.log).toContain('launch:com.google.android.gm');
  const many = await TOOL_MAP.phone_open_app.execute({ app: 'com.google' }, ctx as any);
  expect(many.message).toMatch(/כמה אפליקציות/);
});

test('phone tools are blocked in view-only mode and always need approval for taps and typing', async () => {
  const { decide } = require('../src/agent/tools');
  expect(decide(TOOL_MAP.phone_tap, 'view', [])).toBe('blocked');
  expect(decide(TOOL_MAP.phone_tap, 'auto', ['phone_tap'])).toBe('ask');
  expect(decide(TOOL_MAP.phone_type, 'approve', [])).toBe('ask');
  expect(decide(TOOL_MAP.phone_control_status, 'view', [])).toBe('run');
});

test('calendar_read returns the phone calendar events, or explains a missing permission', async () => {
  const db = await testDb();
  const device: any = fakeDevice();
  device.readCalendar = async () => [{ title: 'רופא שיניים', start: '2026-12-14T08:00:00.000Z', end: '2026-12-14T09:00:00.000Z', location: '', calendar: 'Google', allDay: false }];
  const r = await TOOL_MAP.calendar_read.execute({ days: 3 }, { db, device, engine: () => null as any, runId: null } as any);
  expect(r.ok).toBe(true);
  expect(JSON.stringify(r.data)).toContain('רופא שיניים');
  device.readCalendar = async () => null;
  const denied = await TOOL_MAP.calendar_read.execute({}, { db, device, engine: () => null as any, runId: null } as any);
  expect(denied.message).toMatch(/אין הרשאה ליומן/);
});
