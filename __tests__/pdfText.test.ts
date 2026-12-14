import * as fs from 'fs';
import { pdfToText, fixRtlLine } from '../src/lib/pdfText';

const read = (n: string) => pdfToText(new Uint8Array(fs.readFileSync(`${__dirname}/fixtures/${n}`)));

test.each(['he.pdf', 'chrome.pdf'])('PDF text comes out in reading order, Hebrew and English (%s)', (name) => {
  const text = read(name);
  const lines = text.split('\n');
  expect(lines[0]).toBe('דוח חודשי');
  expect(text).toContain('שלום מיטל, ההכנסות בחודש דצמבר היו 12,500');
  expect(text).toContain('English line with Gemini 2.5 inside.');
  expect(text).toContain('תודה רבה, הלקוחות מרוצים.');
});

test('a PDF stored in drawing order is turned back, numbers and English stay as they are', () => {
  expect(fixRtlLine('םולש 2026 Claude')).toBe('Claude 2026 שלום');
});

test('not a PDF, or a locked PDF, gives a clear message', () => {
  expect(() => pdfToText(new TextEncoder().encode('hello'))).toThrow('לא נראה כמו PDF');
  expect(() => pdfToText(new TextEncoder().encode('%PDF-1.4\n1 0 obj << /Encrypt 2 0 R >> endobj'))).toThrow('מוגן בסיסמה');
});

test('a PDF picked from the phone becomes text in the file center', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { pdfImportText } = require('../src/core/importDoc');
  const b64 = fs.readFileSync(`${__dirname}/fixtures/he.pdf`).toString('base64');
  expect(pdfImportText(b64)).toContain('תודה רבה, הלקוחות מרוצים.');
});
