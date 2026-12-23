/** The same data as last time, compared by value, so an unchanged list does not draw again. */
export function sameData(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  try { return JSON.stringify(a) === JSON.stringify(b); } catch { return false; }
}
