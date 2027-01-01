import { freeformDescriptionIssue } from '../src/builder/pipeline';
import { parseFileBlocks, staticCheck, securityCheck, utf8ByteLength, bundle, TEST_HARNESS, runtimeIssues, isAllowedPath, isPreviewNavigationAllowed } from '../src/builder/files';
import { buildApp, modifyApp, makeSpec, clarifyingQuestions, withAnswers, designUi, contrast, runQa, generateCode, fixCode, specQualityIssues, implementationContractIssues, implementationContractToken, dataPersistenceIssues, productPlaybookFor, auditDesignCraft, designAuditIssues, buildDesignBlueprint, parseQualityScores, qualityScoreIssues, QUALITY_SCORE_BAR, VISUAL_FINISH_CONTRACT, PRODUCT_DISCOVERY_CONTRACT, type Checkpoint } from '../src/builder/pipeline';
import { zipProject } from '../src/builder/zip';
import { GeminiEngine } from '../src/ai/gemini';
import * as repo from '../src/db/repo';
import { testDb, fakeGemini, textReply } from './helpers';
import { jsdomRuntimeTest } from './jsdomRunner';
import JSZip from 'jszip';

const GOOD_HTML = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>לקוחות</title><link rel="stylesheet" href="styles.css"></head>
<body data-product-screen="ראשי"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/></svg><h1>ניהול לקוחות</h1><form id="f"><label>שם <input id="n"></label><button type="submit">הוסף</button></form><ul id="l"></ul><section aria-label="רכיבי מוצר"><span data-product-signature="ציר-זמן-מודגש">ציר זמן</span><span data-product-signature="מד-עוצמה-גרפי">מד עוצמה</span><span data-product-signature="סרגל-כלים-צף">כלים</span><span data-product-signature="תור-מעקבים-לפי-דחיפות">תור מעקבים לפי דחיפות</span></section><script src="app.js"></script></body></html>`;
const GOOD_JS = `var KEY='clients';function load(){try{return JSON.parse(localStorage.getItem(KEY)||'[]')}catch(e){return []}}
function render(){var l=document.getElementById('l');l.textContent='';load().forEach(function(c){var li=document.createElement('li');li.textContent=c;l.appendChild(li);});}
document.getElementById('f').addEventListener('submit',function(e){e.preventDefault();var v=document.getElementById('n').value.trim();if(!v)return;var a=load();a.push(v);localStorage.setItem(KEY,JSON.stringify(a));render();});render();`;
const BAD_JS = `document.getElementById('missing').addEventListener('click', function(){});`;
const GOOD_CSS = `:root{--bg:#ffffff;--surface:#f8fafc;--text:#111827;--muted:#4b5563;--primary:#0f766e;--accent:#f59e0b;--ink:#000;--paper:#fff;--radius:14px}body{background:var(--bg);color:var(--text);font-family:sans-serif}h1{font-size:28px}form{display:grid;gap:10px}label{display:grid;gap:6px}input{padding:12px;border:1px solid var(--muted);border-radius:var(--radius)}button{padding:12px;background:var(--primary);color:#fff;border:0;border-radius:var(--radius)}button:hover{opacity:.9}button:focus-visible{outline:3px solid var(--accent)}button:active{transform:translateY(1px)}button:disabled{opacity:.4}ul{list-style:none;padding:0}li{padding:10px;border-bottom:1px solid var(--surface)}section{display:flex;gap:8px;flex-wrap:wrap}span{padding:6px 10px;background:var(--surface);border-radius:999px}svg{width:32px;height:32px;color:var(--primary)}@media (min-width:768px){body{max-width:760px;margin:auto}form{grid-template-columns:1fr auto}}@media (prefers-reduced-motion:reduce){*{transition:none}}`;
const files = (js: string) => `=== FILE: index.html ===\n${GOOD_HTML}\n=== END FILE ===\n=== FILE: styles.css ===\n${GOOD_CSS}\n=== END FILE ===\n=== FILE: app.js ===\n${js}\n=== END FILE ===`;
const DESIGN_OBJECT = { primary: '#0f766e', background: '#ffffff', text: '#111827', accent: '#f59e0b', font: 'Rubik', radius: 14, style: 'אולפן יצירה עם היררכיה טיפוגרפית דרמטית', visual_direction: 'שפת עיצוב ייחודית עם אזור עבודה מרכזי, טיפוגרפיה חזקה, משטחים כהים ונקודות צבע מדודות שמכוונות את המשתמש לפעולה.', layout_principles: ['אזור עבודה מרכזי רחב', 'כלים מופיעים בהקשר לפעולה', 'היררכיה טיפוגרפית ברורה'], signature_elements: ['ציר זמן מודגש', 'מד עוצמה גרפי', 'סרגל כלים צף'], navigation: 'ניווט פרויקטים ואזור עבודה', interaction_model: 'פעולות ישירות בתוך סביבת העבודה עם משוב מיידי', avoid_patterns: ['גריד כרטיסים גנרי'], components: ['ציר זמן אינטראקטיבי', 'מד עוצמה', 'סרגל כלים צף', 'חלונית פרויקט'], screens: [{ name: 'ראשי', layout: 'קנבס עבודה רחב עם ציר זמן מרכזי, מסלולי שמע וסרגל כלים צף.' }] };
const DESIGN = JSON.stringify(DESIGN_OBJECT);
const SPEC = { name: 'לקוחות', summary: 'מערכת לניהול קשרי לקוחות לעסק קטן', product_type: 'מערכת CRM לעסק קטן', core_value: 'לרכז את כל הלקוחות והמעקבים במקום אחד', primary_workflow: 'פתיחת כרטיס לקוח, תיעוד שיחה וקביעת מעקב הבא', users: ['בעל עסק קטן ונציגי שירות'], navigation: 'ניווט צדדי בין לקוחות, משימות ודוחות', interaction_model: 'חיפוש לקוח, פתיחת כרטיס ועדכון היסטוריית קשר', visual_direction: 'סביבת עבודה עסקית צפופה ומאורגנת עם טיפוגרפיה ברורה', screens: [{ name: 'ראשי', purpose: 'סקירת לקוחות ומעקב יומי', layout: 'רשימת עבודה ממוקדת עם אזור חיפוש ופעולות מהירות', primary_action: 'פתיחת לקוח חדש', elements: ['חיפוש', 'רשימת לקוחות'], unique_elements: ['תור מעקבים לפי דחיפות'] }], data: [{ entity: 'לקוח', fields: ['שם', 'טלפון', 'סטטוס'] }], flows: ['יצירת לקוח ועדכון פרטי קשר'], avoid_patterns: ['גריד כרטיסים גנרי ללא קשר לזרימת העבודה'], design: { primary: '#000', background: '#fff', style: '' }, success_criteria: ['אפשר להוסיף לקוח', 'אפשר לחפש לקוח קיים'], assumptions: [] };

test('visual finish contract sets professional craft quality without prescribing a copied template', () => {
  expect(VISUAL_FINISH_CONTRACT).toContain('זהות מוצרית');
  expect(VISUAL_FINISH_CONTRACT).toContain('תכנן בנפרד מובייל 360px ודסקטופ');
  expect(VISUAL_FINISH_CONTRACT).toContain('אסור להעתיק את מבנה מסכי ההשראה');
  expect(VISUAL_FINISH_CONTRACT).toContain('wireframe, CRUD בסיסי');
  expect(VISUAL_FINISH_CONTRACT).toContain('מצבי empty/loading/error/success');
});

test('parses file blocks, including fenced content', () => {
  const f = parseFileBlocks('=== FILE: app.js ===\n```js\nx=1\n```\n=== END FILE ===');
  expect(f).toEqual([{ path: 'app.js', content: 'x=1' }]);
});

test('path rules keep each project isolated', () => {
  expect(isAllowedPath('index.html')).toBe(true);
  expect(isAllowedPath('js/app.js')).toBe(true);
  expect(isAllowedPath('../etc/passwd.txt')).toBe(false);
  expect(isAllowedPath('/abs.js')).toBe(false);
  expect(isAllowedPath('a.exe')).toBe(false);
  expect(isAllowedPath('assets//logo.svg')).toBe(false);
  expect(isAllowedPath('assets///logo.svg')).toBe(false);
  expect(isAllowedPath('assets/.js')).toBe(false);
  expect(isAllowedPath('assets/.hidden.js')).toBe(false);
  expect(isAllowedPath('assets/icons/logo.svg')).toBe(true);
  expect(isAllowedPath('assets/icons/brand/logo.svg')).toBe(false);
});

test('static checks reject duplicate paths regardless of filename case', () => {
  const issues = staticCheck([
    { path: 'index.html', content: '<html dir="rtl"><head><meta name="viewport"></head><body></body></html>' },
    { path: 'app.js', content: 'safe()' },
    { path: 'APP.JS', content: 'override()' },
  ]);
  expect(issues.some((issue) => issue.severity === 'critical' && issue.message.includes('מופיע יותר מפעם אחת'))).toBe(true);
});

test('static checks reject duplicate HTML ids that can break screen navigation', () => {
  const issues = staticCheck([
    { path: 'index.html', content: '<html dir="rtl"><head><meta name="viewport"></head><body><main id="home"></main><section id="home"></section></body></html>' },
  ]);
  expect(issues.some((issue) => issue.severity === 'major' && issue.message.includes('מזהה HTML כפול "home"'))).toBe(true);
});

test('static checks reject in-page navigation links with missing targets', () => {
  const issues = staticCheck([
    { path: 'index.html', content: '<html dir="rtl"><head><meta name="viewport"></head><body><nav><a href="#settings">הגדרות</a></nav><main id="home"></main></body></html>' },
  ]);
  expect(issues.some((issue) => issue.severity === 'major' && issue.message.includes('יעד "#settings" שאינו קיים'))).toBe(true);
});

test('static navigation checks ignore IDs inside comments and inline script strings', () => {
  const issues = staticCheck([
    { path: 'index.html', content: '<html dir="rtl"><head><meta name="viewport"></head><body><!-- <div id="home"></div><a href="#ghost"> --><main id="home"></main><script>var example = \'<section id="home"><a href="#ghost">\';</script><a href="#home">בית</a></body></html>' },
  ]);
  expect(issues.some((issue) => issue.message.includes('מזהה HTML כפול "home"'))).toBe(false);
  expect(issues.some((issue) => issue.message.includes('יעד "#ghost"'))).toBe(false);
});

test('static navigation checks support valid unquoted HTML id and href attributes without matching data attributes', () => {
  const issues = staticCheck([
    { path: 'index.html', content: '<html dir=rtl><head><meta name=viewport></head><body><nav><a data-href="#missing" href=#settings>הגדרות</a></nav><main data-id="fake" id=settings></main></body></html>' },
  ]);
  expect(issues.some((issue) => issue.message.includes('ניווט פנימי') || issue.message.includes('מזהה HTML כפול'))).toBe(false);
});

test('static checks accept valid unique in-page navigation targets', () => {
  const issues = staticCheck([
    { path: 'index.html', content: '<html dir="rtl"><head><meta name="viewport"></head><body><nav><a href="#settings">הגדרות</a></nav><main id="settings"></main></body></html>' },
  ]);
  expect(issues.some((issue) => issue.message.includes('ניווט פנימי') || issue.message.includes('מזהה HTML כפול'))).toBe(false);
});

test('security checks inspect executable files with uppercase extensions', () => {
  const issues = staticCheck([
    { path: 'index.html', content: '<html dir="rtl"><head><meta name="viewport"></head><body></body></html>' },
    { path: 'APP.JS', content: 'eval("alert(1)")' },
  ]);
  expect(issues.some((issue) => issue.message.includes('eval'))).toBe(true);
  const security = securityCheck([{ path: 'APP.JS', content: 'fetch(endpoint)' }]);
  expect(security.some((issue) => issue.message.includes('האפליקציה שולחת'))).toBe(true);
});

test('file size accounting uses UTF-8 bytes for Hebrew and emoji', () => {
  expect(utf8ByteLength('abc')).toBe(3);
  expect(utf8ByteLength('שלום')).toBe(8);
  expect(utf8ByteLength('🙂')).toBe(4);
  const issues = staticCheck([
    { path: 'index.html', content: '<html dir="rtl"><head><meta name="viewport"></head><body></body></html>' },
    { path: 'large.txt', content: 'א'.repeat(125001) },
  ]);
  expect(issues.some((issue) => issue.message.includes('קובץ גדול מדי'))).toBe(true);
});

test('static check finds missing files and remote dependencies', () => {
  const issues = staticCheck([{ path: 'index.html', content: '<html dir="rtl"><head><meta name="viewport"><script src="https://cdn.x/y.js"></script></head><body><script src="app.js"></script></body></html>' }]);
  expect(issues.some((i) => /app\.js/.test(i.message))).toBe(true);
  expect(issues.some((i) => /מהאינטרנט/.test(i.message))).toBe(true);
});

test('bundle inlines css and js', () => {
  const html = bundle(parseFileBlocks(files(GOOD_JS)));
  expect(html).toContain('<style>');
  expect(html).not.toContain('src="app.js"');
  expect(html).toContain("var KEY='clients'");
});

test('bundled app previews enforce a restrictive Content Security Policy', () => {
  const html = bundle(parseFileBlocks(files(GOOD_JS)));
  expect(html).toContain('Content-Security-Policy');
  expect(html).toContain("connect-src 'none'");
  expect(html).toContain("frame-src 'none'");
  expect(html).toContain("form-action 'none'");
});

test('preview navigation is limited to the generated app origin', () => {
  const base = 'https://p42.superagent.invalid/';
  expect(isPreviewNavigationAllowed('https://p42.superagent.invalid/index.html', base)).toBe(true);
  expect(isPreviewNavigationAllowed('about:blank', base)).toBe(true);
  expect(isPreviewNavigationAllowed('https://example.com', base)).toBe(false);
  expect(isPreviewNavigationAllowed('https://p42.superagent.invalid.evil.com/', base)).toBe(false);
  expect(isPreviewNavigationAllowed('javascript:alert(1)', base)).toBe(false);
  expect(isPreviewNavigationAllowed('file:///etc/passwd', base)).toBe(false);
});
test('runtime harness runs a working app with no errors', async () => {
  const r = await jsdomRuntimeTest(bundle(parseFileBlocks(files(GOOD_JS)), TEST_HARNESS));
  expect(r).not.toBeNull();
  expect(r!.errors).toEqual([]);
  expect(r!.forms).toBe(1);
  expect(r!.storageWrites).toBeGreaterThan(0);
  expect(r!.formStorageWrites).toBeGreaterThan(0);
  expect(r!.storageReadBackFailures).toBe(0);
  expect(runtimeIssues(r).filter((i) => i.severity === 'critical')).toEqual([]);
});

test('runtime harness verifies real button effects and form persistence', async () => {
  const r = await jsdomRuntimeTest(bundle(parseFileBlocks(files(GOOD_JS)), TEST_HARNESS));
  expect(r!.effectiveClicks).toBeGreaterThan(0);
  expect(r!.storageWrites).toBeGreaterThan(0);
  expect(r!.formStorageWrites).toBeGreaterThan(0);
  expect(runtimeIssues(r).some((i) => i.message.includes('כפתורי דמה'))).toBe(false);
});

test('runtime QA flags storage writes that cannot be read back', () => {
  const report = { done: true, errors: [], consoleErrors: [], clicked: 0, inputs: 0, forms: 0, title: 'בדיקה', textLength: 40, buttons: 0, storageReadBackFailures: 1 } as any;
  expect(runtimeIssues(report).some((issue) => issue.message.includes('לקרוא בחזרה'))).toBe(true);
});

test('planned data entities require runtime evidence of persistence', () => {
  const spec = { data: [{ entity: 'לקוחות', fields: ['name'] }] };
  const noWrite = { done: true, storageWrites: 0 } as any;
  const persisted = { done: true, storageWrites: 2, interactionStorageWrites: 1 } as any;
  expect(dataPersistenceIssues(spec as any, noWrite)).toHaveLength(1);
  expect(dataPersistenceIssues(spec as any, persisted)).toEqual([]);
  expect(dataPersistenceIssues(spec as any, { done: true, storageWrites: 2, interactionStorageWrites: 0 } as any)).toHaveLength(1);
  expect(dataPersistenceIssues({ data: [] } as any, noWrite)).toEqual([]);
  expect(dataPersistenceIssues(spec as any, null)).toEqual([]);
});
test('runtime harness recognizes live checkbox and radio state changes as effective interactions', async () => {
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body><h1>בדיקת מצב חי</h1><input id="choice" type="checkbox"><button type="button" id="toggle">החלף מצב</button><script>document.getElementById("toggle").addEventListener("click",function(){document.getElementById("choice").checked=!document.getElementById("choice").checked;});</script></body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  expect(r!.clicked).toBeGreaterThan(0);
  expect(r!.effectiveClicks).toBeGreaterThan(0);
  expect(r!.inertButtons).toBe(0);
  expect(runtimeIssues(r).some((i) => i.message.includes('כפתורי דמה'))).toBe(false);
});

test('runtime harness rejects inert buttons and forms that do not persist data', async () => {
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body><h1>בדיקת פעולות</h1><button type="button">כפתור ללא פעולה</button><form><label>שם<input id="name"></label><button type="submit">שמירה</button></form></body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  const issues = runtimeIssues(r);
  expect(issues.some((i) => i.severity === 'major' && i.message.includes('כפתורי דמה'))).toBe(true);
  expect(issues.some((i) => i.severity === 'major' && i.message.includes('שליחת הטפסים'))).toBe(true);
});
test('runtime QA blocks a mostly-dead interface even when one button works', () => {
  const base = { done: true, errors: [], consoleErrors: [], inputs: 0, forms: 0, title: 'בדיקה', textLength: 100 };
  const mostlyDead = { ...base, buttons: 6, clicked: 6, effectiveClicks: 1, inertButtons: 5 } as any;
  expect(runtimeIssues(mostlyDead).some((i) => i.severity === 'major' && i.message.includes('רוב הכפתורים'))).toBe(true);
  const mostlyAlive = { ...base, buttons: 7, clicked: 7, effectiveClicks: 5, inertButtons: 2 } as any;
  expect(runtimeIssues(mostlyAlive).some((i) => i.message.includes('כפתורי דמה'))).toBe(false);
});
test('runtime QA gates many small tap targets and only notes a couple', () => {
  const base = { done: true, errors: [], consoleErrors: [], inputs: 0, forms: 0, title: 'בדיקה', textLength: 100, buttons: 4, clicked: 4, effectiveClicks: 4, inertButtons: 0 };
  const many = { ...base, smallTapTargets: 3 } as any;
  expect(runtimeIssues(many).some((i) => i.severity === 'major' && i.message.includes('אזורי לחיצה קטנים'))).toBe(true);
  const few = { ...base, smallTapTargets: 2 } as any;
  const fewIssues = runtimeIssues(few).filter((i) => i.message.includes('אזורי לחיצה קטנים'));
  expect(fewIssues).toHaveLength(1);
  expect(fewIssues[0].severity).toBe('minor');
  const none = { ...base, smallTapTargets: 0 } as any;
  expect(runtimeIssues(none).some((i) => i.message.includes('אזורי לחיצה קטנים'))).toBe(false);
});
test('runtime harness measures tap targets through labels and skips inline links and disabled controls', async () => {
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body><h1>בדיקת אזורי לחיצה</h1>'
    + '<button type="button" data-w="20" data-h="20">א</button><button type="button" data-w="20" data-h="20">ב</button><button type="button" data-w="20" data-h="20">ג</button>'
    + '<button type="button" data-w="20" data-h="20" disabled>מושבת</button>'
    + '<label data-w="140" data-h="44"><input type="checkbox" data-w="16" data-h="16">אפשרות עם תווית גדולה</label>'
    + '<p>טקסט רץ עם <a href="#x" data-w="30" data-h="18">קישור בתוך משפט</a> ועוד טקסט</p>'
    + '<script>Element.prototype.getBoundingClientRect=function(){var w=Number(this.getAttribute&&this.getAttribute("data-w")||0);var h=Number(this.getAttribute&&this.getAttribute("data-h")||0);return{width:w,height:h,top:0,left:0,right:w,bottom:h,x:0,y:0};};</script>'
    + '</body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  expect(r!.smallTapTargets).toBe(3);
  expect(runtimeIssues(r).some((i) => i.severity === 'major' && i.message.includes('אזורי לחיצה קטנים'))).toBe(true);
});
test('runtime harness merges small tap targets across screens without double-counting persistent controls', async () => {
  // Persistent small button (counted once however many screens are measured),
  // one small button only on the first screen, two only on the second screen.
  // Final-screen-only measurement would report 3; merged measurement reports 4.
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body><h1>בדיקת מסכים</h1>'
    + '<button type="button" data-w="20" data-h="20">קבוע</button>'
    + '<div id="screen"><button type="button" data-w="20" data-h="20">ראשון</button></div>'
    + '<button type="button" data-w="160" data-h="48" id="next">למסך הבא</button>'
    + '<script>Element.prototype.getBoundingClientRect=function(){var w=Number(this.getAttribute&&this.getAttribute("data-w")||0);var h=Number(this.getAttribute&&this.getAttribute("data-h")||0);return{width:w,height:h,top:0,left:0,right:w,bottom:h,x:0,y:0};};'
    + 'document.getElementById("next").addEventListener("click",function(){document.getElementById("screen").innerHTML=\'<button type="button" data-w="20" data-h="20">שני א</button><button type="button" data-w="20" data-h="20">שני ב</button>\';});</script>'
    + '</body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  expect(r!.smallTapTargets).toBe(4);
});
test('runtime harness merges accessibility defects across screens without double-counting persistent controls', async () => {
  // Persistent unnamed button (counted once), one defect of each kind only on
  // the first screen and one only on the second. Initial-screen-only audit
  // would report 1 of each; merged measurement reports 2 of each.
  const gif = 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body><h1>בדיקת נגישות בין מסכים</h1>'
    + '<button type="button"><svg></svg></button>'
    + '<div id="screen"><input id="first-field" type="email"><img src="' + gif + '"><div role="button" aria-label="ראשון"></div></div>'
    + '<button type="button" id="next">למסך הבא</button>'
    + '<script>document.getElementById("next").addEventListener("click",function(){document.getElementById("screen").innerHTML=\'<textarea id="second-field"></textarea><button type="button"><svg></svg></button><img src="' + gif + '#2"><div role="button" aria-label="שני"></div>\';});</script>'
    + '</body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  expect(r!.unlabeledInputs).toBe(2);
  expect(r!.unnamedButtons).toBe(2);
  expect(r!.imagesWithoutAlt).toBe(2);
  expect(r!.customButtonsWithoutTabindex).toBe(2);
});

test('runtime harness gates a blank screen reached after navigation', async () => {
  // First screen is full; the only button wipes the body (white screen).
  // Initial-screen-only text measurement would pass this product.
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body><h1>מסך פתיחה מלא בתוכן</h1><p>טקסט הסבר ארוך שמראה שהמסך הראשון תקין לגמרי</p>'
    + '<button type="button" id="go">מעבר למסך הבא</button>'
    + '<script>document.getElementById("go").addEventListener("click",function(){document.body.innerHTML="";});</script>'
    + '</body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  expect(r!.textLength).toBeGreaterThanOrEqual(20);
  expect(r!.blankScreens).toBe(1);
  expect(runtimeIssues(r).some((i) => i.severity === 'critical' && i.message.includes('מסך ריק'))).toBe(true);
});
test('runtime harness does not call a visual canvas screen or a transient loading state blank', async () => {
  const head = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width">';
  const canvasHtml = head + '<script>function go(){document.body.innerHTML=\'<canvas width="300" height="200"></canvas>\';}</script></head>'
    + '<body><h1>משחק ציור</h1><p>טקסט הסבר ארוך שמראה שהמסך הראשון תקין לגמרי</p><button type="button" onclick="go()">התחלת משחק</button></body></html>';
  const canvasReport = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: canvasHtml }], TEST_HARNESS));
  expect(canvasReport).not.toBeNull();
  expect(canvasReport!.blankScreens).toBe(0);
  // Click shows an empty loading state, then real content arrives before the
  // final measurement: a transient state must not gate the product.
  const loadingHtml = head + '<script>function go(){document.body.innerHTML="";setTimeout(function(){document.body.innerHTML=\'<h1>התוכן הגיע</h1><p>טקסט מלא אחרי הטעינה עם הסבר ברור למשתמש</p><button type="button">המשך</button>\';},150);}</script></head>'
    + '<body><h1>מסך פתיחה</h1><p>טקסט הסבר ארוך שמראה שהמסך הראשון תקין לגמרי</p><button type="button" onclick="go()">טעינת תוכן</button></body></html>';
  const loadingReport = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: loadingHtml }], TEST_HARNESS));
  expect(loadingReport).not.toBeNull();
  expect(loadingReport!.blankScreens).toBe(0);
});

test('runtime harness clicks buttons that only appear on a later screen', async () => {
  // The first screen has one working navigation button; the second screen
  // re-renders that same navigation button (persistent chrome, must not be
  // clicked again in a loop) plus three inert buttons. A first-screen
  // snapshot would click only the navigation button and pass this product.
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body>'
    + '<h1>מסך ראשון</h1><p>תוכן פתיחה מלא עם הסבר ברור למשתמש החדש</p><button type="button" id="next">למסך הבא</button>'
    + '<script>document.addEventListener("click",function(e){if(e.target.id==="next"){document.body.innerHTML=\'<h1>מסך שני</h1><p>תוכן המסך השני עם פעולות נוספות למשתמש</p><button type="button" id="next">למסך הבא</button><button type="button">פעולה א</button><button type="button">פעולה ב</button><button type="button">פעולה ג</button>\';}});</script>'
    + '</body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  expect(r!.buttons).toBe(4);
  expect(r!.clicked).toBe(4);
  expect(r!.effectiveClicks).toBe(1);
  expect(r!.inertButtons).toBe(3);
  expect(runtimeIssues(r).some((i) => i.severity === 'major' && i.message.includes('רוב הכפתורים'))).toBe(true);
});
test('runtime harness fills and submits forms that only appear on later screens', async () => {
  // The first screen has a persistent search field and one navigation
  // button. The second screen re-renders that same search field (must not
  // be refilled or re-counted) plus a form whose submit handler only saves
  // non-empty data, and submitting it reveals a third-screen form. A
  // first-screen input snapshot would submit the second form empty and
  // never reach the third.
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body>'
    + '<h1>מסך ראשון</h1><label>חיפוש<input id="q"></label><button type="button" id="next">למסך הבא</button>'
    + '<script>document.addEventListener("click",function(e){if(e.target.id==="next"){document.body.innerHTML=\'<h1>מסך שני</h1><label>חיפוש<input id="q"></label><form id="f2"><label>שם מלא<input id="full-name"></label></form>\';}});'
    + 'document.addEventListener("submit",function(e){e.preventDefault();if(e.target.id==="f2"){var v=document.getElementById("full-name").value.trim();if(!v)return;localStorage.setItem("second",v);document.body.innerHTML=\'<h1>מסך שלישי</h1><form id="f3"><label>הערה<input id="note"></label></form>\';}else if(e.target.id==="f3"){var n=document.getElementById("note").value.trim();if(n)localStorage.setItem("third",n);}});</script>'
    + '</body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  expect(r!.inputs).toBe(3);
  expect(r!.forms).toBe(2);
  expect(r!.formStorageWrites).toBe(2);
  expect(r!.storageKeys).toBe(2);
});
test('runtime harness submits a first-screen form before navigation replaces it', async () => {
  // The first screen has a form (no submit button of its own) plus a
  // navigation button that replaces the whole screen. A submit phase that
  // only runs after all clicks would find no form left and pass its
  // persistence untested.
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body>'
    + '<h1>מסך ראשון</h1><form id="f1"><label>שם מלא<input id="full-name"></label></form><button type="button" id="next">למסך הבא</button>'
    + '<script>document.addEventListener("submit",function(e){e.preventDefault();var v=document.getElementById("full-name").value.trim();if(v)localStorage.setItem("first",v);});'
    + 'document.getElementById("next").addEventListener("click",function(){document.body.innerHTML=\'<h1>מסך שני</h1><p>תוכן המסך השני בלי טופס בכלל למשתמש</p>\';});</script>'
    + '</body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  expect(r!.forms).toBe(1);
  expect(r!.formStorageWrites).toBe(1);
  expect(r!.storageKeys).toBe(1);
});
test('runtime harness opens details disclosures so hidden controls are tested', async () => {
  // The style rule mirrors the browser UA stylesheet: content of a closed
  // <details> is not rendered. Behind the outer disclosure sit a form with
  // an unlabeled field, and behind a nested disclosure three buttons, two
  // of them inert. Without opening the summaries, QA would skip the
  // buttons as hidden, never audit the field, and pass this product.
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"><style>details:not([open])>:not(summary){display:none}</style></head><body>'
    + '<h1>הגדרות מתקדמות</h1><p>תוכן פתיחה מלא עם הסבר ברור למשתמש החדש</p>'
    + '<details><summary>אפשרויות נוספות</summary>'
    + '<form id="f"><input id="note"></form>'
    + '<details><summary>פעולות</summary><button type="button" id="works">פעולה עובדת</button><button type="button">פעולה א</button><button type="button">פעולה ב</button><p id="out"></p></details>'
    + '</details>'
    + '<script>document.addEventListener("submit",function(e){e.preventDefault();var v=document.getElementById("note").value.trim();if(v)localStorage.setItem("note",v);});'
    + 'document.getElementById("works").addEventListener("click",function(){document.getElementById("out").textContent="בוצע";});</script>'
    + '</body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  expect(r!.forms).toBe(1);
  expect(r!.formStorageWrites).toBe(1);
  expect(r!.unlabeledInputs).toBe(1);
  expect(r!.buttons).toBe(3);
  expect(r!.clicked).toBe(3);
  expect(r!.effectiveClicks).toBe(1);
  expect(r!.inertButtons).toBe(2);
});
test('runtime harness opens custom accordion toggles so hidden controls are tested', async () => {
  // Generated products often build accordions from clickable divs instead
  // of <details> or real buttons. Behind the outer toggle sit a form with
  // an unlabeled field and a nested toggle hiding three buttons, two of
  // them inert; a class-only header hides one more inert button. Without
  // activating the toggles, QA would skip every hidden control and pass
  // this product.
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body>'
    + '<h1>שאלות נפוצות</h1><p>תוכן פתיחה מלא עם הסבר ברור למשתמש החדש</p>'
    + '<div class="accordion-header" aria-expanded="false" aria-controls="panel1">אפשרויות נוספות</div>'
    + '<div id="panel1" style="display:none"><form id="f"><input id="note"></form>'
    + '<div class="accordion-header" aria-expanded="false" aria-controls="panel2">פעולות</div>'
    + '<div id="panel2" style="display:none"><button type="button" id="works">פעולה עובדת</button><button type="button">פעולה א</button><button type="button">פעולה ב</button><p id="out"></p></div>'
    + '</div>'
    + '<div class="accordion-header">עוד פרטים</div>'
    + '<div id="panel3" style="display:none"><button type="button">פעולה ג</button></div>'
    + '<script>document.addEventListener("click",function(e){var t=e.target;if(t.classList&&t.classList.contains("accordion-header")){var panel=t.getAttribute("aria-controls")?document.getElementById(t.getAttribute("aria-controls")):t.nextElementSibling;var open=panel.style.display!=="none";panel.style.display=open?"none":"block";if(t.hasAttribute("aria-expanded"))t.setAttribute("aria-expanded",String(!open));}});'
    + 'document.addEventListener("submit",function(e){e.preventDefault();var v=document.getElementById("note").value.trim();if(v)localStorage.setItem("note",v);});'
    + 'document.getElementById("works").addEventListener("click",function(){document.getElementById("out").textContent="בוצע";});</script>'
    + '</body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  expect(r!.forms).toBe(1);
  expect(r!.formStorageWrites).toBe(1);
  expect(r!.unlabeledInputs).toBe(1);
  expect(r!.buttons).toBe(4);
  expect(r!.clicked).toBe(4);
  expect(r!.effectiveClicks).toBe(1);
  expect(r!.inertButtons).toBe(3);
});
test('runtime harness activates role=tab tabs and tests each panel before switching', async () => {
  // Generated products often build tabs from divs with role=tab instead of
  // buttons. Only the selected panel is visible, so without activating the
  // other tabs their controls pass QA untested; and activating every tab
  // first would hide the middle panel again before its buttons are clicked.
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body>'
    + '<h1>לוח בקרה</h1><p>תוכן פתיחה מלא עם הסבר ברור למשתמש החדש</p>'
    + '<div role="tablist">'
    + '<div role="tab" id="tab1" aria-selected="true" aria-controls="panel1">ראשי</div>'
    + '<div role="tab" id="tab2" aria-selected="false" aria-controls="panel2">פרטים</div>'
    + '<div role="tab" id="tab3" aria-selected="false" aria-controls="panel3">עוד</div>'
    + '</div>'
    + '<div role="tabpanel" id="panel1"><button type="button" id="works">פעולה עובדת</button><button type="button">פעולה א</button><p id="out"></p></div>'
    + '<div role="tabpanel" id="panel2" style="display:none"><input id="note"><button type="button">פעולה ב</button><button type="button">פעולה ג</button></div>'
    + '<div role="tabpanel" id="panel3" style="display:none"><button type="button">פעולה ד</button></div>'
    + '<script>document.addEventListener("click",function(e){var t=e.target;if(t.getAttribute&&t.getAttribute("role")==="tab"){["panel1","panel2","panel3"].forEach(function(id){document.getElementById(id).style.display=id===t.getAttribute("aria-controls")?"block":"none";});["tab1","tab2","tab3"].forEach(function(id){document.getElementById(id).setAttribute("aria-selected",String(id===t.id));});}});'
    + 'document.getElementById("works").addEventListener("click",function(){document.getElementById("out").textContent="בוצע";});</script>'
    + '</body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  expect(r!.unlabeledInputs).toBe(1);
  // Five panel buttons plus all three tabs: the initially selected tab is
  // clicked once another tab has deselected it, proving switching back.
  expect(r!.buttons).toBe(8);
  expect(r!.clicked).toBe(8);
  expect(r!.effectiveClicks).toBe(4);
  expect(r!.inertButtons).toBe(4);
});
test('runtime harness activates menuitem and option items, reopening a closed menu between items', async () => {
  // Generated products often build menus and listboxes from divs with
  // role=menuitem / role=option instead of buttons. The menu starts closed
  // and closes again after every item, so without activating the items (and
  // reopening the menu through its trigger between them) only the first
  // item would ever be tested. The listbox starts with one option selected;
  // that option is clicked once another selection deselects it, proving
  // switching back. The working menu item reveals an unlabeled field, which
  // the accessibility audit must still catch.
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body>'
    + '<h1>הגדרות תצוגה</h1><p>תוכן פתיחה מלא עם הסבר ברור למשתמש החדש</p>'
    + '<button type="button" id="menu-btn" aria-haspopup="menu" aria-controls="menu" aria-expanded="false">תפריט פעולות</button>'
    + '<div role="menu" id="menu" style="display:none">'
    + '<div role="menuitem" id="works">הצגת שדה</div>'
    + '<div role="menuitem">פעולה א</div>'
    + '<div role="menuitem">פעולה ב</div>'
    + '</div>'
    + '<div role="listbox" id="choices" aria-label="בחירת מצב">'
    + '<div role="option" id="opt1" aria-selected="true">מצב ראשון</div>'
    + '<div role="option" id="opt2" aria-selected="false">מצב שני</div>'
    + '<div role="option" id="opt3" aria-selected="false">מצב שלישי</div>'
    + '</div>'
    + '<div id="extra" style="display:none"><input id="note"></div><p id="out"></p>'
    + '<script>var menu=document.getElementById("menu");var btn=document.getElementById("menu-btn");'
    + 'btn.addEventListener("click",function(){var open=menu.style.display!=="none";menu.style.display=open?"none":"block";btn.setAttribute("aria-expanded",String(!open));});'
    + 'menu.addEventListener("click",function(e){menu.style.display="none";btn.setAttribute("aria-expanded","false");if(e.target.id==="works"){document.getElementById("extra").style.display="block";document.getElementById("out").textContent="בוצע";}});'
    + 'document.getElementById("choices").addEventListener("click",function(e){if(e.target.getAttribute("role")==="option"){["opt1","opt2","opt3"].forEach(function(id){document.getElementById(id).setAttribute("aria-selected",String(id===e.target.id));});document.getElementById("out").textContent=e.target.textContent;}});</script>'
    + '</body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  expect(r!.unlabeledInputs).toBe(1);
  // Menu button, three menu items and three options.
  expect(r!.buttons).toBe(7);
  expect(r!.clicked).toBe(7);
  expect(r!.effectiveClicks).toBe(5);
  expect(r!.inertButtons).toBe(2);
});
test('runtime harness activates switch, checkbox and radio toggles built from divs', async () => {
  // Generated products often build settings toggles from divs with
  // role=switch / role=checkbox / role=radio instead of buttons or native
  // inputs, so without activating them a dead toggle passes QA untested.
  // The working switch reveals an unlabeled field, which the accessibility
  // audit must still catch; the dead switch must count as inert. The radio
  // group starts with one radio checked; that radio is clicked once
  // another selection unchecks it, proving switching back.
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body>'
    + '<h1>הגדרות</h1><p>תוכן פתיחה מלא עם הסבר ברור למשתמש החדש</p>'
    + '<div role="switch" id="works" aria-checked="false">הצגת שדה נוסף</div>'
    + '<div role="switch" aria-checked="true">מתג שלא מחובר</div>'
    + '<div role="checkbox" id="agree" aria-checked="mixed">אישור חלקי</div>'
    + '<div role="radiogroup" aria-label="בחירת מצב">'
    + '<div role="radio" id="radio1" aria-checked="true">מצב ראשון</div>'
    + '<div role="radio" id="radio2" aria-checked="false">מצב שני</div>'
    + '<div role="radio" id="radio3" aria-checked="false">מצב שלישי</div>'
    + '</div>'
    + '<div id="extra" style="display:none"><input id="note"></div><p id="out"></p>'
    + '<script>document.getElementById("works").addEventListener("click",function(){var on=this.getAttribute("aria-checked")!=="true";this.setAttribute("aria-checked",String(on));document.getElementById("extra").style.display=on?"block":"none";});'
    + 'document.getElementById("agree").addEventListener("click",function(){this.setAttribute("aria-checked","true");document.getElementById("out").textContent="אושר";});'
    + 'document.addEventListener("click",function(e){if(e.target.getAttribute&&e.target.getAttribute("role")==="radio"){["radio1","radio2","radio3"].forEach(function(id){document.getElementById(id).setAttribute("aria-checked",String(id===e.target.id));});document.getElementById("out").textContent=e.target.textContent;}});</script>'
    + '</body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  expect(r!.unlabeledInputs).toBe(1);
  // Two switches, one checkbox and three radios.
  expect(r!.buttons).toBe(6);
  expect(r!.clicked).toBe(6);
  expect(r!.effectiveClicks).toBe(5);
  expect(r!.inertButtons).toBe(1);
});
test('runtime harness activates link and treeitem navigation built from divs', async () => {
  // Generated products often build navigation from divs with role=link and
  // file/folder trees with role=treeitem instead of anchors or buttons, so
  // without activating them the screens and children behind them pass QA
  // untested. The current link (aria-current) is not clicked until another
  // link takes over, proving switching back; the selected treeitem starts
  // collapsed, so it is still clicked to expand it and reveal its children
  // plus an unlabeled field the accessibility audit must catch. The dead
  // link must count as inert.
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body>'
    + '<h1>סייר קבצים</h1><p>תוכן פתיחה מלא עם הסבר ברור למשתמש החדש</p>'
    + '<nav aria-label="ניווט ראשי">'
    + '<div role="link" id="link1" aria-current="page">ראשי</div>'
    + '<div role="link" id="link2">פרטים</div>'
    + '<div role="link">קישור שלא מחובר</div>'
    + '</nav>'
    + '<div role="tree" aria-label="תיקיות">'
    + '<div role="treeitem" id="node1" aria-selected="true" aria-expanded="false">תיקייה ראשית</div>'
    + '<div role="group" id="children" style="display:none">'
    + '<div role="treeitem" id="node2" aria-selected="false">קובץ ראשון</div>'
    + '<div role="treeitem" id="node3" aria-selected="false">קובץ שני</div>'
    + '<input id="note">'
    + '</div></div>'
    + '<p id="out"></p>'
    + '<script>document.addEventListener("click",function(e){var t=e.target;if(!t.getAttribute)return;'
    + 'if(t.getAttribute("role")==="link"&&t.id){["link1","link2"].forEach(function(id){var el=document.getElementById(id);if(id===t.id)el.setAttribute("aria-current","page");else el.removeAttribute("aria-current");});document.getElementById("out").textContent=t.textContent;}'
    + 'if(t.getAttribute("role")==="treeitem"){["node1","node2","node3"].forEach(function(id){document.getElementById(id).setAttribute("aria-selected",String(id===t.id));});if(t.id==="node1"){document.getElementById("children").style.display="block";t.setAttribute("aria-expanded","true");}document.getElementById("out").textContent=t.textContent;}});</script>'
    + '</body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  expect(r!.unlabeledInputs).toBe(1);
  // Three links and three treeitems.
  expect(r!.buttons).toBe(6);
  expect(r!.clicked).toBe(6);
  expect(r!.effectiveClicks).toBe(5);
  expect(r!.inertButtons).toBe(1);
});
test('runtime harness activates comboboxes built from divs and counts a dead one as inert', async () => {
  // Generated products often build a combobox from a div with
  // role=combobox and aria-expanded="false" instead of a native select.
  // The disclosure opener must not click it uncounted: a dead combobox
  // would then pass QA untested and its options would stay hidden. The
  // click rounds activate it, test the options (reopening the listbox
  // between choices, since choosing closes it), and count the dead
  // combobox as inert. The selected option is clicked once another
  // selection deselects it, proving switching back, and one option
  // reveals an unlabeled field the accessibility audit must catch.
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body>'
    + '<h1>בחירת מצב</h1><p>תוכן פתיחה מלא עם הסבר ברור למשתמש החדש</p>'
    + '<div role="combobox" id="combo" aria-expanded="false" aria-controls="choices" aria-haspopup="listbox">מצב ראשון</div>'
    + '<div role="listbox" id="choices" style="display:none">'
    + '<div role="option" id="opt1" aria-selected="true">מצב ראשון</div>'
    + '<div role="option" id="opt2" aria-selected="false">מצב שני</div>'
    + '<div role="option" id="opt3" aria-selected="false">מצב שלישי</div>'
    + '</div>'
    + '<div role="combobox" aria-expanded="false" aria-controls="dead-choices">בחירה שלא מחוברת</div>'
    + '<div role="listbox" id="dead-choices" style="display:none"><div role="option" aria-selected="false">אפשרות נסתרת</div></div>'
    + '<div id="extra" style="display:none"><input id="note"></div><p id="out"></p>'
    + '<script>var combo=document.getElementById("combo");var list=document.getElementById("choices");'
    + 'combo.addEventListener("click",function(){var open=list.style.display!=="none";list.style.display=open?"none":"block";combo.setAttribute("aria-expanded",String(!open));});'
    + 'list.addEventListener("click",function(e){if(e.target.getAttribute("role")==="option"){["opt1","opt2","opt3"].forEach(function(id){document.getElementById(id).setAttribute("aria-selected",String(id===e.target.id));});combo.textContent=e.target.textContent;document.getElementById("out").textContent=e.target.textContent;if(e.target.id==="opt3")document.getElementById("extra").style.display="block";list.style.display="none";combo.setAttribute("aria-expanded","false");}});</script>'
    + '</body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  expect(r!.unlabeledInputs).toBe(1);
  // Working combobox, its three options and the dead combobox; the dead
  // combobox's hidden option is never reached.
  expect(r!.buttons).toBe(5);
  expect(r!.clicked).toBe(5);
  expect(r!.effectiveClicks).toBe(4);
  expect(r!.inertButtons).toBe(1);
});
test('runtime harness activates slider and spinbutton value controls built from divs', async () => {
  // Generated products often build value controls from divs with
  // role=slider / role=spinbutton instead of native range/number inputs,
  // so without activating them a dead value control passes QA untested.
  // The working slider starts at its maximum, so it must be stepped down
  // (stepping up would count a working slider as inert), and it reveals
  // an unlabeled field the accessibility audit must catch. The spinbutton
  // only answers clicks, so the keyboard step alone must not be the whole
  // activation. The dead, unlabeled slider must count as inert and as an
  // unlabeled input. Native range/number inputs are exercised by filling,
  // not counted as buttons.
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body>'
    + '<h1>הגדרות עוצמה</h1><p>תוכן פתיחה מלא עם הסבר ברור למשתמש החדש</p>'
    + '<div role="slider" id="volume" aria-label="עוצמה" aria-valuemin="0" aria-valuemax="10" aria-valuenow="10" tabindex="0">10</div>'
    + '<div role="spinbutton" id="quantity" aria-label="כמות" aria-valuemin="0" aria-valuemax="5" aria-valuenow="2" tabindex="0">2</div>'
    + '<div role="slider" aria-valuemin="0" aria-valuemax="10" aria-valuenow="5" tabindex="0">5</div>'
    + '<label>בהירות<input type="range" id="brightness"></label>'
    + '<label>חזרות<input type="number" id="repeats"></label>'
    + '<div id="extra" style="display:none"><input id="note"></div><p id="out"></p>'
    + '<script>var volume=document.getElementById("volume");'
    + 'volume.addEventListener("keydown",function(e){var now=Number(volume.getAttribute("aria-valuenow"));if(e.key==="ArrowUp")now=Math.min(10,now+1);else if(e.key==="ArrowDown")now=Math.max(0,now-1);else return;volume.setAttribute("aria-valuenow",String(now));volume.textContent=String(now);document.getElementById("extra").style.display="block";});'
    + 'var quantity=document.getElementById("quantity");'
    + 'quantity.addEventListener("click",function(){var now=Math.min(5,Number(quantity.getAttribute("aria-valuenow"))+1);quantity.setAttribute("aria-valuenow",String(now));quantity.textContent=String(now);document.getElementById("out").textContent=String(now);});</script>'
    + '</body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  // The unlabeled dead slider plus the field the working slider reveals.
  expect(r!.unlabeledInputs).toBe(2);
  // Working slider, working spinbutton and dead slider; the native
  // range/number inputs are filled, not counted as buttons.
  expect(r!.buttons).toBe(3);
  expect(r!.clicked).toBe(3);
  expect(r!.effectiveClicks).toBe(2);
  expect(r!.inertButtons).toBe(1);
});
test('runtime harness fills textbox and searchbox fields built from divs', async () => {
  // Generated products often build text fields from contenteditable divs
  // with role=textbox / role=searchbox instead of native inputs, so
  // without filling them their validation and persistence pass QA
  // untouched and an unlabeled one is never counted. The working
  // searchbox reveals an unlabeled field the accessibility audit must
  // catch. Native inputs carrying the roles are filled once, and
  // read-only/disabled custom fields are skipped like native ones.
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body>'
    + '<h1>הערות וחיפוש</h1><p>תוכן פתיחה מלא עם הסבר ברור למשתמש החדש</p>'
    + '<div role="textbox" id="note" aria-label="הערה" contenteditable="true" tabindex="0"></div>'
    + '<div role="searchbox" id="search" contenteditable="true" tabindex="0"></div>'
    + '<div role="textbox" id="locked" aria-label="נעול" aria-readonly="true" contenteditable="true" tabindex="0"></div>'
    + '<div role="searchbox" id="off" aria-label="מושבת" aria-disabled="true" contenteditable="true" tabindex="0"></div>'
    + '<label>כותרת<input role="textbox" id="title"></label>'
    + '<label>סינון<input type="search" role="searchbox" id="filter"></label>'
    + '<div id="extra" style="display:none"><input id="revealed"></div>'
    + '<script>document.getElementById("note").addEventListener("input",function(){localStorage.setItem("note",this.textContent);});'
    + 'document.getElementById("search").addEventListener("input",function(){document.getElementById("extra").style.display="block";});</script>'
    + '</body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  // The unlabeled searchbox plus the field filling it reveals.
  expect(r!.unlabeledInputs).toBe(2);
  // Note, search, title, filter and the revealed field; the read-only
  // and disabled custom fields are not filled.
  expect(r!.inputs).toBe(5);
  expect(r!.storageWrites).toBeGreaterThan(0);
});
test('runtime harness fills plain contenteditable fields without a textbox role', async () => {
  // Generated products also build text fields as bare contenteditable
  // divs with no role at all, so without filling them their validation
  // and persistence pass QA untouched and an unlabeled one is never
  // counted. The working unlabeled field reveals another unlabeled
  // field the accessibility audit must catch. A contenteditable="false"
  // element and a read-only editable field are not filled, and an
  // editable element nested inside another is part of the outer field,
  // not a separate one.
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body>'
    + '<h1>הערות חופשיות</h1><p>תוכן פתיחה מלא עם הסבר ברור למשתמש החדש</p>'
    + '<div id="note" aria-label="הערה" contenteditable="true" tabindex="0"></div>'
    + '<div id="plain" contenteditable tabindex="0"></div>'
    + '<div id="off" aria-label="כבוי" contenteditable="false"></div>'
    + '<div id="locked" aria-label="נעול" aria-readonly="true" contenteditable="plaintext-only" tabindex="0"></div>'
    + '<div id="outer" aria-label="חיצוני" contenteditable="true" tabindex="0"><span id="inner" contenteditable="true">פנימי</span></div>'
    + '<div id="extra" style="display:none"><input id="revealed"></div>'
    + '<script>document.getElementById("note").addEventListener("input",function(){localStorage.setItem("note",this.textContent);});'
    + 'document.getElementById("plain").addEventListener("input",function(){document.getElementById("extra").style.display="block";});</script>'
    + '</body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  // The unlabeled plain field plus the field filling it reveals.
  expect(r!.unlabeledInputs).toBe(2);
  // Note, plain, outer and the revealed field; the false, read-only and
  // nested editable elements are not filled separately.
  expect(r!.inputs).toBe(4);
  expect(r!.storageWrites).toBeGreaterThan(0);
});
test('runtime harness activates anchor navigation items without href', async () => {
  // Generated products often build sidebar navigation from bare anchors
  // with a click handler and no href (and no role) instead of buttons or
  // hash links, outside any <nav>, so without activating them the screens
  // behind them pass QA untested. The current item (aria-current) is not
  // clicked until another item takes over, proving switching back, and
  // the working item reveals an unlabeled field the accessibility audit
  // must catch. A presentation anchor is not interactive, an external
  // anchor is not followed, and the dead item must count as inert.
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body>'
    + '<h1>לוח בקרה</h1><p>תוכן פתיחה מלא עם הסבר ברור למשתמש החדש</p>'
    + '<aside aria-label="תפריט צד">'
    + '<a id="link1" aria-current="page">ראשי</a>'
    + '<a id="link2">פרטים</a>'
    + '<a>קישור שלא מחובר</a>'
    + '<a role="presentation">קישוט</a>'
    + '<a href="https://example.com">קישור חיצוני</a>'
    + '</aside>'
    + '<div id="extra" style="display:none"><input id="note"></div><p id="out"></p>'
    + '<script>document.addEventListener("click",function(e){var t=e.target;if(t.id==="link1"||t.id==="link2"){["link1","link2"].forEach(function(id){var el=document.getElementById(id);if(id===t.id)el.setAttribute("aria-current","page");else el.removeAttribute("aria-current");});document.getElementById("out").textContent=t.textContent;if(t.id==="link2")document.getElementById("extra").style.display="block";}});</script>'
    + '</body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  expect(r!.unlabeledInputs).toBe(1);
  // The three bare anchors; the presentation and external anchors are
  // not activated.
  expect(r!.buttons).toBe(3);
  expect(r!.clicked).toBe(3);
  expect(r!.effectiveClicks).toBe(2);
  expect(r!.inertButtons).toBe(1);
});
test('runtime harness activates anchor navigation items with an inert href', async () => {
  // The same sidebar navigation is also built from anchors whose href is
  // empty or javascript:void(0) instead of missing, outside any <nav>;
  // the click handler does the work, so without activating them the
  // screens behind them pass QA untested. The current item
  // (aria-current) is not clicked until another item takes over, proving
  // switching back, and the working item reveals an unlabeled field the
  // accessibility audit must catch. A presentation anchor is not
  // interactive, an external anchor and a javascript: anchor carrying
  // real code are not followed, and the dead item must count as inert.
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body>'
    + '<h1>לוח בקרה</h1><p>תוכן פתיחה מלא עם הסבר ברור למשתמש החדש</p>'
    + '<aside aria-label="תפריט צד">'
    + '<a id="link1" href="" aria-current="page">ראשי</a>'
    + '<a id="link2" href=" JavaScript: void(0); ">פרטים</a>'
    + '<a href="javascript:void(0)">קישור שלא מחובר</a>'
    + '<a href="" role="presentation">קישוט</a>'
    + '<a href="https://example.com">קישור חיצוני</a>'
    + '<a href="javascript:document.getElementById(\'out\').textContent=\'הופעל\'">קוד בקישור</a>'
    + '</aside>'
    + '<div id="extra" style="display:none"><input id="note"></div><p id="out"></p>'
    + '<script>document.addEventListener("click",function(e){var t=e.target;if(t.id==="link1"||t.id==="link2"){e.preventDefault();["link1","link2"].forEach(function(id){var el=document.getElementById(id);if(id===t.id)el.setAttribute("aria-current","page");else el.removeAttribute("aria-current");});document.getElementById("out").textContent=t.textContent;if(t.id==="link2")document.getElementById("extra").style.display="block";}});</script>'
    + '</body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  expect(r!.unlabeledInputs).toBe(1);
  // The three inert-href anchors; the presentation, external and
  // code-carrying anchors are not activated.
  expect(r!.buttons).toBe(3);
  expect(r!.clicked).toBe(3);
  expect(r!.effectiveClicks).toBe(2);
  expect(r!.inertButtons).toBe(1);
});
test('runtime harness activates clickable items with inline onclick and no role', async () => {
  // Generated products often build sidebar navigation and cards from
  // li/div/span elements with an inline onclick and no role instead of
  // buttons or links, so without activating them the screens and actions
  // behind them pass QA untested. The current item (aria-current) is not
  // clicked until another item takes over, proving switching back, and
  // the working item reveals an unlabeled field the accessibility audit
  // must catch. A presentation element is not interactive, and the dead
  // item must count as inert.
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body>'
    + '<h1>לוח בקרה</h1><p>תוכן פתיחה מלא עם הסבר ברור למשתמש החדש</p>'
    + '<ul aria-label="תפריט צד">'
    + '<li id="item1" aria-current="page" onclick="go(this)">ראשי</li>'
    + '<li id="item2" onclick="go(this)">פרטים</li>'
    + '<li onclick="void(0)">פריט שלא מחובר</li>'
    + '</ul>'
    + '<div role="presentation" onclick="document.getElementById(\'out\').textContent=\'קישוט\'">קישוט</div>'
    + '<div id="extra" style="display:none"><input id="note"></div><p id="out"></p>'
    + '<script>function go(t){["item1","item2"].forEach(function(id){var el=document.getElementById(id);if(id===t.id)el.setAttribute("aria-current","page");else el.removeAttribute("aria-current");});document.getElementById("out").textContent=t.textContent;if(t.id==="item2")document.getElementById("extra").style.display="block";}</script>'
    + '</body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  expect(r!.unlabeledInputs).toBe(1);
  // The three clickable items; the presentation element is not activated.
  expect(r!.buttons).toBe(3);
  expect(r!.clicked).toBe(3);
  expect(r!.effectiveClicks).toBe(2);
  expect(r!.inertButtons).toBe(1);
});
test('runtime accessibility audit flags icon-only clickable items with no role', async () => {
  // A plain clickable (li/div with an inline onclick and no role) is a
  // button to the user, so an icon-only one with no accessible name is
  // the same defect as an unnamed <button>; the audit only checked
  // button/[role=button], so it passed QA. A named clickable (visible
  // text or aria-label), a presentation element, a hidden clickable and
  // a native control carrying an onclick are not counted, and an unnamed
  // role=button with an onclick is counted once, not twice.
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body>'
    + '<h1>לוח בקרה</h1><p>תוכן פתיחה מלא עם הסבר ברור למשתמש החדש</p>'
    + '<ul aria-label="תפריט צד">'
    + '<li onclick="void(0)"><svg></svg></li>'
    + '<li onclick="void(0)">ראשי</li>'
    + '</ul>'
    + '<div onclick="void(0)"><svg></svg></div>'
    + '<div onclick="void(0)" aria-label="פתיחת הגדרות"><svg></svg></div>'
    + '<div role="presentation" onclick="void(0)"><svg></svg></div>'
    + '<div style="display:none" onclick="void(0)"><svg></svg></div>'
    + '<div role="button" onclick="void(0)"><svg></svg></div>'
    + '<label onclick="void(0)"><input type="checkbox" aria-label="הסכמה"></label>'
    + '</body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  // The icon-only li, the icon-only div and the unnamed role=button.
  expect(r!.unnamedButtons).toBe(3);
  expect(runtimeIssues(r).some((i) => i.message.includes('פקדים ללא שם נגיש'))).toBe(true);
});
test('runtime harness counts copy, print and open actions as real button effects', async () => {
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body><h1>בדיקת פעולות חיצוניות</h1><button type="button" id="copy">העתקת סיכום</button><button type="button" id="print">הדפסה</button><button type="button" id="open">פתיחת קישור</button><script>document.getElementById("copy").addEventListener("click",function(){navigator.clipboard.writeText("סיכום");});document.getElementById("print").addEventListener("click",function(){window.print();});document.getElementById("open").addEventListener("click",function(){window.open("https://example.com");});</script></body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  expect(r!.actionEffects).toBe(3);
  expect(r!.effectiveClicks).toBe(3);
  expect(r!.inertButtons).toBe(0);
});
test('runtime harness does not mistake input autosave for successful form submission persistence', async () => {
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body><h1>בדיקת שמירת טופס</h1><form><label>שם<input id="name"></label><button type="submit">שמירה</button></form><script>document.getElementById("name").addEventListener("input",function(){localStorage.setItem("draft",this.value)});</script></body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r!.storageWrites).toBeGreaterThan(0);
  expect(r!.formStorageWrites).toBe(0);
  expect(runtimeIssues(r).some((i) => i.message.includes('שליחת הטפסים'))).toBe(true);
});

test('runtime accessibility audit flags unlabeled fields, unnamed buttons and images without alt', async () => {
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body><h1>בדיקת נגישות</h1><input id="email" type="email"><button type="button"><svg></svg></button><img src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs="></body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  expect(r!.unlabeledInputs).toBe(1);
  expect(r!.unnamedButtons).toBe(1);
  expect(r!.imagesWithoutAlt).toBe(1);
  const issues = runtimeIssues(r);
  expect(issues.some((i) => i.message.includes('שדות ללא שם נגיש'))).toBe(true);
  expect(issues.some((i) => i.message.includes('פקדים ללא שם נגיש'))).toBe(true);
  expect(issues.some((i) => i.message.includes('תמונות ללא מאפיין alt'))).toBe(true);
});

test('runtime accessibility audit flags custom buttons that cannot receive keyboard focus', async () => {
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body><h1>בדיקת מקלדת</h1><div role="button" aria-label="ללא מיקוד"></div><div role="button" aria-label="נגיש" tabindex="0"></div></body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  expect(r!.customButtonsWithoutTabindex).toBe(1);
  expect(runtimeIssues(r).some((i) => i.message.includes('אינם נגישים למקלדת'))).toBe(true);
});

test('runtime accessibility audit flags plain clickables that cannot receive keyboard focus', async () => {
  // A plain clickable (inline onclick, no role) is a button to the user, so
  // without tabindex a keyboard user can never reach it. A focusable one, a
  // presentation element, a hidden one, a native control carrying an onclick
  // (label) and a contenteditable field (focusable by itself) are not
  // counted, and a role=button with an onclick is counted once.
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body><h1>בדיקת מקלדת</h1>'
    + '<li onclick="void(0)">ראשי</li>'
    + '<div onclick="void(0)">הגדרות</div>'
    + '<div onclick="void(0)" tabindex="0">נגיש</div>'
    + '<div onclick="void(0)" tabindex="-1">רק תוכנתית</div>'
    + '<div role="presentation" onclick="void(0)">קישוט</div>'
    + '<div style="display:none" onclick="void(0)">מוסתר</div>'
    + '<div role="button" onclick="void(0)">כפתור מותאם</div>'
    + '<div contenteditable="true" onclick="void(0)" aria-label="עריכה"></div>'
    + '<label onclick="void(0)"><input type="checkbox" aria-label="הסכמה"></label>'
    + '</body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  // The li, the div, the tabindex="-1" div and the role=button.
  expect(r!.customButtonsWithoutTabindex).toBe(4);
  expect(runtimeIssues(r).some((i) => i.message.includes('אינם נגישים למקלדת'))).toBe(true);
});

test('runtime accessibility audit parses tabindex the way browsers do', async () => {
  // An invalid tabindex value counts as not specified, so a custom button
  // carrying one is unreachable by keyboard. Number('') and Number('   ')
  // are 0 and Number('Infinity') is Infinity, so a numeric check alone
  // would pass those. The HTML integer parser skips leading whitespace,
  // takes an optional sign and digits, and ignores trailing junk, so
  // ' 0 ', '+0' and '0abc' are tabbable while '-1' is not.
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body><h1>בדיקת מקלדת</h1>'
    + '<div role="button" tabindex="">ריק</div>'
    + '<div onclick="void(0)" tabindex="   ">רווחים</div>'
    + '<div role="button" tabindex="abc">לא מספר</div>'
    + '<div onclick="void(0)" tabindex="Infinity">אינסוף</div>'
    + '<div role="button" tabindex=" 0 ">נגיש</div>'
    + '<div onclick="void(0)" tabindex="+0">נגיש עם סימן</div>'
    + '<div role="button" tabindex="0abc">נגיש עם סיומת</div>'
    + '<div onclick="void(0)" tabindex="-1">רק תוכנתית</div>'
    + '</body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  // The empty, whitespace-only, non-numeric, Infinity and -1 controls.
  expect(r!.customButtonsWithoutTabindex).toBe(5);
});

test('runtime accessibility audit flags focusable custom buttons with no keyboard activation', async () => {
  // A focusable role=button / plain clickable (inline onclick) gets no
  // native Enter/Space activation the way a real <button> does, so with
  // only a click handler a keyboard user can reach it but never use it.
  // An inline key handler on the element or an ancestor (delegation), a
  // non-focusable control (already counted by the tabindex audit), a
  // presentation element, a hidden one, a native control carrying an
  // onclick (label) and a contenteditable field are not counted here.
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body><h1>בדיקת מקלדת</h1>'
    + '<div role="button" tabindex="0" onclick="void(0)">כפתור מותאם</div>'
    + '<div tabindex="0" onclick="void(0)">לחיץ רגיל</div>'
    + '<div tabindex="0" onclick="void(0)" onkeydown="void(0)">עם מקלדת</div>'
    + '<div role="button" tabindex="0" onclick="void(0)" onkeyup="void(0)">עם שחרור מקש</div>'
    + '<div onkeydown="void(0)"><div tabindex="0" onclick="void(0)">מואצל לאב</div></div>'
    + '<div onclick="void(0)">לא ממוקד</div>'
    + '<div role="presentation" tabindex="0" onclick="void(0)">קישוט</div>'
    + '<div style="display:none" tabindex="0" onclick="void(0)">מוסתר</div>'
    + '<div contenteditable="true" tabindex="0" onclick="void(0)" aria-label="עריכה"></div>'
    + '<label tabindex="0" onclick="void(0)"><input type="checkbox" aria-label="הסכמה"></label>'
    + '</body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  // The role=button and the plain clickable with only a click handler.
  expect(r!.customButtonsWithoutKeyActivation).toBe(2);
  expect(runtimeIssues(r).some((i) => i.message.includes('לא להפעיל ב-Enter'))).toBe(true);
});

test('runtime accessibility audit flags interactive roles other than button with no keyboard path', async () => {
  // A div built as role=link/tab/switch/checkbox/menuitem is a keyboard
  // widget just like role=button: without a non-negative tabindex it is
  // unreachable, and focusable with only an inline onclick it gets no
  // native Enter/Space activation. Both audits used to exempt every
  // non-button role. A key handler on the element or an ancestor, a
  // presentation element, native controls carrying the role, and a
  // roving-tabindex tab (tabindex="-1" beside a tabbable tab) are not
  // counted.
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body><h1>בדיקת מקלדת</h1>'
    + '<div role="link" tabindex="0" onclick="void(0)">קישור מותאם</div>'
    + '<div role="switch" tabindex="0" onclick="void(0)">מתג</div>'
    + '<div role="tab" tabindex="0" onclick="void(0)">לשונית</div>'
    + '<div role="checkbox" tabindex="0" onclick="void(0)">תיבת סימון</div>'
    + '<div role="checkbox" tabindex="0" onclick="void(0)" onkeydown="void(0)">עם מקלדת</div>'
    + '<div onkeydown="void(0)"><div role="menuitem" tabindex="0" onclick="void(0)">פריט תפריט מואצל</div></div>'
    + '<div role="presentation" tabindex="0" onclick="void(0)">קישוט</div>'
    + '<a href="#x" role="link" onclick="void(0)">קישור אמיתי</a>'
    + '<input type="checkbox" role="switch" onclick="void(0)" aria-label="מתג אמיתי">'
    + '<div role="link" onclick="void(0)">קישור לא ממוקד</div>'
    + '<div role="switch" onclick="void(0)">מתג לא ממוקד</div>'
    + '<div role="tablist"><div role="tab" tabindex="0" onclick="void(0)" onkeydown="void(0)">לשונית פעילה</div>'
    + '<div role="tab" tabindex="-1" onclick="void(0)">לשונית נודדת</div></div>'
    + '</body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  // The focusable link, switch, tab and checkbox with only a click handler.
  expect(r!.customButtonsWithoutKeyActivation).toBe(4);
  // The link and switch with no tabindex at all.
  expect(r!.customButtonsWithoutTabindex).toBe(2);
});

test('runtime accessibility audit flags unnamed interactive-role widgets and icon links', async () => {
  // An icon-only div built as role=link/switch/tab/checkbox is announced
  // by assistive tech with no name, exactly like an unnamed button, and
  // so is an icon-only real link. The unnamed audit used to exempt every
  // non-button role and every anchor. A named widget, a presentation or
  // non-interactive role, a native input carrying the role (already an
  // unlabeled input), and a plain contenteditable field are not counted
  // here.
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body><h1>בדיקת שמות</h1>'
    + '<div role="link" tabindex="0" onclick="void(0)" onkeydown="void(0)"><svg></svg></div>'
    + '<div role="switch" tabindex="0" onclick="void(0)" onkeydown="void(0)"><svg></svg></div>'
    + '<div role="tab" tabindex="0" onclick="void(0)" onkeydown="void(0)"><svg></svg></div>'
    + '<div role="checkbox" tabindex="0" onclick="void(0)" onkeydown="void(0)"><svg></svg></div>'
    + '<a href="#x"><svg></svg></a>'
    + '<div role="link" tabindex="0" onclick="void(0)" onkeydown="void(0)" aria-label="קישור עם שם"><svg></svg></div>'
    + '<div role="switch" tabindex="0" onclick="void(0)" onkeydown="void(0)">מתג עם טקסט</div>'
    + '<div role="presentation" onclick="void(0)"><svg></svg></div>'
    + '<div role="heading" aria-level="2"><svg></svg></div>'
    + '<input type="checkbox" role="switch" onclick="void(0)">'
    + '<div contenteditable="true" onclick="void(0)"></div>'
    + '</body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  // The icon-only link, switch, tab and checkbox widgets plus the icon link.
  expect(r!.unnamedButtons).toBe(5);
  expect(runtimeIssues(r).some((i) => i.message.includes('ללא שם נגיש'))).toBe(true);
});

test('runtime accessibility audit rejects broken aria-labelledby references', async () => {
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body><h1>בדיקת הפניות נגישות</h1><input aria-labelledby="missing-field-label"><button type="button" aria-labelledby="missing-button-label"><svg></svg></button></body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  expect(r!.unlabeledInputs).toBe(1);
  expect(r!.unnamedButtons).toBe(1);
});

test('runtime accessibility audit accepts controls with labels and images with alt', async () => {
  const html = '<!doctype html><html lang="he" dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body><h1>בדיקת נגישות</h1><label for="email">דואר אלקטרוני</label><input id="email" type="email"><button type="button" aria-label="פתיחת תפריט"><svg></svg></button><img alt="לוגו המוצר" src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs="></body></html>';
  const r = await jsdomRuntimeTest(bundle([{ path: 'index.html', content: html }], TEST_HARNESS));
  expect(r).not.toBeNull();
  expect(r!.unlabeledInputs).toBe(0);
  expect(r!.unnamedButtons).toBe(0);
  expect(r!.imagesWithoutAlt).toBe(0);
  expect(runtimeIssues(r).filter((i) => i.message.includes('נגיש'))).toEqual([]);
});

test('runtime QA fails closed when the harness returns an unfinished report', () => {
  const partial = { errors: [], consoleErrors: [], clicked: 0, inputs: 0, forms: 0, title: 'בדיקה', textLength: 100, buttons: 1, done: false } as any;
  const issues = runtimeIssues(partial);
  expect(issues).toHaveLength(1);
  expect(issues[0].severity).toBe('critical');
  expect(issues[0].message).toContain('דוח חלקי בלבד');
});

test('runtime harness catches a broken app', async () => {
  const r = await jsdomRuntimeTest(bundle(parseFileBlocks(files(BAD_JS)), TEST_HARNESS));
  expect(r!.errors.length).toBeGreaterThan(0);
  expect(runtimeIssues(r).some((i) => i.severity === 'critical')).toBe(true);
});

async function builderDeps(responses: any[]) {
  const db = await testDb();
  const f = fakeGemini(responses);
  const logs: string[] = [];
  return {
    db, logs, f,
    deps: {
      db, engine: () => new GeminiEngine({ apiKey: 'K', fetchImpl: f.impl, sleep: async () => {} }),
      runtimeTest: (html: string) => jsdomRuntimeTest(html),
      log: async (l: string) => { logs.push(l); }, isCancelled: async () => false, saveCheckpoint: async (_checkpoint?: Checkpoint) => {},
    },
  };
}

test('full build: spec → files → runtime test fails → fix → passes → version 1 saved', async () => {
  const { db, deps, logs } = await builderDeps([
    textReply(JSON.stringify(SPEC)), textReply(DESIGN),
    textReply(files(BAD_JS)),
    textReply(JSON.stringify({ summary: 'יש באג', scores: { originality: 8, design: 8, completeness: 8, interaction: 8, mobile: 8 }, issues: [] })),
    textReply(`=== FILE: app.js ===\n${GOOD_JS}\n=== END FILE ===`),
    textReply(JSON.stringify({ summary: 'תקין', scores: { originality: 8, design: 8, completeness: 8, interaction: 8, mobile: 8 }, issues: [] })),
  ]);
  const p = await repo.createBuilderProject(db, 'אפליקציה חדשה', 'ניהול לקוחות');
  let repairedFilesAtCheckpoint: string | undefined;
  deps.saveCheckpoint = async (checkpoint?: Checkpoint) => {
    if (checkpoint?.fixRounds === 1) {
      const savedAtCheckpoint = await repo.listBuilderFiles(db, p.id, 1);
      repairedFilesAtCheckpoint = savedAtCheckpoint.find((file) => file.path === 'app.js')?.content;
    }
  };
  const report = await buildApp(deps as any, p.id, {});
  expect(report.passed).toBe(true);
  const saved = await repo.getBuilderProject(db, p.id);
  expect(saved!.status).toBe('ready');
  expect(saved!.name).toBe('לקוחות');
  expect(saved!.current_version).toBe(1);
  const fl = await repo.listBuilderFiles(db, p.id, 1);
  expect(fl.find((x) => x.path === 'app.js')!.content).toContain("var KEY='clients'");
  expect(logs.some((l) => /סבב תיקון 1/.test(l))).toBe(true);
  expect(repairedFilesAtCheckpoint).toContain("var KEY='clients'");
});

test('resumes a QA checkpoint from saved files without regenerating the app', async () => {
  const { db, deps, logs } = await builderDeps([
    textReply(JSON.stringify({ summary: 'בדיקת המשך הושלמה', scores: { originality: 8, design: 8, completeness: 8, interaction: 8, mobile: 8 }, issues: [] })),
  ]);
  const p = await repo.createBuilderProject(db, 'לקוחות', 'ניהול לקוחות');
  await repo.updateBuilderProject(db, p.id, { spec: JSON.stringify(SPEC) });
  await repo.saveBuilderFiles(db, p.id, 1, parseFileBlocks(files(GOOD_JS)));
  const report = await buildApp(deps as any, p.id, { stage: 'qa', version: 1 });
  expect(report.passed).toBe(true);
  expect(logs.some((line) => line.includes('ממשיך מבדיקות האיכות של גרסה 1'))).toBe(true);
  expect((await repo.getBuilderProject(db, p.id))!.current_version).toBe(1);
});

test('cancelling after generation does not persist a partial product version', async () => {
  const { db, deps } = await builderDeps([
    textReply(JSON.stringify(SPEC)), textReply(DESIGN), textReply(files(GOOD_JS)),
  ]);
  const p = await repo.createBuilderProject(db, 'אפליקציה חדשה', 'ניהול לקוחות');
  let checks = 0;
  deps.isCancelled = async () => ++checks >= 3;
  await expect(buildApp(deps as any, p.id, {})).rejects.toThrow('cancelled');
  expect(await repo.listBuilderVersions(db, p.id)).toEqual([]);
  expect(await repo.getBuilderProject(db, p.id)).toMatchObject({ current_version: 0, status: 'cancelled' });
});

test('completed checkpoint returns its saved report without starting another build', async () => {
  const { db, deps, f } = await builderDeps([]);
  const p = await repo.createBuilderProject(db, 'לקוחות', 'ניהול לקוחות');
  const saved = { passed: true, productionReady: true, integrationGaps: [], scores: { originality: 8, design: 8, completeness: 8, interaction: 8, mobile: 8 }, issues: [], runtime: null, review: 'הושלם' };
  const result = await buildApp(deps as any, p.id, { stage: 'done', version: 1, report: saved });
  expect(result).toEqual(saved);
  expect(f.calls).toHaveLength(0);
});

test('change request creates version 2 and keeps version 1', async () => {
  const { db, deps } = await builderDeps([
    textReply(JSON.stringify(SPEC)), textReply(DESIGN), textReply(files(GOOD_JS)), textReply(JSON.stringify({ summary: 'ok', scores: { originality: 8, design: 8, completeness: 8, interaction: 8, mobile: 8 }, issues: [] })),
    textReply(`=== FILE: styles.css ===\n${GOOD_CSS}body{background:#eef}\n=== END FILE ===`), textReply(JSON.stringify({ summary: 'ok', scores: { originality: 8, design: 8, completeness: 8, interaction: 8, mobile: 8 }, issues: [] })),
  ]);
  const p = await repo.createBuilderProject(db, 'x', 'y');
  await buildApp(deps as any, p.id, {});
  const r = await modifyApp(deps as any, p.id, 'רקע תכלת');
  expect(r.passed).toBe(true);
  expect(await repo.listBuilderVersions(db, p.id)).toEqual([1, 2]);
  const v2 = await repo.listBuilderFiles(db, p.id, 2);
  expect(v2.find((x) => x.path === 'styles.css')!.content).toContain('#eef');
  expect(v2.length).toBe(3);
});

test('modify resumes its saved QA checkpoint from version files without regenerating code', async () => {
  const { db, deps, f } = await builderDeps([textReply(JSON.stringify({ summary: 'saved files pass', scores: { originality: 8, design: 8, completeness: 8, interaction: 8, mobile: 8 }, issues: [] }))]);
  const p = await repo.createBuilderProject(db, 'x', 'y');
  await repo.updateBuilderProject(db, p.id, { spec: JSON.stringify(SPEC), status: 'testing', current_version: 1 });
  const v1 = parseFileBlocks(files(GOOD_JS));
  await repo.saveBuilderFiles(db, p.id, 1, v1);
  const v2 = v1.map((file) => file.path === 'styles.css' ? { ...file, content: GOOD_CSS + 'body{background:#eef}' } : file);
  await repo.saveBuilderFiles(db, p.id, 2, v2);
  let saved: any;
  deps.saveCheckpoint = async (checkpoint) => { saved = checkpoint; };

  const report = await modifyApp(deps as any, p.id, 'רקע תכלת', {
    operation: 'modify', stage: 'qa', version: 2, baseVersion: 1, request: 'רקע תכלת', fixRounds: 0,
  });

  expect(report.passed).toBe(true);
  expect(f.calls).toHaveLength(1); // QA only; code generation was not repeated after restart.
  expect((await repo.getBuilderProject(db, p.id))!.current_version).toBe(2);
  expect((await repo.listBuilderFiles(db, p.id, 2)).find((file) => file.path === 'styles.css')!.content).toContain('#eef');
  expect(saved).toMatchObject({ operation: 'modify', stage: 'done', version: 2, baseVersion: 1 });
});

test('modify refuses to resume a checkpoint for a different request or changed base version', async () => {
  const { db, deps, f } = await builderDeps([]);
  const p = await repo.createBuilderProject(db, 'x', 'y');
  await repo.updateBuilderProject(db, p.id, { spec: JSON.stringify(SPEC), status: 'testing', current_version: 2 });
  await repo.saveBuilderFiles(db, p.id, 1, parseFileBlocks(files(GOOD_JS)));
  await repo.saveBuilderFiles(db, p.id, 2, parseFileBlocks(files(GOOD_JS)));
  const checkpoint = { operation: 'modify' as const, stage: 'qa' as const, version: 2, baseVersion: 1, request: 'בקשה קודמת' };
  await expect(modifyApp(deps as any, p.id, 'בקשה אחרת', checkpoint)).rejects.toThrow('אינה תואמת');
  await expect(modifyApp(deps as any, p.id, 'בקשה קודמת', checkpoint)).rejects.toThrow('גרסת הבסיס השתנתה');
  expect(f.calls).toHaveLength(0);
});

test('a build that still fails after 2 fixes is reported as needing a fix, not as ready', async () => {
  const qa = textReply(JSON.stringify({ summary: 'x', scores: { originality: 8, design: 8, completeness: 8, interaction: 8, mobile: 8 }, issues: [] }));
  const bad = textReply(`=== FILE: app.js ===\n${BAD_JS}\n=== END FILE ===`);
  const { db, deps } = await builderDeps([textReply(JSON.stringify(SPEC)), textReply(DESIGN), textReply(files(BAD_JS)), qa, bad, qa, bad, qa]);
  const p = await repo.createBuilderProject(db, 'x', 'y');
  const r = await buildApp(deps as any, p.id, {});
  expect(r.passed).toBe(false);
  expect((await repo.getBuilderProject(db, p.id))!.status).toBe('needs_fix');
});

test('ZIP export includes a clear local-only integration status and missing requirements', async () => {
  const spec = JSON.stringify({ external_requirements: ['חיבור סליקה', 'מסד נתונים מרוחק'] });
  const b64 = await zipProject('לקוחות', 1, parseFileBlocks(files(GOOD_JS)), spec);
  const z = await JSZip.loadAsync(b64, { base64: true });
  const names = Object.keys(z.files);
  expect(names).toEqual(expect.arrayContaining(['לקוחות/index.html', 'לקוחות/app.js', 'לקוחות/styles.css', 'לקוחות/spec.json', 'לקוחות/README.md', 'לקוחות/INTEGRATION_STATUS.md']));
  const status = await z.file('לקוחות/INTEGRATION_STATUS.md')!.async('string');
  expect(status).toContain('אפליקציה מקומית בלבד');
  expect(status).toContain('חיבור סליקה');
  expect(status).toContain('מסד נתונים מרוחק');
  const readme = await z.file('לקוחות/README.md')!.async('string');
  expect(readme).toContain('אין backend');
  expect(readme).toContain('INTEGRATION_STATUS.md');
});

describe('security review of studio apps', () => {
  const html = (body: string) => [{ path: 'index.html', content: `<!doctype html><html dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body>${body}</body></html>` }];
  test('a clean app has no findings', () => {
    expect(securityCheck([...html('<button id="b">שמירה</button>'), { path: 'app.js', content: "document.getElementById('b').onclick=()=>{el.textContent=input.value;localStorage.setItem('items','[]')}" }])).toEqual([]);
  });
  test('finds keys, network calls, unsafe HTML, javascript links and stored passwords', () => {
    const r = securityCheck([...html('<a href="https://x.co" target="_blank">x</a><iframe src="https://evil.example"></iframe>'), { path: 'app.js', content:
      "const k='AIzaSyA1234567890abcdefghijklmnopqrstuv';fetch('https://api.example.com/x');list.innerHTML+= '<li>'+name+'</li>';a.href='javascript:alert(1)';localStorage.setItem('password', p);document.write('x')" }]);
    const m = r.map((i) => `${i.severity}:${i.message}`).join('\n');
    expect(m).toContain('critical:אבטחה: בקוד יש מפתח סודי');
    expect(m).toContain('major:אבטחה: האפליקציה שולחת');
    expect(m).toContain('major:אבטחה: מכניסים HTML בלי ניקוי');
    expect(m).toContain('major:אבטחה: קישור javascript:');
    expect(m).toContain('major:אבטחה: שמירת סיסמה');
    expect(m).toContain('major:אבטחה: document.write');
    expect(m).toContain('minor:אבטחה: קישור לחלון חדש');
    expect(m).toContain('major:אבטחה: הטמעת אתר חיצוני');
  });
  test('does not let an unrelated textContent use hide an unsafe HTML injection sink', () => {
    const findings = securityCheck([{ path: 'app.js', content: "label.textContent = 'בטוח'; list.innerHTML = userInput;" }]);
    expect(findings.some((issue) => issue.severity === 'major' && issue.message.includes('מכניסים HTML בלי ניקוי'))).toBe(true);
  });
  test('flags remote image, media, and CSS assets that break offline apps', () => {
    const remoteHtml = securityCheck([{ path: 'index.html', content: '<img src="https://cdn.example.com/photo.webp"><video src="//media.example.com/demo.mp4"></video>' }]);
    expect(remoteHtml.some((issue) => issue.severity === 'major' && issue.message.includes('טעינת תמונה'))).toBe(true);
    const remoteCss = securityCheck([{ path: 'styles.css', content: '@import url("https://fonts.example.com/font.css"); .hero { background-image: url(//cdn.example.com/bg.webp); }' }]);
    expect(remoteCss.some((issue) => issue.severity === 'major' && issue.message.includes('טעינת תמונה'))).toBe(true);
  });
  test.each([
    'const key = "sk-proj-abcdefghijklmnopqrstuvwxyz123456";',
    'const key = "sk-ant-api03-abcdefghijklmnopqrstuvwxyz123456";',
    'const key = "github_pat_abcdefghijklmnopqrstuvwxyz1234567890";',
    'const key = "AKIA1234567890ABCDEF";',
  ])('detects modern provider credentials embedded in generated files', (content) => {
    const findings = securityCheck([{ path: 'app.js', content }]);
    expect(findings.some((issue) => issue.severity === 'critical' && issue.message.includes('מפתח סודי'))).toBe(true);
  });
  test('blocks network APIs even when the destination is hidden in a variable', () => {
    const r = securityCheck([{ path: 'app.js', content: "const endpoint = getEndpoint(); fetch(endpoint); const xhr = new XMLHttpRequest(); const socket = new WebSocket(endpoint); navigator.sendBeacon(endpoint, payload);" }]);
    expect(r.filter((issue) => issue.severity === 'major' && issue.message.includes('האפליקציה שולחת או מקבלת מידע מהאינטרנט')).length).toBe(1);
  });
});

import { bundle as bundleFiles, TEST_HARNESS as HARNESS, runtimeIssues as rtIssues } from '../src/builder/files';
test('a JavaScript syntax error in a built app is caught by the runtime test', async () => {
  const files = [
    { path: 'index.html', content: '<!doctype html><html dir="rtl"><head><meta name="viewport" content="width=device-width"></head><body><h1>אפליקציה לבדיקה עם מספיק טקסט</h1><button>כפתור</button><script src="app.js"></script></body></html>' },
    { path: 'app.js', content: 'function broken( { return 1 }' },
  ];
  const r = await jsdomRuntimeTest(bundleFiles(files, HARNESS));
  const issues = rtIssues(r);
  expect(issues.some((i) => i.severity === 'critical' && /SyntaxError|Unexpected/i.test(i.message))).toBe(true);
});

test('clarifying questions are asked before building and the answers go into the request', async () => {
  const f = fakeGemini([textReply('{"questions": ["למי האפליקציה?", "צריך התחברות?", "", "שפה?", "צבע?", "עוד?"]}'), textReply('{"questions": []}')]);
  const engine = new GeminiEngine({ apiKey: 'K', fetchImpl: f.impl, sleep: async () => {} });
  const qs = await clarifyingQuestions(engine, 'אפליקציית תורים');
  expect(qs).toEqual(['למי האפליקציה?', 'צריך התחברות?', 'שפה?', 'צבע?']);
  expect(await clarifyingQuestions(engine, 'רשימת קניות עם קטגוריות')).toEqual([]);
  const d = withAnswers('אפליקציית תורים', [{ q: 'למי האפליקציה?', a: 'מספרה' }, { q: 'צריך התחברות?', a: '' }]);
  expect(d).toContain('- למי האפליקציה? מספרה');
  expect(d).not.toContain('התחברות');
});


test('product discovery contract starts from the problem and protects original cross-category ideas', () => {
  expect(PRODUCT_DISCOVERY_CONTRACT).toContain('הבעיה שהמשתמש מנסה לפתור');
  expect(PRODUCT_DISCOVERY_CONTRACT).toContain('לולאת הערך המרכזית');
  expect(PRODUCT_DISCOVERY_CONTRACT).toContain('אל תכפה עליו קטגוריה מוכרת');
  expect(PRODUCT_DISCOVERY_CONTRACT).toContain('הפרד בין יכולת מקומית');
});

test('product playbooks give different workflow guidance to major app categories', () => {
  expect(productPlaybookFor('חנות מסחרית')).toContain('סל');
  expect(productPlaybookFor('רשת חברתית')).toContain('פיד');
  expect(productPlaybookFor('אפליקציית לימוד')).toContain('תרגול');
  expect(productPlaybookFor('כלי AI לכתיבה')).toContain('מצב יצירה');
  expect(productPlaybookFor('מערכת ניהול פרויקטים')).toContain('משימות');
  expect(productPlaybookFor('מערכת ניהול פרויקטים וצוותים')).toContain('ספרינטים');
  expect(productPlaybookFor('אפליקציית תיק השקעות')).toContain('הקצאה');
  expect(productPlaybookFor('משהו מקורי')).toContain('רעיון חופשי');
});
test('product planning rejects screens that only rename the same layout', () => {
  const repetitive = { ...SPEC, screens: [
    { name: 'לקוחות', purpose: 'ניהול לקוחות וחיפוש', layout: 'רשימת לקוחות עם חיפוש מהיר וסרגל פעולות קבוע בראש המסך', primary_action: 'פתיחת לקוח חדש' },
    { name: 'משימות', purpose: 'מעקב משימות וחיפוש', layout: 'רשימת משימות עם חיפוש מהיר וסרגל פעולות קבוע בראש המסך', primary_action: 'יצירת משימה חדשה' },
  ] };
  expect(specQualityIssues(repetitive).some((x) => x.includes('דומות מדי מבחינה מבנית'))).toBe(true);
});

test('product planning enforces the requested maximum of eight screens and twelve success criteria', () => {
  const tooManyScreens = { ...SPEC, screens: Array.from({ length: 9 }, (_, i) => ({ name: `מסך ${i + 1}`, purpose: 'מסך מפורט למשתמש', layout: `פריסה ייחודית למסך מספר ${i + 1} עם אזור עבודה מובחן`, primary_action: 'ביצוע פעולה ייחודית' })) };
  const tooManyCriteria = { ...SPEC, success_criteria: Array.from({ length: 13 }, (_, i) => `קריטריון בדיקה ${i + 1}`) };
  expect(specQualityIssues(tooManyScreens).some((issue) => issue.includes('8 מסכים'))).toBe(true);
  expect(specQualityIssues(tooManyCriteria).some((issue) => issue.includes('12 קריטריוני הצלחה'))).toBe(true);
});

test('product planning rejects missing or vague product identity fields', () => {
  expect(specQualityIssues({ ...SPEC, name: '', summary: 'מערכת' })).toEqual(expect.arrayContaining([
    'שם מוצר ברור חסר',
    'תיאור קצר של המוצר חסר או כללי מדי',
  ]));
  expect(specQualityIssues({ ...SPEC, name: 'לקוחות', summary: 'מערכת לניהול לקוחות לעסק קטן' })).not.toContain('שם מוצר ברור חסר');
});

test('product planning rejects incomplete and duplicate data models and shallow user flows', () => {
  const badData = { ...SPEC, data: [
    { entity: 'לקוח', fields: ['שם', 'שם'] },
    { entity: 'לקוח', fields: ['טלפון'] },
  ], flows: ['הוספת לקוח'] };
  const issues = specQualityIssues(badData);
  expect(issues.some((x) => x.includes('זרימת משתמש חייבת לתאר'))).toBe(true);
  expect(issues.some((x) => x.includes('ישות הנתונים "לקוח" מוגדרת יותר מפעם אחת'))).toBe(true);
  expect(issues.some((x) => x.includes('שדות כפולים'))).toBe(true);
  expect(issues.some((x) => x.includes('לפחות שני שדות'))).toBe(true);
});

test('product planning validates screen components, external dependencies and design colors', () => {
  const issues = specQualityIssues({
    ...SPEC,
    screens: [{ ...SPEC.screens[0], elements: ['חיפוש', 'חיפוש'] }],
    external_requirements: ['סליקה', 'סליקה'],
    design: { primary: 'blue', background: '#ffffff' },
  });
  expect(issues).toContain('במסך "ראשי" יש רכיבים כפולים');
  expect(issues).toContain('נמצאו דרישות חיצוניות כפולות');
  expect(issues).toContain('צבע המותג הראשי אינו קוד HEX תקין');
});

test('product planning detects duplicates despite case and whitespace differences', () => {
  const issues = specQualityIssues({
    ...SPEC,
    screens: [
      { ...SPEC.screens[0], name: 'ראשי' },
      { ...SPEC.screens[0], name: ' ראשי  ' , unique_elements: ['רכיב אחר'] },
    ],
    flows: ['פתיחת כרטיס לקוח ועדכון הפרטים במערכת', ' פתיחת כרטיס לקוח ועדכון הפרטים במערכת '],
    data: [{ entity: 'לקוח', fields: ['שם', 'טלפון'] }, { entity: ' לקוח ', fields: ['מזהה', 'כתובת'] }],
  });
  expect(issues).toContain('שם המסך " ראשי  " חוזר');
  expect(issues).toContain('נמצאו זרימות משתמש כפולות; יש לתאר מסלולים שונים במוצר');
  expect(issues).toContain('ישות הנתונים "לקוח" מוגדרת יותר מפעם אחת');
});

test('product planning requires distinct purposes and primary actions across screens', () => {
  const base = SPEC.screens[0];
  const issues = specQualityIssues({
    ...SPEC,
    screens: [
      { ...base, name: 'לקוחות', purpose: 'ניהול רשומות לקוחות וחיפוש', primary_action: 'פתיחת כרטיס לקוח חדש', unique_elements: ['כרטיס לקוח עם היסטוריית קשר'] },
      { ...base, name: 'חשבוניות', purpose: 'ניהול רשומות לקוחות וחיפוש', primary_action: 'פתיחת כרטיס לקוח חדש', unique_elements: ['ציר חיובים וחשבוניות לפי תקופה'] },
    ],
  });
  expect(issues).toContain('לכמה מסכים הוגדרה אותה מטרה; יש להפריד בין תפקידיהם במוצר');
  expect(issues).toContain('לכמה מסכים הוגדרה אותה פעולה ראשית; יש להגדיר פעולה ייעודית לכל מסך');
});

test('product planning rejects duplicate or vague success criteria', () => {
  const issues = specQualityIssues({ ...SPEC, success_criteria: ['עובד', 'עובד'] });
  expect(issues).toContain('קריטריוני הצלחה חייבים להיות מדידים ומפורטים, לא כותרות כלליות');
  expect(issues).toContain('נמצאו קריטריוני הצלחה כפולים');
});

test('product planning rejects generic specs and retries with concrete feedback', async () => {
  const shallow = { ...SPEC, product_type: '', core_value: 'ניהול', primary_workflow: '', users: [], navigation: '', interaction_model: '', visual_direction: '', flows: [], success_criteria: [], screens: [{ name: 'ראשי', purpose: 'מסך', layout: 'כרטיסים', primary_action: '' }] };
  expect(specQualityIssues(shallow).length).toBeGreaterThan(5);
  const f = fakeGemini([textReply(JSON.stringify(shallow)), textReply(JSON.stringify(SPEC))]);
  const deps = { engine: () => new GeminiEngine({ apiKey: 'K', fetchImpl: f.impl, sleep: async () => {} }) } as any;
  const planned = await makeSpec(deps, 'מערכת CRM לעסק קטן');
  expect(planned.product_type).toBe('מערכת CRM לעסק קטן');
  expect(f.calls).toHaveLength(2);
  expect(f.calls[1].body.contents[0].parts[0].text).toContain('לא עברה בדיקת איכות');
  expect(f.calls[0].body.contents[0].parts[0].text).toContain('ניהול: תור עבודה/לוח');
});

test('implementation contract requires every planned screen and signature component in the real HTML', () => {
  expect(implementationContractToken('מד עוצמה גרפי')).toBe('מד-עוצמה-גרפי');
  expect(implementationContractToken('חשבון משתמש')).toBe('חשבון-משתמש');
  const spec = { ...SPEC, design: DESIGN_OBJECT };
  const complete = [{ path: 'index.html', content: GOOD_HTML }];
  expect(implementationContractIssues(spec as any, complete)).toEqual([]);
  const incomplete = [{ path: 'index.html', content: '<main data-product-screen="ראשי"></main>' }];
  const issues = implementationContractIssues(spec as any, incomplete);
  expect(issues).toHaveLength(4);
  expect(issues.every((i) => i.severity === 'major')).toBe(true);
  expect(issues.some((i) => i.message.includes('תור מעקבים לפי דחיפות'))).toBe(true);
});
test('designer step requires a complete original design and fixes unreadable text', async () => {
  const mk = (r: any[]) => ({ engine: () => new GeminiEngine({ apiKey: 'K', fetchImpl: fakeGemini(r).impl, sleep: async () => {} }) }) as any;
  const good = await designUi(mk([textReply(DESIGN)]), SPEC as any);
  expect(good.design.primary).toBe('#0f766e');
  expect(good.design.screens).toEqual([{ name: 'ראשי', layout: 'קנבס עבודה רחב עם ציר זמן מרכזי, מסלולי שמע וסרגל כלים צף.' }]);
  const pale = await designUi(mk([textReply(JSON.stringify({ ...DESIGN_OBJECT, primary: '#2563eb', background: '#ffffff', text: '#eeeeee' }))]), SPEC as any);
  expect(contrast(pale.design.text!, '#ffffff')).toBeGreaterThanOrEqual(4.5);
  expect(pale.note).toContain('קריא');
  await expect(designUi(mk([textReply('לא JSON'), textReply('עדיין לא JSON')]), SPEC as any)).rejects.toThrow('לא עבר את בדיקת האיכות');
});


test('designer rejects duplicate and unknown screen compositions instead of silently accepting partial coverage', async () => {
  const duplicate = {
    ...DESIGN_OBJECT,
    screens: [
      { name: 'ראשי', layout: 'קנבס עבודה רחב עם ציר זמן מרכזי ומסלולי שמע מפורטים.' },
      { name: ' ראשי ', layout: 'אזור עריכה נוסף עם כלים ומידע משני בצד ימין.' },
    ],
  };
  const unknown = {
    ...DESIGN_OBJECT,
    screens: [
      { name: 'ראשי', layout: 'קנבס עבודה רחב עם ציר זמן מרכזי ומסלולי שמע מפורטים.' },
      { name: 'מסך מומצא', layout: 'אזור עריכה נוסף עם כלים ומידע משני בצד ימין.' },
    ],
  };
  const mk = (responses: any[]) => ({ engine: () => new GeminiEngine({ apiKey: 'K', fetchImpl: fakeGemini(responses).impl, sleep: async () => {} }) }) as any;
  await expect(designUi(mk([textReply(JSON.stringify(duplicate)), textReply(JSON.stringify(duplicate))]), SPEC as any))
    .rejects.toThrow('לא עבר את בדיקת האיכות');
  await expect(designUi(mk([textReply(JSON.stringify(unknown)), textReply(JSON.stringify(unknown))]), SPEC as any))
    .rejects.toThrow('לא עבר את בדיקת האיכות');
});

test('designer rejects duplicate screen declarations even when one duplicate has an incomplete layout', async () => {
  const design = {
    ...DESIGN_OBJECT,
    screens: [
      { name: 'ראשי', layout: 'קנבס עבודה רחב עם ציר זמן מרכזי ומסלולי שמע מפורטים.' },
      { name: ' ראשי ', layout: 'קצר' },
    ],
  };
  const mk = (responses: any[]) => ({ engine: () => new GeminiEngine({ apiKey: 'K', fetchImpl: fakeGemini(responses).impl, sleep: async () => {} }) }) as any;
  await expect(designUi(mk([textReply(JSON.stringify(design)), textReply(JSON.stringify(design))]), SPEC as any))
    .rejects.toThrow('לא עבר את בדיקת האיכות');
});

test('designer matches screen names after collapsing repeated internal whitespace', async () => {
  const spec = { ...SPEC, screens: [{ ...SPEC.screens[0], name: 'מסך   ראשי' }] };
  const design = { ...DESIGN_OBJECT, screens: [{ name: 'מסך ראשי', layout: 'קנבס עבודה רחב עם ציר זמן מרכזי ומסלולי שמע מפורטים.' }] };
  const deps = {
    engine: () => ({
      generate: async () => ({ text: JSON.stringify(design) }),
    }),
  } as any;
  const result = await designUi(deps, spec as any);
  expect(result.design.screens?.[0].name).toBe('מסך ראשי');
});

test('visual references set a finish standard without becoming product requirements', async () => {
  let designerPrompt = '';
  const deps = {
    engine: () => ({
      generate: async (req: any) => {
        designerPrompt = req.contents[0].parts[0].text;
        return { text: DESIGN };
      },
    }),
  } as any;
  await designUi(deps, { ...SPEC, product_type: 'משחק אסטרטגיה', summary: 'משחק מקורי לניהול ממלכה' } as any);
  expect(designerPrompt).toContain('רף גימור בלבד');
  expect(designerPrompt).toContain('אסור להסיק מהן את סוג האפליקציה');
  expect(designerPrompt).toContain('אל תעתיק שמות, נתונים, מסכים');
});

test('developer receives a concrete design contract and must implement every signature element', async () => {
  let prompt = '';
  const spec = {
    ...SPEC,
    product_type: 'כלי יצירה מוזיקלי',
    core_value: 'עריכת מוזיקה מהירה',
    primary_workflow: 'יצירת פרויקט והוספת רצועה',
    design: DESIGN_OBJECT,
    screens: [{ name: 'ראשי', purpose: 'עריכת רצועות', layout: 'קנבס רחב עם ציר זמן' }],
  };
  const deps = {
    engine: () => ({
      generate: async (req: any) => {
        prompt = req.contents[0].parts[0].text;
        return { text: files(GOOD_JS) };
      },
    }),
  } as any;
  await generateCode(deps, spec as any);
  expect(prompt).toContain('visual_direction');
  expect(prompt).toContain('layout_principles');
  expect(prompt).toContain('signature_elements');
  expect(prompt).toContain('screens[].layout');
  expect(prompt).toContain('כל signature_element חייב להופיע כרכיב ממשי');
  expect(prompt).toContain('כל unique_element שמוגדר בתוך screens[]');
  expect(prompt).toContain('אייקונים/איורים מקוריים ב־SVG');
  expect(prompt).toContain('מובייל קודם');
  expect(prompt).toContain('מוצר SaaS/מובייל מסחרי של צוות מקצועי');
});

test('a locally tested prototype with external requirements is not marked production-ready', async () => {
  const { db, deps } = await builderDeps([textReply(JSON.stringify({ summary: 'הבדיקות המקומיות עברו', scores: { originality: 8, design: 8, completeness: 8, interaction: 8, mobile: 8 }, issues: [] }))]);
  const p = await repo.createBuilderProject(db, 'CRM', 'מערכת CRM');
  const spec = { ...SPEC, external_requirements: ['אימות משתמשים אמיתי', 'מסד נתונים משותף בענן'] };
  const report = await runQa(deps as any, p.id, spec as any, parseFileBlocks(files(GOOD_JS)));
  expect(report.passed).toBe(true);
  expect(report.productionReady).toBe(false);
  expect(report.integrationGaps).toEqual(spec.external_requirements);
});

test('build status stays needs_integration when external services are required', async () => {
  const spec = { ...SPEC, external_requirements: ['אימות משתמשים אמיתי', 'מסד נתונים משותף בענן'] };
  const { db, deps } = await builderDeps([
    textReply(JSON.stringify(spec)), textReply(DESIGN), textReply(files(GOOD_JS)),
    textReply(JSON.stringify({ summary: 'הקוד המקומי תקין', scores: { originality: 8, design: 8, completeness: 8, interaction: 8, mobile: 8 }, issues: [] })),
  ]);
  const p = await repo.createBuilderProject(db, 'מערכת CRM', 'מערכת CRM עם משתמשים');
  const report = await buildApp(deps as any, p.id, {});
  expect(report.passed).toBe(true);
  expect(report.productionReady).toBe(false);
  expect((await repo.getBuilderProject(db, p.id))!.status).toBe('needs_integration');
});

test('each role can have its own model: planner, designer, developer and QA each ask their own engine', async () => {
  const asked: string[] = [];
  const replies: Record<string, string[]> = {
    planner: [JSON.stringify(SPEC)], designer: [DESIGN], developer: [files(GOOD_JS)], qa: [JSON.stringify({ summary: 'ok', scores: { originality: 8, design: 8, completeness: 8, interaction: 8, mobile: 8 }, issues: [] })],
  };
  const engineFor = (role: string) => ({ generate: async () => { asked.push(role); return { text: (replies[role] ?? ['']).shift() ?? '' } as any; } }) as any;
  const db = await testDb();
  const deps = { db, engine: () => { throw new Error('the shared engine should not be used'); }, engineFor, runtimeTest: (h: string) => jsdomRuntimeTest(h), log: async () => {}, isCancelled: async () => false, saveCheckpoint: async () => {} };
  const p = await repo.createBuilderProject(db, 'אפליקציה חדשה', 'ניהול לקוחות');
  const report = await buildApp(deps as any, p.id, {});
  expect(report.passed).toBe(true);
  expect(asked).toEqual(['planner', 'designer', 'developer', 'qa']);
});

test('planner produces a product-specific spec instead of a generic dashboard', async () => {
  const planned = {
    ...SPEC,
    product_type: 'כלי יצירה מוזיקלי',
    core_value: 'יצירת שירים וארגון סקיצות',
    primary_workflow: 'פתיחת סקיצה, הקלטה, עריכה ושמירה',
    navigation: 'סביבת עבודה עם פרויקטים אחרונים',
    interaction_model: 'ציר זמן וכלי עריכה',
    visual_direction: 'אולפן יצירה כהה עם ציר זמן בולט',
    avoid_patterns: ['Dashboard עסקי עם כרטיסי KPI'],
    screens: [{ name: 'אולפן', purpose: 'יצירת מוזיקה ועריכת רצועות שמע', elements: ['ציר זמן'], layout: 'ציר זמן מרכזי עם מסלולי שמע', primary_action: 'הקלטת רצועה', unique_elements: ['פסי שמע'] }],
  };
  const f = fakeGemini([textReply(JSON.stringify(planned))]);
  const engine = new GeminiEngine({ apiKey: 'K', fetchImpl: f.impl, sleep: async () => {} });
  const db = await testDb();
  const deps = { db, engine: () => engine, runtimeTest: async () => null, log: async () => {}, isCancelled: async () => false, saveCheckpoint: async () => {} } as any;
  const spec = await makeSpec(deps, 'אפליקציה ליצירת מוזיקה');
  expect(spec.product_type).toBe('כלי יצירה מוזיקלי');
  expect(spec.screens[0].layout).toContain('ציר זמן');
  const prompt = f.calls[0].body.contents[0].parts[0].text;
  expect(prompt).toContain('אל תניח שכל מוצר הוא Dashboard');
  expect(prompt).toContain('רכיבים ייחודיים');
});

test('designer stores a distinct visual language, signature elements and screen compositions', async () => {
  const rich = {
    primary: '#0f766e', background: '#101820', text: '#ffffff', accent: '#f59e0b',
    style: 'אולפן יצירה כהה', visual_direction: 'קונסולת אולפן עם היררכיה דרמטית, סביבת עבודה כהה ומדדי עוצמה ברורים.',
    layout_principles: ['ציר זמן במרכז', 'כלי עבודה בהקשר', 'היררכיה לפי חשיבות'],
    signature_elements: ['פסי שמע', 'מד עוצמה', 'סרגל כלים צף'],
    navigation: 'פרויקטים ואולפן', interaction_model: 'עריכה על ציר זמן',
    avoid_patterns: ['כרטיסי KPI'],
    components: ['פס שמע', 'מד עוצמה', 'סרגל כלים', 'חלונית פרויקט'],
    screens: [{ name: 'ראשי', layout: 'ציר זמן רחב, מסלולי שמע וסרגל כלים צף' }],
  };
  const mk = (responses: any[]) => ({ engine: () => new GeminiEngine({ apiKey: 'K', fetchImpl: fakeGemini(responses).impl, sleep: async () => {} }) }) as any;
  const result = await designUi(mk([textReply(JSON.stringify(rich))]), { ...SPEC, product_type: 'כלי יצירה', navigation: 'אולפן' } as any);
  expect(result.design.visual_direction).toContain('קונסולת אולפן');
  expect(result.design.signature_elements).toEqual(['פסי שמע', 'מד עוצמה', 'סרגל כלים צף']);
  expect(result.design.screens?.[0].name).toBe('ראשי');
  expect(result.design.screens?.[0].layout).toContain('ציר זמן רחב');
});


test('QA rejects a generic repetitive UI even when the code runs', async () => {
  const f = fakeGemini([textReply(JSON.stringify({
    summary: 'הקוד עובד אבל העיצוב גנרי',
    scores: { originality: 8, design: 8, completeness: 8, interaction: 8, mobile: 8 },
    issues: [{ severity: 'major', file: 'styles.css', message: 'כל המסכים משתמשים באותו גריד כרטיסים; אין רכיבים או היררכיה ייחודיים למוצר.' }],
  }))]);
  const engine = () => new GeminiEngine({ apiKey: 'K', fetchImpl: f.impl, sleep: async () => {} });
  const db = await testDb();
  const deps = { db, engine, runtimeTest: (html: string) => jsdomRuntimeTest(html), log: async () => {}, isCancelled: async () => false, saveCheckpoint: async () => {} } as any;
  const report = await runQa(deps, 1, {
    ...SPEC, product_type: 'כלי יצירה', visual_direction: 'קנבס עבודה ייחודי',
    screens: [{ name: 'אולפן', purpose: 'יצירה', layout: 'קנבס ציר זמן' }],
  } as any, parseFileBlocks(files(GOOD_JS)));
  expect(report.passed).toBe(false);
  expect(report.issues.some((i) => i.severity === 'major' && i.message.includes('גריד כרטיסים'))).toBe(true);
  expect(f.calls[0].body.contents[0].parts[0].text).toContain('רוחב 360px');
  expect(f.calls[0].body.contents[0].parts[0].text).toContain('מוצר מסחרי');
  expect(f.calls[0].body.contents[0].parts[0].text).toContain('דוגמאות הייחוס הן מדד לגימור חזותי בלבד');
});


test('QA records a blocking issue when runtime verification returns null', async () => {
  const db = await testDb();
  const engine = () => new GeminiEngine({
    apiKey: 'K',
    fetchImpl: fakeGemini([textReply(JSON.stringify({ summary: 'הקוד נבדק סטטית בלבד', scores: { originality: 8, design: 8, completeness: 8, interaction: 8, mobile: 8 }, issues: [] }))]).impl,
    sleep: async () => {},
  });
  const deps = { db, engine, runtimeTest: async () => null, log: async () => {}, isCancelled: async () => false, saveCheckpoint: async () => {} } as any;
  const report = await runQa(deps, 1, SPEC as any, parseFileBlocks(files(GOOD_JS)));
  expect(report.passed).toBe(false);
  expect(report.productionReady).toBe(false);
  expect(report.runtime).toBeNull();
  expect(report.issues.some((i) => i.severity === 'major' && i.message.includes('לא החזירה תוצאה'))).toBe(true);
});

test('QA converts runtime harness exceptions into an explicit blocking finding', async () => {
  const db = await testDb();
  const engine = () => new GeminiEngine({
    apiKey: 'K',
    fetchImpl: fakeGemini([textReply(JSON.stringify({ summary: 'בדיקה חלקית', scores: { originality: 8, design: 8, completeness: 8, interaction: 8, mobile: 8 }, issues: [] }))]).impl,
    sleep: async () => {},
  });
  const deps = { db, engine, runtimeTest: async () => { throw new Error('browser harness unavailable'); }, log: async () => {}, isCancelled: async () => false, saveCheckpoint: async () => {} } as any;
  const report = await runQa(deps, 1, SPEC as any, parseFileBlocks(files(GOOD_JS)));
  expect(report.passed).toBe(false);
  expect(report.issues.some((i) => i.severity === 'major' && i.message.includes('browser harness unavailable'))).toBe(true);
});

test('QA fails closed when a syntactically valid review omits its summary', async () => {
  const db = await testDb();
  const engine = () => new GeminiEngine({ apiKey: 'K', fetchImpl: fakeGemini([textReply(JSON.stringify({ issues: [] })), textReply(JSON.stringify({ issues: [] }))]).impl, sleep: async () => {} });
  const deps = { db, engine, runtimeTest: (html: string) => jsdomRuntimeTest(html), log: async () => {}, isCancelled: async () => false, saveCheckpoint: async () => {} } as any;
  const report = await runQa(deps, 1, SPEC as any, parseFileBlocks(files(GOOD_JS)));
  expect(report.passed).toBe(false);
  expect(report.review).toContain('דוח ה־QA חסר סיכום ביקורת תקין');
});

test('QA fails closed when a syntactically valid review has a non-array findings field', async () => {
  const db = await testDb();
  const engine = () => new GeminiEngine({ apiKey: 'K', fetchImpl: fakeGemini([textReply(JSON.stringify({ summary: 'בדיקה הושלמה', issues: 'none' })), textReply(JSON.stringify({ summary: 'בדיקה הושלמה', issues: 'none' }))]).impl, sleep: async () => {} });
  const deps = { db, engine, runtimeTest: (html: string) => jsdomRuntimeTest(html), log: async () => {}, isCancelled: async () => false, saveCheckpoint: async () => {} } as any;
  const report = await runQa(deps, 1, SPEC as any, parseFileBlocks(files(GOOD_JS)));
  expect(report.passed).toBe(false);
  expect(report.review).toContain('דוח ה־QA חסרה רשימת ממצאים תקינה');
});

test('QA fails closed when a review contains a malformed finding', async () => {
  const db = await testDb();
  const engine = () => new GeminiEngine({ apiKey: 'K', fetchImpl: fakeGemini([textReply(JSON.stringify({ summary: 'הביקורת הסתיימה', issues: [{ severity: 'unknown', message: 'בעיה' }] })), textReply(JSON.stringify({ summary: 'הביקורת הסתיימה', issues: [{ severity: 'unknown', message: 'בעיה' }] }))]).impl, sleep: async () => {} });
  const deps = { db, engine, runtimeTest: (html: string) => jsdomRuntimeTest(html), log: async () => {}, isCancelled: async () => false, saveCheckpoint: async () => {} } as any;
  const report = await runQa(deps, 1, SPEC as any, parseFileBlocks(files(GOOD_JS)));
  expect(report.passed).toBe(false);
  expect(report.review).toContain('דוח ה־QA מכיל ממצא בפורמט לא תקין');
});

test('QA fails closed when a finding references a file outside the generated project', async () => {
  const db = await testDb();
  const engine = () => new GeminiEngine({ apiKey: 'K', fetchImpl: fakeGemini([textReply(JSON.stringify({ summary: 'הביקורת הסתיימה', issues: [{ severity: 'major', file: '../secrets.txt', message: 'בעיה' }] })), textReply(JSON.stringify({ summary: 'הביקורת הסתיימה', issues: [{ severity: 'major', file: '../secrets.txt', message: 'בעיה' }] }))]).impl, sleep: async () => {} });
  const deps = { db, engine, runtimeTest: (html: string) => jsdomRuntimeTest(html), log: async () => {}, isCancelled: async () => false, saveCheckpoint: async () => {} } as any;
  const report = await runQa(deps, 1, SPEC as any, parseFileBlocks(files(GOOD_JS)));
  expect(report.passed).toBe(false);
  expect(report.review).toContain('דוח ה־QA מפנה לקובץ שאינו קיים בפרויקט');
});

test('builder does not mark an app ready when the product and design QA review fails', async () => {
  const db = await testDb();
  const engine = () => new GeminiEngine({ apiKey: 'K', fetchImpl: fakeGemini([textReply('not valid JSON')]).impl, sleep: async () => {} });
  const deps = { db, engine, runtimeTest: (html: string) => jsdomRuntimeTest(html), log: async () => {}, isCancelled: async () => false, saveCheckpoint: async () => {} } as any;
  const report = await runQa(deps, 1, SPEC as any, parseFileBlocks(files(GOOD_JS)));
  expect(report.passed).toBe(false);
  expect(report.review).toContain('סקירת ה־QA לא הושלמה');
});

test('implementation contract requires each screen-specific signature element in visible HTML', () => {
  const spec = { ...SPEC, design: DESIGN_OBJECT };
  const html = '<main data-product-screen="ראשי"><span data-product-signature="ציר-זמן-מודגש">ציר זמן</span><span data-product-signature="מד-עוצמה-גרפי">מד עוצמה</span><span data-product-signature="סרגל-כלים-צף">כלים</span></main>';
  const issues = implementationContractIssues(spec as any, [{ path: 'index.html', content: html }]);
  expect(issues).toHaveLength(1);
  expect(issues[0].message).toContain('תור מעקבים לפי דחיפות');
});

test('implementation contract accepts single-quoted markers and rejects aria-hidden elements', () => {
  const spec = { ...SPEC, design: DESIGN_OBJECT };
  const html = `<main data-product-screen = 'ראשי'>
    <span data-product-signature = 'ציר-זמן-מודגש'>ציר זמן</span>
    <span data-product-signature='מד-עוצמה-גרפי' aria-hidden='true'>מד</span>
    <span data-product-signature='סרגל-כלים-צף'>כלים</span>
    <span data-product-signature='תור-מעקבים-לפי-דחיפות'>תור</span>
  </main>`;
  const issues = implementationContractIssues(spec as any, [{ path: 'index.html', content: html }]);
  expect(issues).toHaveLength(1);
  expect(issues[0].message).toContain('מד עוצמה גרפי');
});

test('implementation contract rejects unquoted hidden and display-none markers', () => {
  const spec = { ...SPEC, design: DESIGN_OBJECT };
  const cases = [
    `<main data-product-screen="ראשי">
      <span data-product-signature="ציר-זמן-מודגש">ציר</span>
      <span data-product-signature="מד-עוצמה-גרפי" aria-hidden=true>מד</span>
      <span data-product-signature="סרגל-כלים-צף">כלים</span>
      <span data-product-signature="תור-מעקבים-לפי-דחיפות">תור</span>
    </main>`,
    `<main data-product-screen="ראשי">
      <span data-product-signature="ציר-זמן-מודגש">ציר</span>
      <span data-product-signature="מד-עוצמה-גרפי" style=display:none>מד</span>
      <span data-product-signature="סרגל-כלים-צף">כלים</span>
      <span data-product-signature="תור-מעקבים-לפי-דחיפות">תור</span>
    </main>`,
  ];
  for (const html of cases) {
    const issues = implementationContractIssues(spec as any, [{ path: 'index.html', content: html }]);
    expect(issues).toHaveLength(1);
    expect(issues[0].message).toContain('מד עוצמה גרפי');
  }
});

test('implementation contract ignores marker-like strings inside scripts and styles', () => {
  const spec = { ...SPEC, design: DESIGN_OBJECT };
  const html = `<main data-product-screen="ראשי">
    <span data-product-signature="ציר-זמן-מודגש">ציר זמן</span>
    <span data-product-signature="מד-עוצמה-גרפי">מד</span>
    <span data-product-signature="סרגל-כלים-צף">כלים</span>
    <script>const example = '<span data-product-signature="תור-מעקבים-לפי-דחיפות">';</script>
    <style>.example::after { content: '<span data-product-signature="תור-מעקבים-לפי-דחיפות">'; }</style>
  </main>`;
  const issues = implementationContractIssues(spec as any, [{ path: 'index.html', content: html }]);
  expect(issues).toHaveLength(1);
  expect(issues[0].message).toContain('תור מעקבים לפי דחיפות');
});
test('implementation contract accepts valid unquoted HTML markers', () => {
  const spec = { ...SPEC, design: DESIGN_OBJECT };
  const html = `<main data-product-screen=ראשי>
    <span data-product-signature=ציר-זמן-מודגש>ציר זמן</span>
    <span data-product-signature=מד-עוצמה-גרפי>מד</span>
    <span data-product-signature=סרגל-כלים-צף>כלים</span>
    <span data-product-signature=תור-מעקבים-לפי-דחיפות>תור</span>
  </main>`;
  expect(implementationContractIssues(spec as any, [{ path: 'index.html', content: html }])).toHaveLength(0);
});

test('implementation contract rejects hidden and comment-only markers', () => {
  const spec = { ...SPEC, design: DESIGN_OBJECT };
  const html = `<main hidden data-product-screen="ראשי"></main>
    <!-- <span data-product-signature="ציר-זמן-מודגש"></span> -->
    <!-- <span data-product-signature="מד-עוצמה-גרפי"></span> -->
    <span style="display:none" data-product-signature="סרגל-כלים-צף"></span>
    <span data-product-signature="תור-מעקבים-לפי-דחיפות">תור מעקבים</span>`;
  const issues = implementationContractIssues(spec as any, [{ path: 'index.html', content: html }]);
  expect(issues).toHaveLength(4);
  expect(issues.every((issue) => issue.severity === 'major')).toBe(true);
});


describe('product-specific plan quality gates', () => {
  test('rejects screens without a distinct product signature element', () => {
    const spec = { ...SPEC, screens: [{ ...SPEC.screens[0], unique_elements: [] }] };
    expect(specQualityIssues(spec as any)).toContain('למסך "ראשי" חסרים רכיבים ייחודיים שמבדילים אותו ממסכים גנריים');
  });

  test('rejects reused signature elements across different screens', () => {
    const spec = {
      ...SPEC,
      screens: [
        { ...SPEC.screens[0], unique_elements: ['תור מעקבים לפי דחיפות'] },
        { name: 'פרטי לקוח', purpose: 'ניהול קשר עם לקוח', layout: 'ציר זמן של אינטראקציות ופרטי קשר בצד', primary_action: 'תיעוד שיחה חדשה', unique_elements: ['תור מעקבים לפי דחיפות'] },
      ],
    };
    expect(specQualityIssues(spec as any)).toContain('אותו רכיב ייחודי הוקצה ליותר ממסך אחד; יש להגדיר לכל מסך חתימה מוצרית משלו');
  });

  test('requires explicit anti-template constraints in the product plan', () => {
    const spec = { ...SPEC, avoid_patterns: [] };
    expect(specQualityIssues(spec as any)).toContain('לא הוגדרו דפוסים גנריים שאסור לממש במוצר הזה');
  });
});

describe('freeform product intelligence', () => {
  test.each([
    ['משחק אסטרטגיה', /לולאת משחק.*חוקים.*משאבים/],
    ['אפליקציית משלוחים', /הזמנה.*מסלול.*שליח/],
    ['מערכת ניהול בית ספר', /תלמיד.*מורה.*מנהל/],
    ['אפליקציית בריאות וכושר', /מטרות.*תוכנית.*מדדים/],
    ['שוק לפרילנסרים', /צד מבקש.*צד מספק/],
    ['אפליקציה לתכנון טיולים', /מסלול.*מפה/],
  ])('recognizes product-specific mechanics for %s', (kind, expected) => {
    expect(productPlaybookFor(kind)).toMatch(expected);
  });

  test('keeps genuinely new ideas open instead of forcing a known category', () => {
    expect(productPlaybookFor('מערכת חדשה לתיאום החלפת כישורים בין שכנים'))
      .toContain('אין להניח קטגוריה מוכרת');
  });
});

describe('builder quality gate and design-elevation rewrite loop', () => {
  test('parseQualityScores validates 5-axis 1-10 rubric and qualityScoreIssues enforces >= 8 bar', () => {
    const low = parseQualityScores({ originality: 5, design: 4, completeness: 5, interaction: 5, mobile: 6 });
    expect(low).toEqual({ originality: 5, design: 4, completeness: 5, interaction: 5, mobile: 6 });
    const issues = qualityScoreIssues(low, ['הוסף היררכיית טיפוגרפיה ו־:root design tokens']);
    expect(issues).toHaveLength(5);
    expect(issues.every((i) => i.severity === 'major')).toBe(true);
    expect(issues.find((i) => i.message.includes('עיצוב'))?.file).toBe('styles.css');
    expect(issues.find((i) => i.message.includes('עיצוב'))?.message).toContain(':root design tokens');

    const passing = parseQualityScores({ originality: 8, design: 9, completeness: 8, interaction: 8.5, mobile: 8 });
    expect(qualityScoreIssues(passing)).toEqual([]);
    expect(() => parseQualityScores({ originality: 11, design: 8, completeness: 8, interaction: 8, mobile: 8 })).toThrow('ציון לא תקין');
  });

  test('auditDesignCraft catches shallow CSS missing tokens, breakpoints, states, SVG and planned palette', () => {
    const shallow = auditDesignCraft({ ...SPEC, design: DESIGN_OBJECT } as any, [
      { path: 'index.html', content: GOOD_HTML.replace(/<svg[\s\S]*?<\/svg>/, '') },
      { path: 'styles.css', content: 'body{font-family:sans-serif}' },
      { path: 'app.js', content: GOOD_JS },
    ]);
    expect(shallow.cssVarCount).toBe(0);
    expect(shallow.mediaQueryCount).toBe(0);
    expect(shallow.hasReducedMotion).toBe(false);
    expect(shallow.svgCount).toBe(0);
    expect(shallow.usesPlannedPrimary).toBe(false);
    expect(shallow.findings.length).toBeGreaterThanOrEqual(6);

    const richCss = `:root{--bg:#ffffff;--surface:#f8fafc;--text:#111827;--muted:#4b5563;--primary:#0f766e;--accent:#f59e0b;--radius:14px}
      body{background:var(--bg);color:var(--text)} .a{padding:1px}.b{padding:2px}.c{padding:3px}.d{padding:4px}.e{padding:5px}.f{padding:6px}.g{padding:7px}.h{padding:8px}.i{padding:9px}.j{padding:10px}.k{padding:11px}.l{padding:12px}.m{padding:13px}.n{padding:14px}.o{padding:15px}.p{padding:16px}.q{padding:17px}
      button:hover{opacity:.9} button:focus-visible{outline:2px solid var(--primary)} button:disabled{opacity:.4}
      @media (min-width:768px){main{display:grid}} @media (prefers-reduced-motion:reduce){*{transition:none}}`;
    const richHtml = GOOD_HTML.replace('<h1>', '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/></svg><h1>');
    const rich = auditDesignCraft({ ...SPEC, design: DESIGN_OBJECT } as any, [
      { path: 'index.html', content: richHtml },
      { path: 'styles.css', content: richCss },
      { path: 'app.js', content: GOOD_JS },
    ]);
    expect(rich.findings).toEqual([]);
  });

  test('buildDesignBlueprint supplies exact CSS tokens and contract markers derived from spec', () => {
    const bp = buildDesignBlueprint({ ...SPEC, design: DESIGN_OBJECT } as any);
    expect(bp).toContain('--primary: #0f766e');
    expect(bp).toContain('--bg: #ffffff');
    expect(bp).toContain('data-product-screen="ראשי"');
    expect(bp).toContain('data-product-signature="ציר-זמן-מודגש"');
    expect(bp).toContain('data-product-signature="תור-מעקבים-לפי-דחיפות"');
  });

  test('runQa fails closed when any 5-axis quality score is below 8 even with empty issues', async () => {
    const db = await testDb();
    const f = fakeGemini([textReply(JSON.stringify({
      summary: 'האפליקציה עובדת אך העיצוב שטוח וגנרי',
      scores: { originality: 5, design: 4, completeness: 5, interaction: 5, mobile: 6 },
      design_fixes: ['בנה היררכיה טיפוגרפית ברורה ומערכת צבעי משטח ב־styles.css'],
      issues: [],
    }))]);
    const deps = {
      db, engine: () => new GeminiEngine({ apiKey: 'K', fetchImpl: f.impl, sleep: async () => {} }),
      runtimeTest: (html: string) => jsdomRuntimeTest(html), log: async () => {}, isCancelled: async () => false, saveCheckpoint: async () => {},
    } as any;
    const report = await runQa(deps, 1, { ...SPEC, design: DESIGN_OBJECT } as any, parseFileBlocks(files(GOOD_JS)));
    expect(report.passed).toBe(false);
    expect(report.scores?.design).toBe(4);
    expect(report.issues.filter((i) => i.severity === 'major' && i.message.includes(`מתחת לרף ${QUALITY_SCORE_BAR}`))).toHaveLength(5);
  });

  test('runQa fails closed on measured design findings even when model scores pass', async () => {
    const db = await testDb();
    const f = fakeGemini([textReply(JSON.stringify({
      summary: 'נראה מצוין', scores: { originality: 9, design: 9, completeness: 9, interaction: 9, mobile: 9 }, issues: [],
    }))]);
    const deps = {
      db, engine: () => new GeminiEngine({ apiKey: 'K', fetchImpl: f.impl, sleep: async () => {} }),
      runtimeTest: (html: string) => jsdomRuntimeTest(html), log: async () => {}, isCancelled: async () => false, saveCheckpoint: async () => {},
    } as any;
    const shallow = [
      { path: 'index.html', content: GOOD_HTML },
      { path: 'styles.css', content: 'body{font-family:sans-serif}' },
      { path: 'app.js', content: GOOD_JS },
    ];
    const report = await runQa(deps, 1, { ...SPEC, design: DESIGN_OBJECT } as any, shallow);
    expect(report.passed).toBe(false);
    expect(report.designAudit?.findings.length).toBeGreaterThanOrEqual(6);
    expect(report.issues.filter((i) => i.severity === 'major' && i.message.includes('ביקורת עיצוב מדודה'))).toHaveLength(report.designAudit!.findings.length);
    expect(designAuditIssues(report.designAudit!)).toHaveLength(report.designAudit!.findings.length);
  });

  test('runQa fails closed when the QA review omits the 5-axis scorecard twice', async () => {
    expect(qualityScoreIssues(undefined)).toHaveLength(1);
    const db = await testDb();
    const noScores = () => textReply(JSON.stringify({ summary: 'הכול נראה תקין', issues: [] }));
    const f = fakeGemini([noScores(), noScores()]);
    const deps = {
      db, engine: () => new GeminiEngine({ apiKey: 'K', fetchImpl: f.impl, sleep: async () => {} }),
      runtimeTest: (html: string) => jsdomRuntimeTest(html), log: async () => {}, isCancelled: async () => false, saveCheckpoint: async () => {},
    } as any;
    const report = await runQa(deps, 1, SPEC as any, parseFileBlocks(files(GOOD_JS)));
    expect(report.passed).toBe(false);
    expect(report.scores).toBeUndefined();
    expect(report.review).toContain('חסר ציוני איכות');
    expect(f.calls).toHaveLength(2);
  });

  test('runQa retries once and passes when the second QA review includes passing scores', async () => {
    const db = await testDb();
    const f = fakeGemini([
      textReply(JSON.stringify({ summary: 'הכול נראה תקין', issues: [] })),
      textReply(JSON.stringify({ summary: 'הכול תקין ומדוד', scores: { originality: 8, design: 8, completeness: 8, interaction: 8, mobile: 8 }, issues: [] })),
    ]);
    const deps = {
      db, engine: () => new GeminiEngine({ apiKey: 'K', fetchImpl: f.impl, sleep: async () => {} }),
      runtimeTest: (html: string) => jsdomRuntimeTest(html), log: async () => {}, isCancelled: async () => false, saveCheckpoint: async () => {},
    } as any;
    const report = await runQa(deps, 1, SPEC as any, parseFileBlocks(files(GOOD_JS)));
    expect(report.passed).toBe(true);
    expect(report.scores?.mobile).toBe(8);
    expect(f.calls).toHaveLength(2);
    expect(f.calls[1].body.contents[0].parts[0].text).toContain('חסר ציוני איכות');
  });

  test('testAndFix elevates design with designer persona, higher temperature, scores, audit and review history', async () => {
    const calls: any[] = [];
    const responses = [
      JSON.stringify(SPEC),
      DESIGN,
      files(GOOD_JS).replace(GOOD_CSS, 'body{font-family:sans-serif}'),
      JSON.stringify({
        summary: 'העיצוב דל מדי וחסרים design tokens ו־@media',
        scores: { originality: 5, design: 4, completeness: 5, interaction: 5, mobile: 6 },
        design_fixes: ['הגדר :root tokens והוסף breakpoint ל־768px'],
        issues: [{ severity: 'major', file: 'styles.css', message: 'עיצוב בסיסי מדי' }],
      }),
      files(GOOD_JS),
      JSON.stringify({
        summary: 'שדרוג עיצוב ומובייל עבר מעל רף 8',
        scores: { originality: 8, design: 9, completeness: 8, interaction: 8, mobile: 9 },
        design_fixes: [],
        issues: [],
      }),
    ];
    const db = await testDb();
    const logs: string[] = [];
    const deps = {
      db,
      engine: () => ({
        generate: async (req: any) => {
          calls.push(req);
          return { text: responses.shift() ?? '' };
        },
      }),
      runtimeTest: (html: string) => jsdomRuntimeTest(html),
      log: async (line: string) => { logs.push(line); },
      isCancelled: async () => false,
      saveCheckpoint: async () => {},
    } as any;
    const p = await repo.createBuilderProject(db, 'אפליקציה חדשה', 'ניהול לקוחות');
    const report = await buildApp(deps, p.id, {});
    expect(report.passed).toBe(true);
    expect(report.scores?.design).toBe(9);
    const fixReq = calls[4];
    expect(fixReq.temperature).toBeGreaterThanOrEqual(0.4);
    expect(fixReq.system).toContain('מעצב מוצר בכיר UX/UI');
    const fixPrompt = fixReq.contents[0].parts[0].text;
    expect(fixPrompt).toContain('עיצוב 4');
    expect(fixPrompt).toContain('ממצאי ביקורת CSS ועיצוב מדודים');
    expect(fixPrompt).toContain('הגדר :root tokens');
    expect(logs.some((l) => l.includes('שדרוג עיצוב ו־CSS'))).toBe(true);
  });

  test('runtimeIssues flags 360px horizontal overflow as a blocking mobile failure', () => {
    const issues = runtimeIssues({
      errors: [], consoleErrors: [], clicked: 2, effectiveClicks: 2, inputs: 1, forms: 0,
      title: 'בדיקה', textLength: 100, buttons: 2, done: true,
      viewportWidth: 360, overflowPx: 42, horizontalOverflow: true,
    });
    expect(issues.some((i) => i.severity === 'major' && i.file === 'styles.css' && i.message.includes('גלילה אופקית'))).toBe(true);
  });
});

describe('freeform studio brief validation', () => {
  it('accepts concise five-to-ten-word descriptions in Hebrew and English', () => {
    expect(freeformDescriptionIssue('מערכת להזמנות תורים וניהול לקוחות למספרה')).toBeNull();
    expect(freeformDescriptionIssue('Build a simple appointment booking app for salons')).toBeNull();
    expect(freeformDescriptionIssue('אפליקציה לניהול משימות לצוות קטן')).toBeNull();
  });

  it('rejects descriptions shorter than five words or longer than ten words', () => {
    expect(freeformDescriptionIssue('אפליקציה לניהול לקוחות')).toContain('5 מילים');
    expect(freeformDescriptionIssue('בנה אפליקציה מלאה לניהול לקוחות ומשימות צוות ודוחות כספיים מתקדמים למתקדמים')).toContain('10 מילים');
  });

  it('treats repeated whitespace as a single word separator', () => {
    expect(freeformDescriptionIssue('מערכת   להזמנות תורים   וניהול לקוחות למספרה')).toBeNull();
  });
});
