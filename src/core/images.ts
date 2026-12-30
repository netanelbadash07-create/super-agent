// Section 31: creating pictures for free. Pollinations is a free image service that needs no account or key.
// The picture is saved in the file center like any other file.
import { bytesToBase64, MAX_IMAGE_BYTES } from '../lib/b64';
import { isBrowserApp, cloudflareRelayOn, cloudflareRelayUrl } from '../ai/providers';

export const IMAGE_HOST = 'image.pollinations.ai';
export function imageUrl(prompt: string, width = 1024, height = 1024, seed?: number): string {
  const q = new URLSearchParams({ width: String(width), height: String(height), nologo: 'true', ...(seed != null ? { seed: String(seed) } : {}) });
  return `https://${IMAGE_HOST}/prompt/${encodeURIComponent(prompt.trim().slice(0, 900))}?${q}`;
}

export async function pollinationsImage(prompt: string, opts: { width?: number; height?: number; seed?: number; fetchImpl?: typeof fetch; timeoutMs?: number; url?: string; key?: string } = {}): Promise<{ dataUrl: string; bytes: number; mime: string }> {
  if (!prompt.trim()) throw new Error('צריך תיאור לתמונה');
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 90_000);
  try {
    const res = await (opts.fetchImpl ?? fetch)(opts.url ?? imageUrl(prompt, opts.width, opts.height, opts.seed), { signal: ctrl.signal, ...(opts.key ? { headers: { Authorization: `Bearer ${opts.key}` } } : {}) });
    if (res.status === 401 || res.status === 403) throw new Error('המפתח נדחה');
    if (res.status === 402 || res.status === 429) throw new Error('נגמרה היתרה או המכסה החינמית לזמן הזה');
    const mime = (res.headers.get('content-type') ?? '').split(';')[0].trim();
    if (!res.ok) throw new Error(`שירות התמונות החזיר שגיאה ${res.status}`);
    if (!mime.startsWith('image/')) throw new Error(mime.includes('html') ? `שירות התמונות חסום כנראה בסינון. אפשר לבקש מרימון לפתוח את ${IMAGE_HOST}.` : 'שירות התמונות לא החזיר תמונה');
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.length < 1000) throw new Error('התמונה שהתקבלה ריקה');
    if (buf.length > MAX_IMAGE_BYTES) throw new Error('התמונה גדולה מדי');
    return { dataUrl: `data:${mime};base64,${bytesToBase64(buf)}`, bytes: buf.length, mime };
  } catch (e: any) {
    if (e?.name === 'AbortError') throw new Error('יצירת התמונה לקחה יותר מדי זמן. אפשר לנסות שוב.');
    if (/Network request failed|Failed to fetch/i.test(String(e?.message))) throw new Error(`אין חיבור לשירות התמונות (${IMAGE_HOST}). אם יש סינון, אפשר לבקש מרימון לפתוח את הכתובת.`);
    throw e;
  } finally { clearTimeout(t); }
}

let keySource: () => Promise<ImageKeys[]> = async () => [];
/** The app tells the image code where the saved keys are (the model manager). */
export function setImageKeySource(f: () => Promise<ImageKeys[]>) { keySource = f; }
/** The keys saved in the model manager, as the image and voice code sees them. */
export const getImageKeys = () => keySource();
/** True when a fast picture service has a saved key, so a picture per scene can be made right away. */
export async function hasFastImages(): Promise<boolean> {
  try { const k = await keySource(); return k.some((p) => !!p.key && (p.id === 'nvidia' || p.id === 'pollinations_key' || (p.id === 'cloudflare' && (!isBrowserApp() || cloudflareRelayOn())))); } catch { return false; }
}

export interface ImageKeys { id: string; key: string; enabled?: boolean; baseUrl?: string }
export interface ImageResult { dataUrl: string; bytes: number; mime: string; source: string }

/** Image services that make a real AI picture, in the order they are tried. Each needs only the key she saved in the model manager. */
export const IMAGE_SOURCES = [
  { id: 'nvidia', name: 'NVIDIA (FLUX.1)', needs: 'מפתח NVIDIA (nvapi-…), חינמי לניסיון' },
  { id: 'cloudflare', name: 'Cloudflare Workers AI (FLUX.1)', needs: 'מפתח Cloudflare ומזהה חשבון, מכסה חינמית יומית' },
  { id: 'pollinations_key', name: 'Pollinations עם מפתח (FLUX)', needs: 'מפתח sk_ חינמי מ־Pollinations, עובד גם מהאתר' },
  { id: 'pollinations', name: 'Pollinations בלי מפתח', needs: 'בלי מפתח: תמונה אחת בכל 45 שניות, עם סימן מים קטן' },
];

const NV_SIZES: [number, number][] = [[1024, 1024], [768, 1344], [1344, 768], [896, 1152], [1152, 896], [832, 1216], [1216, 832]];
function nvSize(w: number, h: number): [number, number] {
  const r = w / h; let best = NV_SIZES[0];
  for (const s of NV_SIZES) if (Math.abs(s[0] / s[1] - r) < Math.abs(best[0] / best[1] - r)) best = s;
  return best;
}
const b64Result = (b64: string, source: string, mime = 'image/jpeg'): ImageResult => {
  const bytes = Math.floor((b64.length * 3) / 4);
  if (bytes < 1000) throw new Error('התמונה שהתקבלה ריקה');
  if (bytes > MAX_IMAGE_BYTES) throw new Error('התמונה גדולה מדי');
  return { dataUrl: `data:${mime};base64,${b64}`, bytes, mime, source };
};
async function postJson(f: typeof fetch, url: string, key: string, body: unknown, ms: number, relay = false): Promise<any> {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await f(url, { method: 'POST', headers: { ...(relay ? { 'x-cf-token': key } : { Authorization: `Bearer ${key}` }), 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal });
    const text = await res.text();
    if (res.status === 401 || res.status === 403) throw new Error('המפתח נדחה');
    if (res.status === 429 || res.status === 402) throw new Error('נגמרה המכסה החינמית לזמן הזה');
    if (!res.ok) throw new Error(`שגיאה ${res.status}`);
    try { return JSON.parse(text); } catch { throw new Error(/<html/i.test(text) ? 'חסום כנראה בסינון' : 'תשובה לא תקינה'); }
  } catch (e: any) {
    if (e?.name === 'AbortError') throw new Error('לקח יותר מדי זמן');
    if (/Network request failed|Failed to fetch|Load failed/i.test(String(e?.message))) throw new Error('אין חיבור לשירות (אולי חסום בסינון, או שהשירות לא מרשה פנייה מאתר)');
    throw e;
  } finally { clearTimeout(t); }
}

/** Makes a real picture from the first image service that works: NVIDIA, Cloudflare, Pollinations with a key, then Pollinations with none. Says which one made it, or why each failed. */
export async function generateImage(prompt: string, opts: { width?: number; height?: number; seed?: number; fetchImpl?: typeof fetch; timeoutMs?: number; providers?: ImageKeys[]; browser?: boolean } = {}): Promise<ImageResult> {
  if (!prompt.trim()) throw new Error('צריך תיאור לתמונה');
  const f = opts.fetchImpl ?? fetch, ms = opts.timeoutMs ?? 90_000, w = opts.width ?? 1024, h = opts.height ?? 1024;
  let saved: ImageKeys[] = opts.providers ?? [];
  if (!opts.providers) { try { saved = await keySource(); } catch { saved = []; } }
  const keyOf = (id: string) => saved.find((p) => p.id === id && p.key);
  const errors: string[] = [];
  const nv = keyOf('nvidia');
  if (nv) {
    try {
      const [W, H] = nvSize(w, h);
      const j = await postJson(f, 'https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux.1-schnell', nv.key, { prompt: prompt.trim().slice(0, 900), width: W, height: H, steps: 4, seed: opts.seed ?? 0 }, ms);
      const a = j?.artifacts?.[0];
      if (a?.finishReason === 'CONTENT_FILTERED') throw new Error('התיאור נחסם במסנן התוכן שלהם');
      if (!a?.base64) throw new Error('לא חזרה תמונה');
      return b64Result(a.base64, 'NVIDIA');
    } catch (e: any) { errors.push(`NVIDIA: ${e?.message ?? e}`); }
  }
  const browser = opts.browser ?? isBrowserApp();
  const cf = browser && !cloudflareRelayOn() ? undefined : keyOf('cloudflare');
  const account = cf?.baseUrl?.match(/accounts\/([0-9a-fA-F]{32})/)?.[1];
  if (cf && account) {
    try {
      const model = '@cf/black-forest-labs/flux-1-schnell';
      const relay = cloudflareRelayUrl(cf.baseUrl ?? '', 'run', model);
      const j = await postJson(f, relay ?? `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`, cf.key, { prompt: prompt.trim().slice(0, 2000), steps: 4 }, ms, !!relay);
      if (!j?.result?.image) throw new Error('לא חזרה תמונה');
      return b64Result(j.result.image, 'Cloudflare');
    } catch (e: any) { errors.push(`Cloudflare: ${e?.message ?? e}`); }
  } else if (cf) errors.push('Cloudflare: חסר מזהה חשבון בכתובת');
  if (browser && !cloudflareRelayOn() && keyOf('cloudflare')) errors.push('Cloudflare: הרשת הזו לא מגיעה ל־Cloudflare, אז באתר הוא לא בשימוש');
  const pk = keyOf('pollinations_key');
  if (pk) {
    for (const model of ['flux', 'z-image-turbo', 'flux-klein']) {
      try {
        const q = new URLSearchParams({ model, width: String(w), height: String(h), nologo: 'true', ...(opts.seed != null ? { seed: String(opts.seed) } : {}) });
        const r = await pollinationsImage(prompt, { fetchImpl: f, timeoutMs: ms, url: `https://gen.pollinations.ai/image/${encodeURIComponent(prompt.trim().slice(0, 900))}?${q}`, key: pk.key });
        return { ...r, source: 'Pollinations' };
      } catch (e: any) { errors.push(`Pollinations עם מפתח (${model}): ${e?.message ?? e}`); break; }
    }
  }
  const hf = keyOf('huggingface');
  if (hf) {
    try {
      const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), ms);
      try {
        const res = await f('https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell', {
          method: 'POST', headers: { Authorization: `Bearer ${hf.key}`, 'Content-Type': 'application/json', Accept: 'image/jpeg' },
          body: JSON.stringify({ inputs: prompt.trim().slice(0, 900) }), signal: ctrl.signal,
        });
        if (!res.ok) throw new Error(`שגיאה ${res.status}`);
        const mime = (res.headers.get('content-type') ?? 'image/jpeg').split(';')[0].trim();
        if (!mime.startsWith('image/')) throw new Error('לא חזרה תמונה');
        const buf = new Uint8Array(await res.arrayBuffer());
        if (buf.length < 1000) throw new Error('התמונה שהתקבלה ריקה');
        if (buf.length > MAX_IMAGE_BYTES) throw new Error('התמונה גדולה מדי');
        return { dataUrl: `data:${mime};base64,${bytesToBase64(buf)}`, bytes: buf.length, mime, source: 'Hugging Face' };
      } finally { clearTimeout(t); }
    } catch (e: any) { errors.push(`Hugging Face: ${e?.name === 'AbortError' ? 'לקח יותר מדי זמן' : String(e?.message ?? e)}`); }
  }
  try {
    const r = await pollinationsImage(prompt, { width: w, height: h, seed: opts.seed, fetchImpl: f, timeoutMs: ms });
    return { ...r, source: 'Pollinations' };
  } catch (e: any) { errors.push(`Pollinations: ${e?.message ?? e}`); }
  const hint = nv || cf || pk ? '' : ' כדי ליצור תמונות אמיתיות, מוסיפים מפתח חינמי של Pollinations (sk_) או NVIDIA בהגדרות › כל המפתחות במקום אחד.';
  throw new Error(`לא הצלחתי ליצור תמונה. ${errors.map((x) => x.replace(/[.\s]+$/, '')).join(' · ')}.${hint}`);
}

/** Word-based image editing using zero-cost / free-tier image-edit models with automatic failover. */
export async function editImage(
  instruction: string,
  opts: {
    baseDescription?: string;
    sourceImageUrl?: string;
    width?: number;
    height?: number;
    seed?: number;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
    providers?: ImageKeys[];
    browser?: boolean;
  } = {},
): Promise<ImageResult> {
  const edit = instruction.trim();
  if (!edit) throw new Error('צריך הוראת עריכה לתמונה');
  const f = opts.fetchImpl ?? fetch, ms = opts.timeoutMs ?? 90_000, w = opts.width ?? 1024, h = opts.height ?? 1024;
  let saved: ImageKeys[] = opts.providers ?? [];
  if (!opts.providers) { try { saved = await keySource(); } catch { saved = []; } }
  const pk = saved.find((p) => p.id === 'pollinations_key' && p.key);
  const combinedPrompt = opts.baseDescription?.trim()
    ? `${opts.baseDescription.trim()}, edited as requested: ${edit}`
    : edit;
  if (pk && opts.sourceImageUrl && /^https?:\/\//i.test(opts.sourceImageUrl)) {
    for (const model of ['kontext', 'flux-klein', 'flux-2-flex']) {
      try {
        const q = new URLSearchParams({ model, image: opts.sourceImageUrl, width: String(w), height: String(h), nologo: 'true', ...(opts.seed != null ? { seed: String(opts.seed) } : {}) });
        const r = await pollinationsImage(edit, { fetchImpl: f, timeoutMs: ms, url: `https://gen.pollinations.ai/image/${encodeURIComponent(edit.slice(0, 900))}?${q}`, key: pk.key });
        return { ...r, source: `Pollinations (${model})` };
      } catch {}
    }
  }
  return generateImage(combinedPrompt, { width: w, height: h, seed: opts.seed, fetchImpl: f, timeoutMs: ms, providers: saved, browser: opts.browser });
}
