export interface SupplierPageEvidence {
  listedPrice: string; currency: string; unitPrice: string; quantity: string; unit: string;
  shipping: string; tax: string; fees: string; finalTotal: string; moq: string; leadTime: string;
  availability: string; evidence: string;
}
const UNKNOWN = 'לא ידוע';
function currencyOf(value: string): string {
  if (/₪|ש["״']?ח|ILS/i.test(value)) return 'ILS';
  if (/\$|USD/i.test(value)) return 'USD';
  if (/€|EUR/i.test(value)) return 'EUR';
  if (/£|GBP/i.test(value)) return 'GBP';
  return UNKNOWN;
}
function capture(text: string, patterns: RegExp[]): string {
  for (const pattern of patterns) { const match = text.match(pattern); if (match?.[1]) return match[1].trim(); }
  return UNKNOWN;
}
/** Extract only explicit visible evidence. Never estimate tax, shipping or landed cost. */
export function parseSupplierPageText(text: string, requestedQuantity?: number | null, requestedUnit?: string): SupplierPageEvidence {
  const clean = text.replace(/\s+/g, ' ').slice(0, 120_000);
  const priceMatch = clean.match(/(?:₪|ש["״']?ח|ILS|USD|\$|EUR|€|GBP|£)\s?\d[\d,.]*(?:\s?(?:₪|ש["״']?ח|ILS|USD|\$|EUR|€|GBP|£))?/i)
    ?? clean.match(/\d[\d,.]*\s?(?:₪|ש["״']?ח|ILS|USD|\$|EUR|€|GBP|£)/i);
  const listedPrice = priceMatch?.[0] ?? UNKNOWN;
  const currency = listedPrice === UNKNOWN ? UNKNOWN : currencyOf(listedPrice);
  const unitIndex = clean.search(/(?:מחיר\s*(?:ליחידה|ליח׳|ליח\.?)|מחיר\s*לכל\s*יחידה|price\s*per\s*(?:unit|piece|item))/i);
  const unitContext = unitIndex >= 0 ? clean.slice(unitIndex, unitIndex + 120) : '';
  const unitPrice = unitContext.match(/(?:₪|ש["״']?ח|ILS|USD|\$|EUR|€|GBP|£)\s?\d[\d,.]*/i)?.[0]
    ?? unitContext.match(/\d[\d,.]*\s?(?:₪|ש["״']?ח|ILS|USD|\$|EUR|€|GBP|£)/i)?.[0] ?? UNKNOWN;
  const quantity = capture(clean, [/(?:כמות\s*באריזה|יחידות\s*באריזה|מכיל|מארז\s*של|pack\s*of|pieces\s*per\s*pack)\s*[:：]?\s*(\d+(?:[.,]\d+)?)/i]);
  const unit = capture(clean, [/(?:יחידות\s*באריזה|מכיל|pack\s*of|pieces\s*per\s*pack)\s*[:：]?\s*\d+(?:[.,]\d+)?\s*(יחידות|יח׳|pcs|pieces|ק["״]?ג|kg|גרם|g|ליטר|l)/i]);
  const shipping = /משלוח\s*(?:חינם|ללא\s*עלות)|free\s*shipping/i.test(clean) ? '0 (משלוח חינם)' : capture(clean, [
    /(?:דמי\s*משלוח|עלות\s*משלוח|משלוח)\s*[:：]?\s*((?:₪|ש["״']?ח|ILS|USD|\$|EUR|€)\s?\d[\d,.]*)/i,
    /(?:shipping\s*(?:cost|fee))\s*[:：]?\s*((?:USD|\$|EUR|€)\s?\d[\d,.]*)/i,
  ]);
  const tax = /לא\s*כולל\s*מע["״']?מ|מע["״']?מ\s*יתווסף|vat\s*excluded/i.test(clean) ? 'לא כלול במחיר (לפי הדף)' : /כולל\s*מע["״']?מ|מע["״']?מ\s*כלול|vat\s*included/i.test(clean) ? 'כלול במחיר (לפי הדף)' : UNKNOWN;
    : /לא\s*כולל\s*מע["״']?מ|מע["״']?מ\s*יתווסף|vat\s*excluded/i.test(clean) ? 'לא כלול במחיר (לפי הדף)' : UNKNOWN;
  const fees = capture(clean, [/(?:עמלות?|דמי\s*טיפול)\s*[:：]?\s*((?:₪|ש["״']?ח|ILS|USD|\$|EUR|€)\s?\d[\d,.]*)/i]);
  const finalTotal = capture(clean, [/(?:סה["״']?כ\s*(?:סופי(?:\s*לתשלום)?|לתשלום)|total\s*(?:including|incl\.?)\s*(?:shipping|tax)|final\s*total)\s*[:：]?\s*((?:₪|ש["״']?ח|ILS|USD|\$|EUR|€)\s?\d[\d,.]*)/i]);
  const moq = capture(clean, [/(?:MOQ|minimum\s*order\s*quantity|כמות\s*מינימלית\s*להזמנה|מינימום\s*הזמנה)\s*[:：]?\s*(\d[\d,.]*\s*(?:pcs|pieces|units|יחידות|יח׳|ק["״]?ג|kg|cartons|קרטונים)?)/i]);
  const leadTime = capture(clean, [/(?:זמן\s*אספקה|אספקה\s*תוך|זמן\s*ייצור|lead\s*time|delivery\s*time)\s*[:：]?\s*(\d+\s*(?:ימי(?:ם)?|שבוע(?:ות)?|חודשי(?:ם)?|days?|weeks?|months?))/i]);
  const availability = capture(clean, [/(במלאי|אזל\s*המלאי|זמין\s*לרכישה|out of stock|in stock|available)/i]);
  const at = listedPrice === UNKNOWN ? -1 : clean.indexOf(listedPrice);
  const evidence = at >= 0 ? clean.slice(Math.max(0, at - 100), Math.min(clean.length, at + 180)) : 'לא נמצא מחיר קריא בטקסט הדף';
  return { listedPrice, currency, unitPrice, quantity: quantity !== UNKNOWN ? quantity : requestedQuantity == null ? UNKNOWN : String(requestedQuantity),
    unit: unit !== UNKNOWN ? unit : requestedUnit || UNKNOWN, shipping, tax, fees, finalTotal, moq, leadTime, availability, evidence };
}
