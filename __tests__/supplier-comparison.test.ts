import { testDb } from './helpers';
import { saveSupplierSearch, listSupplierHistory } from '../src/db/supplierHistory';

describe('supplier comparison history', () => {
  it('persists price, shipping, VAT, fees, final total, MOQ, lead time and evidence', async () => {
    const db = await testDb();
    const result = await saveSupplierSearch(db, {
      product: 'כוסות',
      checkedAt: '2026-12-30T17:00:00.000Z',
      results: [{
        title: 'ספק ישראלי',
        url: 'https://supplier.example/cups',
        pageStatus: 200,
        listedPrice: '₪2.50',
        currency: 'ILS',
        unitPrice: '₪2.50',
        quantity: '100',
        unit: 'יחידות',
        shipping: '₪20',
        tax: 'כלול במחיר (לפי הדף)',
        fees: 'לא ידוע',
        finalTotal: '₪270',
        moq: 'לא ידוע',
        leadTime: '3 ימים',
        evidence: 'מחיר ליחידה ₪2.50',
      }],
    });
    expect(result.saved).toBe(1);
    const rows = await listSupplierHistory(db);
    expect(rows[0]).toMatchObject({
      listed_price: '₪2.50',
      unit_price: '₪2.50',
      shipping: '₪20',
      tax: 'כלול במחיר (לפי הדף)',
      fees: 'לא ידוע',
      final_total: '₪270',
      moq: 'לא ידוע',
      lead_time: '3 ימים',
      evidence: 'מחיר ליחידה ₪2.50',
    });
  });
});
