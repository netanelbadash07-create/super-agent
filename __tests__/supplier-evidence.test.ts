import { parseSupplierPageText } from '../src/core/supplierEvidence';

describe('supplier page evidence extraction', () => {
  it('extracts only explicitly visible unit price, shipping, VAT and final total', () => {
    const evidence = parseSupplierPageText(
      'מחיר ליחידה: ₪2.50. משלוח: ₪20. כולל מע״מ. סה״כ סופי לתשלום: ₪270. במלאי',
      100,
      'יחידות',
    );
    expect(evidence.listedPrice).toBe('₪2.50');
    expect(evidence.unitPrice).toBe('₪2.50');
    expect(evidence.shipping).toBe('₪20');
    expect(evidence.tax).toContain('כלול');
    expect(evidence.finalTotal).toBe('₪270');
    expect(evidence.moq).toBe('לא ידוע');
    expect(evidence.leadTime).toBe('לא ידוע');
  });

  it('extracts MOQ and delivery lead time only when stated', () => {
    const evidence = parseSupplierPageText('MOQ: 500 pcs. Lead time: 21 days.');
    expect(evidence.moq).toBe('500 pcs');
    expect(evidence.leadTime).toBe('21 days');
    expect(evidence.shipping).toBe('לא ידוע');
    expect(evidence.tax).toBe('לא ידוע');
    expect(evidence.finalTotal).toBe('לא ידוע');
  });

  it('does not invent landed cost or unit price from a displayed item price', () => {
    const evidence = parseSupplierPageText('מחיר מוצר: ₪90');
    expect(evidence.listedPrice).toBe('₪90');
    expect(evidence.unitPrice).toBe('לא ידוע');
    expect(evidence.shipping).toBe('לא ידוע');
    expect(evidence.tax).toBe('לא ידוע');
    expect(evidence.fees).toBe('לא ידוע');
    expect(evidence.finalTotal).toBe('לא ידוע');
  });

  it('does not misread VAT excluded as VAT included', () => {
    const evidence = parseSupplierPageText('מחיר: ₪100. לא כולל מע״מ.');
    expect(evidence.tax).toBe('לא כלול במחיר (לפי הדף)');
  });
});
