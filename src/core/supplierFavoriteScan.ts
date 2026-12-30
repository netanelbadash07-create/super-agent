import type { Db } from '../db/types';
import { listSupplierFavorites, saveSupplierSearch } from '../db/supplierHistory';

export const FAVORITE_SCAN_INTERVAL_MS = 24 * 60 * 60 * 1000;
const MAX_PAGE_CHARS = 1_000_000;

export interface FavoriteScanResult {
  checked: number;
  verified: number;
  alerts: number;
  failed: number;
  checkedAt: string;
}

function safeSupplierUrl(value: string): string | null {
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (u.username || u.password) return null;
    const host = u.hostname.toLowerCase();
    if (!host || host.startsWith('[') || /^[0-9.]+$/.test(host) || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return null;
    if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host) || /^172\.(1[6-9]|2[0-9]|3[01])\./.test(host)) return null;
    return u.toString();
  } catch { return null; }
}

function extractPrice(html: string): { listedPrice: string; currency: string } {
  const text = html.replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&quot;|&#34;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ').slice(0, 120_000);
  const match = text.match(/(?:₪|ש["״']?ח|ILS|USD|\$|EUR|€)\s?\d[\d,.]*(?:\s?(?:₪|ש["״']?ח|ILS|USD|\$|EUR|€))?/i)
    ?? text.match(/\d[\d,.]*\s?(?:₪|ש["״']?ח|ILS|USD|\$|EUR|€)/i);
  const price = match?.[0] ?? 'לא ידוע';
  const currency = price !== 'לא ידוע' && /₪|ש["״']?ח|ILS/i.test(price) ? 'ILS'
    : price !== 'לא ידוע' && /\$|USD/i.test(price) ? 'USD'
      : price !== 'לא ידוע' && /€|EUR/i.test(price) ? 'EUR' : 'לא ידוע';
  return { listedPrice: price, currency };
}

/** Rechecks saved favorite URLs directly; it does not call an AI/search API or contact a supplier. */
export async function scanFavoriteSupplierPrices(
  db: Db,
  fetchImpl: typeof fetch = fetch,
  now: () => Date = () => new Date(),
): Promise<FavoriteScanResult> {
  const favorites = await listSupplierFavorites(db);
  const checkedAt = now().toISOString();
  let verified = 0, alerts = 0, failed = 0;
  for (let offset = 0; offset < favorites.length; offset += 4) {
    const batch = favorites.slice(offset, offset + 4);
    const results = await Promise.all(batch.map(async (item) => {
      const url = safeSupplierUrl(item.url);
      if (!url) return { item, pageStatus: 'כתובת לא בטוחה', listedPrice: 'לא ידוע', currency: 'לא ידוע' };
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      try {
        const response = await fetchImpl(url, {
          signal: controller.signal,
          redirect: 'error',
          headers: { 'User-Agent': 'SuperAgent/1.0' },
        });
        if (!response.ok) return { item, pageStatus: response.status, listedPrice: 'לא ידוע', currency: 'לא ידוע' };
        const length = Number(response.headers?.get?.('content-length') ?? 0);
        if (Number.isFinite(length) && length > MAX_PAGE_CHARS) throw new Error('page too large');
        const html = await response.text();
        if (html.length > MAX_PAGE_CHARS) throw new Error('page too large');
        return { item, pageStatus: response.status, ...extractPrice(html) };
      } catch {
        return { item, pageStatus: 'לא נגיש', listedPrice: 'לא ידוע', currency: 'לא ידוע' };
      } finally { clearTimeout(timer); }
    }));
    for (const r of results) {
      if (r.pageStatus === 200 && r.listedPrice !== 'לא ידוע') verified++;
      else failed++;
      const saved = await saveSupplierSearch(db, {
        product: r.item.product,
        checkedAt,
        results: [{
          title: r.item.source_title,
          url: r.item.url,
          pageStatus: r.pageStatus,
          listedPrice: r.listedPrice,
          currency: r.currency,
          quantity: r.item.quantity,
          unit: r.item.unit,
        }],
      });
      alerts += saved.alerts;
    }
  }
  await db.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', ['supplier_favorites_scan_last', checkedAt]);
  await db.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', ['supplier_favorites_scan_summary', JSON.stringify({ checked: favorites.length, verified, alerts, failed })]);
  return { checked: favorites.length, verified, alerts, failed, checkedAt };
}
