// Tiny change notifier so screens refresh when data changes anywhere.
type Fn = () => void;
const subs = new Set<Fn>();
let scheduled = false;
export function emitChange() {
  if (scheduled) return;
  scheduled = true;
  setTimeout(() => { scheduled = false; subs.forEach((f) => { try { f(); } catch { /* ignore */ } }); }, 50);
}
export function onChange(f: Fn) { subs.add(f); return () => { subs.delete(f); }; }
