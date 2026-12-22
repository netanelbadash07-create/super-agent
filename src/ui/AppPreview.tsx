import React from 'react';
import { WebView } from 'react-native-webview';
import { isPreviewNavigationAllowed } from '../builder/files';

/** Live preview of a generated app, isolated per project (own origin, no file access, no bridge). */
export function AppPreview({ html, projectId, version }: { html: string; projectId: number; version: number }) {
  const base = `https://p${projectId}.superagent.invalid/`;
  return (
    <WebView
      key={`${projectId}-${version}`}
      originWhitelist={['*']}
      source={{ html, baseUrl: base }}
      javaScriptEnabled domStorageEnabled
      setSupportMultipleWindows={false}
      allowFileAccess={false}
      style={{ flex: 1, backgroundColor: '#fff' }}
      onShouldStartLoadWithRequest={(r) => {
        return isPreviewNavigationAllowed(r.url, base);
      }}
    />
  );
}
