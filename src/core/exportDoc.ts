import type { Device } from '../agent/device';
import type { DocumentRow } from '../db/types';
import { markdownToHtml, wrapHtmlDocument, csvFromRows } from '../lib/markdown';
import { chartDataUrl, chartLines, chartProblem, parseChart } from '../lib/chart';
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

/** A picture or chart from the file center that a document points to with ![תיאור](doc:12). */
interface Embed { url: string; lines?: string[] }
export type GetDoc = (id: number) => Promise<{ format: string; content: string } | null | undefined>;

async function collectEmbeds(md: string, getDoc?: GetDoc): Promise<Record<number, Embed>> {
  const out: Record<number, Embed> = {};
  if (!getDoc) return out;
  for (const m of md.matchAll(DOC_IMG)) {
    const id = Number(m[2]);
    if (id in out) continue;
    const d = await getDoc(id);
    if (d?.format === 'image') out[id] = { url: d.content };
    else if (d?.format === 'chart') { const c = parseChart(d.content); if (c && !chartProblem(c)) out[id] = { url: chartDataUrl(c), lines: chartLines(c) }; }
  }
  return out;
}

function slideImages(embeds: Record<number, Embed>): Record<number, SlideImage> {
  const out: Record<number, SlideImage> = {};
  for (const [id, e] of Object.entries(embeds)) {
    const m = e.url.match(/^data:image\/(png|jpeg|jpg|gif);base64,(.+)$/);
    if (m) out[Number(id)] = { ext: (m[1] === 'jpg' ? 'jpeg' : m[1]) as SlideImage['ext'], b64: m[2] };
  }
  return out;
}

/** A chart document as Markdown: the picture for PDF and HTML, its numbers for everything else. */
function chartMarkdown(d: DocumentRow, as: ExportKind): string {
  const c = parseChart(d.content);
  if (!c) throw new Error('נתוני התרשים פגומים');
  const lines = chartLines(c).map((l) => `- ${l}`).join('\n');
  return as === 'pdf' || as === 'html' ? `![${c.title}](${chartDataUrl(c)})\n\n${lines}` : `# ${c.title}\n${lines}`;
}

/** Write the document as a real file on the phone and check it. */
export async function exportDocument(device: Device, d: DocumentRow, as: ExportKind, getDoc?: GetDoc): Promise<{ uri: string; name: string; verified: boolean; detail: string }> {
  const name = `${safeFileName(d)}.${as}`;
  if (d.format === 'image') throw new Error('זו תמונה, והיא כבר קובץ. אפשר לשתף אותה ממרכז הקבצים.');
  const raw = d.format === 'chart' ? chartMarkdown(d, as) : d.format === 'html' ? d.content.replace(/<[^>]+>/g, '') : d.content;
  const embeds = await collectEmbeds(raw, getDoc);
  // PDF and HTML show the picture or chart itself. Slides show pictures, and a chart's numbers as bullets.
  // Word, Excel and CSV get a picture's description and a chart's numbers.
  const md = raw.replace(DOC_IMG, (m, alt, id) => {
    const e = embeds[Number(id)];
    if (as === 'pdf' || as === 'html') return e ? `![${alt}](${e.url})` : `[תמונה: ${alt || id}]`;
    if (e?.lines) return e.lines.map((l) => `- ${l}`).join('\n');
    return as === 'pptx' ? m : `[תמונה: ${alt || id}]`;
  });
  const chartRows = () => { const c = parseChart(d.content)!; return [['', c.unit ?? ''], ...c.labels.map((l, i) => [l, String(c.values[i])])]; };
  const rows = () => (d.format === 'chart' ? chartRows() : d.format === 'csv' ? rowsFromText(d.content) : rowsFromText(md).length > 1 && /[|,]/.test(md) ? rowsFromText(md) : md.split('\n').filter(Boolean).map((l) => [l]));
  let uri: string; let check = { ok: true, detail: '' };
  if (as === 'pdf' || as === 'html') {
    const body = d.format === 'html' ? d.content : d.format === 'csv' ? `<pre>${d.content.replace(/</g, '&lt;')}</pre>` : markdownToHtml(md.replace(/^---$/gm, '\n<<<SLIDE>>>\n')).replace(/<p>&lt;&lt;&lt;SLIDE&gt;&gt;&gt;<\/p>/g, '<div class="slide"></div>');
    const html = wrapHtmlDocument(d.title, body);
    uri = as === 'pdf' ? await device.htmlToPdf(html, safeFileName(d)) : await device.writeFile(name, html);
  } else if (as === 'csv') {
    uri = await device.writeFile(name, d.format === 'csv' ? (d.content.startsWith('﻿') ? d.content : '﻿' + d.content) : csvFromRows(rows()));
  } else {
    const b64 = as === 'docx' ? await makeDocx(d.title, md) : as === 'xlsx' ? await makeXlsx(d.title, rows()) : await makePptx(d.title, slidesFromMarkdown(md), slideImages(embeds));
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
