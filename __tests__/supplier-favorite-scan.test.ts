import { testDb } from './helpers';
import { saveSupplierSearch, setSupplierFavorite, listSupplierPriceAlerts, listSupplierHistory } from '../src/db/supplierHistory';
import { scanFavoriteSupplierPrices } from '../src/core/supplierFavoriteScan';

const page = (html: string, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => String(html.length) },
  text: async () => html,
}) as unknown as Response;

describe('scheduled favorite supplier scans', () => {
  it('rechecks favorite pages and alerts only on a verified same-currency price change', async () => {
    const db = await testDb();
    const first = await saveSupplierSearch(db, {
      product: 'כוס שקופה 80 מ״ל',
      checkedAt: '2026-12-29T10:00:00.000Z',
      results: [{ title: 'ספק לדוגמה', url: 'https://supplier.example/item', pageStatus: 200, listedPrice: '₪20.00', currency: 'ILS' }],
    });
    expect(first.alerts).toBe(0);
    const row = (await listSupplierHistory(db))[0];
    await setSupplierFavorite(db, row.id, true);

    const fetcher = jest.fn().mockResolvedValue(page('<html><body>מחיר מעודכן: ₪22.50</body></html>'));
    const result = await scanFavoriteSupplierPrices(db, fetcher, () => new Date('2026-12-30T10:00:00.000Z'));

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ checked: 1, verified: 1, alerts: 1, failed: 0 });
    const alerts = await listSupplierPriceAlerts(db);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ previous_price: '₪20.00', current_price: '₪22.50', currency: 'ILS' });
  });

  it('does not create an alert when a page has no readable price', async () => {
    const db = await testDb();
    await saveSupplierSearch(db, {
      product: 'מוצר',
      checkedAt: '2026-12-29T10:00:00.000Z',
      results: [{ title: 'ספק', url: 'https://supplier.example/item', pageStatus: 200, listedPrice: '₪20.00', currency: 'ILS' }],
    });
    const row = (await listSupplierHistory(db))[0];
    await setSupplierFavorite(db, row.id, true);

    const result = await scanFavoriteSupplierPrices(db, jest.fn().mockResolvedValue(page('<html><body>פנו לקבלת הצעת מחיר</body></html>')));
    expect(result).toMatchObject({ checked: 1, verified: 0, alerts: 0, failed: 1 });
    expect(await listSupplierPriceAlerts(db)).toHaveLength(0);
  });

  it('blocks localhost URLs before making a network request', async () => {
    const db = await testDb();
    await saveSupplierSearch(db, {
      product: 'מוצר',
      checkedAt: '2026-12-29T10:00:00.000Z',
      results: [{ title: 'כתובת מקומית', url: 'http://127.0.0.1/private', pageStatus: 200, listedPrice: '₪20.00', currency: 'ILS' }],
    });
    const row = (await listSupplierHistory(db))[0];
    await setSupplierFavorite(db, row.id, true);
    const fetcher = jest.fn();

    const result = await scanFavoriteSupplierPrices(db, fetcher);
    expect(fetcher).not.toHaveBeenCalled();
    expect(result.failed).toBe(1);
    expect(result.alerts).toBe(0);
  });
});
