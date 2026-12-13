// What the agent can do on the phone. The real implementation lives in deviceNative.ts;
// tests use a fake. Every method reports what actually happened.
import type { PhoneController } from './phoneControl';
export type PhoneMode = 'view' | 'approve' | 'auto';

export type OpenTarget =
  | 'settings' | 'wifi' | 'bluetooth' | 'location' | 'notifications' | 'battery' | 'display'
  | 'dialer' | 'sms' | 'email' | 'maps' | 'browser' | 'whatsapp' | 'calendar' | 'camera';

export interface Device {
  share(text: string, title?: string): Promise<'shared' | 'dismissed' | 'unavailable'>;
  shareFile(uri: string, mime: string): Promise<'shared' | 'unavailable'>;
  openUrl(url: string): Promise<boolean>;
  openTarget(target: OpenTarget, value?: string): Promise<boolean>;
  composeEmail(m: { to: string[]; subject: string; body: string }): Promise<'sent' | 'saved' | 'cancelled' | 'unknown' | 'unavailable'>;
  scheduleNotification(title: string, body: string, at: Date): Promise<string>;
  listScheduledNotifications(): Promise<string[]>;
  cancelNotification(id: string): Promise<void>;
  notifyNow(title: string, body: string): Promise<void>;
  speak(text: string): Promise<void>;
  writeFile(name: string, content: string, encoding?: 'utf8' | 'base64'): Promise<string>;
  fileExists(uri: string): Promise<boolean>;
  htmlToPdf(html: string, name: string): Promise<string>;
  copyToClipboard(text: string): Promise<boolean>;
  /** Opens the phone's calendar with a prefilled event; the user saves it there. */
  addCalendarEvent(e: { title: string; start: Date; end: Date; location?: string; notes?: string }): Promise<boolean>;
  /** Events from the phone's own calendars (Google account included), read-only. Null when not allowed or not available. */
  readCalendar?(from: Date, to: Date): Promise<{ title: string; start: string; end: string; location: string; calendar: string; allDay: boolean }[] | null>;
  /** Reading the screen and acting in other apps (Android accessibility). Absent on web. */
  control?: PhoneController;
}
