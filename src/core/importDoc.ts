import JSZip from 'jszip';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { MAX_IMAGE_BYTES } from '../lib/b64';

const TEXT_EXT = /\.(txt|md|csv|json|html?|xml|log)$/i;
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** Word file (base64) to plain text, one line per paragraph. */
export async function docxToText(b64: string): Promise<string> {
  const zip = await JSZip.loadAsync(b64, { base64: true });
  const xml = await zip.file('word/document.xml')?.async('string');
  if (!xml) throw new Error('זה לא קובץ Word תקין');
  const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  return xml.split(/<\/w:p>/).map((p) => decode((p.match(/<w:t[^>]*>([^<]*)<\/w:t>/g) ?? []).map((t) => t.replace(/<[^>]+>/g, '')).join('').trim()))
    .filter((l, i, a) => l || (i > 0 && a[i - 1])).join('\n').trim();
}

export function formatOf(name: string): string {
  const ext = (name.match(/\.([a-z0-9]+)$/i)?.[1] ?? 'txt').toLowerCase();
  return ext === 'htm' ? 'html' : ext === 'docx' ? 'md' : ['md', 'csv', 'html', 'json'].includes(ext) ? ext : 'txt';
}

/** Section 30: bring a file from the phone into the file center. Only the chosen file is read. */
export async function pickFileForImport(): Promise<{ title: string; format: string; content: string } | null> {
  const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false, type: ['text/*', 'application/json', DOCX_MIME, 'image/*'] });
  if (r.canceled || !r.assets?.length) return null;
  const a = r.assets[0];
  if ((a.size ?? 0) > 5_000_000) throw new Error('הקובץ גדול מ־5MB');
  const title = a.name.replace(/\.[^.]+$/, '');
  const file = (a as any).file as File | undefined;
  if (a.mimeType === DOCX_MIME || /\.docx$/i.test(a.name)) {
    const b64 = file
      ? await new Promise<string>((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] ?? ''); fr.onerror = rej; fr.readAsDataURL(file); })
      : await FileSystem.readAsStringAsync(a.uri, { encoding: FileSystem.EncodingType.Base64 });
    return { title, format: 'md', content: await docxToText(b64) };
  }
  if ((a.mimeType ?? '').startsWith('image/') || /\.(jpe?g|png|webp|gif)$/i.test(a.name)) {
    if ((a.size ?? 0) > MAX_IMAGE_BYTES) throw new Error('התמונה גדולה מ־2.5MB. אפשר לשלוח אותה מהגלריה בגודל קטן יותר.');
    const mime = a.mimeType?.startsWith('image/') ? a.mimeType : /\.png$/i.test(a.name) ? 'image/png' : 'image/jpeg';
    const b64 = file
      ? await new Promise<string>((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] ?? ''); fr.onerror = rej; fr.readAsDataURL(file); })
      : await FileSystem.readAsStringAsync(a.uri, { encoding: FileSystem.EncodingType.Base64 });
    return { title, format: 'image', content: `data:${mime};base64,${b64}` };
  }
  if ((a.mimeType ?? '').startsWith('text/') || a.mimeType === 'application/json' || TEXT_EXT.test(a.name)) {
    const content = file ? await file.text() : await FileSystem.readAsStringAsync(a.uri);
    return { title, format: formatOf(a.name), content: content.replace(/^﻿/, '') };
  }
  throw new Error('אפשר לייבא קובצי Word, טקסט, Markdown, CSV, HTML, JSON או תמונות.');
}
