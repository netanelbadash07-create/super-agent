import React from 'react';

export function SvgView({ svg, aspect = 1.6 }: { svg: string; aspect?: number }) {
  return React.createElement('img', { src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, alt: 'תרשים', style: { width: '100%', aspectRatio: String(aspect), borderRadius: 8, background: '#06150F' } });
}
