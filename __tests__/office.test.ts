import { makeDocx, makeXlsx, makePptx, slidesFromMarkdown, rowsFromText, checkOfficeFile, parseMarkdown } from '../src/lib/office';
import * as fs from 'fs';

const MD = '# הצעת מחיר\n\nשלום **דנה**, להלן ההצעה.\n\n## פריטים\n\n| פריט | מחיר |\n|---|---|\n| עיצוב לוגו | 1200 |\n| אתר | 4500 |\n\n- תוקף: 30 יום\n- מחירים לפני מע״מ\n\n1. אישור\n2. מקדמה';

describe('office files', () => {
  test('markdown is parsed into headings, paragraphs, lists and tables', () => {
    const b = parseMarkdown(MD);
    expect(b.map((x) => x.t)).toEqual(['h', 'p', 'h', 'table', 'li', 'li', 'li', 'li']);
    expect((b[3] as any).rows).toEqual([['פריט', 'מחיר'], ['עיצוב לוגו', '1200'], ['אתר', '4500']]);
  });

  test('docx, xlsx and pptx are complete Office packages', async () => {
    const out = process.env.OFFICE_OUT;
    const docx = await makeDocx('הצעת מחיר ללקוחה', MD);
    expect(await checkOfficeFile(docx, 'docx')).toMatchObject({ ok: true });
    const xlsx = await makeXlsx('תנועות', [['תאריך', 'סוג', 'סכום'], ['2026-12-12', 'הכנסה', 1200], ['2026-12-12', 'הוצאה', '350.5']]);
    expect(await checkOfficeFile(xlsx, 'xlsx')).toMatchObject({ ok: true });
    const slides = slidesFromMarkdown('# פתיחה\n- מטרה\n- קהל\n---\n# מספרים\n| א | ב |\n|---|---|\n| 1 | 2 |');
    expect(slides).toEqual([{ title: 'פתיחה', bullets: ['מטרה', 'קהל'] }, { title: 'מספרים', bullets: ['א · ב', '1 · 2'] }]);
    const pptx = await makePptx('מצגת בדיקה', slides);
    expect(await checkOfficeFile(pptx, 'pptx')).toMatchObject({ ok: true });
    if (out) {
      fs.writeFileSync(`${out}/t.docx`, Buffer.from(docx, 'base64'));
      fs.writeFileSync(`${out}/t.xlsx`, Buffer.from(xlsx, 'base64'));
      fs.writeFileSync(`${out}/t.pptx`, Buffer.from(pptx, 'base64'));
    }
    expect(await checkOfficeFile('bm90IGEgemlw', 'docx')).toMatchObject({ ok: false });
  });

  test('CSV with quotes and Markdown tables both become rows', () => {
    expect(rowsFromText('﻿שם,הערה\n"כהן, דנה","אמרה ""שלום"""')).toEqual([['שם', 'הערה'], ['כהן, דנה', 'אמרה "שלום"']]);
    expect(rowsFromText('| a | b |\n|--|--|\n| 1 | 2 |')).toEqual([['a', 'b'], ['1', '2']]);
  });
});

test('a Word file made by the app can be imported back as text', async () => {
  const { docxToText, formatOf } = require('../src/core/importDoc');
  const { makeDocx } = require('../src/lib/office');
  const b64 = await makeDocx('הצעת מחיר', '# הצעת מחיר\n\nלוגו & מיתוג: 1200 ש״ח');
  const text = await docxToText(b64);
  expect(text).toContain('הצעת מחיר');
  expect(text).toContain('לוגו & מיתוג: 1200 ש״ח');
  expect(formatOf('a.CSV')).toBe('csv');
  expect(formatOf('a.docx')).toBe('md');
  expect(formatOf('a.htm')).toBe('html');
});

test('an Excel file comes in as an editable table and goes out again as Excel', async () => {
  const { xlsxToRows, rowsToCsv } = require('../src/core/importDoc');
  const rows = [['לקוח', 'סכום', 'הערה'], ['דנה', 1200, 'שולם, "מלא"'], ['יוסי', 350.5, '']];
  const b64 = await makeXlsx('גיליון', rows);
  const back = await xlsxToRows(b64);
  expect(back).toEqual([['לקוח', 'סכום', 'הערה'], ['דנה', '1200', 'שולם, "מלא"'], ['יוסי', '350.5', '']]);
  const csv = rowsToCsv(back);
  expect(csv.split('\n')[1]).toBe('דנה,1200,"שולם, ""מלא"""');
  expect(rowsFromText(csv)[1]).toEqual(['דנה', '1200', 'שולם, "מלא"']);
  const again = await makeXlsx('גיליון', rowsFromText(csv));
  expect((await checkOfficeFile(again, 'xlsx')).ok).toBe(true);
});
