import { saveSupplierSearch } from '../src/db/supplierHistory';
import type { Db } from '../src/db/types';

const makeDb = (previous: any = null) => ({
  get: jest.fn().mockResolvedValue(previous),
  run: jest.fn().mockResolvedValue({ lastId: 9, changes: 1 }),
  all: jest.fn(),
  exec: jest.fn(),
}) as unknown as Db & { get: jest.Mock; run: jest.Mock };

describe('supplier history and price alerts', () => {
  it('stores a search result and does not alert on the first observed price', async () => {
    const db = makeDb();
    const result = await saveSupplierSearch(db, {
      product: 'כוס שקופה 80 מ״ל', checkedAt: '2026-12-30T10:00:00.000Z',
      results: [{ title: 'ספק א', url: 'https://supplier.example/item', pageStatus: 200, listedPrice: '₪25.90', currency: 'ILS' }],
    });
    expect(result).toEqual({ saved: 1, alerts: 0 });
    expect(db.run).toHaveBeenCalledTimes(1);
    expect(String(db.run.mock.calls[0][0])).toContain('INSERT INTO supplier_history');
  });

  it('creates an alert only when a fresh verified price changes in the same currency and product', async () => {
    const db = makeDb({ id: 2, product: 'כוס שקופה 80 מ״ל', verified: 1, listed_price: '₪25.90', currency: 'ILS', favorite: 1 });
    const result = await saveSupplierSearch(db, {
      product: 'כוס שקופה 80 מ״ל', checkedAt: '2026-12-30T11:00:00.000Z',
      results: [{ title: 'ספק א', url: 'https://supplier.example/item', pageStatus: 200, listedPrice: '₪27.90', currency: 'ILS' }],
    });
    expect(result).toEqual({ saved: 1, alerts: 1 });
    expect(db.run).toHaveBeenCalledTimes(2);
    expect(String(db.run.mock.calls[1][0])).toContain('INSERT INTO supplier_price_alerts');
    expect(db.run.mock.calls[0][1][10]).toBe(1);
    expect(db.run.mock.calls[0][1].slice(11)).toEqual(['לא ידוע', 'לא ידוע', 'לא ידוע', 'לא ידוע', 'לא ידוע', 'לא ידוע', 'לא ידוע', '']);
  });

  it('does not create an alert from an unverified page or different currency', async () => {
    const previous = { id: 2, product: 'מוצר', verified: 1, listed_price: '₪25.90', currency: 'ILS', favorite: 0 };
    const db = makeDb(previous);
    const result = await saveSupplierSearch(db, {
      product: 'מוצר', checkedAt: '2026-12-30T12:00:00.000Z',
      results: [{ title: 'ספק', url: 'https://supplier.example/item', pageStatus: 200, listedPrice: '$30', currency: 'USD' }],
    });
    expect(result.alerts).toBe(0);
    expect(db.run).toHaveBeenCalledTimes(1);
  });

  it('ignores source pages without a safe direct URL', async () => {
    const db = makeDb();
    const result = await saveSupplierSearch(db, {
      product: 'מוצר', checkedAt: '2026-12-30T13:00:00.000Z',
      results: [{ title: 'לא מקור', url: 'javascript:alert(1)', pageStatus: 200, listedPrice: '₪9', currency: 'ILS' }],
    });
    expect(result).toEqual({ saved: 0, alerts: 0 });
    expect(db.run).not.toHaveBeenCalled();
  });
});
