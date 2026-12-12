import { computeQuote, quoteMarkdown } from '../src/core/quote';
test('quote math is exact, with discount and 18% VAT', () => {
  const c = computeQuote({ client: 'דנה', items: [{ name: 'לוגו', qty: 1, price: 1200 }, { name: 'שעת עבודה', qty: 3, price: 0.1 }], discountPercent: 10 });
  expect(c.subtotal).toBe(120030);
  expect(c.discount).toBe(12003);
  expect(c.vat).toBe(Math.round(108027 * 0.18));
  expect(c.total).toBe(108027 + 19445);
  const m = quoteMarkdown({ client: 'דנה', items: [{ name: 'אתר', qty: 2, price: 1000 }], date: new Date('2026-12-13T10:00:00Z') });
  expect(m.total).toBe(2360);
  expect(m.markdown).toContain('| אתר | 2 |');
  expect(m.markdown).toContain('סה״כ לתשלום');
  expect(() => computeQuote({ client: 'x', items: [] })).toThrow('אין פריטים');
  expect(() => computeQuote({ client: 'x', items: [{ name: 'a', qty: 0, price: 1 }] })).toThrow('לא תקינים');
});

import { nextQuoteNumber, transactionsMarkdown } from '../src/core/quote';
test('quote numbers count up and restart each year', () => {
  const now = new Date('2026-12-13T10:00:00Z');
  expect(nextQuoteNumber('', now)).toBe('2026-001');
  expect(nextQuoteNumber('2026-009', now)).toBe('2026-010');
  expect(nextQuoteNumber('2025-120', now)).toBe('2026-001');
  expect(quoteMarkdown({ number: '2026-004', client: 'דנה', items: [{ name: 'א', qty: 1, price: 1 }] }).markdown).toContain('הצעת מחיר מס׳ 2026-004');
});
test('transactions table has exact totals', () => {
  const t = transactionsMarkdown([
    { kind: 'income', amount: 1000.1, category: 'עיצוב', note: 'לוגו | אתר', date: '2026-12-01', client: 'דנה' },
    { kind: 'expense', amount: 0.2, category: 'תוכנה', note: '', date: '2026-12-02' },
  ], '2026-12-01', '2026-12-31');
  expect(t.income).toBe(1000.1);
  expect(t.expense).toBe(0.2);
  expect(t.markdown).toContain('| 2026-12-01 | הכנסה | 1000.10 | עיצוב | דנה | לוגו / אתר |');
  expect(t.markdown).toContain('רווח');
});

import { rowsFromText, makeXlsx, checkOfficeFile } from '../src/lib/office';
test('transactions export becomes a valid Excel file with every row', async () => {
  const t = transactionsMarkdown([{ kind: 'income', amount: 50, category: 'א', note: '', date: '2026-12-01' }, { kind: 'expense', amount: 20, category: 'ב', note: 'x', date: '2026-12-03' }], '2026-12-01', '2026-12-31');
  const rows = rowsFromText(t.markdown);
  expect(rows[0]).toEqual(['תאריך', 'סוג', 'סכום', 'קטגוריה', 'לקוח', 'הערה']);
  expect(rows.length).toBe(3);
  const b64 = await makeXlsx('תנועות', rows);
  expect((await checkOfficeFile(b64, 'xlsx')).ok).toBe(true);
});

import { testDb, fakeDevice } from './helpers';
import * as repo from '../src/db/repo';
import { exportTransactions } from '../src/core/exportDoc';
import { TOOLS } from '../src/agent/tools';
test('finance export from the database and numbered quotes through the agent tools', async () => {
  const db = await testDb();
  const dev = fakeDevice();
  await expect(exportTransactions(db, dev, '2026-12-01', '2026-12-31')).rejects.toThrow('אין הכנסות');
  const c = await repo.addClient(db, { name: 'דנה' });
  await repo.addTxn(db, { kind: 'income', amount: 1200, category: 'עיצוב', client_id: c.id, date: '2026-12-05' } as any);
  await repo.addTxn(db, { kind: 'expense', amount: 99.9, category: 'תוכנה', date: '2026-12-06' } as any);
  await repo.addTxn(db, { kind: 'income', amount: 5, category: 'ישן', date: '2026-11-30' } as any);
  const r = await exportTransactions(db, dev, '2026-12-01', '2026-12-31');
  expect(r.count).toBe(2);
  expect(r.verified).toBe(true);
  expect(r.name.endsWith('.xlsx')).toBe(true);
  expect(r.doc.content).toContain('| 2026-12-05 | הכנסה | 1200.00 | עיצוב | דנה |');
  const tool = TOOLS.find((t) => t.name === 'create_quote')!;
  const ctx: any = { db, device: dev };
  const q1: any = await tool.execute({ client: 'דנה', items: [{ name: 'לוגו', qty: 1, price: 100 }] }, ctx);
  const q2: any = await tool.execute({ client: 'רון', items: [{ name: 'אתר', qty: 1, price: 100 }] }, ctx);
  const y = new Date().getFullYear();
  expect(q1.data.number).toBe(`${y}-001`);
  expect(q2.data.number).toBe(`${y}-002`);
});
