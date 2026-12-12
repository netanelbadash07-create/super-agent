import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import { registerQaHost, onQaSettled, type QaRequest } from '../core/qa';

/** Hidden, isolated browser that runs generated apps with the QA harness. One test at a time. */
export function QaHost() {
  const [queue, setQueue] = useState<QaRequest[]>([]);
  useEffect(() => {
    registerQaHost((req) => setQueue((q) => [...q, req]));
    onQaSettled(() => setQueue((q) => q.filter((r) => !r.done())));
    return () => { registerQaHost(null); onQaSettled(null); };
  }, []);
  const cur = queue[0];
  if (!cur) return null;
  const finish = (r: any) => { cur.resolve(r); };
  return (
    <View pointerEvents="none" style={{ position: 'absolute', width: 360, height: 640, left: -2000, top: 0, opacity: 0 }}>
      <WebView
        key={cur.id}
        originWhitelist={['*']}
        source={{ html: cur.html, baseUrl: `https://qa${cur.id}.superagent.invalid/` }}
        javaScriptEnabled domStorageEnabled
        setSupportMultipleWindows={false}
        allowFileAccess={false}
        onShouldStartLoadWithRequest={(r) => r.url.startsWith('about:') || r.url.includes('.superagent.invalid')}
        onMessage={(e) => { try { const m = JSON.parse(e.nativeEvent.data); if (m.type === 'qa') finish(m.result); } catch { /* ignore */ } }}
        onError={() => finish(null)}
      />
    </View>
  );
}
