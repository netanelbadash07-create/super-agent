// Web previews are sandboxed (opaque-origin) and never share SUPER AGENT's storage.
// The host hydrates a per-project snapshot and accepts only bounded storage updates.
export const PREVIEW_STORAGE_CHANNEL = 'super-agent-preview-storage';
export const PREVIEW_STORAGE_MAX_ITEMS = 100;
export const PREVIEW_STORAGE_MAX_KEY_CHARS = 200;
export const PREVIEW_STORAGE_MAX_VALUE_CHARS = 100_000;
export const PREVIEW_STORAGE_MAX_TOTAL_CHARS = 200_000;

export type PreviewStorageMessage =
  | { channel: typeof PREVIEW_STORAGE_CHANNEL; type: 'set'; key: string; value: string }
  | { channel: typeof PREVIEW_STORAGE_CHANNEL; type: 'remove'; key: string }
  | { channel: typeof PREVIEW_STORAGE_CHANNEL; type: 'clear' };

export function previewStorageKey(projectId: number): string {
  const id = Number.isSafeInteger(projectId) && projectId > 0 ? projectId : 0;
  return `super-agent-preview:v1:${id}`;
}

export function normalizePreviewStorage(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result: Record<string, string> = Object.create(null);
  let total = 0;
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (Object.keys(result).length >= PREVIEW_STORAGE_MAX_ITEMS) break;
    if (!key || key.length > PREVIEW_STORAGE_MAX_KEY_CHARS || typeof item !== 'string' || item.length > PREVIEW_STORAGE_MAX_VALUE_CHARS) continue;
    const size = key.length + item.length;
    if (total + size > PREVIEW_STORAGE_MAX_TOTAL_CHARS) continue;
    Object.defineProperty(result, key, { value: item, writable: true, enumerable: true, configurable: true });
    total += size;
  }
  return result;
}

export function updatePreviewStorage(current: Record<string, string>, value: unknown): Record<string, string> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const message = value as Record<string, unknown>;
  if (message.channel !== PREVIEW_STORAGE_CHANNEL) return null;
  if (message.type === 'clear') return {};
  if ((message.type !== 'set' && message.type !== 'remove') || typeof message.key !== 'string' || !message.key || message.key.length > PREVIEW_STORAGE_MAX_KEY_CHARS) return null;
  const next: Record<string, string> = Object.assign(Object.create(null), normalizePreviewStorage(current));
  if (message.type === 'remove') {
    delete next[message.key];
    return next;
  }
  if (typeof message.value !== 'string' || message.value.length > PREVIEW_STORAGE_MAX_VALUE_CHARS) return null;
  Object.defineProperty(next, message.key, { value: message.value, writable: true, enumerable: true, configurable: true });
  const normalized = normalizePreviewStorage(next);
  // Reject rather than silently evicting a different key when quota is exceeded.
  return Object.prototype.hasOwnProperty.call(normalized, message.key) && normalized[message.key] === message.value ? normalized : null;
}

function scriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function sandboxHtml(html: string, initialStorage: Record<string, string> = {}): string {
  const seed = scriptJson(normalizePreviewStorage(initialStorage));
  const shim = `<script>(function(){'use strict';var channel='${PREVIEW_STORAGE_CHANNEL}';var data=${seed};var session={};function makeStore(map,persist){return{getItem:function(k){k=String(k);return Object.prototype.hasOwnProperty.call(map,k)?map[k]:null},setItem:function(k,v){k=String(k);v=String(v);if(!k||k.length>200||v.length>100000)return;map[k]=v;if(persist)parent.postMessage({channel:channel,type:'set',key:k,value:v},'*')},removeItem:function(k){k=String(k);delete map[k];if(persist)parent.postMessage({channel:channel,type:'remove',key:k},'*')},clear:function(){map={};if(persist)parent.postMessage({channel:channel,type:'clear'},'*')},key:function(i){return Object.keys(map)[i]||null},get length(){return Object.keys(map).length}}}try{Object.defineProperty(window,'localStorage',{value:makeStore(data,true),configurable:true})}catch(e){}try{Object.defineProperty(window,'sessionStorage',{value:makeStore(session,false),configurable:true})}catch(e){}})();</script>`;
  return /<head[^>]*>/i.test(html) ? html.replace(/<head([^>]*)>/i, `<head$1>${shim}`) : shim + html;
}
