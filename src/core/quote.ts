// Price quotes with correct math (agorot, no floating errors). VAT default 18% (Israel, from 2025).
export interface QuoteItem { name: string; qty: number; price: number }
export interface QuoteInput { client: string; items: QuoteItem[]; vatPercent?: number; discountPercent?: number; validDays?: number; notes?: string; business?: string; date?: Date; number?: string }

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
    `# הצעת מחיר${q.number ? ` מס׳ ${q.number}` : ''} ל${q.client}`,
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
  return { title: `הצעת מחיר${q.number ? ` ${q.number}` : ''} - ${q.client}`, markdown: md, total: c.total / 100 };
}

/** Next quote number for the year, e.g. 2026-001. Counter restarts each year. */
export function nextQuoteNumber(last: string, now = new Date()): string {
  const y = String(now.getFullYear());
  const m = /^(\d{4})-(\d+)$/.exec(last.trim());
  const n = m && m[1] === y ? Number(m[2]) + 1 : 1;
  return `${y}-${String(n).padStart(3, '0')}`;
}

export interface TxnRow { kind: string; amount: number; category: string; note: string; date: string; client?: string | null }
/** Income and expenses as a Markdown table with totals, ready for a real Excel export. */
export function transactionsMarkdown(rows: TxnRow[], from: string, to: string): { title: string; markdown: string; income: number; expense: number } {
  let inc = 0, exp = 0;
  const body = rows.map((r) => {
    const a = ag(r.amount);
    if (r.kind === 'income') inc += a; else exp += a;
    const clean = (t: string) => String(t ?? '').replace(/\|/g, '/').replace(/\n/g, ' ');
    return `| ${r.date.slice(0, 10)} | ${r.kind === 'income' ? 'הכנסה' : 'הוצאה'} | ${(a / 100).toFixed(2)} | ${clean(r.category)} | ${clean(r.client ?? '')} | ${clean(r.note)} |`;
  });
  const md = [
    `# הכנסות והוצאות ${from} עד ${to}`, '',
    '| תאריך | סוג | סכום | קטגוריה | לקוח | הערה |', '|---|---|---|---|---|---|',
    ...body, '',
    `- סה״כ הכנסות: ${fmt(inc)}`, `- סה״כ הוצאות: ${fmt(exp)}`, `- **רווח: ${fmt(inc - exp)}**`,
  ].join('\n');
  return { title: `הכנסות והוצאות ${from} - ${to}`, markdown: md, income: inc / 100, expense: exp / 100 };
}
