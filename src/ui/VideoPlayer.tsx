import React, { useRef } from 'react';
import { WebView } from 'react-native-webview';

export interface VideoEvents { onReady?: (seconds: number) => void; onProgress?: (p: number) => void; onFile?: (base64: string, mime: string) => void; onError?: (message: string) => void }

/** Plays a storyboard video on the phone. `recordToken` changing starts a recording to a file. */
export function VideoPlayer({ html, recordToken, aspectRatio = 9 / 16, ...ev }: { html: string; recordToken: number; aspectRatio?: number } & VideoEvents) {
  const ref = useRef<any>(null);
  const parts = useRef<string[]>([]);
  const last = useRef(0);
  if (recordToken !== last.current) {
    last.current = recordToken;
    if (recordToken) setTimeout(() => ref.current?.injectJavaScript('window.__record && window.__record(); true;'), 50);
  }
  return (
    <WebView
      ref={ref}
      originWhitelist={['*']}
      source={{ html }}
      javaScriptEnabled
      allowFileAccess={false}
      mediaPlaybackRequiresUserAction={false}
      style={{ width: '100%', aspectRatio, maxHeight: 560, backgroundColor: '#000', borderRadius: 12 }}
      onShouldStartLoadWithRequest={(r) => r.url.startsWith('about:') || r.url.startsWith('data:')}
      onMessage={(e) => {
        let m: any; try { m = JSON.parse(e.nativeEvent.data); } catch { return; }
        if (m.type === 'ready') ev.onReady?.(m.seconds);
        else if (m.type === 'progress') ev.onProgress?.(m.p);
        else if (m.type === 'chunk') { if (m.i === 0) parts.current = []; parts.current[m.i] = m.data; }
        else if (m.type === 'done') { ev.onFile?.(parts.current.join(''), m.mime); parts.current = []; }
        else if (m.type === 'error') ev.onError?.(m.message);
      }}
    />
  );
}
