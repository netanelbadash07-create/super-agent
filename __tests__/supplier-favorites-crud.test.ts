import { testDb } from './helpers';
import {
  saveSupplierSearch,
  listSupplierHistory,
  listSupplierFavorites,
  listSupplierPriceAlerts,
  setSupplierFavorite,
  markSupplierAlertRead,
} from '../src/db/supplierHistory';

describe('supplier favorites and alerts', () => {
  it('adds and removes a favorite by source URL', async () => {
    const db = await testDb();
    await saveSupplierSearch(db, {
      product: 'מוצר',
      checkedAt: '2026-12-30T10:00:00.000Z',
      results: [{ title: 'ספק', url: 'https://supplier.example/item', pageStatus: 200, listedPrice: '₪10', currency: 'ILS' }],
    });
    const first = (await listSupplierHistory(db))[0];
    await setSupplierFavorite(db, first.id, true);
    expect(await listSupplierFavorites(db)).toHaveLength(1);
    await setSupplierFavorite(db, first.id, false);
    expect(await listSupplierFavorites(db)).toHaveLength(0);
  });

  it('keeps favorite state across later search rows and marks price alerts read', async () => {
    const db = await testDb();
    await saveSupplierSearch(db, {
      product: 'מוצר',
      checkedAt: '2026-12-30T10:00:00.000Z',
      results: [{ title: 'ספק', url: 'https://supplier.example/item', pageStatus: 200, listedPrice: '₪10', currency: 'ILS' }],
    });
    const first = (await listSupplierHistory(db))[0];
    await setSupplierFavorite(db, first.id, true);
    await saveSupplierSearch(db, {
      product: 'מוצר',
      checkedAt: '2026-12-30T11:00:00.000Z',
      results: [{ title: 'ספק', url: 'https://supplier.example/item', pageStatus: 200, listedPrice: '₪12', currency: 'ILS' }],
    });
    const favorites = await listSupplierFavorites(db);
    expect(favorites).toHaveLength(1);
    expect(favorites[0].favorite).toBe(1);
    const alerts = await listSupplierPriceAlerts(db);
    expect(alerts).toHaveLength(1);
    await markSupplierAlertRead(db, alerts[0].id);
    expect((await listSupplierPriceAlerts(db))[0].read_at).toBeTruthy();
  });
});
