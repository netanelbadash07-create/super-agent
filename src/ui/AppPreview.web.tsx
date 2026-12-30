import React, { useEffect, useMemo, useRef } from 'react';
import { normalizePreviewStorage, PREVIEW_STORAGE_CHANNEL, previewStorageKey, sandboxHtml, updatePreviewStorage } from './sandbox';
import { parsePreviewAiEnvelope, PREVIEW_AI_CHANNEL, type PreviewAiHandler } from '../builder/previewAi';

export function AppPreview({ html, projectId, version, onAiRequest }: { html: string; projectId: number; version: number; onAiRequest: PreviewAiHandler }) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const handler = useRef(onAiRequest);
  handler.current = onAiRequest;
  const storageKey = previewStorageKey(projectId);
  const initialStorage = useMemo(() => {
    try { return normalizePreviewStorage(JSON.parse(window.localStorage.getItem(storageKey) ?? '{}')); }
    catch { return {}; }
  }, [storageKey]);
  const storage = useRef(initialStorage);
  storage.current = initialStorage;
  const srcDoc = useMemo(() => sandboxHtml(html, initialStorage), [html, initialStorage]);

  useEffect(() => {
    const receive = (event: MessageEvent) => {
      const contentWindow = frame.current?.contentWindow;
      if (!contentWindow || event.source !== contentWindow) return;
      if (event.data && event.data.channel === PREVIEW_STORAGE_CHANNEL) {
        const next = updatePreviewStorage(storage.current, event.data);
        if (!next) return;
        storage.current = next;
        try { window.localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Storage may be unavailable or over quota. */ }
        return;
      }
      const request = parsePreviewAiEnvelope(event.data);
      if (!request) return;
      const replyPort = event.ports?.length === 1 ? event.ports[0] : null;
      if (!replyPort) return;
      void handler.current(request).then((reply) => {
        replyPort.postMessage(reply);
        replyPort.close();
      }).catch(() => {
        replyPort.postMessage({ channel: PREVIEW_AI_CHANNEL, type: 'reply', requestId: request.requestId, error: 'בקשת ה-AI נכשלה.' });
        replyPort.close();
      });
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, []);

  return React.createElement('iframe', {
    ref: frame,
    key: `${projectId}-${version}`, srcDoc, sandbox: 'allow-scripts allow-forms allow-modals', title: 'תצוגה מקדימה',
    style: { flex: 1, width: '100%', height: '100%', minHeight: 520, border: 0, background: '#fff', borderRadius: 12 },
  });
}
