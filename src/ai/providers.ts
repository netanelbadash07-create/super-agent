import { hebrewError } from '../core/hebrewError';
// AI providers for SUPER AGENT. Every engine speaks the same Gemini-style request and result,
// so the agent, the studio and the tools work the same whichever provider is chosen.
// Free providers come first. A paid provider is used only when the user turned it on themselves,
// and a failing free provider never falls back to a paid one.
import { AiError, GeminiEngine, sanitizeKey, type AiEngine, type AiErrorKind, type Content, type GenerateRequest, type GenerateResult, type Part } from './gemini';

export type ProviderKind = 'gemini' | 'openai' | 'anthropic';
export type Cost = 'free' | 'free_limited' | 'paid' | 'local';
export interface ProviderInfo {
  id: string; name: string; kind: ProviderKind; baseUrl: string; cost: Cost; costNote: string;
  needsKey: boolean; keyUrl?: string; keyHint?: string; keyPattern?: RegExp; defaultModel: string; /** Models tried after the default one when it fails, while she has chosen none herself. */ fallbackModels?: string[]; jsonMode?: boolean;
  /** Works with no key and no account: turned on by itself as a last backup. */
  keyless?: boolean;
  /** The service refuses calls from a web page (no CORS), so on the website it is left out; the phone app uses it as usual. */
  noBrowser?: boolean;
  /** Wait this long between calls instead of failing on the provider's rate limit. */
  minIntervalMs?: number;
  /** The longest request the service takes; longer ones are cut to the newest messages, without tools. */
  maxPromptChars?: number;
}

export const PROVIDERS: ProviderInfo[] = [
  { id: 'gemini', name: 'Google Gemini', kind: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', cost: 'free', costNote: 'חינמי בלי חיוב, כל עוד לא מפעילים Billing בפרויקט של המפתח', needsKey: true, keyUrl: 'https://aistudio.google.com/apikey', keyHint: 'AIza…', keyPattern: /^AIza[0-9A-Za-z_-]{30,}$/, defaultModel: 'gemini-flash-latest' },
  { id: 'groq', name: 'Groq', kind: 'openai', baseUrl: 'https://api.groq.com/openai/v1', cost: 'free_limited', costNote: 'מסלול חינמי עם מגבלת בקשות לדקה וליום', needsKey: true, keyUrl: 'https://console.groq.com/keys', keyHint: 'gsk_…', keyPattern: /^gsk_[0-9A-Za-z]{20,}$/, defaultModel: 'llama-3.3-70b-versatile', jsonMode: true },
  { id: 'openrouter', name: 'OpenRouter', kind: 'openai', baseUrl: 'https://openrouter.ai/api/v1', cost: 'free_limited', costNote: 'חינמי רק במודלים שהשם שלהם נגמר ב־:free', needsKey: true, keyUrl: 'https://openrouter.ai/keys', keyHint: 'sk-or-…', keyPattern: /^sk-or-[0-9A-Za-z-]{20,}$/, defaultModel: 'meta-llama/llama-3.3-70b-instruct:free' },
  { id: 'mistral', name: 'Mistral', kind: 'openai', baseUrl: 'https://api.mistral.ai/v1', cost: 'free_limited', costNote: 'מסלול ניסיון חינמי עם מגבלת בקשות', needsKey: true, keyUrl: 'https://console.mistral.ai/api-keys', keyHint: 'מפתח מ־Mistral', defaultModel: 'mistral-small-latest', jsonMode: true },
  { id: 'cerebras', name: 'Cerebras', kind: 'openai', baseUrl: 'https://api.cerebras.ai/v1', cost: 'paid', costNote: 'חסום בגלל עלות: לא נכנס לשרשרת אלא אם אישרת אותו בעצמך כגיבוי בתשלום', needsKey: true, keyUrl: 'https://cloud.cerebras.ai/', keyHint: 'csk-…', keyPattern: /^csk-[0-9A-Za-z]{20,}$/, defaultModel: 'llama-3.3-70b' },
  { id: 'sambanova', name: 'SambaNova', kind: 'openai', baseUrl: 'https://api.sambanova.ai/v1', cost: 'free_limited', costNote: 'מסלול חינמי עם מגבלת בקשות', needsKey: true, keyUrl: 'https://cloud.sambanova.ai/apis', keyHint: 'מפתח מ־SambaNova', defaultModel: 'Meta-Llama-3.3-70B-Instruct' },
  { id: 'nvidia', name: 'NVIDIA NIM', kind: 'openai', baseUrl: 'https://integrate.api.nvidia.com/v1', cost: 'free_limited', costNote: 'קרדיטים חינמיים לניסיון; כשנגמרים מקבלים שגיאה ולא חיוב', needsKey: true, keyUrl: 'https://build.nvidia.com/', keyHint: 'nvapi-…', keyPattern: /^nvapi-[0-9A-Za-z_-]{20,}$/, defaultModel: 'meta/llama-3.3-70b-instruct' },
  { id: 'huggingface', name: 'Hugging Face', kind: 'openai', baseUrl: 'https://router.huggingface.co/v1', cost: 'free_limited', costNote: 'קרדיט חינמי קטן בכל חודש; כשנגמר מקבלים שגיאה ולא חיוב, כל עוד לא הוספת אמצעי תשלום', needsKey: true, keyUrl: 'https://huggingface.co/settings/tokens', keyHint: 'hf_…', keyPattern: /^hf_[0-9A-Za-z]{20,}$/, defaultModel: 'meta-llama/Llama-3.1-8B-Instruct' },
  { id: 'cohere', name: 'Cohere', kind: 'openai', baseUrl: 'https://api.cohere.ai/compatibility/v1', cost: 'free_limited', costNote: 'מפתח ניסיון חינמי (Trial) עם מגבלת בקשות וללא חיוב; כשנגמר מקבלים שגיאה ולא חיוב', needsKey: true, keyUrl: 'https://dashboard.cohere.com/api-keys', keyHint: 'מפתח Trial מ־Cohere', defaultModel: 'command-a-03-2025', fallbackModels: ['command-r-plus-08-2024', 'command-r-08-2024'], jsonMode: true },
  { id: 'cloudflare', name: 'Cloudflare Workers AI', kind: 'openai', baseUrl: 'https://api.cloudflare.com/client/v4/accounts/ACCOUNT_ID/ai/v1', cost: 'free_limited', costNote: 'מכסה חינמית יומית. בכתובת צריך להחליף את ACCOUNT_ID במזהה החשבון שלך', needsKey: true, keyUrl: 'https://dash.cloudflare.com/profile/api-tokens', keyHint: 'API token מ־Cloudflare', defaultModel: '@cf/openai/gpt-oss-120b', fallbackModels: ['@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/meta/llama-3.1-8b-instruct'], noBrowser: true },
  { id: 'zai', name: 'Z.ai (GLM Flash)', kind: 'openai', baseUrl: 'https://api.z.ai/api/paas/v4', cost: 'free_limited', costNote: 'מודלי Flash בחינם עם מגבלת בקשות. שאר המודלים בתשלום ולא נבחרים', needsKey: true, keyUrl: 'https://z.ai/manage-apikey/apikey-list', keyHint: 'מפתח מ־Z.ai', defaultModel: 'glm-4.7-flash', fallbackModels: ['glm-4.5-flash'] },
  { id: 'agnes', name: 'Agnes AI', kind: 'openai', baseUrl: 'https://apihub.agnes-ai.com/v1', cost: 'free_limited', costNote: 'agnes-3.0-flash חינמי כרגע, עם מגבלת בקשות לדקה', needsKey: true, keyUrl: 'https://platform.agnes-ai.com', keyHint: 'מפתח מ־Agnes', defaultModel: 'agnes-3.0-flash' },
  { id: 'clod', name: 'CLōD', kind: 'openai', baseUrl: 'https://api.clod.io/v1', cost: 'free_limited', costNote: 'בלי כרטיס אשראי: 50 בקשות ביום במודלים החינמיים; בסוף המכסה שגיאה ולא חיוב', needsKey: true, keyUrl: 'https://app.clod.io/', keyHint: 'מפתח מ־CLōD', defaultModel: 'clod/gemma-4-31b-it' },
  { id: 'unorouter', name: 'UnoRouter', kind: 'openai', baseUrl: 'https://api.unorouter.com/v1', cost: 'free_limited', costNote: 'בלי כרטיס: רק מודלים שמסתיימים ב־:free, בקשה אחת בדקה לכל מודל', needsKey: true, keyUrl: 'https://unorouter.com/en/register', keyHint: 'מפתח מ־UnoRouter', defaultModel: 'gpt-oss-120b:free' },
  { id: 'requesty', name: 'Requesty', kind: 'openai', baseUrl: 'https://router.requesty.ai/v1', cost: 'free_limited', costNote: 'בלי כרטיס: המודלים החינמיים עובדים עם יתרה אפס, עד 200 בקשות ביום', needsKey: true, keyUrl: 'https://app.requesty.ai/sign-up', keyHint: 'מפתח מ־Requesty', defaultModel: 'google/gemma-4-31b-it', fallbackModels: ['nvidia/nemotron-3-ultra-550b-a55b'] },
  { id: 'anyapi', name: 'AnyAPI', kind: 'openai', baseUrl: 'https://api.anyapi.ai/v1', cost: 'free_limited', costNote: 'בלי כרטיס: מכסה יומית במודלים שמסתיימים ב־:free', needsKey: true, keyUrl: 'https://dash.anyapi.ai/?page=api-keys', keyHint: 'מפתח מ־AnyAPI', defaultModel: 'qwen/qwen3.8-27b:free', fallbackModels: ['inclusionai/ling-3.0-flash-fin:free'] },
  { id: 'merkium', name: 'Merkium', kind: 'openai', baseUrl: 'https://chat.merkium.nl/api/v1', cost: 'free_limited', costNote: 'בלי כרטיס: charon ו־neptune חינמיים, 30 בקשות בדקה', needsKey: true, keyUrl: 'https://chat.merkium.nl/', keyHint: 'מפתח מ־Merkium', defaultModel: 'charon-1.2', fallbackModels: ['neptune-1.1'] },
  { id: 'opencode', name: 'OpenCode Zen', kind: 'openai', baseUrl: 'https://opencode.ai/zen/v1', cost: 'paid', costNote: 'חסום בגלל עלות: מפתח API דורש פרטי חיוב, והמודלים החינמיים פתוחים רק בתוך אפליקציית OpenCode', needsKey: true, keyUrl: 'https://opencode.ai/auth', keyHint: 'מפתח מ־OpenCode', defaultModel: 'big-pickle' },
  { id: 'siliconflow', name: 'SiliconFlow', kind: 'openai', baseUrl: 'https://api.siliconflow.com/v1', cost: 'paid', costNote: 'חסום בגלל עלות: לא נכנס לשרשרת אלא אם אישרת אותו בעצמך כגיבוי בתשלום', needsKey: true, keyUrl: 'https://cloud.siliconflow.com/account/ak', keyHint: 'sk-…', defaultModel: 'Qwen/Qwen2.5-7B-Instruct' },
  { id: 'kilo', name: 'Kilo Gateway (בלי מפתח)', kind: 'openai', baseUrl: 'https://ai-gateway.kilo.ai/api/v1', cost: 'free_limited', costNote: 'חינמי בלי מפתח ובלי חשבון, רק במודלים החינמיים, עד 200 בקשות בשעה. מה שנשלח עובר לשרת שלהם', needsKey: false, keyless: true, defaultModel: 'kilo-auto/free' },
  { id: 'pollinations', name: 'Pollinations (בלי מפתח)', kind: 'openai', baseUrl: 'https://text.pollinations.ai/openai', cost: 'free_limited', costNote: 'חינמי בלי מפתח ובלי חשבון: בקשה אחת בכל 45 שניות ועד 100 ביום, ובקשות קצרות בלבד. מה שנשלח עובר לשרת שלהם', needsKey: false, keyless: true, defaultModel: 'openai-fast', maxPromptChars: 15000, minIntervalMs: 45000 },
  { id: 'pollinations_key', name: 'Pollinations (מפתח sk_)', kind: 'openai', baseUrl: 'https://gen.pollinations.ai/v1', cost: 'free_limited', costNote: 'מפתח חינמי בלי כרטיס אשראי: המפתח הראשון מקבל יתרת ניסיון חינמית, ויש מודלים עם תג Free. כשהיתרה נגמרת מקבלים שגיאה ולא חיוב. עובד גם מהאתר וגם ליצירת תמונות', needsKey: true, keyUrl: 'https://enter.pollinations.ai/keys', keyHint: 'sk_…', keyPattern: /^sk_[0-9A-Za-z_-]{16,}$/, defaultModel: 'openai/gpt-5.4-nano', fallbackModels: ['mistralai/mistral-small-4', 'openai/gpt-5-nano'] },
  { id: 'ollama', name: 'Ollama (מחשב בבית)', kind: 'openai', baseUrl: 'http://192.168.1.10:11434/v1', cost: 'local', costNote: 'חינמי, רץ על מחשב שלך באותה רשת Wi-Fi', needsKey: false, defaultModel: 'llama3.2' },
  { id: 'openai', name: 'OpenAI', kind: 'openai', baseUrl: 'https://api.openai.com/v1', cost: 'paid', costNote: 'בתשלום: כל בקשה מחויבת בחשבון שלך ב־OpenAI', needsKey: true, keyUrl: 'https://platform.openai.com/api-keys', keyHint: 'sk-…', keyPattern: /^sk-[0-9A-Za-z_-]{20,}$/, defaultModel: 'gpt-4o-mini', jsonMode: true },
  { id: 'anthropic', name: 'Anthropic Claude', kind: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', cost: 'paid', costNote: 'בתשלום: כל בקשה מחויבת בחשבון שלך ב־Anthropic', needsKey: true, keyUrl: 'https://console.anthropic.com/settings/keys', keyHint: 'sk-ant-…', keyPattern: /^sk-ant-[0-9A-Za-z_-]{20,}$/, defaultModel: 'claude-haiku-5-5' },
  { id: 'together', name: 'Together AI', kind: 'openai', baseUrl: 'https://api.together.xyz/v1', cost: 'paid', costNote: 'בתשלום: כל בקשה מחויבת בחשבון שלך ב־Together', needsKey: true, keyUrl: 'https://api.together.ai/settings/api-keys', keyHint: 'מפתח מ־Together', defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo' },
  { id: 'deepseek', name: 'DeepSeek', kind: 'openai', baseUrl: 'https://api.deepseek.com/v1', cost: 'paid', costNote: 'בתשלום: כל בקשה מחויבת בחשבון שלך ב־DeepSeek', needsKey: true, keyUrl: 'https://platform.deepseek.com/api_keys', keyHint: 'sk-…', defaultModel: 'deepseek-chat', jsonMode: true },
  { id: 'custom', name: 'שרת תואם OpenAI', kind: 'openai', baseUrl: 'https://', cost: 'paid', costNote: 'ספק אחר בתאימות OpenAI (LM Studio, Together, DeepSeek ועוד). העלות לפי הספק', needsKey: false, defaultModel: '' },
];
export const providerInfo = (id: string) => PROVIDERS.find((p) => p.id === id);
export const COST_LABEL: Record<Cost, string> = { free: 'חינמי', free_limited: 'חינמי עם מגבלה', paid: 'בתשלום', local: 'מקומי וחינמי' };

export interface ProviderConfig { id: string; enabled: boolean; models: string[]; baseUrl?: string; key: string; paidBackup?: boolean; /** More keys for the same service (for example a second Gemini key); tried in turn when one hits its limit. */ extraKeys?: string[] }

/** Zero-cost chain for studio builds and Preview AI: free, free-limited (quota error, never a charge)
 *  and local providers. Paid providers are always excluded, even as paid backup, so the in-product
 *  AI never depends on Gemini alone and never spends money. */
export function freeAndLocalProviders(list: ProviderConfig[]): ProviderConfig[] {
  return list.filter((config) => {
    const cost = providerInfo(config.id)?.cost;
    return cost === 'free' || cost === 'free_limited' || cost === 'local';
  });
}

/** Checks a pasted key. Returns a Hebrew problem, or null when it looks right. */
export function keyProblem(p: ProviderInfo, rawKey: string): string | null {
  const key = sanitizeKey(rawKey);
  if (!p.needsKey) return null;
  if (!key) return 'צריך להדביק מפתח.';
  if (rawKey.length !== key.length && /[​-‏‪-‮⁠-⁩﻿]/.test(rawKey)) {
    // fixed silently; not an error
  }
  if (/[^\x21-\x7E]/.test(key)) return 'במפתח יש תווים שאינם אותיות באנגלית, ספרות או סימנים. כדאי להעתיק אותו שוב.';
  if (p.keyPattern && !p.keyPattern.test(key)) return `המפתח לא נראה כמו מפתח של ${p.name}${p.keyHint ? ` (הוא אמור להתחיל ב־${p.keyHint.replace('…', '')})` : ''}. כדאי לבדוק שהועתק במלואו.`;
  return null;
}

function classify(status: number, body: any, provider: string): AiError {
  if (Array.isArray(body)) body = body[0]; // Gemini's compatible endpoint wraps its errors in a list
  const msg: string = body?.error?.message ?? body?.message ?? (typeof body?.error === 'string' ? body.error : '') ?? '';
  const code: string = String(body?.error?.code ?? body?.error?.type ?? body?.type ?? '');
  const all = `${msg} ${code}`;
  if (status === 401 || status === 403 || /invalid.?api.?key|authentication/i.test(all)) return new AiError('auth', msg, status, 0, provider);
  // A rate limit stays a rate limit even when its text mentions "plan and billing"; only a spent balance says otherwise.
  if (status === 429 && !/insufficient_quota|insufficient.?(balance|credit)/i.test(all)) return new AiError('quota', msg, status, 0, provider);
  if (status === 402 || /insufficient_quota|billing|credit|payment/i.test(all)) return new AiError('payment', msg, status, 0, provider);
  if (status === 404 || /model.*(not.?found|does not exist)|model_not_found/i.test(all)) return new AiError('model_not_found', msg, status, 0, provider);
  if (status === 408) return new AiError('timeout', msg, status, 0, provider);
  if (status >= 500) return new AiError('overloaded', msg, status, 0, provider);
  if (status === 400) return new AiError('bad_request', msg, status, 0, provider);
  return new AiError('unknown', msg || `HTTP ${status}`, status, 0, provider);
}

interface HttpCfg { apiKey: string; models: string[]; baseUrl: string; timeoutMs?: number; fetchImpl?: typeof fetch; signal?: AbortSignal; provider: ProviderInfo;
  onCall?: (m: { model: string; ok: boolean; latencyMs: number; errorKind: AiErrorKind | null; provider?: string }) => void }

async function post(cfg: HttpCfg, url: string, headers: Record<string, string>, body: unknown, model: string): Promise<any> {
  const f = cfg.fetchImpl ?? ((i: any, o?: any) => fetch(i, o));
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  cfg.signal?.addEventListener?.('abort', onAbort);
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, cfg.timeoutMs ?? 60000);
  const t0 = Date.now();
  const report = (ok: boolean, kind: AiErrorKind | null) => cfg.onCall?.({ model: `${cfg.provider.id}:${model}`, ok, latencyMs: Date.now() - t0, errorKind: kind });
  try {
    let res: Response;
    try {
      res = await f(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: ctrl.signal });
    } catch (e: any) {
      const kind: AiErrorKind = timedOut ? 'timeout' : cfg.signal?.aborted ? 'cancelled' : 'network';
      report(false, kind);
      throw new AiError(kind, String(e?.message ?? e), 0, 0, cfg.provider.name);
    }
    let json: any = null;
    try { json = await res.json(); } catch { json = null; }
    if (!res.ok) { const err = classify(res.status, json, cfg.provider.name); const after = Number(res.headers?.get?.('retry-after')); if (after > 0) err.retryAfterMs = after * 1000; report(false, err.kind); throw err; }
    report(true, null);
    return json;
  } finally { clearTimeout(timer); cfg.signal?.removeEventListener?.('abort', onAbort); }
}

/** Gives every function call an id and matches each function response to its call, in order. */
function pairIds(contents: Content[]): Content[] {
  let n = 0;
  const pending: { name: string; id: string }[] = [];
  return contents.map((c) => ({
    role: c.role,
    parts: c.parts.map((p) => {
      if (p.functionCall) {
        const id = p.functionCall.id || `call_${++n}`;
        pending.push({ name: p.functionCall.name, id });
        return { ...p, functionCall: { ...p.functionCall, id } };
      }
      if (p.functionResponse) {
        let id = p.functionResponse.id;
        const i = id ? pending.findIndex((x) => x.id === id) : pending.findIndex((x) => x.name === p.functionResponse!.name);
        if (i >= 0) { id = id || pending[i].id; pending.splice(i, 1); }
        return { ...p, functionResponse: { ...p.functionResponse, id: id || `call_${++n}` } };
      }
      return p;
    }),
  }));
}

function resultFrom(model: string, text: string, calls: { name: string; args: Record<string, unknown>; id?: string }[], t0: number): GenerateResult {
  const parts: Part[] = [...(text ? [{ text }] : []), ...calls.map((c) => ({ functionCall: { name: c.name, args: c.args, id: c.id } }))];
  return { model, parts, text, functionCalls: calls, latencyMs: Date.now() - t0, content: { role: 'model', parts }, sources: [] };
}

const parseArgs = (s: unknown): Record<string, unknown> => {
  if (s && typeof s === 'object') return s as Record<string, unknown>;
  try { const v = JSON.parse(String(s || '{}')); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
};

/** Tries the provider's models in order; moves on when one fails for a reason another model may not have. */
async function eachModel(cfg: HttpCfg, run: (model: string) => Promise<GenerateResult>): Promise<GenerateResult> {
  const models = cfg.models.filter(Boolean).length ? cfg.models.filter(Boolean) : [cfg.provider.defaultModel];
  let last: unknown;
  for (const m of models) {
    try { return await run(m); } catch (e: any) {
      last = e;
      // A used-up quota or balance belongs to the whole provider: none of its other models is tried.
      if (!(e instanceof AiError) || e.kind === 'cancelled' || e.kind === 'quota' || e.kind === 'payment' || e.kind === 'auth' || e.kind === 'no_key' || e.kind === 'network') throw e;
    }
  }
  throw last;
}

/** OpenAI-compatible chat completions: OpenAI, Groq, OpenRouter, Mistral, Ollama, LM Studio and others. */
const lastCallAt: Record<string, number> = {};
/** Keeps to a provider's pace (for example one request per 45 seconds) by waiting, so the chain does not fail on its limit. */
export async function pace(p: ProviderInfo, now = () => Date.now(), sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))) {
  if (!p.minIntervalMs) return;
  const wait = (lastCallAt[p.id] ?? 0) + p.minIntervalMs - now();
  if (wait > 0) await sleep(Math.min(wait, p.minIntervalMs));
  lastCallAt[p.id] = now();
}

export class OpenAICompatEngine implements AiEngine {
  constructor(private cfg: HttpCfg) {}
  get models() { return this.cfg.models; }
  toMessages(req: GenerateRequest): any[] {
    const msgs: any[] = [];
    const sys = [req.system, req.json ? 'Answer with valid JSON only.' : ''].filter(Boolean).join('\n\n');
    if (sys) msgs.push({ role: 'system', content: sys });
    for (const c of pairIds(req.contents)) {
      if (c.role === 'model') {
        const text = c.parts.filter((p) => p.text && !p.thought).map((p) => p.text).join('');
        const calls = c.parts.filter((p) => p.functionCall).map((p) => ({ id: p.functionCall!.id, type: 'function', function: { name: p.functionCall!.name, arguments: JSON.stringify(p.functionCall!.args ?? {}) } }));
        msgs.push({ role: 'assistant', content: text || (calls.length ? null : ''), ...(calls.length ? { tool_calls: calls } : {}) });
      } else {
        for (const p of c.parts.filter((x) => x.functionResponse)) msgs.push({ role: 'tool', tool_call_id: p.functionResponse!.id, content: JSON.stringify(p.functionResponse!.response ?? {}) });
        const items = c.parts.filter((p) => p.text !== undefined || p.inlineData);
        if (items.length) {
          const hasImage = items.some((p) => p.inlineData);
          msgs.push({ role: 'user', content: hasImage ? items.map((p) => p.inlineData ? { type: 'image_url', image_url: { url: `data:${p.inlineData.mimeType};base64,${p.inlineData.data}` } } : { type: 'text', text: p.text }) : items.map((p) => p.text).join('\n') });
        }
      }
    }
    return msgs;
  }
  async generate(req: GenerateRequest): Promise<GenerateResult> {
    const p = this.cfg.provider;
    if (p.needsKey && !this.cfg.apiKey) throw new AiError('no_key', '', 0, 0, p.name);
    if (req.builtinTools?.length && !req.tools?.length) throw new AiError('unsupported', 'built-in web search', 0, 0, p.name);
    return eachModel(this.cfg, (model) => this.once(req, model));
  }
  private async once(req: GenerateRequest, model: string): Promise<GenerateResult> {
    const p = this.cfg.provider;
    const t0 = Date.now();
    const body: any = { model, messages: this.toMessages(req), temperature: req.temperature ?? 0.4, max_tokens: req.maxOutputTokens ?? 4096 };
    if (req.tools?.length) body.tools = req.tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters ?? { type: 'object', properties: {} } } }));
    if (req.json && p.jsonMode && !req.tools?.length) body.response_format = { type: 'json_object' };
    if (p.maxPromptChars && JSON.stringify(body).length > p.maxPromptChars) fitToLimit(body, p.maxPromptChars, p.name);
    const headers: Record<string, string> = this.cfg.apiKey ? { Authorization: `Bearer ${this.cfg.apiKey}` } : {};
    if (p.id === 'openrouter') { headers['HTTP-Referer'] = 'https://superagent.app'; headers['X-Title'] = 'SUPER AGENT'; }
    await pace(p);
    const relay = p.id === 'cloudflare' ? cloudflareRelayUrl(this.cfg.baseUrl, 'chat') : null;
    const json = relay
      ? await post(this.cfg, relay, { 'x-cf-token': this.cfg.apiKey ?? '' }, body, model)
      : await post(this.cfg, `${this.cfg.baseUrl.replace(/\/+$/, '')}/chat/completions`, headers, body, model);
    const msg = json?.choices?.[0]?.message ?? {};
    const text = typeof msg.content === 'string' ? msg.content.trim() : Array.isArray(msg.content) ? msg.content.map((x: any) => x?.text ?? '').join('').trim() : '';
    const calls = (msg.tool_calls ?? []).map((t: any) => ({ id: String(t.id ?? ''), name: String(t.function?.name ?? ''), args: parseArgs(t.function?.arguments) })).filter((c: any) => c.name);
    if (!text && !calls.length) throw new AiError('empty', String(json?.choices?.[0]?.finish_reason ?? ''), 0, 0, p.name);
    return resultFrom(String(json?.model ?? model), text, calls, t0);
  }
}

/** For a service that takes only short requests: no tools, a shorter system text, and the newest messages that fit.
 *  The answer is then plain text, which is still better than no answer. */
export function fitToLimit(body: any, max: number, name = ''): void {
  delete body.tools; delete body.response_format;
  const msgs: any[] = body.messages ?? [];
  const sys = msgs.find((m) => m.role === 'system');
  const plain = msgs.filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim());
  const out: any[] = [];
  let used = sys ? Math.min(String(sys.content).length, 3000) : 0;
  for (let i = plain.length - 1; i >= 0; i--) {
    const len = plain[i].content.length + 40;
    if (used + len > max - 500) { if (!out.length) out.unshift({ role: plain[i].role, content: plain[i].content.slice(-(max - used - 600)) }); break; }
    out.unshift({ role: plain[i].role, content: plain[i].content }); used += len;
  }
  while (out.length && out[0].role !== 'user') out.shift();
  if (!out.length) throw new AiError('bad_request', 'request too long for this service', 0, 0, name);
  body.messages = [...(sys ? [{ role: 'system', content: String(sys.content).slice(0, 3000) }] : []), ...out];
  body.max_tokens = Math.min(body.max_tokens ?? 1500, 1500);
}

/** Anthropic Messages API. */
export class AnthropicEngine implements AiEngine {
  constructor(private cfg: HttpCfg) {}
  get models() { return this.cfg.models; }
  toMessages(req: GenerateRequest): any[] {
    const out: any[] = [];
    for (const c of pairIds(req.contents)) {
      const role = c.role === 'model' ? 'assistant' : 'user';
      const blocks: any[] = [];
      for (const p of c.parts) {
        if (p.thought) continue;
        if (p.functionResponse) blocks.push({ type: 'tool_result', tool_use_id: p.functionResponse.id, content: JSON.stringify(p.functionResponse.response ?? {}) });
        else if (p.functionCall) blocks.push({ type: 'tool_use', id: p.functionCall.id, name: p.functionCall.name, input: p.functionCall.args ?? {} });
        else if (p.inlineData) blocks.push({ type: 'image', source: { type: 'base64', media_type: p.inlineData.mimeType, data: p.inlineData.data } });
        else if (p.text) blocks.push({ type: 'text', text: p.text });
      }
      if (!blocks.length) continue;
      const last = out[out.length - 1];
      if (last && last.role === role) last.content.push(...blocks); else out.push({ role, content: blocks });
    }
    return out;
  }
  async generate(req: GenerateRequest): Promise<GenerateResult> {
    const p = this.cfg.provider;
    if (!this.cfg.apiKey) throw new AiError('no_key', '', 0, 0, p.name);
    if (req.builtinTools?.length && !req.tools?.length) throw new AiError('unsupported', 'built-in web search', 0, 0, p.name);
    return eachModel(this.cfg, (model) => this.once(req, model));
  }
  private async once(req: GenerateRequest, model: string): Promise<GenerateResult> {
    const p = this.cfg.provider;
    const t0 = Date.now();
    const body: any = { model, max_tokens: req.maxOutputTokens ?? 4096, temperature: req.temperature ?? 0.4, messages: this.toMessages(req) };
    const sys = [req.system, req.json ? 'Answer with valid JSON only.' : ''].filter(Boolean).join('\n\n');
    if (sys) body.system = sys;
    if (req.tools?.length) body.tools = req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters ?? { type: 'object', properties: {} } }));
    const json = await post(this.cfg, `${this.cfg.baseUrl.replace(/\/+$/, '')}/messages`, { 'x-api-key': this.cfg.apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, body, model);
    const blocks: any[] = json?.content ?? [];
    const text = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
    const calls = blocks.filter((b) => b.type === 'tool_use').map((b) => ({ id: String(b.id), name: String(b.name), args: parseArgs(b.input) }));
    if (!text && !calls.length) throw new AiError('empty', String(json?.stop_reason ?? ''), 0, 0, p.name);
    return resultFrom(String(json?.model ?? model), text, calls, t0);
  }
}

export interface EngineOpts { timeoutMs?: number; fetchImpl?: typeof fetch; signal?: AbortSignal; onCall?: HttpCfg['onCall'] }

export function makeEngine(c: ProviderConfig, o: EngineOpts = {}): AiEngine {
  const p = providerInfo(c.id);
  if (!p) throw new AiError('unknown', `unknown provider ${c.id}`, 0, 0, c.id);
  const key = sanitizeKey(c.key);
  const models = c.models.filter(Boolean).length ? c.models.filter(Boolean) : [p.defaultModel, ...(p.fallbackModels ?? [])];
  const outer = o.onCall;
  o = { ...o, onCall: outer ? (m) => outer({ ...m, provider: c.id }) : undefined };
  if (p.kind === 'gemini') return new GeminiEngine({ apiKey: key, models, timeoutMs: o.timeoutMs, fetchImpl: o.fetchImpl, signal: o.signal, onCall: o.onCall });
  const cfg: HttpCfg = { apiKey: key, models, baseUrl: (c.baseUrl || p.baseUrl).trim(), timeoutMs: o.timeoutMs, fetchImpl: o.fetchImpl, signal: o.signal, provider: p, onCall: o.onCall };
  return p.kind === 'anthropic' ? new AnthropicEngine(cfg) : new OpenAICompatEngine(cfg);
}

// Any failure moves on to the next model in the chain, so the app never stays stuck; only a cancel stops.
const FALLBACK_KINDS: AiErrorKind[] = ['quota', 'overloaded', 'timeout', 'network', 'model_not_found', 'empty', 'payment', 'unsupported', 'no_key', 'auth', 'bad_request', 'blocked', 'unknown'];

/** The failover chain: primary first, then every provider she turned on, in the order she set.
 *  A paid provider is a backup only if she turned on "paid backup" for it herself; otherwise never. */
let browserApp = false;
let cfRelay = false;
/** The Cloudflare-only relay in her cloud. Cloudflare refuses web pages, so on the website its calls go through this; nothing else does. */
export const CF_RELAY = 'https://buvsncngflediiunrkoa.supabase.co/functions/v1/cf-relay';
/** Set by the app once it has seen that this network reaches Cloudflare itself; the relay is used only then, so it never gets around a block. */
export function setCloudflareRelay(on: boolean) { cfRelay = on; }
export function cloudflareRelayOn() { return browserApp && cfRelay; }
/** The relay address for one Cloudflare call, or null when the call goes straight to Cloudflare. */
export function cloudflareRelayUrl(baseUrl: string, op: 'chat' | 'run', model?: string): string | null {
  if (!cloudflareRelayOn()) return null;
  const acct = baseUrl.match(/accounts\/([0-9a-f]{32})\//i)?.[1];
  if (!acct) return null;
  return `${CF_RELAY}?account=${acct.toLowerCase()}&op=${op}${model ? `&model=${encodeURIComponent(model)}` : ''}`;
}
/** Set once by the app: true when it runs as a website, where services that refuse web pages are skipped. */
export function setBrowserApp(on: boolean) { browserApp = on; }
export function isBrowserApp() { return browserApp; }

export function orderProviders(list: ProviderConfig[], primaryId: string): ProviderConfig[] {
  const usable = list.filter((c) => c.enabled && (!providerInfo(c.id)?.needsKey || !!c.key) && !(browserApp && providerInfo(c.id)?.noBrowser && !(c.id === 'cloudflare' && cfRelay)));
  const primary = usable.find((c) => c.id === primaryId) ?? usable[0];
  if (!primary) return [];
  const backups = usable.filter((c) => c !== primary && (providerInfo(c.id)?.cost !== 'paid' || c.paidBackup === true));
  // Each extra key of a service comes right after its first key, so a second key takes over when the first hits its limit.
  return [primary, ...backups].flatMap((c) => [c, ...(c.extraKeys ?? []).filter((k) => k && k !== c.key).map((k) => ({ ...c, key: k, extraKeys: [] }))]);
}

/** Failover chain filtered to allow automatic failover ONLY to backup providers with fresh live proof.
 *  The primary stays first so its own first call can prove it; backups without fresh proof are skipped. */
export function orderProvidersWithProof(list: ProviderConfig[], primaryId: string, freshProvenIds: Set<string>): ProviderConfig[] {
  const full = orderProviders(list, primaryId);
  if (!full.length) return [];
  const firstId = full[0].id;
  // Keyless services cost nothing and need no account, so they are always worth a try before giving up.
  return full.filter((c) => c.id === firstId || freshProvenIds.has(c.id) || !!providerInfo(c.id)?.keyless);
}

/** Enabled non-primary free/local backups that were skipped because they lack fresh live proof. */
export function listUnprovenBackups(list: ProviderConfig[], primaryId: string, freshProvenIds: Set<string>): ProviderConfig[] {
  const full = orderProviders(list, primaryId);
  if (!full.length) return [];
  const firstId = full[0].id;
  return full.filter((c) => c.id !== firstId && !freshProvenIds.has(c.id) && !providerInfo(c.id)?.keyless);
}

/** A provider whose quota or balance ran out is fenced off for a while, so the chain goes straight to the next one.
 *  The app keeps one shared store, so the fence holds from one message to the next. */
export type Fences = Map<string, number>;
export const providerFences: Fences = new Map();
const fenceId = (c: ProviderConfig) => `${c.id}|${c.key}`;
function fence(store: Fences, c: ProviderConfig, err: AiError) {
  if (err.kind !== 'quota' && err.kind !== 'payment') return;
  const ms = err.retryAfterMs || (err.kind === 'payment' ? 6 * 3600_000 : 10 * 60_000);
  store.set(fenceId(c), Date.now() + Math.min(Math.max(ms, 30_000), 24 * 3600_000));
}

export class ChainEngine implements AiEngine {
  constructor(private chain: ProviderConfig[], private o: EngineOpts & { skippedUnproven?: string[]; fences?: Fences } = {}) {}
  get models() { return this.chain.flatMap((c) => c.models); }
  get primary() { return this.chain[0]; }
  async generate(req: GenerateRequest): Promise<GenerateResult> {
    if (!this.chain.length) throw new AiError('no_key', '', 0, 0, 'מנוע ה־AI');
    let last: AiError | null = null;
    // Web search is built into Gemini only: send it there when Gemini is on.
    const list = req.builtinTools?.length && !req.tools?.length ? [...this.chain.filter((c) => c.id === 'gemini'), ...this.chain.filter((c) => c.id !== 'gemini')] : this.chain;
    const failures: { c: ProviderConfig; err: AiError }[] = [];
    // Fenced providers wait their turn. When every one is fenced they are all tried anyway, so there is never a dead end.
    const fences = this.o.fences ?? new Map<string, number>();
    const open = list.filter((c) => (fences.get(fenceId(c)) ?? 0) <= Date.now());
    for (const c of open.length ? open : list) {
      try { const r = await makeEngine(c, this.o).generate(req); fences.delete(fenceId(c)); return r; } catch (e: any) {
        const err = e instanceof AiError ? e : new AiError('unknown', String(e?.message ?? e), 0, 0, c.id);
        last = err;
        if (err.kind === 'cancelled' || (!FALLBACK_KINDS.includes(err.kind) && !(err.kind === 'auth' && list.length > 1))) throw err;
        fence(fences, c, err);
        failures.push({ c, err });
      }
    }
    if (last && failures.length) { last.explain = await explainChainFailure(failures, this.o.fetchImpl, this.o.skippedUnproven); last.message = last.explain; }
    throw last ?? new AiError('unknown');
  }
}

/** When every provider failed: one line per provider saying why, with the blocked host named when the network is the cause. */
export async function explainChainFailure(failures: { c: ProviderConfig; err: AiError }[], fetchImpl?: typeof fetch, skippedUnproven: string[] = []): Promise<string> {
  const lines = await Promise.all(failures.map(async ({ c, err }) => {
    const p = providerInfo(c.id);
    const name = p?.name ?? c.id;
    if (err.kind === 'network' || err.kind === 'timeout') {
      const probe = await probeHost(c.baseUrl || p?.baseUrl || '', fetchImpl, 6000).catch(() => null);
      if (probe && !probe.ok) return `- ${name}: ${explainProbe(probe)}`;
    }
    return `- ${name}: ${err.hebrew}`;
  }));
  const allNetwork = failures.every((f) => f.err.kind === 'network' || f.err.kind === 'timeout');
  const skippedLine = skippedUnproven.length
    ? `ספקי גיבוי שלא נוצלו כי אין להם הוכחה חיה טרייה: ${skippedUnproven.map((id) => providerInfo(id)?.name ?? id).join(', ')}.`
    : '';
  return [
    failures.length === 1 ? 'לא הצלחתי לקבל תשובה מהמודל.' : `ניסיתי ${failures.length} ספקים, ואף אחד לא ענה:`,
    ...lines,
    ...(skippedLine ? [skippedLine] : []),
    allNetwork
      ? 'מה אפשר לעשות: לבקש מספק הסינון לפתוח את הכתובות האלה, או לחבר במנהל המודלים ספק נוסף שהרשת שלך כן מאפשרת. האפליקציה תעבור אליו לבד.'
      : 'מה אפשר לעשות: להריץ "בדיקה" לספקי הגיבוי במנהל המודלים כדי ליצור הוכחה חיה טרייה. האפליקציה עוברת אוטומטית רק לספק חינמי עם הוכחה חיה עדכנית.',
  ].join('\n');
}

/** Lists the models a key can use. */
export async function listProviderModels(c: ProviderConfig, fetchImpl: typeof fetch = (i: any, o?: any) => fetch(i, o)): Promise<string[]> {
  const p = providerInfo(c.id)!;
  const key = sanitizeKey(c.key);
  const base = (c.baseUrl || p.baseUrl).replace(/\/+$/, '');
  if (browserApp && p.noBrowser) throw new AiError('unsupported', 'model list from a web page', 0, 0, p.name);
  let res: Response;
  try {
    if (p.kind === 'gemini') res = await fetchImpl(`${base}/models?pageSize=200`, { headers: { 'x-goog-api-key': key } });
    else if (p.kind === 'anthropic') res = await fetchImpl(`${base}/models?limit=100`, { headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' } });
    else res = await fetchImpl(`${base}/models`, { headers: key ? { Authorization: `Bearer ${key}` } : {} });
  } catch (e: any) { throw new AiError('network', String(e?.message ?? e), 0, 0, p.name); }
  const json: any = await res.json().catch(() => null);
  if (!res.ok) throw classify(res.status, json, p.name);
  if (p.kind === 'gemini') return (json?.models ?? []).filter((m: any) => (m.supportedGenerationMethods ?? []).includes('generateContent')).map((m: any) => String(m.name).replace(/^models\//, ''));
  return (json?.data ?? json?.models ?? []).map((m: any) => String(m.id ?? m.name ?? '')).filter(Boolean);
}

export interface TestResult { ok: boolean; text: string; model?: string; latencyMs?: number; models?: string[]; network?: string }

/** A real test: lists models (when the provider allows) and asks for one word. */
export async function testProvider(c: ProviderConfig, fetchImpl?: typeof fetch): Promise<TestResult> {
  const p = providerInfo(c.id);
  if (!p) return { ok: false, text: 'ספק לא מוכר' };
  const problem = keyProblem(p, c.key);
  if (problem) return { ok: false, text: problem };
  let models: string[] | undefined;
  try { models = await listProviderModels(c, fetchImpl); } catch { models = undefined; }
  const t0 = Date.now();
  try {
    const r = await makeEngine(c, { fetchImpl, timeoutMs: 30000 }).generate({ contents: [{ role: 'user', parts: [{ text: 'Reply with the single Hebrew word: תקין' }] }], maxOutputTokens: 30, temperature: 0 });
    const ms = Date.now() - t0;
    // Proof for the chain is a live answer in Hebrew; an answer in another language does not count.
    if (!/[\u0590-\u05FF]/.test(r.text)) return { ok: false, model: r.model, latencyMs: ms, models, text: `${p.name} ענה, אבל לא בעברית ("${r.text.slice(0, 40)}"), ולכן הוא לא נכנס לשרשרת. אפשר לבחור מודל אחר ולבדוק שוב.` };
    return { ok: true, model: r.model, latencyMs: ms, models, text: `מחובר. המודל ${r.model} ענה "${r.text.slice(0, 40)}" תוך ${(ms / 1000).toFixed(1)} שניות${models?.length ? `. ${models.length} מודלים זמינים במפתח הזה` : ''}.` };
  } catch (e: any) {
    const err = e instanceof AiError ? e : new AiError('unknown', String(e?.message ?? e), 0, 0, p.name);
    let network: string | undefined;
    if (err.kind === 'network' || err.kind === 'timeout') network = await diagnoseNetwork(c.baseUrl || p.baseUrl, fetchImpl);
    return { ok: false, models, network, text: [err.full, network].filter(Boolean).join(' ') };
  }
}

/** Tells apart "no internet" from "this service is blocked on this network". */
export type ProbeResult = { host: string; ok: boolean; reason: 'ok' | 'filter_page' | 'unreachable' | 'timeout'; status?: number; detail?: string; /** Reachable, but the service refuses to answer web pages. */ noCors?: boolean };

/** One request to a host, telling apart a filter's block page, no answer and a slow answer. */
export async function probeHost(url: string, fetchImpl: typeof fetch = (i: any, o?: any) => fetch(i, o), ms = 8000): Promise<ProbeResult> {
  let host = url;
  try { host = new URL(url).host; } catch { /* keep */ }
  const ctrl = new AbortController();
  let timedOut = false;
  const t = setTimeout(() => { timedOut = true; ctrl.abort(); }, ms);
  try {
    const res: any = await fetchImpl(url, { method: 'GET', signal: ctrl.signal });
    const type = String(res.headers?.get?.('content-type') ?? '');
    let body = '';
    try { body = String(await res.text()).slice(0, 2000); } catch { /* ignore */ }
    // Filters answer for blocked sites with their own page: NetFree uses 418, others a 403 or a redirect page.
    const filterWords = /netfree|נטפרי|rimon|רימון|אתר חסום|האתר חסום|blocked by|site blocked|etrog|אתרוג|yeshivanet|kosher/i;
    if (res.status === 418 || filterWords.test(body) || (/text\/html/.test(type) && /supabase\.co|googleapis\.com|groq|openrouter|mistral/.test(host) && res.status >= 300 && res.status !== 404)) {
      return { host, ok: false, reason: 'filter_page', status: res.status, detail: body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160) };
    }
    return { host, ok: true, reason: 'ok', status: res.status };
  } catch (e: any) {
    // On a web page a service that refuses web pages looks the same as no connection. An opaque request tells them apart.
    if (!timedOut && browserApp) {
      try { await fetchImpl(url, { method: 'GET', mode: 'no-cors', signal: ctrl.signal } as any); return { host, ok: true, reason: 'ok', noCors: true }; } catch { /* really unreachable */ }
    }
    return { host, ok: false, reason: timedOut ? 'timeout' : 'unreachable', detail: hebrewError(e).slice(0, 160) };
  } finally { clearTimeout(t); }
}

/** Plain Hebrew for one probe that failed. */
export function explainProbe(p: ProbeResult): string {
  if (p.reason === 'filter_page') return `${p.host} נחסם על ידי סינון האינטרנט (התקבל דף חסימה${p.status ? `, קוד ${p.status}` : ''}). צריך לבקש מספק הסינון לפתוח את הכתובת ${p.host}.`;
  if (p.reason === 'timeout') return `${p.host} לא ענה בזמן. ייתכן שהרשת איטית, או שהסינון מעכב את הכתובת. כדאי לנסות שוב, ואם זה חוזר, לבקש מספק הסינון לפתוח את ${p.host}.`;
  return `האפליקציה לא מצליחה להתחבר ל־${p.host}. עם סינון אינטרנט זה בדרך כלל אומר שהכתובת חסומה או שתעודת הסינון לא מותקנת בטלפון. צריך לבקש מספק הסינון לפתוח את ${p.host}.`;
}

/** Tells apart "no internet" from "this service is blocked on this network", and names the blocked host. */
export async function diagnoseNetwork(serviceUrl: string, fetchImpl: typeof fetch = (i: any, o?: any) => fetch(i, o)): Promise<string> {
  const g = await probeHost('https://www.google.com/generate_204', fetchImpl);
  const internet = g.ok || (await probeHost('https://www.cloudflare.com/cdn-cgi/trace', fetchImpl)).ok;
  if (!internet && browserApp) return 'בדיקת רשת: הדף לא הצליח להגיע לשום שירות. אם אתרים אחרים נפתחים, כנראה הסינון חוסם את השירות הזה.';
  if (!internet) return 'בדיקת רשת: האפליקציה לא מגיעה לאף אתר. אם Chrome כן עובד בטלפון, כנראה יש סינון אינטרנט (כמו נטפרי או רימון) או VPN שחוסם אפליקציות: צריך לבקש מספק הסינון לאשר את האפליקציה, או לוודא שתעודת הסינון מותקנת בטלפון. אם גם Chrome לא עובד, כדאי לבדוק Wi-Fi או נתונים.';
  let origin = serviceUrl;
  try { origin = new URL(serviceUrl).origin; } catch { /* keep */ }
  const p = await probeHost(origin, fetchImpl);
  if (p.ok && p.noCors) return `בדיקת רשת: יש אינטרנט ו־${p.host} זמין, אבל הוא לא מרשה לאתרים לפנות אליו. באפליקציה לאנדרואיד הוא עובד.`;
  return p.ok
    ? 'בדיקת רשת: יש אינטרנט והשרת זמין, אז הבעיה כנראה בבקשה עצמה. כדאי להעתיק את המפתח שוב ולנסות.'
    : `בדיקת רשת: יש אינטרנט, אבל ${explainProbe(p)}`;
}

export interface ServiceCheck { id: string; name: string; host: string; ok: boolean; reason: ProbeResult['reason']; kind: 'ai' | 'images' | 'cloud'; cost?: Cost; keyUrl?: string }

/** Which services this network lets through: every free AI provider, the picture service and the cloud.
 *  Asks each one once, all at the same time. A filter's block page, no answer or a slow answer counts as closed. */
export async function checkOpenServices(cloudUrl: string, imageHost: string, fetchImpl: typeof fetch = (i: any, o?: any) => fetch(i, o), ms = 8000): Promise<{ internet: boolean; services: ServiceCheck[] }> {
  const ai = PROVIDERS.filter((p) => p.cost !== 'paid' && p.cost !== 'local' && /^https:\/\/[a-z0-9.-]+\//i.test(p.baseUrl + '/'));
  const list: Omit<ServiceCheck, 'ok' | 'reason'>[] = [
    ...ai.map((p) => ({ id: p.id, name: p.name, host: new URL(p.baseUrl).host, kind: 'ai' as const, cost: p.cost, keyUrl: p.keyUrl })),
    { id: 'images', name: 'יצירת תמונות (Pollinations)', host: imageHost, kind: 'images' },
    { id: 'cloud', name: 'הענן שלך (Supabase)', host: (() => { try { return new URL(cloudUrl).host; } catch { return cloudUrl; } })(), kind: 'cloud' },
  ];
  const [g, ...rest] = await Promise.all([probeHost('https://www.google.com/generate_204', fetchImpl, ms), ...list.map((s) => probeHost(`https://${s.host}/`, fetchImpl, ms))]);
  const services = list.map((s, i) => ({ ...s, ok: rest[i].ok, reason: rest[i].reason }));
  return { internet: g.ok || services.some((s) => s.ok), services };
}
