// Section 31: creating pictures for free. Pollinations is a free image service that needs no account or key.
// The picture is saved in the file center like any other file.
import { bytesToBase64, MAX_IMAGE_BYTES } from '../lib/b64';

export const IMAGE_HOST = 'image.pollinations.ai';
export function imageUrl(prompt: string, width = 1024, height = 1024, seed?: number): string {
  const q = new URLSearchParams({ width: String(width), height: String(height), nologo: 'true', ...(seed != null ? { seed: String(seed) } : {}) });
  return `https://${IMAGE_HOST}/prompt/${encodeURIComponent(prompt.trim().slice(0, 900))}?${q}`;
}

export async function generateImage(prompt: string, opts: { width?: number; height?: number; seed?: number; fetchImpl?: typeof fetch; timeoutMs?: number } = {}): Promise<{ dataUrl: string; bytes: number; mime: string }> {
  if (!prompt.trim()) throw new Error('צריך תיאור לתמונה');
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 90_000);
  try {
    const res = await (opts.fetchImpl ?? fetch)(imageUrl(prompt, opts.width, opts.height, opts.seed), { signal: ctrl.signal });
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
