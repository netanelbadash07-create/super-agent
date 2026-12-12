import type { Device } from '../agent/device';
import type { DocumentRow } from '../db/types';
import { markdownToHtml, wrapHtmlDocument, csvFromRows } from '../lib/markdown';
import { makeDocx, makeXlsx, makePptx, slidesFromMarkdown, rowsFromText, checkOfficeFile } from '../lib/office';

export type ExportKind = 'pdf' | 'docx' | 'xlsx' | 'pptx' | 'csv' | 'html';
export const EXPORT_MIME: Record<ExportKind, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  csv: 'text/csv', html: 'text/html',
};

export const safeFileName = (d: { title: string; id: number }) => d.title.replace(/[^\p{L}\p{N}_ -]/gu, '').trim().slice(0, 40) || `doc-${d.id}`;

/** Write the document as a real file on the phone and check it. */
export async function exportDocument(device: Device, d: DocumentRow, as: ExportKind): Promise<{ uri: string; name: string; verified: boolean; detail: string }> {
  const name = `${safeFileName(d)}.${as}`;
  const md = d.format === 'html' ? d.content.replace(/<[^>]+>/g, '') : d.content;
  const rows = () => (d.format === 'csv' ? rowsFromText(d.content) : rowsFromText(md).length > 1 && /[|,]/.test(md) ? rowsFromText(md) : md.split('\n').filter(Boolean).map((l) => [l]));
  let uri: string; let check = { ok: true, detail: '' };
  if (as === 'pdf' || as === 'html') {
    const body = d.format === 'html' ? d.content : d.format === 'csv' ? `<pre>${d.content.replace(/</g, '&lt;')}</pre>` : markdownToHtml(d.content.replace(/^---$/gm, '\n<<<SLIDE>>>\n')).replace(/<p>&lt;&lt;&lt;SLIDE&gt;&gt;&gt;<\/p>/g, '<div class="slide"></div>');
    const html = wrapHtmlDocument(d.title, body);
    uri = as === 'pdf' ? await device.htmlToPdf(html, safeFileName(d)) : await device.writeFile(name, html);
  } else if (as === 'csv') {
    uri = await device.writeFile(name, d.format === 'csv' ? (d.content.startsWith('﻿') ? d.content : '﻿' + d.content) : csvFromRows(rows()));
  } else {
    const b64 = as === 'docx' ? await makeDocx(d.title, md) : as === 'xlsx' ? await makeXlsx(d.title, rows()) : await makePptx(d.title, slidesFromMarkdown(md));
    check = await checkOfficeFile(b64, as);
    uri = await device.writeFile(name, b64, 'base64');
  }
  const exists = await device.fileExists(uri);
  return { uri, name, verified: exists && check.ok, detail: exists ? (check.detail || 'הקובץ קיים בטלפון') : 'לא הצלחתי לאמת שהקובץ נוצר' };
}
