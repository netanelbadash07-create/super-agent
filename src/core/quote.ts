// Price quotes with correct math (agorot, no floating errors). VAT default 18% (Israel, from 2025).
export interface QuoteItem { name: string; qty: number; price: number }
export interface QuoteInput { client: string; items: QuoteItem[]; vatPercent?: number; discountPercent?: number; validDays?: number; notes?: string; business?: string; date?: Date }

const ag = (n: number) => Math.round(n * 100);
const fmt = (agorot: number) => `${(agorot / 100).toLocaleString('he-IL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₪`;

export function computeQuote(q: QuoteInput) {
  if (!q.items.length) throw new Error('אין פריטים בהצעה');
  const lines = q.items.map((i) => {
    if (!(i.qty > 0) || !(i.price >= 0)) throw new Error(`כמות או מחיר לא תקינים: ${i.name}`);
    return { ...i, total: Math.round(ag(i.price) * i.qty) };
  });
  const subtotal = lines.reduce((a, l) => a + l.total, 0);
  const discount = Math.round(subtotal * (q.discountPercent ?? 0) / 100);
  const afterDiscount = subtotal - discount;
  const vat = Math.round(afterDiscount * (q.vatPercent ?? 18) / 100);
  return { lines, subtotal, discount, afterDiscount, vat, total: afterDiscount + vat };
}

export function quoteMarkdown(q: QuoteInput): { title: string; markdown: string; total: number } {
  const c = computeQuote(q);
  const d = q.date ?? new Date();
  const until = new Date(d.getTime() + (q.validDays ?? 30) * 86400000);
  const md = [
    `# הצעת מחיר ל${q.client}`,
    '',
    `${q.business ? `**${q.business}** · ` : ''}תאריך: ${d.toLocaleDateString('he-IL')} · בתוקף עד ${until.toLocaleDateString('he-IL')}`,
    '',
    '| פריט | כמות | מחיר ליחידה | סה״כ |',
    '|---|---|---|---|',
    ...c.lines.map((l) => `| ${l.name} | ${l.qty} | ${fmt(ag(l.price))} | ${fmt(l.total)} |`),
    '',
    `- סכום ביניים: ${fmt(c.subtotal)}`,
    ...(c.discount ? [`- הנחה (${q.discountPercent}%): ${fmt(c.discount)}-`] : []),
    `- מע״מ (${q.vatPercent ?? 18}%): ${fmt(c.vat)}`,
    `- **סה״כ לתשלום: ${fmt(c.total)}**`,
    ...(q.notes ? ['', q.notes] : []),
  ].join('\n');
  return { title: `הצעת מחיר - ${q.client}`, markdown: md, total: c.total / 100 };
}
