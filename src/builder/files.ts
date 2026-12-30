// App Studio file rules: what a generated project may contain, how it is parsed from
// the model's answer, checked, and bundled into one HTML page for the isolated preview.

export interface GenFile { path: string; content: string }

export const LIMITS = { maxFiles: 25, maxFileBytes: 250_000, maxTotalBytes: 1_200_000 };

/** Count UTF-8 bytes rather than UTF-16 code units so Hebrew and emoji respect size limits. */
export function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    bytes += code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;
  }
  return bytes;
}
const PATH_RE = /^(?!.*\.\.)[a-z0-9][a-z0-9_\-/]*\.(html|css|js|json|md|svg|txt)$/i;

export function isAllowedPath(p: string): boolean {
  if (!PATH_RE.test(p) || p.startsWith('/')) return false;
  const segments = p.split('/');
  return segments.length <= 3 && segments.every((segment) => segment.length > 0 && segment !== '.' && segment !== '..') && !segments[segments.length - 1].startsWith('.');
}

/** Parse "=== FILE: path ===\n...\n=== END FILE ===" blocks. Tolerates code fences inside a block. */
export function parseFileBlocks(text: string): GenFile[] {
  const out: GenFile[] = [];
  const re = /===\s*FILE:\s*([^\n=]+?)\s*===\s*\n([\s\S]*?)\n?===\s*END FILE\s*===/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    let content = m[2];
    const fence = content.match(/^\s*```[a-z]*\n([\s\S]*?)\n```\s*$/i);
    if (fence) content = fence[1];
    out.push({ path: m[1].trim().replace(/^\.?\//, ''), content });
  }
  return out;
}

export interface StaticIssue { severity: 'critical' | 'major' | 'minor'; file: string; message: string }

export function staticCheck(files: GenFile[]): StaticIssue[] {
  const issues: StaticIssue[] = [];
  const byPath = new Map(files.map((f) => [f.path, f]));
  const seenPaths = new Set<string>();
  let total = 0;
  if (files.length > LIMITS.maxFiles) issues.push({ severity: 'critical', file: '*', message: `יותר מדי קבצים (${files.length})` });
  for (const f of files) {
    const normalizedPath = f.path.toLowerCase();
    if (seenPaths.has(normalizedPath)) issues.push({ severity: 'critical', file: f.path, message: 'נתיב קובץ מופיע יותר מפעם אחת' });
    seenPaths.add(normalizedPath);
    const fileBytes = utf8ByteLength(f.content);
    total += fileBytes;
    if (!isAllowedPath(f.path)) issues.push({ severity: 'critical', file: f.path, message: 'נתיב קובץ לא מורשה' });
    if (fileBytes > LIMITS.maxFileBytes) issues.push({ severity: 'critical', file: f.path, message: 'קובץ גדול מדי' });
    if (/TODO|\.\.\.\s*(rest|existing|more) of/i.test(f.content)) issues.push({ severity: 'major', file: f.path, message: 'הקובץ נראה חלקי (TODO או קוד חסר)' });
    if (/\.(js|html)$/i.test(f.path) && /\beval\s*\(|new\s+Function\s*\(/.test(f.content)) issues.push({ severity: 'major', file: f.path, message: 'שימוש ב־eval אסור' });
  }
  if (total > LIMITS.maxTotalBytes) issues.push({ severity: 'critical', file: '*', message: 'הפרויקט גדול מדי' });
  const index = byPath.get('index.html');
  if (!index) {
    issues.push({ severity: 'critical', file: 'index.html', message: 'חסר index.html' });
    return issues;
  }
  if (!/<html[\s>]/i.test(index.content) || !/<\/html>/i.test(index.content)) issues.push({ severity: 'critical', file: 'index.html', message: 'מבנה HTML לא שלם' });
  // Inspect actual markup only: comments and inline scripts can contain example strings that are not DOM IDs.
  const markup = index.content
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, '');
  const attributeValue = (match: RegExpMatchArray): string => match[1] ?? match[2] ?? match[3] ?? '';
  // IDs connect in-page navigation, labels and interactive controls; support quoted and valid unquoted HTML attributes.
  const ids = Array.from(markup.matchAll(/\sid\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+))/gi), (m) => attributeValue(m)).filter(Boolean);
  const idCounts = new Map<string, number>();
  for (const id of ids) idCounts.set(id, (idCounts.get(id) ?? 0) + 1);
  for (const [id, count] of idCounts) {
    if (count > 1) issues.push({ severity: 'major', file: 'index.html', message: `מזהה HTML כפול "${id}" מופיע ${count} פעמים ועלול לשבור ניווט וקישור בין רכיבים` });
  }
  const knownIds = new Set(ids);
  const fragmentTargets = Array.from(markup.matchAll(/\shref\s*=\s*(?:"#([^"]*)"|'#([^']*)'|#([^\s"'=<>\x60]+))/gi), (m) => attributeValue(m)).filter((id) => id && id !== 'top');
  for (const id of new Set(fragmentTargets)) {
    if (!knownIds.has(id)) issues.push({ severity: 'major', file: 'index.html', message: `קישור ניווט פנימי מפנה ליעד "#${id}" שאינו קיים במסמך` });
  }
  if (!/dir=["']rtl["']/i.test(index.content)) issues.push({ severity: 'minor', file: 'index.html', message: 'חסר dir="rtl"' });
  if (!/name=["']viewport["']/i.test(index.content)) issues.push({ severity: 'minor', file: 'index.html', message: 'חסר viewport לטלפון' });
  for (const ref of localRefs(index.content)) {
    if (!byPath.has(ref)) issues.push({ severity: 'critical', file: 'index.html', message: `הקובץ ${ref} מוזכר אבל לא קיים` });
  }
  if (/<script[^>]+src=["']https?:/i.test(index.content) || /<link[^>]+href=["']https?:[^"']+\.css/i.test(index.content)) {
    issues.push({ severity: 'major', file: 'index.html', message: 'תלות בקבצים מהאינטרנט; האפליקציה צריכה לעבוד גם בלי רשת' });
  }
  return issues;
}

/** Security review of generated app code (rule based, runs on every build and change). Messages say "אבטחה:". */
export function securityCheck(files: GenFile[]): StaticIssue[] {
  const out: StaticIssue[] = [];
  const add = (severity: StaticIssue['severity'], file: string, message: string) => out.push({ severity, file, message: `אבטחה: ${message}` });
  for (const f of files) {
    if (!/\.(js|html|json|css)$/i.test(f.path)) continue;
    const c = f.content;
    if (/AIza[0-9A-Za-z_-]{30,}|\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}|\bgithub_pat_[A-Za-z0-9_]{30,}|\bAKIA[0-9A-Z]{16}\b|\bghp_[A-Za-z0-9]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(c)) add('critical', f.path, 'בקוד יש מפתח סודי. מפתחות לא נכנסים לקוד של אפליקציה');
    if (/\bfetch\s*\(/i.test(c) || /\bXMLHttpRequest\b|\bWebSocket\b|\bsendBeacon\s*\(/i.test(c)) add('major', f.path, 'האפליקציה שולחת או מקבלת מידע מהאינטרנט. אפליקציה מהסטודיו שומרת מידע רק בטלפון');
    if (/<(?:script|link|img|iframe|audio|video|source|object|embed)\b[^>]*?\b(?:src|href|data)\s*=\s*["']\s*(?:https?:)?\x2f\x2f/i.test(c) || /@import\s+(?:url\(\s*)?["']?\s*(?:https?:)?\x2f\x2f/i.test(c) || /url\(\s*["']?\s*(?:https?:)?\x2f\x2f/i.test(c)) add('major', f.path, 'טעינת תמונה, מדיה, סקריפט או סגנון חיצוניים עלולה להיכשל ללא רשת');
    if (/["'`]\s*javascript:/i.test(c)) add('major', f.path, 'קישור javascript: מסוכן');
    if (/document\.write\s*\(/.test(c)) add('major', f.path, 'document.write מאפשר הזרקת קוד');
    if (/\.(innerHTML|outerHTML)\s*\+?=/.test(c) || /insertAdjacentHTML\s*\(/.test(c)) {
      // Do not let an unrelated textContent call hide a separate unsafe HTML sink.
      add('major', f.path, 'מכניסים HTML בלי ניקוי. טקסט שהמשתמשת מקלידה צריך לעבור דרך textContent או פונקציית ניקוי');
    }
    if (/localStorage\.setItem\(\s*["'`][^"'`]*(password|passwd|סיסמ|token|secret)/i.test(c)) add('major', f.path, 'שמירת סיסמה או מפתח ב־localStorage');
    if (/target=["']_blank["'](?![^>]*rel=["'][^"']*noopener)/i.test(c)) add('minor', f.path, 'קישור לחלון חדש בלי rel="noopener"');
    if (/<iframe[^>]+src=["']https?:/i.test(c)) add('major', f.path, 'הטמעת אתר חיצוני');
  }
  return out;
}

export function localRefs(html: string): string[] {
  const refs: string[] = [];
  const re = /<(?:script[^>]+src|link[^>]+href)=["']([^"':]+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const p = m[1].replace(/^\.?\//, '').split('?')[0];
    if (/\.(js|css)$/i.test(p)) refs.push(p);
  }
  return refs;
}

/** Inline local CSS and JS into index.html so the preview needs no file access. */
export function bundle(files: GenFile[], injectHead = ''): string {
  const byPath = new Map(files.map((f) => [f.path, f.content]));
  let html = byPath.get('index.html') ?? '<!doctype html><html><body>חסר index.html</body></html>';
  const safeScript = (s: string) => s.replace(/<\/script/gi, '<\\/script');
  html = html.replace(/<link([^>]*?)href=["']([^"':]+\.css)["']([^>]*)>/gi, (all, _a, href) => {
    const c = byPath.get(String(href).replace(/^\.?\//, ''));
    return c != null ? `<style>\n${c.replace(/<\/style/gi, '<\\/style')}\n</style>` : all;
  });
  html = html.replace(/<script([^>]*?)src=["']([^"':]+\.js)["']([^>]*)>\s*<\/script>/gi, (all, a, src, b) => {
    const c = byPath.get(String(src).replace(/^\.?\//, ''));
    const attrs = `${a} ${b}`.replace(/\s+/g, ' ').replace(/\bdefer\b|\basync\b/gi, '').trim();
    return c != null ? `<script ${attrs}>\n${safeScript(c)}\n</script>` : all;
  });
  const previewPolicy = '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; connect-src \'none\'; img-src \'self\' data: blob:; style-src \'self\' \'unsafe-inline\'; script-src \'self\' \'unsafe-inline\'; font-src \'self\' data:; media-src \'self\' data: blob:; frame-src \'none\'; object-src \'none\'; base-uri \'none\'; form-action \'none\'; worker-src \'none\'">';
  const headInjection = previewPolicy + injectHead;
  html = /<head[^>]*>/i.test(html) ? html.replace(/<head([^>]*)>/i, `<head$1>${headInjection}`) : headInjection + html;
  return html;
}

/** Only the preview's own origin and about:blank may navigate inside the WebView. */
export function isPreviewNavigationAllowed(requestUrl: string, baseUrl: string): boolean {
  if (requestUrl === 'about:blank') return true;
  try { return new URL(requestUrl).origin === new URL(baseUrl).origin; } catch { return false; }
}
/** Script injected first into the test run: records errors and runs a smoke test of the UI. */
export const TEST_HARNESS = `<script>
(function(){
  var R={errors:[],consoleErrors:[],clicked:0,effectiveClicks:0,inertButtons:0,inputs:0,forms:0,storageWrites:0,interactionStorageWrites:0,formStorageWrites:0,storageReadBackFailures:0,storageKeys:0,title:'',textLength:0,buttons:0,viewportWidth:0,overflowPx:0,horizontalOverflow:false,smallTapTargets:0,cssVarCount:0,mediaQueryCount:0,done:false};
  function post(){try{window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify({type:'qa',result:R}));}catch(e){} if(window.__qaDone)window.__qaDone(R);try{if(window.parent&&window.parent!==window)window.parent.postMessage({type:'qa',result:R},'*');}catch(e){}}
  function wait(ms){return new Promise(function(resolve){setTimeout(resolve,ms);});}
  function snapshot(){
    var body=document.body?document.body.innerHTML:'';var stored=[];var controls=[];
    try{for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);stored.push(k+':'+localStorage.getItem(k));}}catch(e){}
    // Live form-control properties do not necessarily update their HTML attributes (checkbox/radio checked state, for example).
    try{Array.prototype.forEach.call(document.querySelectorAll('input,textarea,select,option,details'),function(el){
      controls.push({tag:el.tagName,type:el.type||'',id:el.id||'',name:el.name||'',value:el.value,checked:!!el.checked,selected:!!el.selected,selectedIndex:el.selectedIndex,open:!!el.open,indeterminate:!!el.indeterminate});
    });}catch(e){}
    return window.location.href+'|'+body+'|'+JSON.stringify(controls)+'|'+JSON.stringify(stored);
  }
  try{var originalSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){R.storageWrites++;var result=originalSetItem.call(this,k,v);try{if(this.getItem(k)!==String(v))R.storageReadBackFailures++;}catch(readError){R.storageReadBackFailures++;}return result;};}catch(e){}
  window.addEventListener('error',function(e){R.errors.push(String(e.message||e.error||'error')+(e.lineno?(' @'+e.lineno):''));});
  window.addEventListener('unhandledrejection',function(e){R.errors.push('Unhandled promise: '+String(e.reason&&e.reason.message||e.reason));});
  var ce=console.error;console.error=function(){try{R.consoleErrors.push(Array.prototype.join.call(arguments,' ').slice(0,300));}catch(x){} ce&&ce.apply(console,arguments);};
  window.alert=function(){};window.confirm=function(){return true;};window.prompt=function(){return 'בדיקה';};window.open=function(){return null;};
  async function smoke(){
    try{
      var storageWritesAtStart=R.storageWrites;
      R.title=document.title;R.textLength=(document.body&&document.body.innerText||'').length;
      // Check accessible names, not just visual presence, before exercising controls.
      var hasAccessibleText=function(el){
        if((el.getAttribute('aria-label')||'').trim()||(el.getAttribute('title')||'').trim())return true;
        var refs=(el.getAttribute('aria-labelledby')||'').trim().split(/\s+/).filter(Boolean);
        if(refs.length&&refs.some(function(id){var node=document.getElementById(id);return !!(node&&(node.innerText||node.textContent||'').trim());}))return true;
        return !!((el.innerText||el.textContent||'').trim());
      };
      var labelFor=function(el){
        if(hasAccessibleText(el))return true;
        if(el.id&&Array.prototype.some.call(document.querySelectorAll('label[for]'),function(label){return label.htmlFor===el.id;}))return true;
        return !!(el.closest&&el.closest('label'));
      };
      R.unlabeledInputs=Array.prototype.filter.call(document.querySelectorAll('input:not([type=hidden]):not([type=file]),textarea,select'),function(el){return !labelFor(el);}).length;
      R.unnamedButtons=Array.prototype.filter.call(document.querySelectorAll('button,[role=button]'),function(el){return !hasAccessibleText(el);}).length;
      R.customButtonsWithoutTabindex=Array.prototype.filter.call(document.querySelectorAll('[role=button]'),function(el){var tab=el.getAttribute('tabindex');return tab===null||Number(tab)<0;}).length;
      R.imagesWithoutAlt=Array.prototype.filter.call(document.querySelectorAll('img'),function(el){return !el.hasAttribute('alt');}).length;
      var inputs=document.querySelectorAll('input:not([type=hidden]):not([type=file]),textarea,select');
      inputs.forEach(function(el,i){if(i>30)return;try{
        if(el.tagName==='SELECT'){if(el.options.length>1)el.selectedIndex=1;}
        else if(el.type==='number'||el.type==='range'){el.value='5';}
        else if(el.type==='date'){el.value='2026-12-13';}
        else if(el.type==='checkbox'||el.type==='radio'){el.checked=true;}
        else if(el.type==='email'){el.value='test@example.com';}
        else{el.value='בדיקה';}
        el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));R.inputs++;
      }catch(e){R.errors.push('input: '+e.message);}});
      var btns=Array.prototype.slice.call(document.querySelectorAll('button,[role=button],a[href^="#"],nav a,.tab'));
      R.buttons=btns.length;
      for(var j=0;j<Math.min(btns.length,25);j++){
        var before=snapshot();
        try{btns[j].click();R.clicked++;await wait(100);if(snapshot()!==before)R.effectiveClicks++;else R.inertButtons++;}
        catch(e){R.errors.push('click: '+e.message);}
      }
      var forms=Array.prototype.slice.call(document.querySelectorAll('form'));
      for(var fi=0;fi<Math.min(forms.length,6);fi++){
        var form=forms[fi];var writesBefore=R.storageWrites;
        try{form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));R.forms++;await wait(60);R.formStorageWrites=(R.formStorageWrites||0)+Math.max(0,R.storageWrites-writesBefore);}
        catch(e){R.errors.push('submit: '+e.message);}
      }
      await wait(90);
      R.interactionStorageWrites=Math.max(0,R.storageWrites-storageWritesAtStart);
      try{R.storageKeys=localStorage.length;}catch(e){}
      try{
        R.viewportWidth=window.innerWidth||0;
        var docEl=document.documentElement;
        var sw=docEl?docEl.scrollWidth:0;
        R.overflowPx=(R.viewportWidth>0&&sw>R.viewportWidth+1)?Math.round(sw-R.viewportWidth):0;
        R.horizontalOverflow=R.overflowPx>0;
        var smallTargets=0;
        Array.prototype.forEach.call(document.querySelectorAll('button,[role=button],a[href],input:not([type=hidden]),select,textarea'),function(el){
          var rect=el.getBoundingClientRect?el.getBoundingClientRect():null;
          if(rect&&rect.width>0&&rect.height>0&&(rect.height<36||rect.width<36))smallTargets++;
        });
        R.smallTapTargets=smallTargets;
        var cssText='';
        Array.prototype.forEach.call(document.querySelectorAll('style'),function(st){cssText+=' '+(st.textContent||'');});
        R.cssVarCount=(cssText.match(/--[a-z0-9-]+\\s*:/gi)||[]).length;
        R.mediaQueryCount=(cssText.match(/@media\\b/gi)||[]).length;
      }catch(e){}
    }catch(e){R.errors.push('smoke: '+e.message);}
    R.done=true;post();
  }
  if(document.readyState==='complete')setTimeout(smoke,1200);else window.addEventListener('load',function(){setTimeout(smoke,1200);});
})();
</script>`;

export interface RuntimeReport {
  errors: string[]; consoleErrors: string[]; clicked: number; inputs: number; forms: number;
  title: string; textLength: number; buttons: number; done: boolean;
  effectiveClicks?: number; inertButtons?: number; storageWrites?: number; interactionStorageWrites?: number; formStorageWrites?: number; storageKeys?: number; storageReadBackFailures?: number;
  unlabeledInputs?: number; unnamedButtons?: number; imagesWithoutAlt?: number; customButtonsWithoutTabindex?: number;
  viewportWidth?: number; overflowPx?: number; horizontalOverflow?: boolean; smallTapTargets?: number; cssVarCount?: number; mediaQueryCount?: number;
}

export function runtimeIssues(r: RuntimeReport | null): StaticIssue[] {
  if (!r) return [{ severity: 'critical', file: '*', message: 'הבדיקה בזמן ריצה לא הסתיימה (האפליקציה נתקעה או לא נטענה)' }];
  if (!r.done) return [{ severity: 'critical', file: '*', message: 'בדיקת זמן הריצה החזירה דוח חלקי בלבד; אין לאשר את האפליקציה לפני שהבדיקה מסתיימת' }];
  const issues: StaticIssue[] = [];
  for (const e of Array.from(new Set(r.errors)).slice(0, 10)) issues.push({ severity: 'critical', file: '*', message: `שגיאת JavaScript: ${e}` });
  for (const e of Array.from(new Set(r.consoleErrors)).slice(0, 5)) issues.push({ severity: 'major', file: '*', message: `console.error: ${e}` });
  if (r.textLength < 20) issues.push({ severity: 'critical', file: 'index.html', message: 'המסך כמעט ריק אחרי הטעינה' });
  if (r.buttons === 0 && r.inputs === 0) issues.push({ severity: 'major', file: 'index.html', message: 'אין באפליקציה כפתורים או שדות' });
  if ((r.unlabeledInputs ?? 0) > 0) issues.push({ severity: 'major', file: 'index.html', message: `נמצאו ${r.unlabeledInputs} שדות ללא שם נגיש; יש להוסיף label או aria-label לכל שדה` });
  if ((r.unnamedButtons ?? 0) > 0) issues.push({ severity: 'major', file: 'index.html', message: `נמצאו ${r.unnamedButtons} כפתורים ללא שם נגיש; יש להוסיף טקסט גלוי או aria-label` });
  if ((r.customButtonsWithoutTabindex ?? 0) > 0) issues.push({ severity: 'major', file: 'index.html', message: `נמצאו ${r.customButtonsWithoutTabindex} רכיבי role=button שאינם נגישים למקלדת; יש להוסיף tabindex="0" או להשתמש בכפתור HTML רגיל` });
  if ((r.imagesWithoutAlt ?? 0) > 0) issues.push({ severity: 'major', file: 'index.html', message: `נמצאו ${r.imagesWithoutAlt} תמונות ללא מאפיין alt; יש להוסיף תיאור או alt ריק לתמונה דקורטיבית` });
  if (r.buttons > 0 && r.clicked > 0 && (r.effectiveClicks ?? 0) === 0) issues.push({ severity: 'major', file: '*', message: 'לחיצה על הכפתורים שנבדקו לא שינתה את הממשק או את הנתונים; ייתכן שיש כפתורי דמה' });
  if (r.forms > 0 && (r.formStorageWrites ?? 0) === 0) issues.push({ severity: 'major', file: '*', message: 'שליחת הטפסים שנבדקו לא שמרה נתונים ב־localStorage; כתיבה בזמן הקלדה בלבד אינה נחשבת לשמירת טופס' });
  if ((r.storageReadBackFailures ?? 0) > 0) issues.push({ severity: 'major', file: '*', message: 'נמצאו כתיבות לאחסון שלא ניתן היה לקרוא בחזרה; שמירת הנתונים אינה מאומתת' });
  if (r.horizontalOverflow) issues.push({ severity: 'major', file: 'styles.css', message: `קיימת גלילה אופקית במובייל (${r.overflowPx ?? 0}px מעבר לרוחב המסך); יש להתאים את הפריסה לרוחב 360px ללא חיתוך` });
  return issues;
}
