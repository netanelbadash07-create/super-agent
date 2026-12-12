import React from 'react';
import { sandboxHtml } from './sandbox';

export function AppPreview({ html, projectId, version }: { html: string; projectId: number; version: number }) {
  return React.createElement('iframe', {
    key: `${projectId}-${version}`, srcDoc: sandboxHtml(html), sandbox: 'allow-scripts allow-forms allow-modals', title: 'תצוגה מקדימה',
    style: { flex: 1, width: '100%', height: '100%', minHeight: 520, border: 0, background: '#fff', borderRadius: 12 },
  });
}
