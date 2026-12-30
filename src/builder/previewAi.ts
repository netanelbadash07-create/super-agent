export const PREVIEW_AI_CHANNEL = 'super-agent-preview-ai';
export const PREVIEW_AI_MAX_PROMPT_CHARS = 2000;
export const PREVIEW_AI_MAX_ENVELOPE_CHARS = 2400;
export const PREVIEW_AI_MAX_REPLY_CHARS = 3000;
export const PREVIEW_AI_MAX_REQUESTS_PER_MINUTE = 5;

export interface PreviewAiRequest {
  channel: typeof PREVIEW_AI_CHANNEL;
  type: 'request';
  requestId: string;
  prompt: string;
}

export interface PreviewAiReply {
  channel: typeof PREVIEW_AI_CHANNEL;
  type: 'reply';
  requestId: string;
  text?: string;
  error?: string;
}

export type PreviewAiHandler = (request: PreviewAiRequest) => Promise<PreviewAiReply>;

/** Parse only a small, plain-text request from the isolated generated-app preview. */
export function parsePreviewAiRequest(value: unknown): PreviewAiRequest | null {
  if (!value || typeof value !== 'object') return null;
  const message = value as Record<string, unknown>;
  if (message.channel !== PREVIEW_AI_CHANNEL || message.type !== 'request') return null;
  if (typeof message.requestId !== 'string' || !/^sa-[A-Za-z0-9_-]{1,80}$/.test(message.requestId)) return null;
  if (typeof message.prompt !== 'string') return null;
  const prompt = message.prompt.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (!prompt || prompt.length > PREVIEW_AI_MAX_PROMPT_CHARS) return null;
  return { channel: PREVIEW_AI_CHANNEL, type: 'request', requestId: message.requestId, prompt };
}

/** Reject oversized native WebView payloads before JSON parsing allocates an object graph. */
export function parsePreviewAiEnvelope(value: unknown): PreviewAiRequest | null {
  if (typeof value !== 'string' || value.length > PREVIEW_AI_MAX_ENVELOPE_CHARS) return null;
  try { return parsePreviewAiRequest(JSON.parse(value)); } catch { return null; }
}

/** Inline JSON in a WebView script without allowing a reply to terminate its script element. */
function safeScriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function nativePreviewAiReplyScript(reply: PreviewAiReply): string {
  return `window.__saPreviewAiReply&&window.__saPreviewAiReply(${safeScriptJson(reply)});true;`;
}

/**
 * This code is injected into the preview host's isolated document, never into exported files.
 * Generated apps can call window.SuperAgentAI.ask(text). Requests are routed to the host
 * through postMessage; CSP continues to deny direct network connections from the preview.
 */
export const PREVIEW_AI_BRIDGE_SCRIPT = `(function(){
  'use strict';
  var channel='${PREVIEW_AI_CHANNEL}';
  var pending=Object.create(null);
  var serial=0;
  function finish(message){
    if(!message||message.channel!==channel||message.type!=='reply'||typeof message.requestId!=='string')return;
    var task=pending[message.requestId];
    if(!task)return;
    clearTimeout(task.timer);
    delete pending[message.requestId];
    if(typeof message.error==='string'&&message.error){task.reject(new Error(message.error.slice(0,300)));return;}
    if(typeof message.text!=='string'){task.reject(new Error('תשובת ה-AI אינה תקינה'));return;}
    task.resolve(message.text.slice(0,${PREVIEW_AI_MAX_REPLY_CHARS}));
  }
  window.__saPreviewAiReply=finish;
  window.SuperAgentAI=Object.freeze({ask:function(prompt){
    if(typeof prompt!=='string'||!prompt.trim()||prompt.trim().length>${PREVIEW_AI_MAX_PROMPT_CHARS})return Promise.reject(new Error('יש להזין שאלה קצרה, עד ${PREVIEW_AI_MAX_PROMPT_CHARS} תווים.'));
    var id='sa-'+Date.now()+'-'+(++serial);
    return new Promise(function(resolve,reject){
      var timer=setTimeout(function(){delete pending[id];reject(new Error('הבקשה לתשובת AI הסתיימה בזמן.'));},30000);
      var task={resolve:resolve,reject:reject,timer:timer};
      pending[id]=task;
      var message={channel:channel,type:'request',requestId:id,prompt:prompt.trim()};
      try{
        if(window.ReactNativeWebView&&typeof window.ReactNativeWebView.postMessage==='function')window.ReactNativeWebView.postMessage(JSON.stringify(message));
        else if(window.parent&&window.parent!==window&&typeof MessageChannel==='function'){
          var ports=new MessageChannel();task.port=ports.port1;ports.port1.onmessage=function(portEvent){finish(portEvent.data);};
          if(typeof ports.port1.start==='function')ports.port1.start();
          window.parent.postMessage(JSON.stringify(message),'*',[ports.port2]);
        }
        else throw new Error('תשובת AI זמינה רק בתצוגה המקדימה של SUPER AGENT.');
      }catch(error){clearTimeout(timer);delete pending[id];if(task.port)task.port.close();reject(error);}
    });
  }});
})();`;

export const PREVIEW_AI_BRIDGE_TAG = `<script>${PREVIEW_AI_BRIDGE_SCRIPT}</script>`;
