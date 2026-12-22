import { Share, Linking, Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as Print from 'expo-print';
import * as Speech from 'expo-speech';
import * as Clipboard from 'expo-clipboard';
import * as MailComposer from 'expo-mail-composer';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Notifications from 'expo-notifications';
import * as Calendar from 'expo-calendar/legacy';
import type { Device, OpenTarget } from './device';
import { PhoneController } from './phoneControl';
import { PhoneControl } from '../../modules/phone-control';

const DOCS = () => `${FileSystem.documentDirectory}exports/`;

async function ensureDir() {
  const info = await FileSystem.getInfoAsync(DOCS());
  if (!info.exists) await FileSystem.makeDirectoryAsync(DOCS(), { intermediates: true });
}

async function tryOpen(url: string): Promise<boolean> {
  try { await Linking.openURL(url); return true; } catch { return false; }
}
async function tryIntent(action: string, params?: IntentLauncher.IntentLauncherParams): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try { await IntentLauncher.startActivityAsync(action, params); return true; } catch { return false; }
}

export async function ensureNotificationPermission(): Promise<boolean> {
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  const req = await Notifications.requestPermissionsAsync();
  return req.granted;
}

export const device: Device = {
  control: new PhoneController(PhoneControl as any),
  async share(text, title) {
    try {
      const r = await Share.share({ message: text, title });
      return r.action === Share.sharedAction ? 'shared' : 'dismissed';
    } catch { return 'unavailable'; }
  },
  async shareFile(uri, mime) {
    if (!(await Sharing.isAvailableAsync())) return 'unavailable';
    await Sharing.shareAsync(uri, { mimeType: mime });
    return 'shared';
  },
  openUrl: (url) => tryOpen(url),
  async openTarget(target: OpenTarget, value?: string) {
    const v = value ?? '';
    const A = IntentLauncher.ActivityAction;
    switch (target) {
      case 'settings': return tryIntent(A.SETTINGS);
      case 'wifi': return tryIntent(A.WIFI_SETTINGS);
      case 'bluetooth': return tryIntent(A.BLUETOOTH_SETTINGS);
      case 'location': return tryIntent(A.LOCATION_SOURCE_SETTINGS);
      case 'battery': return tryIntent(A.BATTERY_SAVER_SETTINGS);
      case 'display': return tryIntent(A.DISPLAY_SETTINGS);
      case 'notifications': return tryIntent(A.APP_NOTIFICATION_SETTINGS, { extra: { 'android.provider.extra.APP_PACKAGE': 'com.meital.superagent' } });
      case 'dialer': return tryOpen(`tel:${v.replace(/[^\d+*#]/g, '')}`);
      case 'sms': return tryOpen(`sms:${v.replace(/[^\d+]/g, '')}`);
      case 'email': return tryOpen(`mailto:${encodeURIComponent(v)}`);
      case 'maps': return tryOpen(`geo:0,0?q=${encodeURIComponent(v)}`);
      case 'browser': return tryOpen(/^https?:\/\//.test(v) ? v : `https://www.google.com/search?q=${encodeURIComponent(v)}`);
      case 'whatsapp': return tryOpen(`https://wa.me/${v.replace(/\D/g, '')}`);
      case 'calendar': return tryIntent('android.intent.action.VIEW', { data: 'content://com.android.calendar/time/' });
      case 'camera': return tryIntent('android.media.action.STILL_IMAGE_CAMERA');
      default: return false;
    }
  },
  async composeEmail(m) {
    if (!(await MailComposer.isAvailableAsync())) {
      const ok = await tryOpen(`mailto:${m.to.join(',')}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}`);
      return ok ? 'unknown' : 'unavailable';
    }
    const r = await MailComposer.composeAsync({ recipients: m.to, subject: m.subject, body: m.body });
    return (r.status as any) === 'sent' ? 'sent' : (r.status as any) === 'saved' ? 'saved' : (r.status as any) === 'cancelled' ? 'cancelled' : 'unknown';
  },
  async scheduleNotification(title, body, at) {
    if (!(await ensureNotificationPermission())) throw new Error('אין הרשאת התראות. אשר התראות בהגדרות הטלפון ונסה שוב.');
    return Notifications.scheduleNotificationAsync({
      content: { title, body },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
    });
  },
  async listScheduledNotifications() {
    return (await Notifications.getAllScheduledNotificationsAsync()).map((n) => n.identifier);
  },
  cancelNotification: (id) => Notifications.cancelScheduledNotificationAsync(id),
  async notifyNow(title, body) {
    if (!(await ensureNotificationPermission())) return;
    await Notifications.scheduleNotificationAsync({ content: { title, body }, trigger: null });
  },
  async speak(text) {
    Speech.stop();
    Speech.speak(text, { language: 'he-IL', rate: 1.0 });
  },
  async writeFile(name, content, encoding = 'utf8') {
    await ensureDir();
    const uri = DOCS() + name.replace(/[\\/:*?"<>|]/g, '_');
    await FileSystem.writeAsStringAsync(uri, content, { encoding: encoding === 'base64' ? FileSystem.EncodingType.Base64 : FileSystem.EncodingType.UTF8 });
    return uri;
  },
  async fileExists(uri) {
    try { return (await FileSystem.getInfoAsync(uri)).exists; } catch { return false; }
  },
  async htmlToPdf(html, name) {
    const r = await Print.printToFileAsync({ html });
    await ensureDir();
    const dest = DOCS() + `${name.replace(/[\\/:*?"<>|]/g, '_')}.pdf`;
    await FileSystem.deleteAsync(dest, { idempotent: true });
    await FileSystem.moveAsync({ from: r.uri, to: dest });
    return dest;
  },
  addCalendarEvent: (e) => tryIntent('android.intent.action.INSERT', {
    data: 'content://com.android.calendar/events',
    extra: { title: e.title, beginTime: e.start.getTime(), endTime: e.end.getTime(), eventLocation: e.location ?? '', description: e.notes ?? '' },
  }),
  async readCalendar(from, to) {
    try {
      const perm = await Calendar.getCalendarPermissionsAsync();
      const ok = perm.granted || (await Calendar.requestCalendarPermissionsAsync()).granted;
      if (!ok) return null;
      const cals = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
      if (!cals.length) return [];
      const names = new Map(cals.map((c) => [c.id, c.title]));
      const evs = await Calendar.getEventsAsync(cals.map((c) => c.id), from, to);
      return evs.map((e) => ({ title: e.title ?? '', start: new Date(e.startDate).toISOString(), end: new Date(e.endDate).toISOString(), location: e.location ?? '', calendar: names.get(e.calendarId) ?? '', allDay: !!e.allDay }))
        .sort((a, b) => a.start.localeCompare(b.start));
    } catch { return null; }
  },
  async copyToClipboard(text) {
    try { await Clipboard.setStringAsync(text); return true; } catch { return false; }
  },
};
