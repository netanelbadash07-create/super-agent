import { initServices, device } from './services';
import type { SupplierHistoryRow } from '../db/supplierHistory';
import * as repo from '../db/repo';

function csvCell(value: unknown): string {
  const text = value == null ? '' : String(value);
  return '"' + text.replace(/"/g, '""') + '"';
}

/** Exports the complete local supplier history as a UTF-8 CSV and opens the native share sheet. */
export async function exportSupplierHistoryFile(): Promise<{ count: number; name: string }> {
  const db = await initServices();
  const rows = await db.all<SupplierHistoryRow>('SELECT * FROM supplier_history ORDER BY id ASC');
  const columns: Array<[string, keyof SupplierHistoryRow]> = [
    ['מזהה', 'id'], ['מזהה חיפוש', 'search_id'], ['מוצר', 'product'],
    ['שם מקור', 'source_title'], ['כתובת מקור', 'url'], ['מחיר מוצג', 'listed_price'],
    ['מטבע', 'currency'], ['כמות', 'quantity'], ['יחידה', 'unit'],
    ['מחיר ליחידה', 'unit_price'], ['משלוח', 'shipping'], ['מע״מ', 'tax'], ['עמלות', 'fees'], ['סה״כ סופי', 'final_total'],
    ['MOQ', 'moq'], ['זמן אספקה', 'lead_time'], ['ראיית מקור', 'evidence'],
    ['מחיר אומת', 'verified'], ['נבדק בתאריך', 'checked_at'], ['מועדף', 'favorite'],
  ];
  const csv = '\uFEFF' + [
    columns.map(([label]) => csvCell(label)).join(','),
    ...rows.map((row) => columns.map(([, key]) => csvCell(row[key])).join(',')),
  ].join('\r\n');
  const day = new Date().toISOString().slice(0, 10);
  const name = `supplier-history-${day}.csv`;
  const uri = await device.writeFile(name, csv);
  if (!(await device.fileExists(uri))) throw new Error('קובץ הייצוא לא נשמר');
  const shared = await device.shareFile(uri, 'text/csv');
  if (shared === 'unavailable') throw new Error('שיתוף קבצים אינו זמין במכשיר הזה');
  await repo.logActivity(db, 'supplier_export', `יוצאה היסטוריית ספקים: ${rows.length} רשומות`);
  return { count: rows.length, name };
}
