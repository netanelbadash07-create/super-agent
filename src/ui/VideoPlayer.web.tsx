import React, { useEffect, useRef } from 'react';
import type { VideoEvents } from './VideoPlayer';

/** Web version: the player runs in a sandboxed frame and talks by messages. */
export function VideoPlayer({ html, recordToken, aspectRatio = 9 / 16, ...ev }: { html: string; recordToken: number; aspectRatio?: number } & VideoEvents) {
  const ref = useRef<HTMLIFrameElement | null>(null);
  const parts = useRef<string[]>([]);
  const evRef = useRef(ev); evRef.current = ev;
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (!ref.current || e.source !== ref.current.contentWindow) return;
      let m: any; try { m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
      const h = evRef.current;
      if (m.type === 'ready') h.onReady?.(m.seconds);
      else if (m.type === 'progress') h.onProgress?.(m.p);
      else if (m.type === 'chunk') { if (m.i === 0) parts.current = []; parts.current[m.i] = m.data; }
      else if (m.type === 'done') { h.onFile?.(parts.current.join(''), m.mime); parts.current = []; }
      else if (m.type === 'error') h.onError?.(m.message);
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, []);
  useEffect(() => { if (recordToken) { try { ref.current?.scrollIntoView?.({ block: 'center' }); } catch {} } if (recordToken) ref.current?.contentWindow?.postMessage(JSON.stringify({ cmd: 'record' }), '*'); }, [recordToken]);
  return React.createElement('iframe', { ref, srcDoc: html, sandbox: 'allow-scripts', allow: 'autoplay', title: 'סרטון', style: { width: '100%', aspectRatio: String(aspectRatio), maxHeight: 560, border: 0, background: '#000', borderRadius: 12 } });
}
