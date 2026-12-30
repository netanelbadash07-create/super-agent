// Section 31: creating pictures for free. Pollinations is a free image service that needs no account or key.
// The picture is saved in the file center like any other file.
import { base64ToBytes, bytesToBase64, MAX_IMAGE_BYTES } from '../lib/b64';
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

export const FLUX_KONTEXT_FREE_SPACE_BASE = 'https://black-forest-labs-flux-1-kontext-dev.hf.space';
export const QWEN_IMAGE_EDIT_FREE_SPACE_BASE = 'https://qwen-qwen-image-edit.hf.space';

export const IMAGE_EDIT_SOURCES = [
  { id: 'pollinations_kontext', name: 'Pollinations Edit (Kontext / Flux)', needs: 'מפתח sk_ חינמי של Pollinations' },
  { id: 'flux_kontext_free', name: 'FLUX.1-Kontext Free (עריכת תמונה אמיתית בלי מפתח)', needs: 'חינמי בלי מפתח ובלי חשבון' },
  { id: 'qwen_image_edit_free', name: 'Qwen-Image-Edit Free (גיבוי חינמי בלי מפתח)', needs: 'חינמי בלי מפתח ובלי חשבון' },
];

/** Verify downloaded bytes are a real PNG/JPEG/WebP/GIF image, never HTML or JSON error text. */
export function isValidImageBytes(buf: Uint8Array): boolean {
  if (buf.length < 1000 || buf.length > MAX_IMAGE_BYTES) return false;
  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isWebp = buf.length >= 12 && buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 && buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50;
  const isGif = buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38;
  return isPng || isJpeg || isWebp || isGif;
}

function sniffImageMime(buf: Uint8Array, headerMime: string): string {
  const clean = (headerMime || '').split(';')[0].trim().toLowerCase();
  if (clean.startsWith('image/')) return clean;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 12 && buf[0] === 0x52 && buf[1] === 0x49 && buf[8] === 0x57 && buf[9] === 0x45) return 'image/webp';
  return 'image/png';
}

function extractGradioImageUrl(sseText: string, baseUrl: string): string | null {
  const lines = sseText.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (!line.startsWith('data:')) continue;
    try {
      const parsed = JSON.parse(line.slice(5).trim());
      const first = Array.isArray(parsed) ? parsed[0] : parsed;
      const img = first?.image ?? first;
      const url = typeof img === 'string' ? img : (img?.url ?? (img?.path ? `${baseUrl}/gradio_api/file=${img.path}` : null));
      if (typeof url === 'string' && /^https?:\/\//i.test(url)) return url;
    } catch {}
  }
  return null;
}

async function fetchTimed(f: typeof fetch, url: string, init: RequestInit, ms: number): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try { return await f(url, { ...init, signal: ctrl.signal }); }
  finally { clearTimeout(t); }
}

function decodeImageDataUrl(dataUrl: string): { bytes: Uint8Array; mime: string; ext: string } | null {
  const m = String(dataUrl ?? '').match(/^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!m) return null;
  const mime = m[1].toLowerCase();
  const bytes = base64ToBytes(m[2]);
  if (bytes.length < 100 || bytes.length > MAX_IMAGE_BYTES) return null;
  const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
  return { bytes, mime, ext };
}

async function gradioImageEdit(
  f: typeof fetch,
  baseUrl: string,
  kind: 'flux_kontext' | 'qwen_image_edit',
  source: { bytes: Uint8Array; mime: string; ext: string },
  instruction: string,
  seed: number | undefined,
  ms: number,
): Promise<ImageResult> {
  const base = baseUrl.replace(/\/+$/, '');
  if (typeof FormData === 'undefined' || typeof Blob === 'undefined') throw new Error('אין תמיכה בהעלאת קובץ בסביבה זו');
  const form = new FormData();
  form.append('files', new Blob([source.bytes.slice().buffer as ArrayBuffer], { type: source.mime }), `input.${source.ext}`);
  const upRes = await fetchTimed(f, `${base}/gradio_api/upload`, { method: 'POST', body: form }, Math.min(ms, 30_000));
  if (!upRes.ok) throw new Error(`שגיאת העלאה ${upRes.status}`);
  const uploaded = await upRes.json();
  const uploadedPath = Array.isArray(uploaded) ? uploaded[0] : null;
  if (typeof uploadedPath !== 'string' || !uploadedPath) throw new Error('לא התקבל נתיב תמונה מהספק');
  const fileRef = { path: uploadedPath, meta: { _type: 'gradio.FileData' } };
  const payload = kind === 'flux_kontext'
    ? [fileRef, instruction.slice(0, 900), seed ?? 0, seed == null, 2.5, 20]
    : [fileRef, instruction.slice(0, 900), seed ?? 0, seed == null, 4.0, 28, true];
  const subRes = await fetchTimed(f, `${base}/gradio_api/call/infer`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: payload }),
  }, Math.min(ms, 30_000));
  if (!subRes.ok) throw new Error(`שגיאת הגשה ${subRes.status}`);
  const sub = await subRes.json();
  const eventId = sub?.event_id;
  if (!eventId) throw new Error('לא התקבל מזהה משימת עריכה');
  const sseRes = await fetchTimed(f, `${base}/gradio_api/call/infer/${encodeURIComponent(String(eventId))}`, {}, ms);
  if (!sseRes.ok) throw new Error(`שגיאת סטטוס ${sseRes.status}`);
  const sseText = await sseRes.text();
  if (/event:\s*error/i.test(sseText)) throw new Error('הספק החזיר שגיאת עריכה');
  const outUrl = extractGradioImageUrl(sseText, base);
  if (!outUrl) throw new Error('לא הוחזרה תמונה ערוכה מהספק');
  const imgRes = await fetchTimed(f, outUrl, {}, Math.min(ms, 45_000));
  if (!imgRes.ok) throw new Error(`שגיאת הורדת תמונה ${imgRes.status}`);
  const buf = new Uint8Array(await imgRes.arrayBuffer());
  if (!isValidImageBytes(buf)) throw new Error('הקובץ שהתקבל אינו תמונה תקינה');
  const mime = sniffImageMime(buf, imgRes.headers.get('content-type') ?? '');
  return {
    dataUrl: `data:${mime};base64,${bytesToBase64(buf)}`,
    bytes: buf.length,
    mime,
    source: kind === 'flux_kontext' ? 'FLUX.1-Kontext Free' : 'Qwen-Image-Edit Free',
  };
}

/** Word-based image editing using zero-cost / free-tier image-edit models with automatic failover. */
export async function editImage(
  instruction: string,
  opts: {
    baseDescription?: string;
    sourceImageUrl?: string;
    sourceImageDataUrl?: string;
    width?: number;
    height?: number;
    seed?: number;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
    providers?: ImageKeys[];
    browser?: boolean;
    kontextBaseUrl?: string;
    qwenEditBaseUrl?: string;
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

  // 1. Pollinations true image-to-image edit when user saved a free sk_ key and has an HTTP source URL
  if (pk && opts.sourceImageUrl && /^https?:\/\//i.test(opts.sourceImageUrl)) {
    for (const model of ['kontext', 'flux-klein', 'flux-2-flex']) {
      try {
        const q = new URLSearchParams({ model, image: opts.sourceImageUrl, width: String(w), height: String(h), nologo: 'true', ...(opts.seed != null ? { seed: String(opts.seed) } : {}) });
        const r = await pollinationsImage(edit, { fetchImpl: f, timeoutMs: ms, url: `https://gen.pollinations.ai/image/${encodeURIComponent(edit.slice(0, 900))}?${q}`, key: pk.key });
        return { ...r, source: `Pollinations (${model})` };
      } catch {}
    }
  }

  // 2. Real zero-cost keyless image-to-image editing with automatic failover: FLUX.1-Kontext Free -> Qwen-Image-Edit Free
  let source = opts.sourceImageDataUrl ? decodeImageDataUrl(opts.sourceImageDataUrl) : null;
  if (!source && opts.sourceImageUrl && /^https?:\/\//i.test(opts.sourceImageUrl)) {
    try {
      const r = await fetchTimed(f, opts.sourceImageUrl, {}, Math.min(ms, 30_000));
      if (r.ok) {
        const buf = new Uint8Array(await r.arrayBuffer());
        if (isValidImageBytes(buf)) {
          const mime = sniffImageMime(buf, r.headers.get('content-type') ?? '');
          source = { bytes: buf, mime, ext: mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg' };
        }
      }
    } catch {}
  }
  if (source) {
    const editSpaces: { base: string; kind: 'flux_kontext' | 'qwen_image_edit' }[] = [
      { base: opts.kontextBaseUrl ?? FLUX_KONTEXT_FREE_SPACE_BASE, kind: 'flux_kontext' },
      { base: opts.qwenEditBaseUrl ?? QWEN_IMAGE_EDIT_FREE_SPACE_BASE, kind: 'qwen_image_edit' },
    ];
    for (const sp of editSpaces) {
      try {
        return await gradioImageEdit(f, sp.base, sp.kind, source, edit, opts.seed, ms);
      } catch {}
    }
  }

  // 3. Final failover when image-to-image services are unreachable or no source pixels were supplied
  return generateImage(combinedPrompt, { width: w, height: h, seed: opts.seed, fetchImpl: f, timeoutMs: ms, providers: saved, browser: opts.browser });
}
