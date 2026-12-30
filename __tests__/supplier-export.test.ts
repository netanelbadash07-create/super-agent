import { exportSupplierHistoryFile } from '../src/core/supplierExport';
import { initServices, device } from '../src/core/services';
import * as repo from '../src/db/repo';

jest.mock('../src/core/services', () => ({
  initServices: jest.fn(),
  device: {
    writeFile: jest.fn(),
    fileExists: jest.fn(),
    shareFile: jest.fn(),
  },
}));
jest.mock('../src/db/repo', () => ({ logActivity: jest.fn() }));

describe('supplier history CSV export', () => {
  beforeEach(() => jest.clearAllMocks());

  it('writes and shares the full history with UTF-8 BOM and escaped CSV values', async () => {
    const rows = [{
      id: 7, search_id: '2026-12-30T10:00:00.000Z', product: 'מוצר, לדוגמה',
      source_title: 'ספק "א"', url: 'https://supplier.example/item', listed_price: '₪20',
      currency: 'ILS', quantity: '10', unit: 'יחידות', unit_price: '₪2', shipping: 'לא ידוע', tax: 'כולל מע״מ', fees: 'לא ידוע', final_total: 'לא ידוע', moq: '500 pcs', lead_time: '21 days', evidence: 'מחיר ₪20', verified: 1, checked_at: '2026-12-30T10:00:00.000Z', favorite: 1,
    }];
    (initServices as jest.Mock).mockResolvedValue({ all: jest.fn().mockResolvedValue(rows) });
    (device.writeFile as jest.Mock).mockResolvedValue('file:///exports/supplier-history.csv');
    (device.fileExists as jest.Mock).mockResolvedValue(true);
    (device.shareFile as jest.Mock).mockResolvedValue('shared');

    const result = await exportSupplierHistoryFile();
    const [, csv] = (device.writeFile as jest.Mock).mock.calls[0];

    expect(result.count).toBe(1);
    expect(csv.charCodeAt(0)).toBe(0xFEFF);
    expect(csv).toContain('"מוצר, לדוגמה"');
    expect(csv).toContain('"ספק ""א"""');
    expect(csv).toContain('"MOQ"');
    expect(csv).toContain('"500 pcs"');
    expect(csv).toContain('"21 days"');
    expect(csv).toContain('"מחיר ₪20"');
    expect(device.shareFile).toHaveBeenCalledWith('file:///exports/supplier-history.csv', 'text/csv');
    expect(repo.logActivity).toHaveBeenCalled();
  });

  it('does not report success when file sharing is unavailable', async () => {
    (initServices as jest.Mock).mockResolvedValue({ all: jest.fn().mockResolvedValue([]) });
    (device.writeFile as jest.Mock).mockResolvedValue('file:///exports/supplier-history.csv');
    (device.fileExists as jest.Mock).mockResolvedValue(true);
    (device.shareFile as jest.Mock).mockResolvedValue('unavailable');
    await expect(exportSupplierHistoryFile()).rejects.toThrow('שיתוף קבצים אינו זמין');
  });
});
