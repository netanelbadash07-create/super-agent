import { hebrewError } from '../core/hebrewError';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { onChange } from '../core/bus';
import { initServices } from '../core/services';
import type { Db } from '../db/types';

/** Load data from the DB and reload whenever anything changes. Timed refreshes pause while the app is in the background. */
export function useData<T>(loader: (db: Db) => Promise<T>, deps: unknown[] = [], pollMs = 0): [T | undefined, () => void, string | null] {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  const requestSequence = useRef(0);
  const load = useCallback(() => {
    const requestId = ++requestSequence.current;
    initServices().then(loader).then((d) => { if (alive.current && requestId === requestSequence.current) { setData(d); setError(null); } }).catch((e) => { if (alive.current && requestId === requestSequence.current) setError(String(e?.message ?? e)); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    alive.current = true;
    load();
    const off = onChange(load);
    // Refresh on a timer only while the app is on screen; catch up once when it comes back.
    const t = pollMs ? setInterval(() => { if (AppState.currentState === 'active' || AppState.currentState == null) load(); }, pollMs) : null;
    const sub = pollMs ? AppState.addEventListener('change', (st) => { if (st === 'active') load(); }) : null;
    return () => { alive.current = false; off(); if (t) clearInterval(t); sub?.remove(); };
  }, [load, pollMs]);
  return [data, load, error];
}
