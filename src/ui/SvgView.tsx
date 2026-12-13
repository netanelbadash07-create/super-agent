import React from 'react';
import { WebView } from 'react-native-webview';

/** Shows an SVG drawing (a chart). No scripts, no network. */
export function SvgView({ svg, aspect = 1.6 }: { svg: string; aspect?: number }) {
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;background:#06150F}svg{width:100%;height:auto;display:block}</style></head><body>${svg}</body></html>`;
  return <WebView originWhitelist={['about:blank']} source={{ html }} javaScriptEnabled={false} scrollEnabled={false} style={{ width: '100%', aspectRatio: aspect, backgroundColor: '#06150F', borderRadius: 8 }} onShouldStartLoadWithRequest={(r) => r.url.startsWith('about:')} />;
}
