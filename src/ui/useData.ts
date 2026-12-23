import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from 'expo-router';
import { onChange } from '../core/bus';
import { initServices } from '../core/services';
import type { Db } from '../db/types';
import { sameData } from '../lib/sameData';
export { sameData };

/** True while the screen this component sits in is the one on screen. Outside a screen it is always true. */
function useScreenFocused(): boolean {
  // The same component is always either inside a screen or not, so the hooks below keep their order.
  try { return useIsFocused(); } catch { return true; }
}

/** Load data from the DB and reload whenever anything changes.
 *  Timed refreshes run only while the app is open and this screen is the one on screen; a tab left open in the
 *  background does not read the DB, and a reload that finds nothing new does not draw the screen again. */
export function useData<T>(loader: (db: Db) => Promise<T>, deps: unknown[] = [], pollMs = 0): [T | undefined, () => void, string | null] {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  const last = useRef<T | undefined>(undefined);
  const focused = useScreenFocused();
  const focusedRef = useRef(focused); focusedRef.current = focused;
  const dirty = useRef(false);
  const load = useCallback(() => {
    initServices().then(loader).then((d) => {
      if (!alive.current) return;
      setError(null);
      if (last.current !== undefined && sameData(last.current, d)) return;
      last.current = d; setData(d);
    }).catch((e) => { if (alive.current) setError(String(e?.message ?? e)); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    alive.current = true;
    load();
    // A screen in the background only notes that something changed, and reloads when it comes back.
    const off = onChange(() => { if (focusedRef.current) load(); else dirty.current = true; });
    return () => { alive.current = false; off(); };
  }, [load]);
  useEffect(() => { if (focused && dirty.current) { dirty.current = false; load(); } }, [focused, load]);
  useEffect(() => {
    if (!pollMs || !focused) return;
    load(); // catch up once when the screen comes back
    const t = setInterval(() => { if (AppState.currentState === 'active' || AppState.currentState == null) load(); }, pollMs);
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') load(); });
    return () => { clearInterval(t); sub.remove(); };
  }, [load, pollMs, focused]);
  return [data, load, error];
}
