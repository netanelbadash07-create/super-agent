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
