// Short videos from a free description, made for free on the phone itself.
// The agent writes a storyboard (scenes, captions, picture descriptions); each scene gets a picture from the
// free picture service when it can be reached, or a colored background when it cannot. The video plays in the
// app from the storyboard, and "save as a video file" records it on the phone to a WebM file. With a Pollinations key each
// scene also gets a spoken line, which plays with the scene and is mixed into the saved file.
import type { AiEngine } from '../ai/gemini';
import { extractJson } from '../lib/json';

export interface Scene { text: string; imagePrompt: string; seconds: number; imageId?: number | null; audioId?: number | null }
export interface Storyboard { title: string; scenes: Scene[]; palette: { bg: string; fg: string; accent: string }; vertical: boolean }

const HEX = /^#[0-9a-fA-F]{6}$/;
export const MAX_VIDEO_SECONDS = 60;
export const totalSeconds = (s: Storyboard) => s.scenes.reduce((n, x) => n + x.seconds, 0);

/** A storyboard from JSON text, or null when it is not one. Fixes what can be fixed (lengths, colors). */
export function parseStoryboard(text: string): Storyboard | null {
  let j: any;
  try { j = typeof text === 'string' ? JSON.parse(text) : text; } catch { j = extractJson(text); }
  if (!j || !Array.isArray(j.scenes)) return null;
  const scenes: Scene[] = j.scenes
    .map((s: any) => ({
      text: String(s?.text ?? '').trim().slice(0, 140),
      imagePrompt: String(s?.imagePrompt ?? s?.image_prompt ?? s?.text ?? '').trim().slice(0, 300),
      seconds: Math.max(2, Math.min(10, Math.round(Number(s?.seconds) || 4))),
      imageId: Number.isInteger(s?.imageId) ? s.imageId : null,
      audioId: Number.isInteger(s?.audioId) ? s.audioId : null,
    }))
    .filter((s: Scene) => s.text || s.imagePrompt)
    .slice(0, 12);
  if (!scenes.length) return null;
  // Keep the whole video within the limit by shortening the scenes evenly.
  let total = scenes.reduce((n, s) => n + s.seconds, 0);
  while (total > MAX_VIDEO_SECONDS) { for (const s of scenes) if (s.seconds > 2 && total > MAX_VIDEO_SECONDS) { s.seconds--; total--; } }
  const p = j.palette ?? {};
  return {
    title: String(j.title ?? 'סרטון').trim().slice(0, 80) || 'סרטון',
    scenes,
    palette: { bg: HEX.test(p.bg) ? p.bg : '#0f172a', fg: HEX.test(p.fg) ? p.fg : '#ffffff', accent: HEX.test(p.accent) ? p.accent : '#f59e0b' },
    vertical: j.vertical !== false,
  };
}

/** When the model cannot be reached: one scene per sentence of her own description, so a video is always made. */
export function fallbackStoryboard(description: string, seconds = 20): Storyboard {
  const parts = description.split(/(?<=[.!?\n])\s+|[,،;]\s+/).map((x) => x.trim()).filter(Boolean).slice(0, 6);
  const list = parts.length ? parts : [description.trim() || 'סרטון'];
  const per = Math.max(2, Math.min(8, Math.round(seconds / list.length)));
  return parseStoryboard(JSON.stringify({ title: list[0].slice(0, 40), scenes: list.map((t) => ({ text: t, imagePrompt: t, seconds: per })) }))!;
}

/** The agent's storyboard for a short video. Never throws: a model failure gives the fallback storyboard and a note. */
export async function planVideo(engine: AiEngine, description: string, seconds = 20): Promise<{ storyboard: Storyboard; note: string }> {
  const secs = Math.max(6, Math.min(MAX_VIDEO_SECONDS, Math.round(seconds)));
  try {
    const res = await engine.generate({
      json: true, temperature: 0.7, maxOutputTokens: 2500,
      system: 'אתה במאי של סרטונים קצרים לטלפון. כותב בעברית, קצר וברור.',
      contents: [{ role: 'user', parts: [{ text: `תכנן סרטון קצר של כ־${secs} שניות לפי הבקשה: "${description}"
לכל סצנה: כתובית קצרה בעברית שתופיע על המסך (עד 12 מילים), תיאור תמונה באנגלית לשירות יצירת תמונות, ומשך בשניות (2 עד 8).
החזר JSON בלבד: {"title": "...", "palette": {"bg": "#hex", "fg": "#hex", "accent": "#hex"}, "vertical": true, "scenes": [{"text": "...", "imagePrompt": "...", "seconds": 4}]}` }] }],
    });
    const sb = parseStoryboard(res.text);
    if (sb) return { storyboard: sb, note: `תסריט של ${sb.scenes.length} סצנות, ${totalSeconds(sb)} שניות` };
    return { storyboard: fallbackStoryboard(description, secs), note: 'המודל לא החזיר תסריט תקין, אז הסרטון נבנה ישר מהתיאור שלך' };
  } catch (e: any) {
    return { storyboard: fallbackStoryboard(description, secs), note: `אין כרגע חיבור למודל (${String(e?.hebrew ?? e?.message ?? e).slice(0, 80)}), אז הסרטון נבנה ישר מהתיאור שלך` };
  }
}

const esc = (s: string) => JSON.stringify(s).replace(/</g, '\\u003c');

/** A self-contained page that plays the storyboard on a canvas, and can record it to a WebM file.
 *  It reports back with messages: {type:'ready'}, {type:'progress', p}, {type:'chunk', i, n, data}, {type:'done', mime, size}, {type:'error', message}. */
export function videoPlayerHtml(sb: Storyboard, images: Record<number, string>, audios: Record<number, string> = {}): string {
  const data = { ...sb, scenes: sb.scenes.map((s) => ({ ...s, image: s.imageId != null ? images[s.imageId] ?? null : null, audio: s.audioId != null ? audios[s.audioId] ?? null : null })) };
  return `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;background:#000;height:100%;overflow:hidden}canvas{display:block;margin:0 auto;max-width:100%;max-height:100%}</style></head><body>
<canvas id="c"></canvas>
<script>
var SB=${esc(JSON.stringify(data))};SB=JSON.parse(SB);
var W=SB.vertical?720:1280,H=SB.vertical?1280:720,FADE=0.5,TITLE=1.5;
var c=document.getElementById('c');c.width=W;c.height=H;var g=c.getContext('2d');
function fit(){var r=Math.min(innerWidth/W,innerHeight/H);c.style.width=(W*r)+'px';c.style.height=(H*r)+'px';}fit();addEventListener('resize',fit);
function send(m){m=JSON.stringify(m);if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(m);else if(window.parent!==window)window.parent.postMessage(m,'*');}
var imgs=SB.scenes.map(function(s){if(!s.image)return null;var i=new Image();i.src=s.image;return i;});
var starts=[],TOTAL=0;function layout(){starts=[];var t0=TITLE;SB.scenes.forEach(function(s){starts.push(t0);t0+=s.seconds;});TOTAL=t0;}layout();
var AC=null,bufs=[],recDest=null,cur=-1,src=null;
function b64buf(d){var b=atob(d.split(',')[1]||''),u=new Uint8Array(b.length);for(var k=0;k<b.length;k++)u[k]=b.charCodeAt(k);return u.buffer;}
function loadAudio(){if(!SB.scenes.some(function(s){return s.audio;}))return Promise.resolve();try{AC=new (window.AudioContext||window.webkitAudioContext)();}catch(e){return Promise.resolve();}
 return Promise.all(SB.scenes.map(function(s,i){if(!s.audio)return null;return new Promise(function(r){try{AC.decodeAudioData(b64buf(s.audio),function(b){bufs[i]=b;s.seconds=Math.max(s.seconds,Math.ceil((b.duration+0.4)*10)/10);r();},function(){r();});}catch(e){r();}});})).then(layout);}
function stopVoice(){try{if(src)src.stop();}catch(e){}src=null;}
function voice(i){if(!AC||!bufs[i])return;stopVoice();try{if(AC.state==='suspended')AC.resume();src=AC.createBufferSource();src.buffer=bufs[i];src.connect(AC.destination);if(recDest)src.connect(recDest);src.start();}catch(e){}}
function wrap(text,maxW){var words=text.split(/\\s+/),lines=[],cur='';words.forEach(function(w){var t=cur?cur+' '+w:w;if(g.measureText(t).width>maxW&&cur){lines.push(cur);cur=w;}else cur=t;});if(cur)lines.push(cur);return lines.slice(0,4);}
function hue(hex,deg){var r=parseInt(hex.slice(1,3),16)/255,gg=parseInt(hex.slice(3,5),16)/255,b=parseInt(hex.slice(5,7),16)/255,mx=Math.max(r,gg,b),mn=Math.min(r,gg,b),h=0,l=(mx+mn)/2,d=mx-mn,s=d?d/(1-Math.abs(2*l-1)):0;if(d){h=mx===r?((gg-b)/d)%6:mx===gg?(b-r)/d+2:(r-gg)/d+4;h*=60;}return 'hsl('+((h+deg+360)%360)+','+Math.round(s*100)+'%,'+Math.round(l*100)+'%)';}
function bg(alpha,k,img,n){g.globalAlpha=alpha;if(img&&img.complete&&img.naturalWidth){var z=1.05+0.08*k,iw=img.naturalWidth,ih=img.naturalHeight,s=Math.max(W/iw,H/ih)*z;g.drawImage(img,(W-iw*s)/2-20*k,(H-ih*s)/2,iw*s,ih*s);}else{var sh=(n||0)*47,gr=g.createLinearGradient(W*k*0.3,0,W*(0.6+0.4*k),H);gr.addColorStop(0,hue(SB.palette.bg,sh));gr.addColorStop(1,hue(SB.palette.accent,sh));g.fillStyle=gr;g.fillRect(0,0,W,H);g.fillStyle='rgba(255,255,255,0.06)';for(var q=0;q<5;q++){g.beginPath();g.arc(W*((q*0.23+k*0.2+(n||0)*0.13)%1),H*((q*0.37+0.1)%1),W*(0.12+q*0.03),0,7);g.fill();}}g.globalAlpha=1;}
function caption(text,alpha){if(!text)return;g.globalAlpha=alpha;var fs=Math.round(W*0.06);g.font='bold '+fs+'px sans-serif';g.direction='rtl';g.textAlign='center';var lines=wrap(text,W*0.84),lh=fs*1.3,h=lines.length*lh+fs,y=H-h-H*0.08;g.fillStyle='rgba(0,0,0,0.55)';g.fillRect(W*0.05,y,W*0.9,h);g.fillStyle=SB.palette.fg;lines.forEach(function(l,i){g.fillText(l,W/2,y+fs*0.9+i*lh+fs*0.3);});g.globalAlpha=1;}
function frame(t){g.clearRect(0,0,W,H);
 if(t<TITLE){bg(1,t/TITLE,null);g.fillStyle=SB.palette.fg;var fs=Math.round(W*0.085);g.font='bold '+fs+'px sans-serif';g.direction='rtl';g.textAlign='center';var a=Math.min(1,t/0.4);g.globalAlpha=a;wrap(SB.title,W*0.86).forEach(function(l,i){g.fillText(l,W/2,H*0.45+i*fs*1.25);});g.globalAlpha=1;return;}
 var i=0;while(i<starts.length-1&&t>=starts[i+1])i++;var local=t-starts[i],dur=SB.scenes[i].seconds,k=Math.min(1,local/dur);
 if(i!==cur){cur=i;voice(i);}bg(1,k,imgs[i],i+1);caption(SB.scenes[i].text,Math.min(1,local/FADE));
 if(i>0&&local<FADE){var p=SB.scenes[i-1];g.globalAlpha=1-local/FADE;bg(1-local/FADE,1,imgs[i-1],i);caption(p.text,1-local/FADE);g.globalAlpha=1;}
 g.fillStyle=SB.palette.accent;g.fillRect(0,H-8,W*(t/TOTAL),8);}
var playing=false,start=0,raf=0,recording=false;
function sched(f){return recording?setTimeout(function(){f(performance.now());},33):requestAnimationFrame(f);}
function unsched(){cancelAnimationFrame(raf);clearTimeout(raf);}
function loop(now){var t=(now-start)/1000;if(t>=TOTAL){frame(TOTAL-0.001);playing=false;stopVoice();if(window.__onEnd)window.__onEnd();return;}frame(t);raf=sched(loop);}
function play(){unsched();stopVoice();cur=-1;if(AC&&AC.state==='suspended'){try{AC.resume();}catch(e){}}playing=true;start=performance.now();raf=sched(loop);}
c.addEventListener('click',play);
addEventListener('message',function(e){var m=e.data;try{m=typeof m==='string'?JSON.parse(m):m;}catch(x){}if(m&&m.cmd==='record')record();if(m&&m.cmd==='play')play();});
document.addEventListener('message',function(e){var m;try{m=JSON.parse(e.data);}catch(x){}if(m&&m.cmd==='record')record();});
function record(){try{
 var withSound=!!(AC&&bufs.some(function(b){return b;}));var types=(withSound?['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus']:[]).concat(['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm']),type=types.find(function(x){return window.MediaRecorder&&MediaRecorder.isTypeSupported(x);});
 if(!type||!c.captureStream){send({type:'error',message:'המכשיר לא תומך בשמירת סרטון לקובץ. הסרטון עדיין מתנגן כאן.'});return;}
 var stream=c.captureStream(30);if(withSound){try{recDest=AC.createMediaStreamDestination();stream=new MediaStream(stream.getVideoTracks().concat(recDest.stream.getAudioTracks()));}catch(e){recDest=null;}}
 var chunks=[],rec=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:2500000});
 rec.ondataavailable=function(e){if(e.data&&e.data.size)chunks.push(e.data);};
 rec.onstop=function(){var blob=new Blob(chunks,{type:'video/webm'});var fr=new FileReader();fr.onload=function(){var s=String(fr.result).split(',')[1]||'',N=400000,n=Math.ceil(s.length/N);for(var k=0;k<n;k++)send({type:'chunk',i:k,n:n,data:s.slice(k*N,(k+1)*N)});send({type:'done',mime:'video/webm',size:blob.size});};fr.readAsDataURL(blob);};
 var tick=setInterval(function(){send({type:'progress',p:Math.min(1,(performance.now()-start)/1000/TOTAL)});},500);
 window.__onEnd=function(){clearInterval(tick);window.__onEnd=null;recording=false;recDest=null;setTimeout(function(){rec.stop();},200);};
 recording=true;rec.start(500);play();
}catch(e){send({type:'error',message:String(e&&e.message||e)});}}
window.__record=record;window.__play=play;
Promise.all(imgs.map(function(i){return i?new Promise(function(r){if(i.complete)r();else{i.onload=r;i.onerror=r;}}):null;}).concat([loadAudio()])).then(function(){frame(0.01);send({type:'ready',seconds:TOTAL,sound:bufs.some(function(b){return b;})});play();});
</script></body></html>`;
}

/** One picture per scene that has none yet, from the free picture service. Pictures it cannot get are left as colors.
 *  The free service takes one picture at a time, so a wait between pictures is built in. */
export async function addScenePictures(sb: Storyboard, makeImage: (prompt: string) => Promise<number>, opts: { waitMs?: number; sleep?: (ms: number) => Promise<void>; onProgress?: (done: number, total: number) => void; isCancelled?: () => boolean } = {}): Promise<{ storyboard: Storyboard; added: number; failed: string[] }> {
  const wait = opts.waitMs ?? 46_000, sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const todo = sb.scenes.map((s, i) => ({ s, i })).filter(({ s }) => s.imageId == null && s.imagePrompt);
  const scenes = sb.scenes.map((s) => ({ ...s }));
  let added = 0; const failed: string[] = [];
  for (let k = 0; k < todo.length; k++) {
    if (opts.isCancelled?.()) break;
    if (k > 0) await sleep(wait);
    try { scenes[todo[k].i].imageId = await makeImage(todo[k].s.imagePrompt); added++; } catch (e: any) { failed.push(String(e?.message ?? e)); if (/חסום|אין חיבור/.test(String(e?.message))) break; }
    opts.onProgress?.(k + 1, todo.length);
  }
  return { storyboard: { ...sb, scenes }, added, failed };
}

/** A spoken line for every scene that has a caption and no sound yet. Lines it cannot get are left silent. */
export async function addSceneVoices(sb: Storyboard, makeAudio: (text: string) => Promise<number>, opts: { onProgress?: (done: number, total: number) => void; isCancelled?: () => boolean } = {}): Promise<{ storyboard: Storyboard; added: number; failed: string[] }> {
  const scenes = sb.scenes.map((s) => ({ ...s }));
  const todo = scenes.map((s, i) => ({ s, i })).filter(({ s }) => s.audioId == null && s.text);
  let added = 0; const failed: string[] = [];
  for (let k = 0; k < todo.length; k++) {
    if (opts.isCancelled?.()) break;
    try { scenes[todo[k].i].audioId = await makeAudio(todo[k].s.text); added++; } catch (e: any) { failed.push(String(e?.message ?? e)); if (/נדחה|חסום|אין חיבור|נגמרה|מוסיפים מפתח/.test(String(e?.message))) break; }
    opts.onProgress?.(k + 1, todo.length);
  }
  return { storyboard: { ...sb, scenes }, added, failed };
}
