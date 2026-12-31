// Phone control on top of Android's accessibility service (modules/phone-control).
// Reads the screen as a numbered list, then taps, types, scrolls or presses system buttons by number.
// Password fields are never read or filled, and apps that hold money or passwords are never acted in.

export interface ScreenNode {
  i: number; text: string; desc: string; id: string; cls: string;
  clickable: boolean; editable: boolean; scrollable: boolean; password: boolean; checked: boolean | null;
  bounds: number[];
}
export interface ScreenRead { package: string; nodes: ScreenNode[] }

/** What the native module offers (or a fake in tests). */
export interface PhoneControlNative {
  isEnabled(): boolean;
  disable?(): boolean;
  openAccessibilitySettings(): boolean;
  readScreen(max: number): Promise<ScreenRead>;
  tap(index: number): Promise<string>;
  typeText(index: number, text: string): Promise<string>;
  scroll(forward: boolean): Promise<boolean>;
  globalAction(name: string): Promise<boolean>;
  listApps(): { package: string; label: string }[];
  launchApp(pkg: string): boolean;
  hasUsageAccess?(): boolean;
  openUsageAccessSettings?(): boolean;
  usageToday?(): Promise<AppUsage[]>;
  hasNotificationAccess?(): boolean;
  openNotificationAccessSettings?(): boolean;
  recentNotifications?(max: number): RawNotification[];
  openAppInfo?(pkg: string): boolean;
  openStorePage?(pkg: string): boolean;
  canPinShortcut?(): boolean;
  pinShortcut?(id: string, label: string, url: string): boolean;
}

export interface AppUsage { package: string; label: string; minutes: number }
export interface RawNotification { key: string; package: string; app: string; title: string; text: string; time: number }
export interface PhoneNotification { app: string; package: string; title: string; text: string; time: string; hidden?: boolean }

const CODE_WORDS = /קוד|סיסמ|אימות|code|otp|password|passcode|verification|pin\b/i;
/** A notification as the agent may see it: nothing from money or password apps, and no one-time codes. */
export function safeNotification(n: RawNotification): PhoneNotification {
  const time = new Date(n.time).toISOString();
  if (isSensitiveApp(n.package)) return { app: n.app, package: n.package, title: '', text: 'התראה מאפליקציה של כסף, קודים או סיסמאות. התוכן לא נקרא.', time, hidden: true };
  const scrub = (t: string) => (CODE_WORDS.test(t) || CODE_WORDS.test(n.title) ? t.replace(/\b\d[\d\s-]{2,9}\d\b/g, '••••') : t);
  return { app: n.app, package: n.package, title: scrub(n.title), text: scrub(n.text), time };
}

export const SYSTEM_BUTTONS = ['back', 'home', 'recents', 'notifications', 'quick_settings', 'lock', 'screenshot'] as const;
export type SystemButton = typeof SYSTEM_BUTTONS[number];
export const BUTTON_HE: Record<SystemButton, string> = { back: 'חזרה', home: 'מסך הבית', recents: 'אפליקציות אחרונות', notifications: 'התראות', quick_settings: 'הגדרות מהירות', lock: 'נעילת מסך', screenshot: 'צילום מסך' };

/** Apps that hold money, codes or passwords: the agent may look but never taps or types there. */
const SENSITIVE = /bank|pay(?!ground)|wallet|leumi|hapoalim|discount|mizrahi|fibi|jerusalem\.bank|isracard|cal\.|\.cal|max\.|maxit|leumicard|\bbit\b|com\.bit|paybox|pepper|crypto|binance|coinbase|kraken|etoro|interactivebrokers|authenticator|authy|1password|bitwarden|lastpass|keepass|dashlane|keychain|passwords|gov\.il|mygov/i;
export const isSensitiveApp = (pkg: string) => SENSITIVE.test(pkg);
/** Parental control and internet filter apps: the agent never taps or types there, so their supervision can't be got around. */
const SUPERVISION = /familylink|kids\.supervision|parental|parentcontrol|qustodio|safekids|nortonfamily|bark\.|screentime|netfree|netspark|rimon|etrog|meshimer|livigent|securly|goguardian|mobicip/i;
export const isSupervisionApp = (pkg: string) => SUPERVISION.test(pkg);

export class PhoneController {
  last: ScreenRead | null = null;
  constructor(private native: PhoneControlNative | null) {}

  get available() { return !!this.native; }
  enabled(): boolean { try { return !!this.native?.isEnabled(); } catch { return false; } }
  openSettings(): boolean { return !!this.native?.openAccessibilitySettings(); }
  /** Turns phone control off ("stop everything"); she turns it back on in Accessibility settings. */
  disable(): boolean { try { return !!this.native?.disable?.(); } catch { return false; } }

  private need(): PhoneControlNative {
    if (!this.native) throw new Error('שליטה בטלפון עובדת רק באפליקציה שמותקנת בטלפון, לא באתר.');
    if (!this.native.isEnabled()) throw new Error('שליטה בטלפון כבויה. מפעילים אותה בהגדרות › שליטה בטלפון › "להפעלה בהגדרות הנגישות", ובוחרים שם "SUPER AGENT: שליטה בטלפון".');
    return this.native;
  }

  async read(max = 150): Promise<ScreenRead> {
    const s = await this.need().readScreen(max);
    this.last = s;
    return s;
  }

  /** The screen as numbered lines the model can act on. */
  static describe(s: ScreenRead): string {
    const lines = s.nodes.map((n) => {
      const label = (n.text || n.desc || n.id.split('/').pop() || '').replace(/\s+/g, ' ').trim();
      const kind = n.password ? 'שדה סיסמה (לא נקרא)' : n.editable ? 'שדה טקסט' : n.clickable ? 'כפתור' : n.scrollable ? 'רשימה נגללת' : 'טקסט';
      const state = n.checked === true ? ' · מסומן' : n.checked === false ? ' · לא מסומן' : '';
      return `[${n.i}] ${kind}: ${label || '(ללא שם)'}${state}`;
    });
    return `אפליקציה: ${s.package}\n${lines.join('\n')}`;
  }

  private guard(index: number): ScreenNode {
    if (!this.last) throw new Error('קודם צריך לקרוא את המסך (phone_read_screen).');
    if (isSensitiveApp(this.last.package)) throw new Error(`זו אפליקציה של כסף, קודים או סיסמאות (${this.last.package}). SUPER AGENT לא לוחץ ולא מקליד בה. את הפעולה הזאת עושים בעצמך.`);
    if (isSupervisionApp(this.last.package)) throw new Error(`זו אפליקציית פיקוח הורי או סינון (${this.last.package}). SUPER AGENT לא לוחץ ולא מקליד בה.`);
    const n = this.last.nodes.find((x) => x.i === index);
    if (!n) throw new Error(`אין פריט מספר ${index} במסך האחרון שנקרא. כדאי לקרוא את המסך שוב.`);
    return n;
  }

  async tap(index: number): Promise<{ node: ScreenNode; how: string }> {
    const n = this.guard(index);
    if (n.password) throw new Error('זה שדה סיסמה. SUPER AGENT לא נוגע בשדות סיסמה.');
    const how = await this.need().tap(index);
    return { node: n, how };
  }

  async type(index: number, text: string): Promise<{ node: ScreenNode; value: string }> {
    const n = this.guard(index);
    if (n.password) throw new Error('זה שדה סיסמה. SUPER AGENT לא ממלא סיסמאות.');
    if (!n.editable) throw new Error(`פריט ${index} הוא לא שדה טקסט.`);
    const value = await this.need().typeText(index, text);
    return { node: n, value };
  }

  async scroll(forward: boolean) { return this.need().scroll(forward); }
  async button(b: SystemButton) { return this.need().globalAction(b); }

  apps() { return this.native ? this.native.listApps() : []; }

  // ---- Workarounds: each one is a separate Android switch that she turns on herself. ----
  usageAllowed(): boolean { try { return !!this.native?.hasUsageAccess?.(); } catch { return false; } }
  openUsageSettings(): boolean { return !!this.native?.openUsageAccessSettings?.(); }
  async usageToday(): Promise<AppUsage[]> {
    if (!this.native?.usageToday) throw new Error('זמן מסך זמין רק באפליקציית Android שמותקנת בטלפון.');
    if (!this.usageAllowed()) throw new Error('אין עדיין גישה לזמן המסך. מפעילים אותה בהגדרות › שליטה בטלפון › "גישה לזמן מסך", ובוחרים שם SUPER AGENT.');
    return this.native.usageToday();
  }
  notificationsAllowed(): boolean { try { return !!this.native?.hasNotificationAccess?.(); } catch { return false; } }
  openNotificationSettings(): boolean { return !!this.native?.openNotificationAccessSettings?.(); }
  notifications(max = 30): PhoneNotification[] {
    if (!this.native?.recentNotifications) throw new Error('קריאת התראות זמינה רק באפליקציית Android שמותקנת בטלפון.');
    if (!this.notificationsAllowed()) throw new Error('אין עדיין גישה להתראות. מפעילים אותה בהגדרות › שליטה בטלפון › "גישה להתראות", ובוחרים שם "SUPER AGENT: סיכום התראות".');
    return this.native.recentNotifications(max).slice(0, max).map(safeNotification);
  }
  /** A home-screen icon that opens a studio app (Android asks her to confirm). The closest free thing to an APK. */
  canPinShortcut(): boolean { try { return !!this.native?.canPinShortcut?.(); } catch { return false; } }
  pinStudioApp(projectId: number, name: string): boolean {
    if (!this.native?.pinShortcut) throw new Error('אייקון במסך הבית זמין רק באפליקציית Android שמותקנת בטלפון.');
    return this.native.pinShortcut(`studio-${projectId}`, name, `superagent://studio/${projectId}?run=1`);
  }

  /** Opens the app's page in Android settings (permissions, uninstall), or its store page (install). She presses there. */
  openAppPage(pkg: string, where: 'settings' | 'store'): boolean {
    if (!this.native) throw new Error('זמין רק באפליקציית Android.');
    return where === 'store' ? !!this.native.openStorePage?.(pkg) : !!this.native.openAppInfo?.(pkg);
  }

  /** Opens an app by its name as shown on the home screen, or by package name. */
  open(nameOrPackage: string): { ok: boolean; label?: string; pkg?: string; matches?: string[] } {
    if (!this.native) throw new Error('פתיחת אפליקציות קיימת רק באפליקציית Android.');
    const q = nameOrPackage.trim().toLowerCase();
    const all = this.native.listApps();
    const exact = all.find((a) => a.package.toLowerCase() === q || a.label.toLowerCase() === q);
    const hits = exact ? [exact] : all.filter((a) => a.label.toLowerCase().includes(q) || a.package.toLowerCase().includes(q));
    if (hits.length !== 1) return { ok: false, matches: hits.slice(0, 8).map((h) => h.label) };
    return { ok: this.native.launchApp(hits[0].package), label: hits[0].label, pkg: hits[0].package };
  }
}
