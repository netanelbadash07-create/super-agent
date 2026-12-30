import { TOOL_MAP } from '../src/agent/tools';
import type { ToolContext } from '../src/agent/tools';

describe('supplier_search', () => {
  it('returns only a page-visible price and keeps unverified landed-cost fields unknown', async () => {
    const engine = { models: ['test'], generate: jest.fn().mockResolvedValue({
      model: 'test', parts: [], functionCalls: [], latencyMs: 1, content: { role: 'model', parts: [] },
      text: 'נמצא דף מוצר ישראלי.', sources: [{ title: 'דף מוצר לדוגמה', uri: 'https://supplier.example/product' }],
    }) };
    const ctx = {
      db: { get: jest.fn().mockResolvedValue(null), run: jest.fn().mockResolvedValue({ lastId: 1, changes: 1 }) } as any, engine: () => engine as any, device: {} as any, runId: 1,
      fetchImpl: jest.fn().mockResolvedValue(new Response('<html><title>מוצר</title><body>מחיר ליחידה: ₪25.90 במלאי</body></html>', { status: 200 })),
    } as ToolContext;
    const result = await TOOL_MAP.supplier_search.execute({ product: 'מוצר בדיקה', quantity: 4, unit: 'יחידות' }, ctx);
    expect(result.ok).toBe(true);
    expect(result.verified).toBe(true);
    const data = result.data as any;
    expect(data.results[0].listedPrice).toContain('25.90');
    expect(data.results[0].unitPrice).toContain('25.90');
    expect(data.results[0].quantity).toBe('לא ידוע');
    expect(data.requestedQuantity).toBe(4);
    expect(data.results[0].shipping).toBe('לא ידוע');
    expect(data.results[0].tax).toBe('לא ידוע');
    expect(data.results[0].fees).toBe('לא ידוע');
    expect(data.results[0].finalTotal).toBe('לא ידוע');
    expect(data.results[0].url).toBe('https://supplier.example/product');
  });

  it('does not claim a verified price when the page has no visible price', async () => {
    const engine = { models: ['test'], generate: jest.fn().mockResolvedValue({
      model: 'test', parts: [], functionCalls: [], latencyMs: 1, content: { role: 'model', parts: [] },
      text: 'מקור ללא מחיר.', sources: [{ title: 'דף קטלוג', uri: 'https://supplier.example/catalog' }],
    }) };
    const ctx = {
      db: { get: jest.fn().mockResolvedValue(null), run: jest.fn().mockResolvedValue({ lastId: 1, changes: 1 }) } as any, engine: () => engine as any, device: {} as any, runId: 1,
      fetchImpl: jest.fn().mockResolvedValue(new Response('<html><body>פנו לקבלת הצעת מחיר</body></html>', { status: 200 })),
    } as ToolContext;
    const result = await TOOL_MAP.supplier_search.execute({ product: 'מוצר ללא מחיר' }, ctx);
    expect(result.ok).toBe(true);
    expect(result.verified).toBe(false);
    expect((result.data as any).results[0].listedPrice).toBe('לא ידוע');
    expect((result.data as any).results[0].finalTotal).toBe('לא ידוע');
  });

  it('searches Chinese factories separately and only reports source-visible MOQ and lead time', async () => {
    const engine = { models: ['test'], generate: jest.fn().mockResolvedValue({
      model: 'test', parts: [], functionCalls: [], latencyMs: 1, content: { role: 'model', parts: [] },
      text: 'נמצא מפעל בסין.', sources: [{ title: 'Factory source', uri: 'https://factory.example/product' }],
    }) };
    const fetchImpl = jest.fn().mockResolvedValue(new Response('<html><body>Price: $4.20 MOQ: 500 pcs Lead time: 21 days</body></html>', { status: 200 }));
    const ctx = {
      db: { get: jest.fn().mockResolvedValue(null), run: jest.fn().mockResolvedValue({ lastId: 1, changes: 1 }) } as any,
      engine: () => engine as any, device: {} as any, runId: 2, fetchImpl,
    } as ToolContext;
    const result = await TOOL_MAP.supplier_search.execute({ product: 'custom paper cups', include_china: true }, ctx);
    expect(engine.generate.mock.calls[0][0].contents[0].parts[0].text).toContain('מפעלים בסין');
    expect(result.ok).toBe(true);
    expect((result.data as any).results[0]).toMatchObject({ moq: '500 pcs', leadTime: '21 days', finalTotal: 'לא ידוע' });
  });

  it('keeps source price unknown and returns a Hebrew-safe result when the page is offline', async () => {
    const engine = { models: ['test'], generate: jest.fn().mockResolvedValue({
      model: 'test', parts: [], functionCalls: [], latencyMs: 1, content: { role: 'model', parts: [] },
      text: 'נמצא דף מוצר.', sources: [{ title: 'דף ספק', uri: 'https://supplier.example/item' }],
    }) };
    const ctx = {
      db: { get: jest.fn().mockResolvedValue(null), run: jest.fn().mockResolvedValue({ lastId: 1, changes: 1 }) } as any,
      engine: () => engine as any, device: {} as any, runId: 3,
      fetchImpl: jest.fn().mockRejectedValue(new Error('network offline')),
    } as ToolContext;
    const result = await TOOL_MAP.supplier_search.execute({ product: 'מוצר בדיקה' }, ctx);
    expect(result.ok).toBe(true);
    expect(result.verified).toBe(false);
    expect((result.data as any).results[0]).toMatchObject({
      listedPrice: 'לא ידוע',
      quantity: 'לא ידוע',
      unit: 'לא ידוע',
      finalTotal: 'לא ידוע',
      evidence: 'לא ניתן לאמת את הדף',
    });
  });
});
