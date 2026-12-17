// Spoken narration for short videos. Pollinations turns a line of text into speech (mp3) with her own free sk_ key.
// The sound is saved in the file center like a picture, and the video player mixes it into the saved file.
import { bytesToBase64 } from '../lib/b64';
import { getImageKeys } from './images';

export const VOICE_MAX_BYTES = 1_500_000;

/** True when a key that can make speech is saved. */
export async function hasVoice(): Promise<boolean> {
  try { return (await getImageKeys()).some((k) => k.id === 'pollinations_key' && !!k.key); } catch { return false; }
}

/** One spoken line as an mp3 data URL. */
export async function narrate(text: string, opts: { key?: string; voice?: string; fetchImpl?: typeof fetch; timeoutMs?: number } = {}): Promise<{ dataUrl: string; bytes: number }> {
  const line = text.trim().slice(0, 400);
  if (!line) throw new Error('אין טקסט להקראה');
  let key = opts.key;
  if (!key) key = (await getImageKeys()).find((k) => k.id === 'pollinations_key' && k.key)?.key;
  if (!key) throw new Error('כדי שיהיה קול, מוסיפים מפתח חינמי של Pollinations (sk_) בהגדרות › כל המפתחות במקום אחד.');
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 60_000);
  try {
    const url = `https://gen.pollinations.ai/audio/${encodeURIComponent(line)}?voice=${encodeURIComponent(opts.voice ?? 'nova')}`;
    const res = await (opts.fetchImpl ?? fetch)(url, { headers: { Authorization: `Bearer ${key}` }, signal: ctrl.signal });
    if (res.status === 401 || res.status === 403) throw new Error('המפתח של Pollinations נדחה');
    if (res.status === 402 || res.status === 429) throw new Error('נגמרה היתרה או המכסה החינמית לזמן הזה');
    if (!res.ok) throw new Error(`שירות הקול החזיר שגיאה ${res.status}`);
    const mime = (res.headers.get('content-type') ?? '').split(';')[0].trim() || 'audio/mpeg';
    if (!mime.startsWith('audio/')) throw new Error(mime.includes('html') ? 'שירות הקול חסום כנראה בסינון' : 'שירות הקול לא החזיר קול');
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.length < 500) throw new Error('הקול שהתקבל ריק');
    if (buf.length > VOICE_MAX_BYTES) throw new Error('קטע הקול גדול מדי');
    return { dataUrl: `data:${mime};base64,${bytesToBase64(buf)}`, bytes: buf.length };
  } catch (e: any) {
    if (e?.name === 'AbortError') throw new Error('ההקראה לקחה יותר מדי זמן');
    if (/Network request failed|Failed to fetch|Load failed/i.test(String(e?.message))) throw new Error('אין חיבור לשירות הקול (אולי חסום בסינון)');
    throw e;
  } finally { clearTimeout(t); }
}
