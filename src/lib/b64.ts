// Base64 for binary data, without Node's Buffer (React Native has none).
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function bytesToBase64(b: Uint8Array): string {
  let out = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    out += A[(n >> 18) & 63] + A[(n >> 12) & 63] + (i + 1 < b.length ? A[(n >> 6) & 63] : '=') + (i + 2 < b.length ? A[n & 63] : '=');
  }
  return out;
}
/** Images are kept in the file center as data: URLs. */
export const MAX_IMAGE_BYTES = 2_500_000;
export const isImageDoc = (format: string) => format === 'image';
export function imageMime(dataUrl: string): string { return dataUrl.match(/^data:([^;]+);base64,/)?.[1] ?? ''; }
/** Live AI videos are kept as binary data:video/* URLs (never rendered as text). */
export const MAX_VIDEO_BYTES = 15_000_000;
export const isVideoDataUrl = (content: string) => /^data:video\/(?:mp4|webm|quicktime|ogg);base64,/i.test(String(content ?? ''));
export function videoMime(dataUrl: string): string { return String(dataUrl ?? '').match(/^data:(video\/[^;]+);base64,/i)?.[1] ?? ''; }

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
/** Base64 to bytes without atob, which some phones lack. */
export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0, buf = 0, bits = 0;
  for (let i = 0; i < clean.length; i++) {
    buf = (buf << 6) | B64.indexOf(clean[i]); bits += 6;
    if (bits >= 8) { bits -= 8; out[o++] = (buf >> bits) & 0xff; }
  }
  return out.subarray(0, o);
}
