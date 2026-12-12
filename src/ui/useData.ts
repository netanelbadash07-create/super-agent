import { useCallback, useEffect, useRef, useState } from 'react';
import { onChange } from '../core/bus';
import { initServices } from '../core/services';
import type { Db } from '../db/types';

/** Load data from the DB and reload whenever anything changes. */
export function useData<T>(loader: (db: Db) => Promise<T>, deps: unknown[] = [], pollMs = 0): [T | undefined, () => void, string | null] {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  const load = useCallback(() => {
    initServices().then(loader).then((d) => { if (alive.current) { setData(d); setError(null); } }).catch((e) => { if (alive.current) setError(String(e?.message ?? e)); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    alive.current = true;
    load();
    const off = onChange(load);
    const t = pollMs ? setInterval(load, pollMs) : null;
    return () => { alive.current = false; off(); if (t) clearInterval(t); };
  }, [load, pollMs]);
  return [data, load, error];
}
