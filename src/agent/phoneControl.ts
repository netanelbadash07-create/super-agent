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
}

export const SYSTEM_BUTTONS = ['back', 'home', 'recents', 'notifications', 'quick_settings', 'lock', 'screenshot'] as const;
export type SystemButton = typeof SYSTEM_BUTTONS[number];
export const BUTTON_HE: Record<SystemButton, string> = { back: 'חזרה', home: 'מסך הבית', recents: 'אפליקציות אחרונות', notifications: 'התראות', quick_settings: 'הגדרות מהירות', lock: 'נעילת מסך', screenshot: 'צילום מסך' };

/** Apps that hold money, codes or passwords: the agent may look but never taps or types there. */
const SENSITIVE = /bank|pay(?!ground)|wallet|leumi|hapoalim|discount|mizrahi|fibi|jerusalem\.bank|isracard|cal\.|\.cal|max\.|maxit|leumicard|\bbit\b|com\.bit|paybox|pepper|crypto|binance|coinbase|kraken|etoro|interactivebrokers|authenticator|authy|1password|bitwarden|lastpass|keepass|dashlane|keychain|passwords|gov\.il|mygov/i;
export const isSensitiveApp = (pkg: string) => SENSITIVE.test(pkg);

export class PhoneController {
  last: ScreenRead | null = null;
  constructor(private native: PhoneControlNative | null) {}

  get available() { return !!this.native; }
  enabled(): boolean { try { return !!this.native?.isEnabled(); } catch { return false; } }
  openSettings(): boolean { return !!this.native?.openAccessibilitySettings(); }
  /** Turns phone control off ("stop everything"); she turns it back on in Accessibility settings. */
  disable(): boolean { try { return !!this.native?.disable?.(); } catch { return false; } }

  private need(): PhoneControlNative {
    if (!this.native) throw new Error('שליטה בטלפון קיימת רק באפליקציית Android, מגרסה 1.6.0.');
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
