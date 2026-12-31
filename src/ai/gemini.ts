// Gemini engine over the public REST API. Free tier only: this module never calls
// any other provider, and it never falls back to a paid service.

export type Part = {
  text?: string;
  functionCall?: { name: string; args?: Record<string, unknown>; id?: string };
  functionResponse?: { name: string; response: Record<string, unknown>; id?: string };
  inlineData?: { mimeType: string; data: string };
  thoughtSignature?: string;
  thought?: boolean;
};
export type Content = { role: 'user' | 'model'; parts: Part[] };
export type FunctionDeclaration = { name: string; description: string; parameters?: Record<string, unknown> };

export type AiErrorKind =
  | 'no_key' | 'auth' | 'quota' | 'payment' | 'overloaded' | 'timeout' | 'network'
  | 'model_not_found' | 'bad_request' | 'blocked' | 'empty' | 'cancelled' | 'unsupported' | 'unknown';

const HEBREW: Record<AiErrorKind, string> = {
  no_key: 'לא הוגדר מפתח ל־{p}. מזינים אותו בהגדרות › מנהל מודלים.',
  auth: '{p} דחה את המפתח. כדאי לבדוק שהמפתח הועתק במלואו ושהוא פעיל בחשבון שלך שם.',
  quota: 'הגעת למגבלת הבקשות של {p} לעכשיו. אפשר לנסות שוב בעוד כמה דקות, ושום דבר לא חויב.',
  payment: 'בחשבון שלך ב־{p} אין יתרה או שהמסלול החינמי שלו לא כולל את המודל הזה. SUPER AGENT לא מחייב שום דבר.',
  overloaded: 'השרתים של {p} עמוסים כרגע. ניסיתי שוב כמה פעמים בלי הצלחה, ואפשר לנסות שוב בעוד רגע.',
  timeout: '{p} לא ענה בזמן. ניסיתי שוב כמה פעמים, ואפשר לנסות שוב או לקצר את הבקשה.',
  network: typeof document !== 'undefined' ? 'האתר לא הצליח להגיע ל־{p}. האינטרנט שלך כנראה עובד: או ש־{p} לא מרשה לאתרים לפנות אליו, או שהסינון חוסם אותו.' : 'הטלפון לא הצליח להגיע ל־{p}. אולי אין אינטרנט, או שרשת, VPN או סינון חוסמים את החיבור.',
  model_not_found: 'המודל שנבחר לא קיים או לא זמין במפתח הזה. בוחרים מודל אחר במנהל המודלים.',
  bad_request: '{p} לא הצליח לעבד את הבקשה.',
  blocked: '{p} חסם את התשובה בגלל מדיניות התוכן שלו.',
  empty: '{p} החזיר תשובה ריקה.',
  cancelled: 'הבקשה בוטלה.',
  unsupported: 'היכולת הזאת לא נתמכת אצל {p}.',
  unknown: 'אירעה תקלה לא צפויה בחיבור ל־{p}.',
};

export class AiError extends Error {
  constructor(public kind: AiErrorKind, public detail = '', public status = 0, public retryAfterMs = 0, public provider = 'Gemini') {
    super(HEBREW[kind].replace(/\{p\}/g, provider));
    this.name = 'AiError';
  }
  /** A fuller explanation set by whoever knows more (for example, every provider the chain tried). */
  explain = '';
  get hebrew() { return this.explain || HEBREW[this.kind].replace(/\{p\}/g, this.provider); }
  /** Hebrew message plus the technical reason, for test screens. */
  get full() { return this.detail ? `${this.hebrew} (פרטים: ${this.detail.slice(0, 200)})` : this.hebrew; }
}

/** The engine interface every provider implements (Gemini-style request and result). */
export interface AiEngine { readonly models: string[]; generate(req: GenerateRequest): Promise<GenerateResult> }

/** Removes spaces, line breaks, quotes and invisible direction marks that Hebrew keyboards add when pasting. */
export function sanitizeKey(k: string): string {
  return String(k ?? '').replace(/[\s\u00A0\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF"'`<>«»“”‘’]/g, '');
}

export const DEFAULT_MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest'];
const BASE = 'https://generativelanguage.googleapis.com/v1beta';

export interface EngineConfig {
  apiKey: string;
  models?: string[];
  timeoutMs?: number;
  maxRetries?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  onCall?: (m: { model: string; ok: boolean; latencyMs: number; errorKind: AiErrorKind | null; provider?: string }) => void;
  signal?: AbortSignal;
}

export interface GenerateRequest {
  system?: string;
  contents: Content[];
  tools?: FunctionDeclaration[];
  json?: boolean;
  temperature?: number;
  maxOutputTokens?: number;
  /** Built-in Gemini tools such as { google_search: {} }. Not combined with function tools. */
  builtinTools?: Record<string, unknown>[];
}

export interface GenerateResult {
  model: string;
  parts: Part[];
  text: string;
  functionCalls: { name: string; args: Record<string, unknown>; id?: string }[];
  latencyMs: number;
  content: Content; // the model turn, verbatim, to append to history
  sources: { title: string; uri: string }[];
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function retryDelayFromBody(body: any): number {
  const details: any[] = body?.error?.details ?? [];
  for (const d of details) {
    if (typeof d?.retryDelay === 'string') {
      const s = parseFloat(d.retryDelay);
      if (!Number.isNaN(s)) return Math.round(s * 1000);
    }
  }
  return 0;
}

export function classifyHttp(status: number, body: any): AiError {
  const msg: string = body?.error?.message ?? '';
  const reason: string = JSON.stringify(body?.error?.details ?? '');
  if (status === 400 && /API key not valid|API_KEY_INVALID/i.test(msg + reason)) return new AiError('auth', msg, status);
  if (status === 401 || status === 403) return new AiError('auth', msg, status);
  if (status === 404) return new AiError('model_not_found', msg, status);
  if (status === 429) return new AiError('quota', msg, status, retryDelayFromBody(body));
  if (status === 500 || status === 502 || status === 503 || status === 504) return new AiError('overloaded', msg, status);
  if (status === 400) return new AiError('bad_request', msg, status);
  return new AiError('unknown', msg || `HTTP ${status}`, status);
}

const RETRYABLE: AiErrorKind[] = ['overloaded', 'timeout', 'network', 'empty', 'quota'];
const NEXT_MODEL: AiErrorKind[] = ['overloaded', 'timeout', 'model_not_found', 'quota', 'empty'];

export class GeminiEngine implements AiEngine {
  private cfg: Required<Omit<EngineConfig, 'onCall' | 'signal'>> & Pick<EngineConfig, 'onCall' | 'signal'>;

  constructor(cfg: EngineConfig) {
    this.cfg = {
      models: cfg.models?.length ? cfg.models : DEFAULT_MODELS,
      timeoutMs: cfg.timeoutMs ?? 60000,
      maxRetries: cfg.maxRetries ?? 2,
      fetchImpl: cfg.fetchImpl ?? ((input: any, init?: any) => fetch(input, init)) as typeof fetch,
      sleep: cfg.sleep ?? defaultSleep,
      apiKey: sanitizeKey(cfg.apiKey),
      onCall: cfg.onCall,
      signal: cfg.signal,
    };
  }

  get models() { return this.cfg.models; }

  async generate(req: GenerateRequest): Promise<GenerateResult> {
    if (!this.cfg.apiKey) throw new AiError('no_key');
    let lastErr: AiError | null = null;
    for (const model of this.cfg.models) {
      for (let attempt = 0; attempt <= this.cfg.maxRetries; attempt++) {
        if (this.cfg.signal?.aborted) throw new AiError('cancelled');
        try {
          return await this.once(model, req);
        } catch (e) {
          const err = e instanceof AiError ? e : new AiError('unknown', String(e));
          lastErr = err;
          if (err.kind === 'cancelled' || err.kind === 'auth' || err.kind === 'bad_request' || err.kind === 'blocked' || err.kind === 'no_key') throw err;
          if (err.kind === 'model_not_found') break;
          if (err.kind === 'quota' && (err.retryAfterMs === 0 || err.retryAfterMs > 20000)) throw err; // the provider's quota: none of its models is tried
          if (!RETRYABLE.includes(err.kind) || attempt === this.cfg.maxRetries) break;
          const backoff = err.retryAfterMs || Math.min(8000, 1000 * 2 ** attempt) + Math.floor(Math.random() * 300);
          await this.cfg.sleep(backoff);
        }
      }
      if (lastErr && !NEXT_MODEL.includes(lastErr.kind)) break;
    }
    throw lastErr ?? new AiError('unknown');
  }

  private async once(model: string, req: GenerateRequest): Promise<GenerateResult> {
    const body: Record<string, unknown> = {
      contents: req.contents,
      generationConfig: {
        temperature: req.temperature ?? 0.4,
        maxOutputTokens: req.maxOutputTokens ?? 8192,
        ...(req.json ? { responseMimeType: 'application/json' } : {}),
      },
    };
    if (req.system) body.systemInstruction = { parts: [{ text: req.system }] };
    if (req.tools?.length) {
      body.tools = [{ functionDeclarations: req.tools }];
      body.toolConfig = { functionCallingConfig: { mode: 'AUTO' } };
    } else if (req.builtinTools?.length) {
      body.tools = req.builtinTools;
    }
    const ctrl = new AbortController();
    const outer = this.cfg.signal;
    const onOuterAbort = () => ctrl.abort();
    outer?.addEventListener?.('abort', onOuterAbort);
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, this.cfg.timeoutMs);
    const started = Date.now();
    const report = (ok: boolean, kind: AiErrorKind | null) =>
      this.cfg.onCall?.({ model, ok, latencyMs: Date.now() - started, errorKind: kind });
    try {
      let res: Response;
      try {
        res = await this.cfg.fetchImpl(`${BASE}/models/${encodeURIComponent(model)}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.cfg.apiKey },
          body: JSON.stringify(body),
          signal: ctrl.signal,
        });
      } catch (e: any) {
        const kind: AiErrorKind = timedOut ? 'timeout' : outer?.aborted ? 'cancelled' : 'network';
        report(false, kind);
        throw new AiError(kind, String(e?.message ?? e));
      }
      let json: any = null;
      try { json = await res.json(); } catch { json = null; }
      if (!res.ok) {
        const err = classifyHttp(res.status, json);
        report(false, err.kind);
        throw err;
      }
      if (json?.promptFeedback?.blockReason) {
        report(false, 'blocked');
        throw new AiError('blocked', json.promptFeedback.blockReason);
      }
      const cand = json?.candidates?.[0];
      const parts: Part[] = cand?.content?.parts ?? [];
      if (cand?.finishReason === 'SAFETY' || cand?.finishReason === 'PROHIBITED_CONTENT') {
        report(false, 'blocked');
        throw new AiError('blocked', cand.finishReason);
      }
      const visible = parts.filter((p) => !p.thought);
      const text = visible.map((p) => p.text ?? '').join('').trim();
      const functionCalls = visible.filter((p) => p.functionCall).map((p) => ({
        name: p.functionCall!.name, args: (p.functionCall!.args ?? {}) as Record<string, unknown>, id: p.functionCall!.id,
      }));
      if (!text && !functionCalls.length) {
        report(false, 'empty');
        throw new AiError('empty', cand?.finishReason ?? '');
      }
      report(true, null);
      const sources = ((cand?.groundingMetadata?.groundingChunks ?? []) as any[])
        .map((c) => ({ title: String(c?.web?.title ?? ''), uri: String(c?.web?.uri ?? '') }))
        .filter((s) => s.uri);
      return { model, parts, text, functionCalls, latencyMs: Date.now() - started, content: { role: 'model', parts }, sources };
    } finally {
      clearTimeout(timer);
      outer?.removeEventListener?.('abort', onOuterAbort);
    }
  }
}

/** Keep the newest turns that fit in maxChars, and start on a plain user turn. */
export function trimHistory(contents: Content[], maxChars = 60000): Content[] {
  const size = (c: Content) => c.parts.reduce((s, p) => s + (p.text?.length ?? 0) + (p.inlineData ? 2000 : 0)
    + (p.functionCall ? JSON.stringify(p.functionCall).length : 0) + (p.functionResponse ? JSON.stringify(p.functionResponse).length : 0), 0);
  let total = 0;
  let start = contents.length;
  for (let i = contents.length - 1; i >= 0; i--) {
    const s = size(contents[i]);
    if (total + s > maxChars && start < contents.length) break;
    total += s;
    start = i;
  }
  while (start < contents.length) {
    const c = contents[start];
    const plainUser = c.role === 'user' && c.parts.some((p) => p.text !== undefined || p.inlineData) && !c.parts.some((p) => p.functionResponse);
    if (plainUser) break;
    start++;
  }
  const out = contents.slice(start);
  // A single oversized user turn: cut its text so the request still fits.
  if (out.length === 1 && size(out[0]) > maxChars) {
    out[0] = { role: 'user', parts: out[0].parts.map((p) => (p.text ? { text: p.text.slice(-maxChars) } : p)) };
  }
  return out.length ? out : contents.slice(-1);
}

export async function listModels(apiKey: string, fetchImpl: typeof fetch = fetch): Promise<string[]> {
  if (!apiKey) throw new AiError('no_key');
  let res: Response;
  try {
    res = await fetchImpl(`${BASE}/models?pageSize=200`, { headers: { 'x-goog-api-key': apiKey } });
  } catch (e: any) {
    throw new AiError('network', String(e?.message ?? e));
  }
  const json: any = await res.json().catch(() => null);
  if (!res.ok) throw classifyHttp(res.status, json);
  return (json?.models ?? [])
    .filter((m: any) => (m.supportedGenerationMethods ?? []).includes('generateContent'))
    .map((m: any) => String(m.name).replace(/^models\//, ''))
    .filter((n: string) => /^gemini-/.test(n) && !/image|tts|audio|live|embedding|veo|imagen/.test(n));
}

/** Pick sensible free-tier models from what the key can see: newest flash first, then flash-lite. */
export function pickDefaultModels(available: string[]): string[] {
  const has = (n: string) => available.includes(n);
  const out: string[] = [];
  if (has('gemini-flash-latest')) out.push('gemini-flash-latest');
  const ver = (n: string) => parseFloat((n.match(/gemini-(\d+(?:\.\d+)?)/) ?? [])[1] ?? '0');
  const stable = (re: RegExp) => available.filter((n) => re.test(n)).sort((a, b) => ver(b) - ver(a));
  const flash = stable(/^gemini-\d+(\.\d+)?-flash$/);
  const lite = stable(/^gemini-\d+(\.\d+)?-flash-lite$/);
  if (flash[0]) out.push(flash[0]);
  if (has('gemini-flash-lite-latest')) out.push('gemini-flash-lite-latest');
  if (lite[0]) out.push(lite[0]);
  const uniq = Array.from(new Set(out));
  return uniq.length ? uniq.slice(0, 3) : available.slice(0, 2);
}
