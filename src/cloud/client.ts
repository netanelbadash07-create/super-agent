// Talks to the user's own Supabase project through its RPC functions (supabase/migrations).
// Only the publishable (anon) key lives in the app. Every call also carries the device's
// account key, which never leaves the phone except to her own project (it is stored hashed there).

export interface CloudConfig { url: string; anonKey: string; accountKey: string }

export class CloudError extends Error {
  constructor(public kind: 'network' | 'auth' | 'server' | 'config', message: string, public hebrew: string) { super(message); }
}

export type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

// Only app-facing RPCs belong in the mobile client. Worker/admin RPCs must stay server-side.
export const APP_CLOUD_RPCS = [
  'sa_register', 'sa_status', 'sa_push', 'sa_pull', 'sa_enqueue', 'sa_jobs',
  'sa_cancel_job', 'sa_approvals', 'sa_decide', 'sa_morning_report', 'sa_set_ai_key', 'sa_delete_account_data',
] as const;
export type AppCloudRpc = typeof APP_CLOUD_RPCS[number];

export class CloudClient {
  constructor(private cfg: CloudConfig, private fetchImpl: Fetch = (globalThis.fetch as any), private timeoutMs = 20000) {}

  get configured() { return !!(this.cfg.url && this.cfg.anonKey && /^[0-9a-f]{64}$/.test(this.cfg.accountKey)); }

  async rpc<T = any>(fn: AppCloudRpc, args: Record<string, unknown>): Promise<T> {
    if (!(APP_CLOUD_RPCS as readonly string[]).includes(fn)) {
      throw new CloudError('config', 'unsupported cloud rpc', 'הפעולה הזו אינה מורשית דרך חיבור הענן של האפליקציה.');
    }
    if (!this.configured) throw new CloudError('config', 'cloud not configured', 'הענן עוד לא הוגדר בהגדרות.');
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), this.timeoutMs) : null;
    let res;
    try {
      res = await this.fetchImpl(`${this.cfg.url.replace(/\/+$/, '')}/rest/v1/rpc/${fn}`, {
        method: 'POST',
        headers: { apikey: this.cfg.anonKey, Authorization: `Bearer ${this.cfg.anonKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...args, p_key: this.cfg.accountKey }),
        signal: ctrl?.signal,
      });
    } catch (e: any) {
      throw new CloudError('network', String(e?.message ?? e), 'אין חיבור לענן כרגע. העבודה נשמרת בטלפון ותסונכרן כשהחיבור יחזור.');
    } finally { if (timer) clearTimeout(timer); }
    const text = await res.text();
    if (!res.ok) {
      const auth = res.status === 401 || res.status === 403 || /unknown_account|bad_key|accounts_full/.test(text);
      if (/accounts_full/.test(text)) throw new CloudError('auth', text, 'הענן כבר משויך למכשירים אחרים (עד 3). אפשר לפנות מקום בלוח של Supabase.');
      throw new CloudError(auth ? 'auth' : 'server', `${res.status} ${text.slice(0, 300)}`, auth ? 'הענן לא מזהה את המכשיר. נסי "חיבור מחדש" בהגדרות הענן.' : `שגיאה בענן (${res.status}). ננסה שוב מאוחר יותר.`);
    }
    return (text ? JSON.parse(text) : null) as T;
  }
}

/** 32 random bytes as hex, for the per-device account key. */
export function newAccountKey(rand: (n: number) => Uint8Array = defaultRandom): string {
  return Array.from(rand(32), (b) => b.toString(16).padStart(2, '0')).join('');
}
function defaultRandom(n: number): Uint8Array {
  const a = new Uint8Array(n);
  const c: any = (globalThis as any).crypto;
  if (c?.getRandomValues) c.getRandomValues(a);
  else throw new Error('no secure random source');
  return a;
}
