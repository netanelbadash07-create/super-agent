// End-to-end UI test of the web build with a scripted fake Gemini (no real key available here).
const puppeteer = require('/home/user/browser/node_modules/puppeteer-core');
const URL0 = process.argv[2] || 'http://localhost:8765/super-agent/';
const shots = '/tmp/e2e';
require('fs').mkdirSync(shots, { recursive: true });

const SPEC = { name: 'ניהול לקוחות', summary: 'אפליקציה לניהול לקוחות והכנסות', users: ['בעלת עסק'], screens: [{ name: 'לקוחות', purpose: 'הוספה ורשימה' }, { name: 'הכנסות', purpose: 'רישום וסיכום' }], data: [{ entity: 'לקוח', fields: ['שם'] }], flows: ['הוספת לקוח'], design: { primary: '#2563eb', background: '#fff', style: 'נקי' }, success_criteria: ['אפשר להוסיף לקוח', 'רואים סכום הכנסות'], assumptions: ['שימוש אישי'] };
const HTML = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ניהול לקוחות</title><link rel="stylesheet" href="styles.css"></head><body>
<header><h1>ניהול לקוחות</h1><nav><button class="tab" data-t="c">לקוחות</button><button class="tab" data-t="i">הכנסות</button></nav></header>
<section id="c"><form id="cf"><label>שם לקוח <input id="cn" required></label><button type="submit">הוספה</button></form><ul id="cl"></ul></section>
<section id="i" hidden><form id="if"><label>סכום <input id="ia" type="number"></label><button type="submit">רישום</button></form><p>סה״כ: <b id="it">0</b> ₪</p></section>
<p id="msg" role="status"></p><script src="app.js"></script></body></html>`;
const CSS = `body{font-family:sans-serif;margin:0;background:#f6f8fb;color:#111}header{background:#2563eb;color:#fff;padding:12px}nav{display:flex;gap:8px}.tab{background:#fff2;color:#fff;border:0;padding:8px 14px;border-radius:8px;font-size:16px}section{padding:16px}input{font-size:16px;padding:8px;width:100%;box-sizing:border-box}button[type=submit]{margin-top:8px;padding:10px 16px;background:#2563eb;color:#fff;border:0;border-radius:8px;font-size:16px}li{background:#fff;margin:6px 0;padding:10px;border-radius:8px}`;
const JS_BAD = `var S=JSON.parse(localStorage.getItem('crm')||'{"c":[],"i":[]}');document.getElementById('nothere').onclick=function(){};`;
const JS_GOOD = `var KEY='crm';function load(){try{return JSON.parse(localStorage.getItem(KEY))||{c:[],i:[]}}catch(e){return {c:[],i:[]}}}var S=load();function save(){localStorage.setItem(KEY,JSON.stringify(S))}
function render(){var l=document.getElementById('cl');l.textContent='';S.c.forEach(function(n){var li=document.createElement('li');li.textContent=n;l.appendChild(li)});document.getElementById('it').textContent=S.i.reduce(function(a,b){return a+b},0)}
document.querySelectorAll('.tab').forEach(function(b){b.addEventListener('click',function(){document.getElementById('c').hidden=b.dataset.t!=='c';document.getElementById('i').hidden=b.dataset.t!=='i'})});
document.getElementById('cf').addEventListener('submit',function(e){e.preventDefault();var v=document.getElementById('cn').value.trim();if(!v){document.getElementById('msg').textContent='צריך שם';return}S.c.push(v);save();render();document.getElementById('cn').value='';document.getElementById('msg').textContent='הלקוח נוסף'});
document.getElementById('if').addEventListener('submit',function(e){e.preventDefault();var v=Number(document.getElementById('ia').value);if(!(v>0)){document.getElementById('msg').textContent='סכום לא חוקי';return}S.i.push(v);save();render();document.getElementById('msg').textContent='נרשם'});render();`;
const block = (p, c) => `=== FILE: ${p} ===\n${c}\n=== END FILE ===`;

const reply = (parts) => ({ candidates: [{ content: { role: 'model', parts }, finishReason: 'STOP' }] });
let agentStep = 0, codeCalls = 0, qaCalls = 0;
const log = [];
function fakeGemini(url, body) {
  if (url.includes('/models?')) return { models: [{ name: 'models/gemini-flash-latest', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-flash-lite-latest', supportedGenerationMethods: ['generateContent'] }] };
  const sys = body.systemInstruction?.parts?.[0]?.text ?? '';
  const userText = (body.contents ?? []).map((c) => (c.parts ?? []).map((p) => p.text ?? '').join('')).join('\n');
  if (body.tools?.[0]?.functionDeclarations) {
    agentStep++;
    log.push(`agent step ${agentStep}`);
    if (agentStep === 1) return reply([{ functionCall: { name: 'set_plan', args: { steps: ['ליצור משימה', 'לשמור העדפה', 'לשתף סיכום'] } } }]);
    if (agentStep === 2) return reply([{ functionCall: { name: 'create_task', args: { title: 'להתקשר לספק', priority: 1 } } }, { functionCall: { name: 'save_memory', args: { content: 'מיטל אוהבת תשובות קצרות', kind: 'preference' } } }, { functionCall: { name: 'create_document', args: { title: 'הצעת מחיר בדיקה', format: 'md', content: '# הצעת מחיר\n\n| פריט | מחיר |\n|---|---|\n| לוגו | 1200 |' } } }]);
    if (agentStep === 3) return reply([{ functionCall: { name: 'share_text', args: { text: 'סיכום: נוצרה משימה להתקשר לספק' } } }]);
    if (agentStep === 4) return reply([{ text: 'יצרתי משימה ושמרתי העדפה. השיתוף ממתין לאישורך.' }]);
    return reply([{ text: 'עדכנתי: השיתוף טופל לפי מה שהמכשיר אפשר.' }]);
  }
  if (/ענה במילה אחת/.test(userText)) return reply([{ text: 'תקין' }]);
  if (/אילו שאלות קצרות/.test(userText)) return reply([{ text: JSON.stringify({ questions: ['למי האפליקציה מיועדת?'] }) }]);
  if (body.generationConfig?.responseMimeType === 'application/json' && /תכנן אפליקציה/.test(userText)) return reply([{ text: JSON.stringify(SPEC) }]);
  if (/עצב את הממשק/.test(userText)) return reply([{ text: JSON.stringify({ primary: '#0f766e', background: '#ffffff', text: '#111827', font: 'system-ui', radius: 12, style: 'נקי', screens: [] }) }]);
  if (/תכנן סרטון קצר/.test(userText)) return reply([{ text: JSON.stringify({ title: 'פרחים לכל חג', palette: { bg: '#7c3aed', fg: '#ffffff', accent: '#f472b6' }, vertical: true, scenes: [{ text: 'פרחים טריים כל בוקר', imagePrompt: 'fresh flowers', seconds: 2 }, { text: 'משלוח עד הבית', imagePrompt: 'delivery', seconds: 2 }] }) }]);
  if (/בנה את האפליקציה המלאה/.test(userText)) { codeCalls++; return reply([{ text: [block('index.html', HTML), block('styles.css', CSS), block('app.js', JS_BAD)].join('\n') }]); }
  if (/תקן את הבעיות/.test(userText) || /בקשת שינוי/.test(userText)) { codeCalls++; return reply([{ text: block('app.js', JS_GOOD) }]); }
  if (/בדוק את הקוד מול קריטריוני/.test(userText)) { qaCalls++; return reply([{ text: JSON.stringify({ summary: 'הקוד עומד בקריטריונים', issues: [] }) }]); }
  return reply([{ text: 'בסדר' }]);
}

const scrollToText = (page, t) => page.evaluate((t) => { const el = Array.from(document.querySelectorAll('div,span')).find((e) => e.textContent.trim() === t && !Array.from(e.children).some((c) => c.textContent.trim() === t)); if (el) el.scrollIntoView({ block: 'center' }); return !!el; }, t);
async function clickText(page, text, exact = true) {
  const ok = await page.evaluate((t, exact) => {
    const els = Array.from(document.querySelectorAll('[role=button],button,div,span'));
    const vis = (e) => { if (e.checkVisibility && !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight * 3; };
    const el = els.find((e) => (exact ? e.textContent.trim() === t : e.textContent.includes(t)) && e.offsetParent !== null && vis(e) && !Array.from(e.children).some((c) => (exact ? c.textContent.trim() === t : c.textContent.includes(t))));
    if (!el) return false;
    (el.closest('[role=button],button,[tabindex]') || el).click();
    return true;
  }, text, exact);
  if (!ok) throw new Error(`לא נמצא: ${text}`);
  await new Promise((r) => setTimeout(r, 700));
}
async function clickReal(page, text) {
  const pt = await page.evaluate((t) => {
    const els = Array.from(document.querySelectorAll('div,span'));
    const el = els.find((e) => e.textContent.includes(t) && !Array.from(e.children).some((c) => c.textContent.includes(t)) && (!e.checkVisibility || e.checkVisibility({ visibilityProperty: true })) && e.getBoundingClientRect().width > 0);
    if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, text);
  if (!pt) throw new Error(`לא נמצא: ${text}`);
  await page.mouse.click(pt.x, pt.y);
  await new Promise((r) => setTimeout(r, 700));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function textOf(page) { return page.evaluate(() => document.body.innerText); }
async function waitText(page, t, ms = 20000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if ((await textOf(page)).includes(t)) return; await sleep(400); }
  throw new Error(`לא הופיע: ${t}`);
}

(async () => {
  const browser = await puppeteer.launch({ args: ['--no-sandbox', '--disable-gpu', '--single-process', '--no-zygote', '--disable-dev-shm-usage'], executablePath: '/tmp/chromium', headless: true, defaultViewport: { width: 412, height: 860 } });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const u = req.url();
    if (u.startsWith('https://generativelanguage.googleapis.com/')) {
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
      if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers: cors, body: '' });
      if (req.headers()['x-goog-api-key'] !== 'AIzaTESTKEY000000000000000000000000000') return req.respond({ status: 400, headers: cors, contentType: 'application/json', body: JSON.stringify({ error: { message: 'API key not valid' } }) });
      const body = req.postData() ? JSON.parse(req.postData()) : {};
      return req.respond({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(fakeGemini(u, body)) });
    }
    if (u.startsWith('https://api.groq.com/')) {
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
      if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers: cors, body: '' });
      groqCalls++;
      if (req.headers()['authorization'] !== 'Bearer gsk_TESTKEY00000000000000000000') return req.respond({ status: 401, headers: cors, contentType: 'application/json', body: JSON.stringify({ error: { message: 'Invalid API Key' } }) });
      if (u.endsWith('/models')) return req.respond({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ data: [{ id: 'llama-3.3-70b-versatile' }] }) });
      return req.respond({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ model: 'llama-3.3-70b-versatile', choices: [{ message: { content: 'תקין' } }] }) });
    }
    if (u.includes('.supabase.co/')) return req.respond({ status: 503, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, contentType: 'application/json', body: '{"message":"offline in test"}' });
    req.continue();
  });
  let groqCalls = 0;
  const results = [];
  const step = async (name, fn) => {
    try { await fn(); results.push(`✓ ${name}`); } catch (e) { results.push(`✗ ${name}: ${e.message}`); await page.screenshot({ path: `${shots}/fail-${results.length}.png` }); }
  };
  await page.goto(URL0, { waitUntil: 'networkidle0' });
  await sleep(1500);

  await step('מסך הבית נטען', async () => { await waitText(page, 'דורש תשומת לב'); await page.screenshot({ path: `${shots}/1-home.png` }); });
  await step('מנהל מודלים: מפתח עם סימני כיוון נסתרים, שמירה ובדיקה', async () => {
    await clickText(page, 'הגדרות');
    await waitText(page, 'מנהל מודלים');
    await clickReal(page, 'Google Gemini');
    { const pt = await page.evaluate(() => { const el = Array.from(document.querySelectorAll('[aria-label="חיבור"]')).find((e) => e.getBoundingClientRect().width > 0); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }); if (!pt) throw new Error('כפתור חיבור לא נמצא'); await page.mouse.click(pt.x, pt.y); await sleep(700); }
    await page.type('input[placeholder="AIza…"]', '\u200fAIzaTESTKEY000000000000000000000000000\u200e ');
    await waitText(page, 'הוסרו מהמפתח רווחים או סימני כיוון');
    await clickText(page, 'שמירה');
    await waitText(page, 'נשמר והופעל');
    await clickText(page, 'בדיקה');
    await waitText(page, 'מחובר. המודל');
    await waitText(page, 'ראשי: Google Gemini');
    await page.screenshot({ path: `${shots}/2-settings.png` });
  });
  await step('מנהל מודלים: סדר גיבוי והסבר על סינון', async () => {
    await waitText(page, 'סדר הגיבוי');
    await clickText(page, 'יש סינון אינטרנט (רימון, נטפרי)?');
    await waitText(page, 'generativelanguage.googleapis.com');
    await clickText(page, 'סגירת ההסבר על סינון');
  });
  await step('מנהל מודלים: חיבור Groq ובדיקה אמיתית מול השרת', async () => {
    await clickText(page, 'סגירה');
    const before = groqCalls;
    { const pt = await page.evaluate(() => { const rows = Array.from(document.querySelectorAll('div')).filter((d) => d.textContent.startsWith('Groq') && d.getBoundingClientRect().width > 0); const row = rows[rows.length - 1]; if (!row) return null; const box = row.parentElement; const btn = Array.from(box.querySelectorAll('[aria-label="חיבור"]'))[0]; if (!btn) return null; btn.scrollIntoView({ block: 'center' }); const r = btn.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }); if (!pt) throw new Error('שורת Groq לא נמצאה'); await page.mouse.click(pt.x, pt.y); await sleep(700); }
    await page.type('input[placeholder="gsk_…"]', 'gsk_TESTKEY00000000000000000000');
    await clickText(page, 'בדיקה');
    await waitText(page, 'מחובר. המודל llama-3.3-70b-versatile');
    if (groqCalls <= before) throw new Error('לא נשלחה בקשה ל־Groq');
    await clickText(page, 'סגירה');
    await page.screenshot({ path: `${shots}/2b-groq.png` });
  });
  await step('צ׳אט: תוכנית, כלים מאומתים ובקשת אישור', async () => {
    await clickText(page, 'צ׳אט');
    await page.type('textarea[placeholder="מה לעשות?"]', 'תיצור משימה להתקשר לספק ותשתף סיכום');
    await clickText(page, 'מה לעשות?', false).catch(() => {});
    await page.click('[aria-label="שליחה"]');
    await waitText(page, 'השיתוף ממתין לאישורך', 30000);
    await waitText(page, 'אילו נתונים יוצאים');
    await waitText(page, 'אם לא תאשרי');
    await waitText(page, 'לבקש שינוי');
    await page.screenshot({ path: `${shots}/3-chat-approval.png` });
    // The home screen reads only when it is on screen: open it and see the approval there, then go back.
    await clickText(page, 'בית');
    await waitText(page, 'ממתין לאישורך:');
    await clickText(page, 'צ׳אט');
    await waitText(page, 'לבקש שינוי');
  });
  await step('אישור פעולה והמשך הסוכן', async () => {
    const inp = await page.$('input[aria-label^="כדי לאשר"],textarea[aria-label^="כדי לאשר"]');
    if (inp) await inp.type('מאשרת');
    await clickText(page, 'לאשר ולבצע');
    await waitText(page, 'עדכנתי', 20000);
    await page.screenshot({ path: `${shots}/4-chat-after.png` });
  });
  await step('המשימה והזיכרון נשמרו (מרכז בקרה)', async () => {
    await clickText(page, 'בקרה');
    await clickText(page, 'פרויקטים ומשימות');
    await waitText(page, 'להתקשר לספק');
    await clickText(page, 'זיכרון');
    await waitText(page, 'מיטל אוהבת תשובות קצרות');
    await clickText(page, 'אישורים');
    await waitText(page, 'היסטוריה');
    await page.screenshot({ path: `${shots}/5-control.png` });
  });
  await step('ענן ועבודת לילה: כרטיס בהגדרות ובבית', async () => {
    await clickText(page, 'הגדרות');
    await waitText(page, 'ענן ועבודת לילה');
    await waitText(page, 'לחבר את הענן');
    await clickText(page, 'בית');
    await waitText(page, 'עבודת לילה');
    await page.screenshot({ path: `${shots}/5b-cloud.png` });
  });
  await step('סטודיו: בנייה, הרצה, כשל, תיקון ומעבר בדיקות', async () => {
    await clickText(page, 'סטודיו');
    await page.type('textarea[placeholder^="למשל"]', 'אפליקציה לניהול לקוחות והכנסות לעסק קטן');
    await clickText(page, 'לבנות');
    await waitText(page, 'למי האפליקציה מיועדת?', 20000);
    await page.type('input[aria-label="למי האפליקציה מיועדת?"],textarea[aria-label="למי האפליקציה מיועדת?"]', 'לבעלת עסק קטן');
    await clickText(page, 'לבנות עם התשובות');
    await waitText(page, 'סבב תיקון 1', 60000);
    await waitText(page, 'עברו', 60000);
    await page.screenshot({ path: `${shots}/6-studio-status.png` });
  });
  await step('תצוגה מקדימה של האפליקציה שנבנתה עובדת', async () => {
    await clickText(page, 'תצוגה מקדימה');
    await sleep(1500);
    const frame = page.frames().find((f) => f !== page.mainFrame() && f.name() !== 'qa');
    const fr = page.frames().filter((f) => f !== page.mainFrame());
    const target = fr[fr.length - 1];
    await target.type('#cn', 'דנה כהן');
    await target.click('#cf button[type=submit]');
    await sleep(400);
    const li = await target.evaluate(() => document.getElementById('cl').innerText);
    if (!li.includes('דנה כהן')) throw new Error('הלקוח לא נוסף בתצוגה');
    await page.screenshot({ path: `${shots}/7-preview.png` });
  });
  await step('קבצים וגרסאות', async () => {
    await clickText(page, 'קבצים');
    await waitText(page, 'app.js');
    await clickText(page, 'גרסאות');
    await waitText(page, 'גרסה 1 (נוכחית)');
  });
  await page.goto(URL0, { waitUntil: 'networkidle0' }); await sleep(2000);
  await step('ניהול שיחות: שינוי שם', async () => {
    await clickText(page, 'צ׳אט');
    await clickText(page, '☰ ניהול שיחות');
    await waitText(page, 'ניהול שיחות');
    await clickText(page, 'שינוי שם');
    const f = await page.$('input[aria-label="שם חדש לשיחה"],textarea[aria-label="שם חדש לשיחה"]');
    await f.click({ clickCount: 3 }); await f.type('שיחת בדיקה');
    await clickText(page, 'שמירה');
    await waitText(page, 'שיחת בדיקה');
    await page.type('input[aria-label="חיפוש בשיחות"],textarea[aria-label="חיפוש בשיחות"]', 'לספק');
    await waitText(page, 'שיחת בדיקה');
    await page.screenshot({ path: `${shots}/8-conversations.png` });
    await clickText(page, 'סגירה');
  });
  await step('משימות: פרויקט, התחלה והשהיה, אחראי', async () => {
    await clickText(page, 'בקרה');
    await clickText(page, 'פרויקטים ומשימות');
    await waitText(page, 'מה עכשיו (מנהל המשימות)');
    await page.type('input[aria-label="פרויקט חדש"],textarea[aria-label="פרויקט חדש"]', 'פרויקט בדיקה');
    await clickText(page, 'יצירת פרויקט');
    await waitText(page, '0 מתוך 0 הושלמו');
    { const pt = await page.evaluate(() => { const el = document.querySelector('[aria-label^="להתקשר לספק"]'); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }); if (!pt) throw new Error('שורת המשימה לא נמצאה'); await page.mouse.click(pt.x, pt.y); await sleep(800); }
    await clickText(page, 'להתחיל');
    await waitText(page, 'בביצוע');
    await clickText(page, 'להשהות');
    await waitText(page, 'מושהה');
    await clickText(page, 'חוקר');
    await waitText(page, 'אחראי: חוקר');
    await page.screenshot({ path: `${shots}/9-tasks.png` });
  });
  await step('משימות: תת־משימה, תוצאה בפועל, כישלון עם סיבה ויומן', async () => {
    await page.type('input[aria-label^="תת־משימה חדשה"],textarea[aria-label^="תת־משימה חדשה"]', 'לבדוק מספר טלפון');
    await clickText(page, 'הוספת תת־משימה');
    await waitText(page, 'לבדוק מספר טלפון');
    const scrollTo = (t) => page.evaluate((t) => { const el = Array.from(document.querySelectorAll('div,span')).find((e) => e.textContent.trim() === t && !Array.from(e.children).some((c) => c.textContent.trim() === t)); if (el) el.scrollIntoView({ block: 'center' }); return !!el; }, t);
    if (!(await scrollTo('נכשלה'))) throw new Error('אין כפתור נכשלה');
    await sleep(300);
    await clickText(page, 'נכשלה');
    await waitText(page, 'צריך לכתוב מה קרה');
    await page.type('textarea[aria-label^="תוצאה בפועל"],input[aria-label^="תוצאה בפועל"]', 'הספק לא ענה');
    await scrollTo('נכשלה'); await sleep(300);
    await clickText(page, 'נכשלה');
    await waitText(page, 'מה קרה: הספק לא ענה');
    await waitText(page, 'יומן המשימה');
    await waitText(page, 'מושהה ← נכשל');
    await page.screenshot({ path: `${shots}/9b-task-failed.png` });
    await scrollTo('מסמכים'); await sleep(300);
  });
  await step('מסמכים: ייצוא Word ו־Excel אמיתיים, גרסאות', async () => {
    await clickText(page, 'מסמכים');
    await waitText(page, 'הצעת מחיר בדיקה');
    await clickText(page, 'Word');
    await waitText(page, '.docx');
    await clickText(page, 'Excel');
    await waitText(page, '.xlsx');
    await clickText(page, 'פתיחה וגרסאות');
    await waitText(page, 'גרסאות (1)');
    await page.screenshot({ path: `${shots}/10-docs.png` });
  });
  await step('סרטון קצר מתיאור: תסריט, נגן והקלטה לקובץ', async () => {
    await page.type('textarea[placeholder^="למשל: סרטון"]', 'סרטון לחנות פרחים, צבעוני ושמח');
    await clickText(page, 'יצירת סרטון');
    await waitText(page, 'פרחים לכל חג');
    await waitText(page, 'בלי קול');
    const frames = await page.$$('iframe[title="סרטון"]');
    if (!frames.length) throw new Error('נגן הסרטון לא הופיע');
    await clickText(page, 'שמירה כקובץ וידאו');
    const st = await (async () => { const end = Date.now() + 45000; while (Date.now() < end) { const t = await textOf(page); const m = t.match(/קובץ הווידאו[^\n]*|השמירה נכשלה[^\n]*|המכשיר לא תומך[^\n]*/); if (m) return m[0]; await sleep(500); } return 'לא הופיעה תוצאה'; })();
    if (!st.startsWith('קובץ הווידאו')) throw new Error(st);
    await page.screenshot({ path: `${shots}/10b-video.png` });
    await page.evaluate(() => { for (const el of document.querySelectorAll('*')) if (el.scrollTop) el.scrollTop = 0; window.scrollTo(0, 0); }); await sleep(300);
  });
  await step('חיבורים: GitHub ו־Notion', async () => {
    await clickText(page, 'חיבורים');
    await waitText(page, 'ליצירת token ב־GitHub');
    await waitText(page, 'ליצירת token ב־Notion');
    await page.screenshot({ path: `${shots}/11-connections.png` });
  });
  await step('עסק: רישום הכנסה וייצוא החודש ל־Excel', async () => {
    await clickText(page, 'עסק');
    await page.type('input[aria-label="סכום ב־₪"]', '1500');
    await page.type('input[aria-label="קטגוריה"]', 'עיצוב');
    await clickText(page, 'רישום');
    await waitText(page, 'הכנסות 1,500');
    await clickText(page, 'ייצוא החודש ל־Excel');
    await waitText(page, 'עם 1 תנועות');
    await page.screenshot({ path: `${shots}/12a-finance.png` });
  });
  await step('אוטומציות: הוספה, שינוי שעה ועצירה', async () => {
    { const pt = await page.evaluate(() => { const el = Array.from(document.querySelectorAll('[aria-label="אוטומציות"]')).find((e) => e.getBoundingClientRect().width > 0 && (!e.checkVisibility || e.checkVisibility({ visibilityProperty: true }))); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }); if (!pt) throw new Error('לשונית אוטומציות לא נמצאה'); await page.mouse.click(pt.x, pt.y); await sleep(800); }
    await waitText(page, 'אוטומציה יומית חדשה');
    await clickText(page, 'הוספה');
    await waitText(page, 'האוטומציה נשמרה');
    const sel = 'input[aria-label="שעה חדשה לדוח בוקר"]';
    await page.focus(sel);
    await page.$eval(sel, (el) => el.select());
    await page.keyboard.press('Backspace');
    await page.type(sel, '21:30');
    await clickText(page, 'שינוי שעה');
    await waitText(page, 'עודכנה ל־21:30');
    await waitText(page, 'כל יום ב־21:30');
    await clickText(page, 'עצירה');
    await waitText(page, 'נעצרה');
    await waitText(page, 'כבויה');
    await page.screenshot({ path: `${shots}/12b-automations.png` });
  });
  await step('עצירת כל העבודה והמשך', async () => {
    await clickText(page, 'בית');
    await clickText(page, 'לעצור הכול');
    await waitText(page, 'הכול מושהה', 15000);
    await clickText(page, 'להמשיך את העבודה');
    await waitText(page, 'לעצור הכול');
    await page.screenshot({ path: `${shots}/12-stop.png` });
  });
  await step('שליטה בטלפון: כרטיס, מצב והסבר מה Android לא מאפשר', async () => {
    await clickText(page, 'הגדרות');
    await sleep(600);
    await scrollToText(page, 'מה Android לא מאפשר, ומה עושים במקום'); await sleep(300);
    await waitText(page, 'שליטה בטלפון');
    await clickText(page, 'מה Android לא מאפשר, ומה עושים במקום');
    await waitText(page, 'אין עקיפה של מסך הנעילה');
    await waitText(page, 'סבב רקע בערך כל 15 דקות');
    await waitText(page, 'קודים חד־פעמיים מוסתרים');
  });
  await step('מה חדש: מופיע בפתיחה הבאה', async () => {
    await page.goto(URL0, { waitUntil: 'networkidle0' }); await sleep(2500);
    await waitText(page, 'מה חדש מאז הביקור הקודם');
    await clickText(page, 'הבנתי');
  });
  await step('מילון ומצבי עבודה בהגדרות', async () => {
    await clickText(page, 'הגדרות');
    await sleep(800);
    await scrollToText(page, 'מילון ומצבי עבודה'); await sleep(300);
    await clickText(page, 'פתיחה');
    await waitText(page, 'מתוכנן בלבד');
    await waitText(page, 'מפתח API');
  });
  await step('גיבוי לקובץ', async () => {
    await clickText(page, 'הגדרות');
    await scrollToText(page, 'גיבוי לקובץ'); await sleep(300);
    await clickText(page, 'גיבוי לקובץ');
    await waitText(page, 'נוצר גיבוי עם');
    await page.screenshot({ path: `${shots}/12-backup.png` });
  });
  await step('כל המפתחות במקום אחד: Cloudflare עם מזהה חשבון', async () => {
    await page.goto(URL0.replace(/\/$/, '') + '/settings', { waitUntil: 'networkidle0' }); await sleep(2500);
    await waitText(page, 'כל המפתחות במקום אחד');
    await page.type('textarea[aria-label="המפתחות להדבקה"]', 'Ab_' + 'c'.repeat(37) + '\n' + '0123456789abcdef'.repeat(2));
    await clickText(page, 'שמירה ובדיקה');
    await waitText(page, 'לא מרשה לאף אתר לפנות אליו');
    await waitText(page, 'מזהה החשבון של Cloudflare (Account ID)');
    await page.screenshot({ path: `${shots}/14-all-keys.png` });
  });
  await step('קישור ישיר להכנסת מפתח (superagent://settings/models?provider=groq)', async () => {
    await page.goto(URL0.replace(/\/$/, '') + '/settings/models?provider=groq', { waitUntil: 'networkidle0' }); await sleep(2500);
    await waitText(page, 'הכנסת מפתח ל־Groq');
    const focused = await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('aria-label'));
    if (focused !== 'מפתח API') throw new Error('שדה המפתח לא קיבל פוקוס: ' + focused);
    await page.screenshot({ path: `${shots}/13-key-link.png` });
  });
  console.log(results.join('\n'));
  console.log('fake gemini:', log.length, 'agent calls; code calls', codeCalls, '; qa calls', qaCalls);
  console.log('page errors:', errors.slice(0, 10).join(' | ') || 'none');
  await browser.close();
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
