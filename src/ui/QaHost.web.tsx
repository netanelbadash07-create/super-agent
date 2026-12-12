import React, { useEffect, useState } from 'react';
import { registerQaHost, onQaSettled, type QaRequest } from '../core/qa';
import { sandboxHtml } from './sandbox';

export function QaHost() {
  const [queue, setQueue] = useState<QaRequest[]>([]);
  useEffect(() => {
    registerQaHost((req) => setQueue((q) => [...q, req]));
    onQaSettled(() => setQueue((q) => q.filter((r) => !r.done())));
    return () => { registerQaHost(null); onQaSettled(null); };
  }, []);
  const cur = queue[0];
  useEffect(() => {
    if (!cur) return;
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type === 'qa') { window.removeEventListener('message', onMsg); cur.resolve(e.data.result); }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [cur]);
  if (!cur) return null;
  return React.createElement('iframe', {
    key: cur.id, srcDoc: sandboxHtml(cur.html), sandbox: 'allow-scripts allow-forms', title: 'qa',
    style: { position: 'absolute', left: -2000, top: 0, width: 360, height: 640, opacity: 0, border: 0 },
  });
}

// Lets automated end-to-end tests call the runtime test directly in the web build.
import { runtimeTest } from '../core/qa';
if (typeof window !== 'undefined') (window as any).__saRuntimeTest = runtimeTest;
