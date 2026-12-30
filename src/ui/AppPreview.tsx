import React, { useRef } from 'react';
import { WebView, type WebViewMessageEvent, type WebViewNavigation } from 'react-native-webview';
import { isPreviewNavigationAllowed } from '../builder/files';
import { nativePreviewAiReplyScript, parsePreviewAiEnvelope, type PreviewAiHandler, type PreviewAiReply, type PreviewAiRequest } from '../builder/previewAi';

/** Isolated live preview. The only host bridge is a validated, user-approved AI request. */
export function AppPreview({ html, projectId, version, onAiRequest }: { html: string; projectId: number; version: number; onAiRequest: PreviewAiHandler }) {
  const webView = useRef<WebView<any>>(null);
  const base = `https://p${projectId}.superagent.invalid/`;
  const onMessage = (event: WebViewMessageEvent) => {
    const request = parsePreviewAiEnvelope(event.nativeEvent.data);
    if (!request) return;
    void onAiRequest(request).then((reply) => {
      webView.current?.injectJavaScript(nativePreviewAiReplyScript(reply));
    }).catch(() => {
      const reply: PreviewAiReply = { channel: 'super-agent-preview-ai', type: 'reply', requestId: request!.requestId, error: 'בקשת ה-AI נכשלה.' };
      webView.current?.injectJavaScript(nativePreviewAiReplyScript(reply));
    });
  };
  return (
    <WebView<any>
      ref={webView}
      key={`${projectId}-${version}`}
      originWhitelist={['*']}
      source={{ html, baseUrl: base }}
      javaScriptEnabled domStorageEnabled
      setSupportMultipleWindows={false}
      allowFileAccess={false}
      style={{ flex: 1, backgroundColor: '#fff' }}
      onMessage={onMessage}
      onShouldStartLoadWithRequest={(r: WebViewNavigation) => isPreviewNavigationAllowed(r.url, base)}
    />
  );
}
