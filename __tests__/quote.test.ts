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
