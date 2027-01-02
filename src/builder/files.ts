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
  var R={errors:[],consoleErrors:[],clicked:0,effectiveClicks:0,inertButtons:0,actionEffects:0,inputs:0,forms:0,storageWrites:0,interactionStorageWrites:0,formStorageWrites:0,storageReadBackFailures:0,storageKeys:0,title:'',textLength:0,buttons:0,blankScreens:0,viewportWidth:0,overflowPx:0,horizontalOverflow:false,smallTapTargets:0,unlabeledInputs:0,unnamedButtons:0,imagesWithoutAlt:0,customButtonsWithoutTabindex:0,customButtonsWithoutKeyActivation:0,cssVarCount:0,mediaQueryCount:0,done:false};
  function post(){try{window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify({type:'qa',result:R}));}catch(e){} if(window.__qaDone)window.__qaDone(R);try{if(window.parent&&window.parent!==window)window.parent.postMessage({type:'qa',result:R},'*');}catch(e){}}
  function wait(ms){return new Promise(function(resolve){setTimeout(resolve,ms);});}
  function snapshot(){
    var body=document.body?document.body.innerHTML:'';var stored=[];var controls=[];
    try{for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);stored.push(k+':'+localStorage.getItem(k));}}catch(e){}
    // Live form-control properties do not necessarily update their HTML attributes (checkbox/radio checked state, for example).
    try{Array.prototype.forEach.call(document.querySelectorAll('input,textarea,select,option,details'),function(el){
      controls.push({tag:el.tagName,type:el.type||'',id:el.id||'',name:el.name||'',value:el.value,checked:!!el.checked,selected:!!el.selected,selectedIndex:el.selectedIndex,open:!!el.open,indeterminate:!!el.indeterminate});
    });}catch(e){}
    return window.location.href+'|'+body+'|'+JSON.stringify(controls)+'|'+JSON.stringify(stored)+'|'+R.actionEffects;
  }
  try{var originalSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){R.storageWrites++;var result=originalSetItem.call(this,k,v);try{if(this.getItem(k)!==String(v))R.storageReadBackFailures++;}catch(readError){R.storageReadBackFailures++;}return result;};}catch(e){}
  window.addEventListener('error',function(e){R.errors.push(String(e.message||e.error||'error')+(e.lineno?(' @'+e.lineno):''));});
  window.addEventListener('unhandledrejection',function(e){R.errors.push('Unhandled promise: '+String(e.reason&&e.reason.message||e.reason));});
  var ce=console.error;console.error=function(){try{R.consoleErrors.push(Array.prototype.join.call(arguments,' ').slice(0,300));}catch(x){} ce&&ce.apply(console,arguments);};
  window.alert=function(){};window.confirm=function(){return true;};window.prompt=function(){return 'בדיקה';};
  // Legitimate actions with no DOM change (copy, share, print, download, open) are real
  // effects, not dummy buttons; count them so the inert-button gate measures wiring honestly.
  window.open=function(){R.actionEffects++;return null;};
  try{window.print=function(){R.actionEffects++;};}catch(e){}
  try{
    var clipboard=navigator.clipboard;
    if(clipboard&&clipboard.writeText){var originalWriteText=clipboard.writeText.bind(clipboard);clipboard.writeText=function(text){R.actionEffects++;return originalWriteText(text);};}
    else{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:function(){R.actionEffects++;return Promise.resolve();}}});}
  }catch(e){}
  try{if(navigator.share){var originalShare=navigator.share.bind(navigator);navigator.share=function(data){R.actionEffects++;return originalShare(data);};}}catch(e){}
  try{if(window.URL&&URL.createObjectURL){var originalCreateObjectURL=URL.createObjectURL.bind(URL);URL.createObjectURL=function(blob){R.actionEffects++;return originalCreateObjectURL(blob);};}}catch(e){}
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
      // A plain contenteditable element (no textbox/searchbox role, which
      // is handled as a custom text field) is still a text field a user
      // types into. contenteditable="false" is not editable, an element
      // with another role is that widget instead, and one nested inside
      // another editable ancestor is part of the outer field (filling
      // the outer field covers it), unless a contenteditable="false"
      // ancestor makes it a separate editable island.
      var isPlainEditable=function(el){
        if(el.tagName==='INPUT'||el.tagName==='TEXTAREA'||el.tagName==='SELECT')return false;
        if(el.getAttribute('role'))return false;
        var ce=el.getAttribute('contenteditable');
        if(ce===null||ce.toLowerCase()==='false')return false;
        var node=el.parentElement;
        while(node){
          var ancestorCe=node.getAttribute&&node.getAttribute('contenteditable');
          if(ancestorCe!==null&&ancestorCe!==undefined)return ancestorCe.toLowerCase()==='false';
          node=node.parentElement;
        }
        return true;
      };
      // Layout is measured on every screen the smoke test reaches, not only the
      // final one: a small tap target or horizontal overflow on an earlier
      // screen is still a mobile defect after navigation replaces that screen.
      // The same logical control seen again on a later screen is counted once
      // (keyed by identity fields plus its ordinal among identical controls in
      // one pass, so repeated list buttons still count separately).
      var seenSmallTargets={};
      // Accessibility defects are merged across every screen reached, like
      // layout: an unlabeled field or unnamed button that only appears after
      // navigation is still a defect, and one on the first screen must not
      // vanish when that screen is replaced. The same logical element seen
      // again counts once (identity fields plus ordinal among identical
      // elements in one pass, so repeated list items still count separately).
      // Elements hidden with display:none/visibility:hidden (on themselves or
      // an ancestor) are not exposed to assistive tech on that screen; when
      // a later screen shows them, that pass measures them.
      var seenA11y={unlabeledInputs:{},unnamedButtons:{},imagesWithoutAlt:{},customButtonsWithoutTabindex:{},customButtonsWithoutKeyActivation:{}};
      var isHidden=function(el){
        var node=el;
        while(node&&node.nodeType===1){
          var st=null;try{st=window.getComputedStyle(node);}catch(e){}
          if(st&&(st.display==='none'||st.visibility==='hidden'))return true;
          // Content of a closed <details> is not rendered (only its first
          // <summary> child is), whatever the computed display of the
          // children says in engines without the UA details stylesheet.
          var parent=node.parentElement;
          if(parent&&parent.tagName==='DETAILS'&&!parent.open){
            var firstSummary=null;
            Array.prototype.forEach.call(parent.children,function(child){if(!firstSummary&&child.tagName==='SUMMARY')firstSummary=child;});
            if(node!==firstSummary)return true;
          }
          node=parent;
        }
        return false;
      };
      var measureAccessibility=function(){
        try{
          var ordinals={};
          var record=function(category,el){
            // A custom field's own text is its value/content, which QA
            // filling changes; keying identity on it would count the
            // same unlabeled field again after it is filled.
            var role=el.getAttribute('role')||'';
            var ownText=(role==='textbox'||role==='searchbox'||role==='slider'||role==='spinbutton'||isPlainEditable(el))?'':((el.innerText||el.textContent||'').trim().slice(0,40));
            var key=[category,el.tagName,el.type||'',el.id||'',el.name||'',role,el.getAttribute('aria-label')||'',el.getAttribute('placeholder')||'',el.getAttribute('src')||'',typeof el.className==='string'?el.className:'',ownText].join('|');
            var ordinal=ordinals[key]||0;ordinals[key]=ordinal+1;
            seenA11y[category][key+'#'+ordinal]=true;
          };
          Array.prototype.forEach.call(document.querySelectorAll('input:not([type=hidden]):not([type=file]),textarea,select'),function(el){if(!isHidden(el)&&!labelFor(el))record('unlabeledInputs',el);});
          // A value control or text field built from a div (role=slider /
          // role=spinbutton / role=textbox / role=searchbox, or a plain
          // contenteditable element with no role) needs an accessible
          // name just like a native input, which the line above already
          // covers. Its own text is the value or the typed content, not
          // a name, so it does not count as one here.
          Array.prototype.forEach.call(document.querySelectorAll('[role=slider],[role=spinbutton],[role=textbox],[role=searchbox],[contenteditable]'),function(el){
            if(el.tagName==='INPUT'||el.tagName==='TEXTAREA'||el.tagName==='SELECT'||isHidden(el))return;
            var elRole=el.getAttribute('role');
            if(elRole!=='slider'&&elRole!=='spinbutton'&&elRole!=='textbox'&&elRole!=='searchbox'&&!isPlainEditable(el))return;
            var named=(el.getAttribute('aria-label')||'').trim()||(el.getAttribute('title')||'').trim();
            if(!named){
              var refs=(el.getAttribute('aria-labelledby')||'').trim().split(/\\s+/).filter(Boolean);
              named=refs.some(function(id){var node=document.getElementById(id);return !!(node&&(node.innerText||node.textContent||'').trim());});
            }
            if(!named&&el.id)named=Array.prototype.some.call(document.querySelectorAll('label[for]'),function(label){return label.htmlFor===el.id;});
            if(!named)named=!!(el.closest&&el.closest('label'));
            if(!named)record('unlabeledInputs',el);
          });
          var interactiveRoles=['button','link','tab','switch','checkbox','radio','menuitem','menuitemcheckbox','menuitemradio','option','treeitem'];
          // A plain clickable (an element with an inline onclick and no
          // role, e.g. an icon-only li/div navigation item), a widget
          // built from a div with an interactive role (link, switch,
          // tab, checkbox and the rest), and an icon-only real link are
          // all announced with no name when they carry no text, so they
          // need an accessible name just like a button. Native controls
          // carrying an onclick or a role keep their own semantics (a
          // label, summary or input is not an unnamed button; an input
          // is already an unlabeled input), a non-interactive role is
          // not a control, and a plain contenteditable field is a text
          // field, already covered as an unlabeled input.
          Array.prototype.forEach.call(document.querySelectorAll('button,[role],[onclick],a[href]'),function(el){
            if(isHidden(el)||hasAccessibleText(el))return;
            if(el.tagName==='BUTTON'||el.getAttribute('role')==='button'){record('unnamedButtons',el);return;}
            var role=el.getAttribute('role');
            if(role&&interactiveRoles.indexOf(role)===-1)return;
            if(isPlainEditable(el))return;
            if(['INPUT','SELECT','TEXTAREA','LABEL','DETAILS','SUMMARY','OPTION'].indexOf(el.tagName)!==-1)return;
            record('unnamedButtons',el);
          });
          // Keyboard focus: a widget built from a div (role=button and
          // likewise link/tab/switch/checkbox/radio/menuitem/option/
          // treeitem), and a plain clickable (inline onclick, no role),
          // is unreachable by keyboard without a non-negative tabindex.
          // Native controls carrying an onclick keep their own focus
          // behavior, a non-interactive role is not a keyboard widget,
          // and a plain contenteditable field is focusable by itself.
          // Roving-tabindex widgets (tab, radio, menuitem, option,
          // treeitem) legitimately carry tabindex="-1" beside one
          // tabbable sibling of the same role, so those are not counted.
          // Parse tabindex the way browsers do (leading whitespace,
          // optional sign, digits, trailing junk ignored): an invalid
          // value counts as not specified, while Number('') is 0 and
          // Number('0abc') is NaN, so a numeric check would both pass
          // unreachable controls and flag reachable ones.
          var rovingRoles=['tab','radio','menuitem','menuitemcheckbox','menuitemradio','option','treeitem'];
          var hasTabbableRoleSibling=function(role){
            return Array.prototype.some.call(document.querySelectorAll('[role="'+role+'"]'),function(other){
              var m=/^[\\t\\n\\f\\r ]*([+-]?\\d+)/.exec(other.getAttribute('tabindex')||'');
              return !isHidden(other)&&m&&parseInt(m[1],10)>=0;
            });
          };
          Array.prototype.forEach.call(document.querySelectorAll('[role],[onclick]'),function(el){
            var tabMatch=/^[\\t\\n\\f\\r ]*([+-]?\\d+)/.exec(el.getAttribute('tabindex')||'');
            if(isHidden(el)||(tabMatch&&parseInt(tabMatch[1],10)>=0))return;
            var role=el.getAttribute('role');
            if(role&&interactiveRoles.indexOf(role)===-1)return;
            if(!role&&!el.hasAttribute('onclick'))return;
            if(isPlainEditable(el))return;
            if(['BUTTON','A','INPUT','SELECT','TEXTAREA','LABEL','DETAILS','SUMMARY','OPTION'].indexOf(el.tagName)!==-1)return;
            if(role&&tabMatch&&rovingRoles.indexOf(role)!==-1&&hasTabbableRoleSibling(role))return;
            record('customButtonsWithoutTabindex',el);
          });
          // Keyboard activation: a focusable widget built from a div
          // (role=button/link/tab/switch/checkbox and the other
          // interactive roles) or a plain clickable (inline onclick)
          // gets no native Enter/Space activation the way a real
          // <button> does, so with only a click handler a keyboard user
          // can reach it but never use it. An inline key handler on the
          // element or an ancestor (delegation) covers it; a control
          // that is not focusable is already counted by the tabindex
          // audit above, and native controls, non-interactive roles,
          // presentation elements and plain contenteditable fields keep
          // their own semantics.
          Array.prototype.forEach.call(document.querySelectorAll('[onclick]'),function(el){
            var tabMatch=/^[\\t\\n\\f\\r ]*([+-]?\\d+)/.exec(el.getAttribute('tabindex')||'');
            if(isHidden(el)||!tabMatch||parseInt(tabMatch[1],10)<0)return;
            if(el.getAttribute('role')&&interactiveRoles.indexOf(el.getAttribute('role'))===-1)return;
            if(isPlainEditable(el))return;
            if(['BUTTON','A','INPUT','SELECT','TEXTAREA','LABEL','DETAILS','SUMMARY','OPTION'].indexOf(el.tagName)!==-1)return;
            var node=el;
            while(node&&node.nodeType===1){
              if(node.hasAttribute('onkeydown')||node.hasAttribute('onkeyup')||node.hasAttribute('onkeypress'))return;
              node=node.parentElement;
            }
            record('customButtonsWithoutKeyActivation',el);
          });
          Array.prototype.forEach.call(document.querySelectorAll('img'),function(el){if(!isHidden(el)&&!el.hasAttribute('alt'))record('imagesWithoutAlt',el);});
          R.unlabeledInputs=Object.keys(seenA11y.unlabeledInputs).length;
          R.unnamedButtons=Object.keys(seenA11y.unnamedButtons).length;
          R.imagesWithoutAlt=Object.keys(seenA11y.imagesWithoutAlt).length;
          R.customButtonsWithoutTabindex=Object.keys(seenA11y.customButtonsWithoutTabindex).length;
          R.customButtonsWithoutKeyActivation=Object.keys(seenA11y.customButtonsWithoutKeyActivation).length;
        }catch(e){}
      };
      // A screen that goes blank after navigation is the white-screen defect
      // users report, but text length was only measured on the first screen.
      // Measure every later screen: near-no text AND no visible control or
      // media element means blank (a canvas/image product with little text
      // is not blank). A blank reading must persist to the next measurement
      // (or still hold at the final one) so a transient loading state that
      // resolves is not gated. If the first screen is already blank, the
      // initial textLength gate covers it and this stays silent.
      var screensMeasured=0;
      var pendingBlankKey=null;
      var confirmedBlankScreens={};
      var measureBlankScreen=function(isFinal){
        try{
          screensMeasured++;
          if(screensMeasured===1||R.textLength<20)return;
          var text=((document.body&&document.body.innerText)||'').trim();
          var key=null;
          if(text.length<20){
            var meaningful=Array.prototype.some.call(document.querySelectorAll('button,[role=button],a[href],input:not([type=hidden]),select,textarea,img,canvas,video,svg,iframe'),function(el){return !isHidden(el);});
            if(!meaningful)key=window.location.href+'|'+text;
          }
          if(key&&(key===pendingBlankKey||isFinal))confirmedBlankScreens[key]=true;
          pendingBlankKey=key;
          R.blankScreens=Object.keys(confirmedBlankScreens).length;
        }catch(e){}
      };
      // overflow-x:hidden/clip on a container zeroes scrollWidth while the content
      // is still cut off on a phone, so cut content is measured element by element.
      // Fully off-screen elements (closed drawers, toasts) and content inside a
      // horizontal scroller or an ellipsis are deliberate and not counted.
      var measureClipped=function(){
        var vw=window.innerWidth||0;if(!vw||!document.body)return;
        var found=[];
        var all=document.body.querySelectorAll('*');
        for(var i=0;i<all.length&&i<2500&&found.length<12;i++){
          var el=all[i];
          if(!el.matches('button,a,input,select,textarea,label,p,h1,h2,h3,h4,li,td,th,span,strong,img,canvas,svg')&&!(el.children.length===0&&(el.textContent||'').trim()))continue;
          var r=el.getBoundingClientRect();if(!(r.width>1&&r.height>1))continue;
          var st=window.getComputedStyle(el);if(st.visibility==='hidden'||st.opacity==='0')continue;
          var left=0,right=vw,skip=false;
          for(var a=el.parentElement;a&&a!==document.body&&a!==document.documentElement;a=a.parentElement){
            var as=window.getComputedStyle(a),ox=as.overflowX;
            if(ox==='auto'||ox==='scroll'||as.opacity==='0'||as.textOverflow==='ellipsis'){skip=true;break;}
            if(ox==='hidden'||ox==='clip'){var ar=a.getBoundingClientRect();if(ar.width<=1){skip=true;break;}if(ar.left>left)left=ar.left;if(ar.right<right)right=ar.right;}
          }
          if(skip||r.right<=left||r.left>=right)continue;
          var cut=Math.max(left-r.left,r.right-right);
          var ownCut=el.children.length===0&&(st.overflowX==='hidden'||st.overflowX==='clip')&&st.textOverflow!=='ellipsis'&&el.scrollWidth>el.clientWidth+4&&el.clientWidth>1;
          if(cut>2||ownCut)found.push(el.tagName.toLowerCase()+(el.id?'#'+el.id:'')+(typeof el.className==='string'&&el.className?'.'+el.className.split(' ')[0]:'')+' ('+Math.round(ownCut?el.scrollWidth-el.clientWidth:cut)+'px)');
        }
        if(found.length>(R.clippedElements||[]).length)R.clippedElements=found;
      };
      var measureLayout=function(isFinal){
        measureAccessibility();
        measureBlankScreen(!!isFinal);
        try{
          R.viewportWidth=window.innerWidth||R.viewportWidth||0;
          var docEl=document.documentElement;
          var sw=docEl?docEl.scrollWidth:0;
          var overflow=(R.viewportWidth>0&&sw>R.viewportWidth+1)?Math.round(sw-R.viewportWidth):0;
          if(overflow>(R.overflowPx||0))R.overflowPx=overflow;
          R.horizontalOverflow=(R.overflowPx||0)>0;
          measureClipped();
          var ordinals={};
          Array.prototype.forEach.call(document.querySelectorAll('button,[role=button],a[href],input:not([type=hidden]),select,textarea'),function(el){
            if(el.disabled)return;
            var style=null;try{style=window.getComputedStyle(el);}catch(e){}
            if(style&&(style.display==='none'||style.visibility==='hidden'))return;
            // An inline link inside running text is not a standalone tap target
            // (WCAG target-size exception); block/flex links still count.
            if(el.tagName==='A'&&style&&(style.display==='inline'||style.display===''))return;
            var target=el;
            // A checkbox/radio is tapped through its label, so measure the label
            // when one is associated instead of the small native box itself.
            if(el.tagName==='INPUT'&&(el.type==='checkbox'||el.type==='radio')){
              var label=(el.closest&&el.closest('label'))||null;
              if(!label&&el.id){Array.prototype.forEach.call(document.querySelectorAll('label[for]'),function(l){if(l.htmlFor===el.id)label=l;});}
              if(label)target=label;
            }
            var rect=target.getBoundingClientRect?target.getBoundingClientRect():null;
            if(rect&&rect.width>0&&rect.height>0&&(rect.height<36||rect.width<36)){
              var key=[el.tagName,el.type||'',el.id||'',el.name||'',el.getAttribute('href')||'',el.getAttribute('aria-label')||'',typeof el.className==='string'?el.className:'',((target.innerText||target.textContent||'').trim().slice(0,40))].join('|');
              var ordinal=ordinals[key]||0;ordinals[key]=ordinal+1;
              seenSmallTargets[key+'#'+ordinal]=true;
            }
          });
          R.smallTapTargets=Object.keys(seenSmallTargets).length;
        }catch(e){}
      };
      measureLayout();
      // Closed <details> disclosures hide their controls from a user until
      // the summary is tapped, so QA must open them (including nested ones
      // revealed by opening an outer disclosure, and ones a later screen
      // or submit reveals) or buttons, fields and forms behind them pass
      // untested. Opening goes through the summary click a user makes, so
      // toggle handlers run; a disclosure without a summary is opened
      // directly. Each logical disclosure is opened once (node WeakSet
      // plus identity key/ordinal, so a re-rendered closed copy does not
      // loop), hidden disclosures wait until a screen shows them, and the
      // revealed screen is measured so defects behind the disclosure are
      // audited too. Total budget stays 10.
      var openedNodes=(typeof WeakSet!=='undefined')?new WeakSet():null;
      var openedKeys={};
      var disclosureAttempts=0;
      var openDisclosures=function(){
        var openedAny=false;
        while(disclosureAttempts<10){
          var ordinals={};
          var next=null;var nextKey=null;var nextSummary=null;
          Array.prototype.forEach.call(document.querySelectorAll('details'),function(el){
            var summary=null;
            Array.prototype.forEach.call(el.children,function(child){if(!summary&&child.tagName==='SUMMARY')summary=child;});
            var key=[el.id||'',el.getAttribute('name')||'',el.getAttribute('aria-label')||'',typeof el.className==='string'?el.className:'',summary?((summary.innerText||summary.textContent||'').trim().slice(0,40)):''].join('|');
            var ordinal=ordinals[key]||0;ordinals[key]=ordinal+1;
            key=key+'#'+ordinal;
            if(el.open||isHidden(el))return;
            if(openedNodes&&openedNodes.has(el))return;
            if(!next&&!openedKeys[key]){next=el;nextKey=key;nextSummary=summary;}
          });
          if(!next)break;
          disclosureAttempts++;
          if(openedNodes)openedNodes.add(next);
          openedKeys[nextKey]=true;
          try{
            if(nextSummary)nextSummary.click();
            if(!next.open)next.open=true;
            openedAny=true;
          }catch(e){R.errors.push('details: '+e.message);}
        }
        if(openedAny)measureLayout();
        return openedAny;
      };
      // Custom accordions hide their controls the same way, but the toggle
      // is a clickable div/heading instead of <details> or a real button,
      // so the click rounds never activate it and the panel passes QA
      // untested. A toggle is only activated when there is evidence its
      // panel is closed — aria-expanded="false", a collapse data
      // attribute whose target is hidden, or an accordion/collapsible
      // header class whose controlled or sibling panel is hidden — so an
      // already-open panel is never clicked shut. Real buttons and
      // role=button toggles are left to the click rounds, which judge
      // their effect. Each logical toggle is activated once (node WeakSet
      // plus identity key/ordinal, so a re-rendered closed copy does not
      // loop), nested and later-screen toggles are found by rescanning,
      // and the revealed screen is measured. Total budget stays 10.
      var toggledNodes=(typeof WeakSet!=='undefined')?new WeakSet():null;
      var toggledKeys={};
      var toggleAttempts=0;
      var openCustomToggles=function(){
        var openedAny=false;
        while(toggleAttempts<10){
          var ordinals={};
          var next=null;var nextKey=null;
          Array.prototype.forEach.call(document.querySelectorAll('[aria-expanded="false"],[data-toggle="collapse"],[data-bs-toggle="collapse"],[data-accordion-toggle],.accordion-header,.accordion-toggle,.collapsible-header'),function(el){
            var key=[el.tagName,el.id||'',el.getAttribute('aria-controls')||'',el.getAttribute('data-target')||'',el.getAttribute('data-bs-target')||'',typeof el.className==='string'?el.className:'',((el.innerText||el.textContent||'').trim().slice(0,40))].join('|');
            var ordinal=ordinals[key]||0;ordinals[key]=ordinal+1;
            key=key+'#'+ordinal;
            if(next||el.disabled||el.getAttribute('aria-disabled')==='true'||isHidden(el))return;
            if(el.tagName==='BUTTON'||el.tagName==='SUMMARY'||el.tagName==='A'||el.tagName==='INPUT'||el.tagName==='SELECT'||el.tagName==='TEXTAREA')return;
            if(el.getAttribute('role')==='button')return;
            // A combobox built from a div is left to the click rounds too:
            // opening it here uncounted would let a dead combobox pass QA
            // untested with its options still hidden.
            if(el.getAttribute('role')==='combobox')return;
            if(el.getAttribute('aria-expanded')==='true')return;
            if(toggledNodes&&toggledNodes.has(el))return;
            if(toggledKeys[key])return;
            var targetId=el.getAttribute('aria-controls')||'';
            var targetRef=el.getAttribute('data-target')||el.getAttribute('data-bs-target')||'';
            if(!targetId&&targetRef.charAt(0)==='#')targetId=targetRef.slice(1);
            var panel=targetId?document.getElementById(targetId):null;
            var closed=el.getAttribute('aria-expanded')==='false'||(panel&&isHidden(panel))||(!panel&&el.nextElementSibling&&isHidden(el.nextElementSibling)&&/(^|\s)(accordion-header|accordion-toggle|collapsible-header)(\s|$)/.test(typeof el.className==='string'?el.className:''));
            if(!closed)return;
            next=el;nextKey=key;
          });
          if(!next)break;
          toggleAttempts++;
          if(toggledNodes)toggledNodes.add(next);
          toggledKeys[nextKey]=true;
          try{next.click();openedAny=true;}
          catch(e){R.errors.push('accordion: '+e.message);}
        }
        if(openedAny)measureLayout();
        return openedAny;
      };
      var openAllDisclosures=function(){
        var opened=openDisclosures();
        return openCustomToggles()||opened;
      };
      openAllDisclosures();
      // Inputs are filled dynamically, not snapshotted on the first screen:
      // a field that only appears after navigation (second-screen form,
      // wizard step, dialog) must receive real data too, or its validation
      // and persistence are submitted empty and pass QA untouched. Each
      // logical field is filled once — the same DOM node via a WeakSet,
      // and a re-rendered replacement via its identity key plus ordinal
      // among identical fields (so persistent chrome fields are not
      // refilled and re-counted on every screen, while repeated list
      // fields still count separately). Disabled/read-only fields cannot
      // be filled by a user, so they are skipped until a screen enables
      // them. The total filled-field budget stays 31.
      var filledNodes=(typeof WeakSet!=='undefined')?new WeakSet():null;
      var filledKeys={};
      var fillInputs=function(){
        var ordinals={};
        // Text fields built from divs (role=textbox / role=searchbox,
        // usually contenteditable, and plain contenteditable elements
        // with no role) are filled too, or their validation and
        // persistence pass QA untouched; a native input carrying the
        // role is already in the selector once, so it is filled once.
        Array.prototype.forEach.call(document.querySelectorAll('input:not([type=hidden]):not([type=file]),textarea,select,[role=textbox],[role=searchbox],[contenteditable]'),function(el){
          // Filling an outer editable field replaces its content, which
          // can detach a nested field still in this static list; a field
          // no longer in the document cannot be typed into by a user.
          if(el.isConnected===false)return;
          var elRole=el.getAttribute('role');
          if(el.hasAttribute('contenteditable')&&elRole!=='textbox'&&elRole!=='searchbox'&&el.tagName!=='INPUT'&&el.tagName!=='TEXTAREA'&&el.tagName!=='SELECT'&&!isPlainEditable(el))return;
          var label=el.closest&&el.closest('label');
          var key=[el.tagName,el.type||'',el.id||'',el.name||'',el.getAttribute('role')||'',el.getAttribute('aria-label')||'',el.getAttribute('placeholder')||'',typeof el.className==='string'?el.className:'',label?((label.innerText||label.textContent||'').trim().slice(0,40)):''].join('|');
          var ordinal=ordinals[key]||0;ordinals[key]=ordinal+1;
          key=key+'#'+ordinal;
          if(R.inputs>30||el.disabled||el.readOnly)return;
          // A read-only or disabled custom text field cannot be typed
          // into by a user either, so it is skipped like a native one.
          if((el.getAttribute('role')==='textbox'||el.getAttribute('role')==='searchbox'||isPlainEditable(el))&&el.tagName!=='INPUT'&&el.tagName!=='TEXTAREA'&&(el.getAttribute('aria-readonly')==='true'||el.getAttribute('aria-disabled')==='true'))return;
          if(filledNodes&&filledNodes.has(el))return;
          if(filledKeys[key])return;
          if(filledNodes)filledNodes.add(el);
          filledKeys[key]=true;
          try{
            if(el.tagName==='SELECT'){if(el.options.length>1)el.selectedIndex=1;}
            else if(el.type==='number'||el.type==='range'){el.value='5';}
            else if(el.type==='date'){el.value='2026-12-13';}
            else if(el.type==='checkbox'||el.type==='radio'){el.checked=true;}
            else if(el.type==='email'){el.value='test@example.com';}
            else if(el.tagName==='INPUT'||el.tagName==='TEXTAREA'){el.value='בדיקה';}
            else{
              // Typing into a contenteditable field replaces its text
              // and fires an input event carrying the inserted text;
              // mirror that so input handlers see real data.
              el.textContent='בדיקה';
              var inputEvent=null;
              try{inputEvent=new InputEvent('input',{bubbles:true,inputType:'insertText',data:'בדיקה'});}catch(ie){inputEvent=new Event('input',{bubbles:true});}
              el.dispatchEvent(inputEvent);el.dispatchEvent(new Event('change',{bubbles:true}));R.inputs++;return;
            }
            el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));R.inputs++;
          }catch(e){R.errors.push('input: '+e.message);}
        });
      };
      fillInputs();
      // Forms are submitted on the screen where they are found, interleaved
      // with the click rounds below, not in a phase after all clicks: a form
      // on an earlier screen that a navigation click replaces would be gone
      // before a later submit phase ever saw it, so its persistence would
      // pass QA untested. Submitting one form can also reveal the next
      // (wizard steps), and a form on a later screen must be filled with
      // real data before it is submitted. Each logical form is submitted
      // once (node WeakSet plus identity key/ordinal, so a re-rendered
      // persistent form is not submitted in a loop). Storage writes are
      // counted from after filling, so input autosave is still not mistaken
      // for form-submission persistence. Total budget stays 6.
      var submittedNodes=(typeof WeakSet!=='undefined')?new WeakSet():null;
      var submittedKeys={};
      var formAttempts=0;
      var submitDiscoveredForms=async function(){
        while(formAttempts<6){
          // A form behind a closed disclosure (or one a previous submit
          // just revealed inside one) must be opened before it can be
          // filled and submitted like a user would.
          openAllDisclosures();
          var formOrdinals={};
          var nextForm=null;var nextFormKey=null;
          Array.prototype.forEach.call(document.querySelectorAll('form'),function(form){
            var key=[form.id||'',form.name||'',form.getAttribute('aria-label')||'',typeof form.className==='string'?form.className:'',((form.innerText||form.textContent||'').trim().slice(0,40))].join('|');
            var ordinal=formOrdinals[key]||0;formOrdinals[key]=ordinal+1;
            key=key+'#'+ordinal;
            if(submittedNodes&&submittedNodes.has(form))return;
            if(!nextForm&&!submittedKeys[key]){nextForm=form;nextFormKey=key;}
          });
          if(!nextForm)break;
          formAttempts++;
          if(submittedNodes)submittedNodes.add(nextForm);
          submittedKeys[nextFormKey]=true;
          fillInputs();
          var writesBefore=R.storageWrites;
          try{nextForm.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));R.forms++;await wait(60);measureLayout();R.formStorageWrites=(R.formStorageWrites||0)+Math.max(0,R.storageWrites-writesBefore);fillInputs();}
          catch(e){R.errors.push('submit: '+e.message);}
        }
      };
      // Buttons are discovered dynamically, not snapshotted on the first
      // screen: a control that only appears after navigation (second-screen
      // actions, dialog buttons, wizard steps) must be exercised too, or an
      // inert second screen passes QA untouched. Each logical control is
      // clicked once — the same DOM node via a WeakSet (so a toggle whose
      // label changes is not clicked back and forth), and a re-rendered
      // replacement via its identity key plus ordinal among identical
      // controls (so persistent navigation re-created on every screen does
      // not loop, while repeated list buttons still count separately).
      // Hidden or disabled controls are skipped until a screen shows them
      // enabled. The total click budget stays 25.
      var clickedNodes=(typeof WeakSet!=='undefined')?new WeakSet():null;
      var clickedKeys={};
      var discoveredButtons={};
      var buttonKey=function(el,ordinals){
        var key=[el.tagName,el.type||'',el.id||'',el.name||'',el.getAttribute('role')||'',el.getAttribute('href')||'',el.getAttribute('aria-label')||'',typeof el.className==='string'?el.className:'',((el.innerText||el.textContent||'').trim().slice(0,40))].join('|');
        var ordinal=ordinals[key]||0;ordinals[key]=ordinal+1;
        return key+'#'+ordinal;
      };
      // Menus and listboxes built from divs (role=menuitem / role=option,
      // not buttons) must be activated too, or their choices pass QA
      // untested. A menu normally closes after every item, hiding the
      // remaining items, and its trigger has already been clicked once, so
      // the click rounds alone would only ever reach the first item. Once
      // a menu/listbox has been seen open, reopen it through its trigger
      // (aria-controls, or an aria-haspopup trigger) when unclicked items
      // are hidden inside it again; the reopening click is not counted as
      // a tested control. A menu never seen open is left to its trigger's
      // own counted click. Bounded, so a trigger that does not reopen
      // cannot loop.
      var seenOpenMenuNodes=(typeof WeakSet!=='undefined')?new WeakSet():null;
      var seenOpenMenuIds={};
      var menuReopenAttempts=0;
      var reopenMenuContainer=async function(container){
        if(menuReopenAttempts>=25)return false;
        var trigger=null;
        if(container.id){
          Array.prototype.forEach.call(document.querySelectorAll('[aria-controls]'),function(el){
            if(!trigger&&el.getAttribute('aria-controls')===container.id&&!el.disabled&&el.getAttribute('aria-disabled')!=='true'&&!isHidden(el))trigger=el;
          });
        }
        if(!trigger){
          Array.prototype.forEach.call(document.querySelectorAll('[aria-haspopup="menu"],[aria-haspopup="listbox"],[aria-haspopup="true"]'),function(el){
            if(!trigger&&!el.disabled&&el.getAttribute('aria-disabled')!=='true'&&!isHidden(el))trigger=el;
          });
        }
        if(!trigger)return false;
        menuReopenAttempts++;
        try{trigger.click();await wait(60);measureLayout();}
        catch(e){R.errors.push('menu reopen: '+e.message);return false;}
        return !isHidden(container);
      };
      var reopenClosedMenu=async function(){
        if(menuReopenAttempts>=25)return false;
        var ordinals={};
        var candidate=null;
        Array.prototype.forEach.call(document.querySelectorAll('button,[role=button],[role=tab],[role=menuitem],[role=option],a[href^="#"],nav a,.tab'),function(el){
          var key=buttonKey(el,ordinals);
          if(candidate)return;
          var role=el.getAttribute('role');
          if(role!=='menuitem'&&role!=='option')return;
          if(el.disabled||el.getAttribute('aria-disabled')==='true'||!isHidden(el))return;
          if(role==='option'&&el.getAttribute('aria-selected')==='true')return;
          if(clickedNodes&&clickedNodes.has(el))return;
          if(clickedKeys[key])return;
          var container=el.closest?el.closest('[role=menu],[role=listbox]'):null;
          if(!container)return;
          var seen=(seenOpenMenuNodes&&seenOpenMenuNodes.has(container))||(container.id&&seenOpenMenuIds[container.id]);
          if(!seen)return;
          candidate={item:el,container:container};
        });
        if(!candidate)return false;
        return (await reopenMenuContainer(candidate.container))&&!isHidden(candidate.item);
      };
      for(var clickBudget=0;clickBudget<25;clickBudget++){
        // Open disclosures on this screen first so their controls join
        // this round, then test any form before a click can navigate
        // away and replace it; a submit may also reveal buttons.
        openAllDisclosures();
        await submitDiscoveredForms();
        var ordinals={};
        var next=null;var nextKey=null;
        // Tabs built from divs (role=tab, not a button) must be activated
        // too, or every panel but the selected one passes QA untested.
        // A tab whose panel is already visible is not clicked (that would
        // count a working tab as inert); a selected tab whose controlled
        // panel is hidden is still clicked, since that state is broken.
        // Controls inside the visible tab panel are tested before the
        // next tab is activated, because switching tabs hides that panel
        // and its remaining controls would never be reached.
        var panelNext=null;var panelNextKey=null;
        var linkNext=null;var linkNextKey=null;
        // Settings toggles built from divs (role=switch / role=checkbox /
        // role=radio, not buttons or native inputs) must be activated too,
        // or a dead toggle passes QA untested. A switch/checkbox is clicked
        // once whatever its state, so a working toggle's aria-checked (or
        // revealed content) proves the effect and a dead one counts inert.
        // Navigation built from divs (role=link), bare anchors with a
        // click handler and no href or role (or an inert href: empty or
        // javascript:void(0), where the handler does the work), trees
        // (role=treeitem), and plain clickable elements (li/div/span with
        // an inline onclick and no role) must be activated too, or the
        // screens and children behind them pass QA untested. Links and
        // plain clickables go last, after the current screen's own
        // controls, because following one can replace that screen. A bare
        // anchor or clickable carrying a non-interactive role
        // (presentation, none) is not a control, and one carrying an
        // interactive role or the tab class keeps that control's own place
        // in the rounds. An anchor to another page, or a javascript: href
        // carrying real code, is not followed outside a nav. Native
        // controls with an onclick (label, details, summary) keep their
        // own handling and are not counted again as plain clickables.
        // Value controls built from divs (role=slider / role=spinbutton,
        // not native range/number inputs) must be activated too, or a
        // dead value control passes QA untested. They are stepped with
        // the arrow key a keyboard user presses (down when already at
        // the maximum, so a working control at its limit is not counted
        // inert), with a click as the second modality when the key step
        // changed nothing, since some are wired to clicks only.
        Array.prototype.forEach.call(document.querySelectorAll('button,[role=button],[role=tab],[role=menuitem],[role=option],[role=switch],[role=checkbox],[role=radio],[role=link],[role=treeitem],[role=combobox],[role=slider],[role=spinbutton],a[href^="#"],a:not([href]),a[href],nav a,.tab,[onclick]'),function(el){
          var key=buttonKey(el,ordinals);
          if(el.disabled||el.getAttribute('aria-disabled')==='true'||isHidden(el))return;
          // A menu/listbox seen open may be reopened through its trigger
          // after an item closes it (see reopenClosedMenu above).
          var menuContainer=el.closest?el.closest('[role=menu],[role=listbox]'):null;
          if(menuContainer){
            if(seenOpenMenuNodes)seenOpenMenuNodes.add(menuContainer);
            if(menuContainer.id)seenOpenMenuIds[menuContainer.id]=true;
          }
          if(clickedNodes&&clickedNodes.has(el))return;
          var elRole=el.getAttribute('role');
          var hasTabClass=typeof el.className==='string'&&/(^|\s)tab(\s|$)/.test(el.className);
          var hrefAttr=el.tagName==='A'?el.getAttribute('href'):null;
          var hrefTrim=hrefAttr===null?'':hrefAttr.replace(/^\\s+|\\s+$/g,'');
          var inertHref=el.tagName==='A'&&(hrefAttr===null||hrefTrim===''||/^javascript:\\s*(void\\s*\\(\\s*0\\s*\\)|void\\s+0|;?)\\s*;?$/i.test(hrefTrim));
          var plainAnchor=inertHref&&!elRole&&!hasTabClass;
          var plainClickable=el.hasAttribute('onclick')&&!elRole&&!hasTabClass&&['BUTTON','A','INPUT','SELECT','TEXTAREA','LABEL','DETAILS','SUMMARY','OPTION'].indexOf(el.tagName)===-1;
          // An element matched only by its onclick that is not a plain
          // clickable (a native control, or one carrying a non-interactive
          // role) is not a new control to activate.
          if(el.hasAttribute('onclick')&&!plainClickable&&el.tagName!=='BUTTON'&&el.tagName!=='A'&&!hasTabClass&&['button','tab','menuitem','option','switch','checkbox','radio','link','treeitem','combobox','slider','spinbutton'].indexOf(elRole||'')===-1)return;
          if(inertHref&&elRole&&!hasTabClass&&['button','tab','menuitem','option','switch','checkbox','radio','link','treeitem','combobox','slider','spinbutton'].indexOf(elRole)===-1)return;
          // An anchor to another page (or a javascript: href carrying real
          // code) outside a nav is not followed: leaving the product would
          // end the smoke test. Hash links, nav anchors, tab-class anchors
          // and anchors carrying an interactive role keep their existing
          // place in the rounds.
          if(el.tagName==='A'&&!inertHref&&hrefTrim.charAt(0)!=='#'&&!hasTabClass&&!(el.closest&&el.closest('nav'))&&(!elRole||['button','tab','menuitem','option','switch','checkbox','radio','link','treeitem','combobox','slider','spinbutton'].indexOf(elRole)===-1))return;
          if(el.getAttribute('role')==='tab'&&el.getAttribute('aria-selected')==='true'){
            var panelId=el.getAttribute('aria-controls')||'';
            var panel=panelId?document.getElementById(panelId):null;
            if(panel&&!isHidden(panel))return;
          }
          // An already-selected option is not clicked (that would count a
          // working listbox as inert); once another option deselects it,
          // it is clicked to prove switching back, like a tab.
          if(el.getAttribute('role')==='option'&&el.getAttribute('aria-selected')==='true')return;
          // An already-checked radio is not clicked either (that would
          // count a working radio group as inert); once another radio in
          // the group unchecks it, it is clicked to prove switching back.
          if(el.getAttribute('role')==='radio'&&el.getAttribute('aria-checked')==='true')return;
          // A role=link on a real anchor to another page is not followed:
          // leaving the product would end the smoke test, and an in-app
          // hash link is already covered by the anchor selectors above.
          if(el.getAttribute('role')==='link'&&el.tagName==='A'){
            if(hrefTrim&&hrefTrim.charAt(0)!=='#'&&!inertHref)return;
          }
          // The current page's link is not clicked (that would count a
          // working navigation as inert); once another link takes over,
          // it is clicked to prove switching back, like a tab.
          var ariaCurrent=el.getAttribute('aria-current');
          if((el.getAttribute('role')==='link'||plainAnchor||plainClickable)&&ariaCurrent&&ariaCurrent!=='false')return;
          // An already-selected treeitem is not clicked either, unless it
          // is collapsed: expanding it is the only way to reach its
          // children, and a collapsed selected node is still untested.
          if(el.getAttribute('role')==='treeitem'&&el.getAttribute('aria-selected')==='true'&&el.getAttribute('aria-expanded')!=='false')return;
          // A combobox on a native text field is exercised by filling it;
          // clicking it would count a working field as inert. A combobox
          // built from a div (or a button, already covered above) is
          // clicked so its listbox options are reached and a dead
          // combobox counts as inert; options inside the open listbox
          // are prioritized below, and a listbox that closes after a
          // choice is reopened through the combobox's aria-controls.
          if(el.getAttribute('role')==='combobox'&&(el.tagName==='INPUT'||el.tagName==='SELECT'||el.tagName==='TEXTAREA'))return;
          // A native range/number input carrying role=slider/spinbutton is
          // exercised by filling it; stepping or clicking it here would
          // count a working field as inert. A read-only value control
          // cannot be changed by a user either, so it is not activated.
          if((el.getAttribute('role')==='slider'||el.getAttribute('role')==='spinbutton')&&(el.tagName==='INPUT'||el.getAttribute('aria-readonly')==='true'))return;
          discoveredButtons[key]=true;
          if(clickedKeys[key])return;
          // Controls inside the visible tab panel, menu, listbox or tree
          // are tested before outside controls, because switching,
          // choosing or navigating away hides them again. A treeitem that
          // contains other controls waits behind them, so collapsing it
          // cannot hide its children before they are tested.
          var containsControls=el.getAttribute('role')==='treeitem'&&el.querySelector&&el.querySelector('button,[role=button],[role=tab],[role=menuitem],[role=option],[role=switch],[role=checkbox],[role=radio],[role=link],[role=treeitem],[role=combobox],[role=slider],[role=spinbutton],a[href^="#"],a:not([href]),a[href=""]');
          if(el.getAttribute('role')!=='tab'&&!containsControls&&el.closest&&el.closest('[role=tabpanel],[role=menu],[role=listbox],[role=tree]')){
            if(!panelNext){panelNext=el;panelNextKey=key;}
          }else if(el.getAttribute('role')==='link'||plainAnchor||plainClickable){
            if(!linkNext){linkNext=el;linkNextKey=key;}
          }else if(!next){next=el;nextKey=key;}
        });
        if(panelNext){next=panelNext;nextKey=panelNextKey;}
        else if(await reopenClosedMenu()){
          // The menu/listbox is open again; rediscover so its remaining
          // items join this round instead of an outside control.
          openAllDisclosures();
          fillInputs();
          continue;
        }
        else if(!next&&linkNext){next=linkNext;nextKey=linkNextKey;}
        R.buttons=Object.keys(discoveredButtons).length;
        if(!next)break;
        if(clickedNodes)clickedNodes.add(next);
        clickedKeys[nextKey]=true;
        var before=snapshot();
        var nextRole=next.getAttribute('role');
        var nextMenuContainer=(nextRole==='menuitem'||nextRole==='option')&&next.closest?next.closest('[role=menu],[role=listbox]'):null;
        try{
          if(nextRole==='slider'||nextRole==='spinbutton'){
            // Step the value the way a keyboard user does: ArrowUp raises
            // it in both directions of layout, unless it already sits at
            // its maximum, where only ArrowDown can move a working
            // control. If the key step changed nothing, fall back to the
            // click a pointer user makes, so a click-only control is
            // still exercised and only a truly dead one counts as inert.
            var valueNow=parseFloat(next.getAttribute('aria-valuenow'));
            var valueMax=parseFloat(next.getAttribute('aria-valuemax'));
            var arrow=(isFinite(valueNow)&&isFinite(valueMax)&&valueNow>=valueMax)?'ArrowDown':'ArrowUp';
            next.dispatchEvent(new KeyboardEvent('keydown',{key:arrow,bubbles:true,cancelable:true}));
            next.dispatchEvent(new KeyboardEvent('keyup',{key:arrow,bubbles:true,cancelable:true}));
            R.clicked++;await wait(60);
            if(snapshot()===before)next.click();
            await wait(100);measureLayout();
          }else{
            next.click();R.clicked++;await wait(100);measureLayout();
          }
          // A menu/listbox closing after an item is not by itself an
          // effect: reopen it before judging, so a dead item that only
          // closes the menu still counts as inert, while a real action
          // (selection, revealed content, saved data) still differs.
          if(nextMenuContainer&&document.contains(nextMenuContainer)&&isHidden(nextMenuContainer))await reopenMenuContainer(nextMenuContainer);
          if(snapshot()!==before)R.effectiveClicks++;else R.inertButtons++;
        }
        catch(e){R.errors.push('click: '+e.message);}
        // Fill fields this click revealed only after the click's own effect
        // is judged, so filling a new field cannot make an inert button
        // look effective in the snapshot comparison above. Disclosures the
        // click revealed are opened at this same point, for the same
        // reason: opening one must not make an inert button look effective.
        openAllDisclosures();
        fillInputs();
      }
      // Forms revealed by the last click (or left when the click budget
      // ran out) still get their submit round.
      await submitDiscoveredForms();
      await wait(90);
      R.interactionStorageWrites=Math.max(0,R.storageWrites-storageWritesAtStart);
      try{R.storageKeys=localStorage.length;}catch(e){}
      try{
        measureLayout(true);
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
  effectiveClicks?: number; inertButtons?: number; actionEffects?: number; storageWrites?: number; interactionStorageWrites?: number; formStorageWrites?: number; storageKeys?: number; storageReadBackFailures?: number;
  unlabeledInputs?: number; unnamedButtons?: number; imagesWithoutAlt?: number; customButtonsWithoutTabindex?: number; customButtonsWithoutKeyActivation?: number;
  viewportWidth?: number; clippedElements?: string[]; overflowPx?: number; horizontalOverflow?: boolean; smallTapTargets?: number; cssVarCount?: number; mediaQueryCount?: number; blankScreens?: number;
}

export function runtimeIssues(r: RuntimeReport | null): StaticIssue[] {
  if (!r) return [{ severity: 'critical', file: '*', message: 'הבדיקה בזמן ריצה לא הסתיימה (האפליקציה נתקעה או לא נטענה)' }];
  if (!r.done) return [{ severity: 'critical', file: '*', message: 'בדיקת זמן הריצה החזירה דוח חלקי בלבד; אין לאשר את האפליקציה לפני שהבדיקה מסתיימת' }];
  const issues: StaticIssue[] = [];
  for (const e of Array.from(new Set(r.errors)).slice(0, 10)) issues.push({ severity: 'critical', file: '*', message: `שגיאת JavaScript: ${e}` });
  for (const e of Array.from(new Set(r.consoleErrors)).slice(0, 5)) issues.push({ severity: 'major', file: '*', message: `console.error: ${e}` });
  if (r.textLength < 20) issues.push({ severity: 'critical', file: 'index.html', message: 'המסך כמעט ריק אחרי הטעינה' });
  if ((r.blankScreens ?? 0) > 0) issues.push({ severity: 'critical', file: 'index.html', message: `ניווט בתוך האפליקציה הוביל למסך ריק (${r.blankScreens} מסכים בלי טקסט, כפתורים או תוכן); כל מסך חייב להציג תוכן ודרך חזרה, בלי מסך לבן` });
  if (r.buttons === 0 && r.inputs === 0) issues.push({ severity: 'major', file: 'index.html', message: 'אין באפליקציה כפתורים או שדות' });
  if ((r.unlabeledInputs ?? 0) > 0) issues.push({ severity: 'major', file: 'index.html', message: `נמצאו ${r.unlabeledInputs} שדות ללא שם נגיש; יש להוסיף label או aria-label לכל שדה` });
  if ((r.unnamedButtons ?? 0) > 0) issues.push({ severity: 'major', file: 'index.html', message: `נמצאו ${r.unnamedButtons} פקדים ללא שם נגיש; יש להוסיף טקסט גלוי או aria-label` });
  if ((r.customButtonsWithoutTabindex ?? 0) > 0) issues.push({ severity: 'major', file: 'index.html', message: `נמצאו ${r.customButtonsWithoutTabindex} רכיבים לחיצים שאינם נגישים למקלדת; יש להוסיף tabindex="0" או להשתמש בכפתור HTML רגיל` });
  if ((r.customButtonsWithoutKeyActivation ?? 0) > 0) issues.push({ severity: 'major', file: 'index.html', message: `נמצאו ${r.customButtonsWithoutKeyActivation} רכיבים לחיצים שאפשר להגיע אליהם במקלדת אבל לא להפעיל ב-Enter או רווח; יש להוסיף מטפל מקלדת או להשתמש בכפתור HTML רגיל` });
  if ((r.imagesWithoutAlt ?? 0) > 0) issues.push({ severity: 'major', file: 'index.html', message: `נמצאו ${r.imagesWithoutAlt} תמונות ללא מאפיין alt; יש להוסיף תיאור או alt ריק לתמונה דקורטיבית` });
  const effectiveClicks = r.effectiveClicks ?? 0;
  const inertButtons = r.inertButtons ?? 0;
  if (r.buttons > 0 && r.clicked > 0 && effectiveClicks === 0) {
    issues.push({ severity: 'major', file: '*', message: 'לחיצה על הכפתורים שנבדקו לא שינתה את הממשק או את הנתונים; ייתכן שיש כפתורי דמה' });
  } else if (inertButtons >= 3 && inertButtons > effectiveClicks) {
    // One working button must not hide a mostly-dead interface: when most tested
    // controls do nothing, the product is a shell even if a single action works.
    issues.push({ severity: 'major', file: '*', message: `רוב הכפתורים שנבדקו אינם עושים דבר (${inertButtons} ללא השפעה מול ${effectiveClicks} משפיעים); יש לחבר כל כפתור לפעולה אמיתית עם משוב גלוי, בלי כפתורי דמה` });
  }
  if (r.forms > 0 && (r.formStorageWrites ?? 0) === 0) issues.push({ severity: 'major', file: '*', message: 'שליחת הטפסים שנבדקו לא שמרה נתונים ב־localStorage; כתיבה בזמן הקלדה בלבד אינה נחשבת לשמירת טופס' });
  if ((r.storageReadBackFailures ?? 0) > 0) issues.push({ severity: 'major', file: '*', message: 'נמצאו כתיבות לאחסון שלא ניתן היה לקרוא בחזרה; שמירת הנתונים אינה מאומתת' });
  if (r.clippedElements?.length) issues.push({ severity: 'major', file: 'styles.css', message: `תוכן חתוך ברוחב ${r.viewportWidth ?? 360}px: ${r.clippedElements.slice(0, 6).join(' ; ')}. אסור להסתיר את החריגה; יש לגרום לאלמנטים להתכווץ, לרדת שורה או להיערם.` });
  if (r.horizontalOverflow) issues.push({ severity: 'major', file: 'styles.css', message: `קיימת גלילה אופקית במובייל (${r.overflowPx ?? 0}px מעבר לרוחב המסך); יש להתאים את הפריסה לרוחב 360px ללא חיתוך` });
  const smallTapTargets = r.smallTapTargets ?? 0;
  if (smallTapTargets >= 3) {
    // The builder prompt already requires >=44px tap areas; 36px is the measured
    // floor. A few small targets mean the mobile layout was not really designed
    // for thumbs, so QA must not pass on scores alone.
    issues.push({ severity: 'major', file: 'styles.css', message: `נמצאו ${smallTapTargets} אזורי לחיצה קטנים מ־36px; יש להגדיל כל כפתור, קישור ושדה לאזור לחיצה של לפחות 44px במובייל` });
  } else if (smallTapTargets > 0) {
    issues.push({ severity: 'minor', file: 'styles.css', message: `נמצאו ${smallTapTargets} אזורי לחיצה קטנים מ־36px; מומלץ להגדיל אותם ללפחות 44px במובייל` });
  }
  return issues;
}
