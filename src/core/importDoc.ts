import JSZip from 'jszip';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { MAX_IMAGE_BYTES, base64ToBytes } from '../lib/b64';
import { pdfToText } from '../lib/pdfText';

const TEXT_EXT = /\.(txt|md|csv|json|html?|xml|log)$/i;
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Word file (base64) to plain text, one line per paragraph. */
export async function docxToText(b64: string): Promise<string> {
  const zip = await JSZip.loadAsync(b64, { base64: true });
  const xml = await zip.file('word/document.xml')?.async('string');
  if (!xml) throw new Error('זה לא קובץ Word תקין');
  const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  return xml.split(/<\/w:p>/).map((p) => decode((p.match(/<w:t[^>]*>([^<]*)<\/w:t>/g) ?? []).map((t) => t.replace(/<[^>]+>/g, '')).join('').trim()))
    .filter((l, i, a) => l || (i > 0 && a[i - 1])).join('\n').trim();
}

/** First sheet of an Excel file (base64) as rows, so it can be edited in the app and exported again. */
export async function xlsxToRows(b64: string): Promise<string[][]> {
  const zip = await JSZip.loadAsync(b64, { base64: true });
  const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const sharedXml = (await zip.file('xl/sharedStrings.xml')?.async('string')) ?? '';
  const shared = (sharedXml.match(/<si>[\s\S]*?<\/si>/g) ?? []).map((si) => decode((si.match(/<t[^>]*>([^<]*)<\/t>/g) ?? []).map((t) => t.replace(/<[^>]+>/g, '')).join('')));
  const wb = (await zip.file('xl/workbook.xml')?.async('string')) ?? '';
  const rels = (await zip.file('xl/_rels/workbook.xml.rels')?.async('string')) ?? '';
  const firstRid = wb.match(/<sheet[^>]*r:id="([^"]+)"/)?.[1];
  const target = firstRid ? rels.match(new RegExp(`Id="${firstRid}"[^>]*Target="([^"]+)"`))?.[1] ?? rels.match(new RegExp(`Target="([^"]+)"[^>]*Id="${firstRid}"`))?.[1] : undefined;
  const path = target ? (target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`) : 'xl/worksheets/sheet1.xml';
  const xml = await (zip.file(path) ?? zip.file('xl/worksheets/sheet1.xml'))?.async('string');
  if (!xml) throw new Error('זה לא קובץ Excel תקין');
  const colIndex = (ref: string) => { let n = 0; for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
  const rows: string[][] = [];
  for (const row of xml.match(/<row[^>]*>[\s\S]*?<\/row>/g) ?? []) {
    const r: string[] = [];
    for (const c of row.match(/<c [^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) ?? []) {
      const ref = c.match(/ r="([A-Z]+\d+)"/)?.[1];
      const type = c.match(/ t="([^"]+)"/)?.[1];
      const v = c.match(/<v>([^<]*)<\/v>/)?.[1];
      const inline = c.match(/<is>[\s\S]*?<t[^>]*>([^<]*)<\/t>/)?.[1];
      const val = type === 's' && v != null ? shared[Number(v)] ?? '' : type === 'inlineStr' ? decode(inline ?? '') : type === 'b' ? (v === '1' ? 'TRUE' : 'FALSE') : decode(v ?? '');
      const i = ref ? colIndex(ref) : r.length;
      while (r.length < i) r.push('');
      r[i] = val;
    }
    rows.push(r);
  }
  while (rows.length && rows[rows.length - 1].every((x) => !x)) rows.pop();
  return rows;
}

const csvCell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
export const rowsToCsv = (rows: string[][]) => rows.map((r) => r.map(csvCell).join(',')).join('\n');

export function formatOf(name: string): string {
  const ext = (name.match(/\.([a-z0-9]+)$/i)?.[1] ?? 'txt').toLowerCase();
  return ext === 'htm' ? 'html' : ext === 'docx' ? 'md' : ['md', 'csv', 'html', 'json'].includes(ext) ? ext : 'txt';
}

/** The text of a PDF for the file center, or a clear reason why there is none. */
export function pdfImportText(b64: string): string {
  const text = pdfToText(base64ToBytes(b64));
  if (!text.trim()) throw new Error('ב־PDF הזה אין טקסט, כנראה שהוא סרוק כתמונה. אפשר לצרף אותו בצ׳אט, והסוכן יקרא אותו משם.');
  return text;
}

/** Section 30: bring a file from the phone into the file center. Only the chosen file is read. */
export async function pickFileForImport(): Promise<{ title: string; format: string; content: string } | null> {
  const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false, type: ['text/*', 'application/json', DOCX_MIME, XLSX_MIME, 'image/*', 'application/pdf'] });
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
  if (a.mimeType === XLSX_MIME || /\.xlsx$/i.test(a.name)) {
    const b64 = file
      ? await new Promise<string>((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] ?? ''); fr.onerror = rej; fr.readAsDataURL(file); })
      : await FileSystem.readAsStringAsync(a.uri, { encoding: FileSystem.EncodingType.Base64 });
    return { title, format: 'csv', content: rowsToCsv(await xlsxToRows(b64)) };
  }
  if (a.mimeType === 'application/pdf' || /\.pdf$/i.test(a.name)) {
    const b64 = file
      ? await new Promise<string>((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] ?? ''); fr.onerror = rej; fr.readAsDataURL(file); })
      : await FileSystem.readAsStringAsync(a.uri, { encoding: FileSystem.EncodingType.Base64 });
    return { title, format: 'md', content: pdfImportText(b64) };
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
  throw new Error('אפשר לייבא קובצי PDF, Word, Excel, טקסט, Markdown, CSV, HTML, JSON או תמונות.');
}
