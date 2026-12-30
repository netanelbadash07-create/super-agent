import type { Db } from './types';

export interface SupplierHistoryRow {
  id: number; search_id: string; product: string; source_title: string; url: string;
  listed_price: string; currency: string; quantity: string; unit: string;
  verified: number; checked_at: string; favorite: number;
  unit_price: string; shipping: string; tax: string; fees: string; final_total: string; moq: string; lead_time: string; evidence: string;
}
export interface SupplierPriceAlert {
  id: number; history_id: number; product: string; url: string;
  previous_price: string; current_price: string; currency: string; detected_at: string; read_at: string | null;
}

function numericPrice(value: string): number | null {
  const match = value.match(/[0-9][0-9.,]*/);
  if (!match) return null;
  let raw = match[0];
  if (raw.includes(',') && raw.includes('.')) raw = raw.replace(/,/g, '');
  else if (raw.includes(',')) {
    const tail = raw.split(',').pop() ?? '';
    raw = tail.length === 1 || tail.length === 2 ? raw.replace(',', '.') : raw.replace(/,/g, '');
  }
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export async function saveSupplierSearch(
  db: Db,
  input: { product: string; checkedAt: string; requestedQuantity?: number | null; requestedUnit?: string; results: Array<Record<string, any>> },
): Promise<{ saved: number; alerts: number }> {
  let saved = 0;
  let alerts = 0;
  for (const result of input.results) {
    const url = typeof result.url === 'string' ? result.url : '';
    if (!/^https?:\/\//i.test(url)) continue;
    const verified = result.pageStatus === 200 && typeof result.listedPrice === 'string' && result.listedPrice !== 'לא ידוע';
    const previousFavorite = await db.get<SupplierHistoryRow>('SELECT * FROM supplier_history WHERE url = ? ORDER BY id DESC LIMIT 1', [url]);
    const previous = verified
      ? await db.get<SupplierHistoryRow>('SELECT * FROM supplier_history WHERE url = ? AND verified = 1 ORDER BY id DESC LIMIT 1', [url])
      : null;
    const price = String(result.listedPrice ?? 'לא ידוע');
    const currency = String(result.currency ?? 'לא ידוע');
    const r = await db.run(
      'INSERT INTO supplier_history (search_id, product, source_title, url, listed_price, currency, quantity, unit, verified, checked_at, favorite, unit_price, shipping, tax, fees, final_total, moq, lead_time, evidence) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [input.checkedAt, input.product, String(result.title ?? ''), url, price, currency,
        String(result.quantity ?? input.requestedQuantity ?? 'לא ידוע'), String(result.unit ?? input.requestedUnit ?? 'לא ידוע'), verified ? 1 : 0, input.checkedAt, previousFavorite?.favorite ?? 0,
        String(result.unitPrice ?? 'לא ידוע'), String(result.shipping ?? 'לא ידוע'), String(result.tax ?? 'לא ידוע'), String(result.fees ?? 'לא ידוע'),
        String(result.finalTotal ?? 'לא ידוע'), String(result.moq ?? 'לא ידוע'), String(result.leadTime ?? 'לא ידוע'), String(result.evidence ?? '')],
    );
    saved += 1;
    if (verified && previous && previous.product === input.product && previous.currency === currency && currency !== 'לא ידוע') {
      const oldN = numericPrice(previous.listed_price);
      const newN = numericPrice(price);
      if (oldN != null && newN != null && oldN !== newN) {
        await db.run(
          'INSERT INTO supplier_price_alerts (history_id, product, url, previous_price, current_price, currency, detected_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [r.lastId, input.product, url, previous.listed_price, price, currency, input.checkedAt],
        );
        alerts += 1;
      }
    }
  }
  return { saved, alerts };
}

export const listSupplierHistory = (db: Db, limit = 60) =>
  db.all<SupplierHistoryRow>('SELECT * FROM supplier_history ORDER BY id DESC LIMIT ?', [limit]);
export const listSupplierFavorites = (db: Db) =>
  db.all<SupplierHistoryRow>('SELECT h.* FROM supplier_history h WHERE h.favorite = 1 AND h.id = (SELECT MAX(x.id) FROM supplier_history x WHERE x.url = h.url AND x.favorite = 1) ORDER BY h.id DESC');
export const listSupplierPriceAlerts = (db: Db, limit = 50) =>
  db.all<SupplierPriceAlert>('SELECT * FROM supplier_price_alerts ORDER BY id DESC LIMIT ?', [limit]);
export async function setSupplierFavorite(db: Db, id: number, favorite: boolean): Promise<void> {
  await db.run('UPDATE supplier_history SET favorite = ? WHERE url = (SELECT url FROM supplier_history WHERE id = ?)', [favorite ? 1 : 0, id]);
}
export async function markSupplierAlertRead(db: Db, id: number): Promise<void> {
  await db.run('UPDATE supplier_price_alerts SET read_at = ? WHERE id = ? AND read_at IS NULL', [new Date().toISOString(), id]);
}
