import type { Device } from '../agent/device';
import type { DocumentRow } from '../db/types';
import { markdownToHtml, wrapHtmlDocument, csvFromRows } from '../lib/markdown';
import { makeDocx, makeXlsx, makePptx, slidesFromMarkdown, rowsFromText, checkOfficeFile, type SlideImage } from '../lib/office';
import type { Db } from '../db/types';
import { createDocument } from '../db/repo';
import { transactionsMarkdown } from './quote';

export type ExportKind = 'pdf' | 'docx' | 'xlsx' | 'pptx' | 'csv' | 'html';
export const EXPORT_MIME: Record<ExportKind, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  csv: 'text/csv', html: 'text/html',
};

export const safeFileName = (d: { title: string; id: number }) => d.title.replace(/[^\p{L}\p{N}_ -]/gu, '').trim().slice(0, 40) || `doc-${d.id}`;

const DOC_IMG = /!\[([^\]]*)\]\(doc:(\d+)\)/g;

/** Pictures from the file center that the document points to with ![תיאור](doc:12). */
async function collectImages(md: string, getImage?: (id: number) => Promise<string | null>): Promise<Record<number, string>> {
  const out: Record<number, string> = {};
  if (!getImage) return out;
  for (const m of md.matchAll(DOC_IMG)) { const id = Number(m[2]); if (!(id in out)) { const u = await getImage(id); if (u) out[id] = u; } }
  return out;
}

function slideImages(imgs: Record<number, string>): Record<number, SlideImage> {
  const out: Record<number, SlideImage> = {};
  for (const [id, url] of Object.entries(imgs)) {
    const m = url.match(/^data:image\/(png|jpeg|jpg|gif);base64,(.+)$/);
    if (m) out[Number(id)] = { ext: (m[1] === 'jpg' ? 'jpeg' : m[1]) as SlideImage['ext'], b64: m[2] };
  }
  return out;
}

/** Write the document as a real file on the phone and check it. */
export async function exportDocument(device: Device, d: DocumentRow, as: ExportKind, getImage?: (id: number) => Promise<string | null>): Promise<{ uri: string; name: string; verified: boolean; detail: string }> {
  const name = `${safeFileName(d)}.${as}`;
  const raw = d.format === 'html' ? d.content.replace(/<[^>]+>/g, '') : d.content;
  const imgs = await collectImages(raw, getImage);
  // Word, Excel and CSV get the picture's description; PDF and HTML show the picture itself.
  const md = raw.replace(DOC_IMG, (_m, alt, id) => (as === 'pptx' ? _m : imgs[Number(id)] && (as === 'pdf' || as === 'html') ? `![${alt}](${imgs[Number(id)]})` : `[תמונה: ${alt || id}]`));
  const rows = () => (d.format === 'csv' ? rowsFromText(d.content) : rowsFromText(md).length > 1 && /[|,]/.test(md) ? rowsFromText(md) : md.split('\n').filter(Boolean).map((l) => [l]));
  let uri: string; let check = { ok: true, detail: '' };
  if (as === 'pdf' || as === 'html') {
    const body = d.format === 'html' ? d.content : d.format === 'csv' ? `<pre>${d.content.replace(/</g, '&lt;')}</pre>` : markdownToHtml(md.replace(/^---$/gm, '\n<<<SLIDE>>>\n')).replace(/<p>&lt;&lt;&lt;SLIDE&gt;&gt;&gt;<\/p>/g, '<div class="slide"></div>');
    const html = wrapHtmlDocument(d.title, body);
    uri = as === 'pdf' ? await device.htmlToPdf(html, safeFileName(d)) : await device.writeFile(name, html);
  } else if (as === 'csv') {
    uri = await device.writeFile(name, d.format === 'csv' ? (d.content.startsWith('﻿') ? d.content : '﻿' + d.content) : csvFromRows(rows()));
  } else {
    const b64 = as === 'docx' ? await makeDocx(d.title, md) : as === 'xlsx' ? await makeXlsx(d.title, rows()) : await makePptx(d.title, slidesFromMarkdown(md), slideImages(imgs));
    check = await checkOfficeFile(b64, as);
    uri = await device.writeFile(name, b64, 'base64');
  }
  const exists = await device.fileExists(uri);
  return { uri, name, verified: exists && check.ok, detail: exists ? (check.detail || 'הקובץ קיים בטלפון') : 'לא הצלחתי לאמת שהקובץ נוצר' };
}

/** All income and expenses between two dates as a saved document and a real Excel file. */
export async function exportTransactions(db: Db, device: Device, from: string, to: string) {
  const rows = await db.all<any>('SELECT t.kind, t.amount, t.category, t.note, t.date, c.name AS client FROM transactions t LEFT JOIN clients c ON c.id = t.client_id WHERE substr(t.date, 1, 10) BETWEEN ? AND ? ORDER BY t.date', [from, to]);
  if (!rows.length) throw new Error(`אין הכנסות או הוצאות בין ${from} ל־${to}`);
  const t = transactionsMarkdown(rows, from, to);
  const doc = await createDocument(db, t.title, 'md', t.markdown);
  const file = await exportDocument(device, doc, 'xlsx');
  return { ...file, doc, count: rows.length, income: t.income, expense: t.expense };
}
