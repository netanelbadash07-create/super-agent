import { JSDOM } from 'jsdom';
import { GeminiEngine } from '../src/ai/gemini';
import { PREVIEW_AI_BRIDGE_TAG, PREVIEW_AI_CHANNEL } from '../src/builder/previewAi';
import { bundle, type GenFile } from '../src/builder/files';
import { buildApp, type Spec } from '../src/builder/pipeline';
import * as repo from '../src/db/repo';
import { testDb, fakeGemini, textReply } from './helpers';
import { jsdomRuntimeTest } from './jsdomRunner';

interface FreeformCase {
  request: string;
  spec: Spec;
  design: Spec['design'];
  files: GenFile[];
  storageKey: string;
  expectedScreen: string;
  expectedSignatures: string[];
  expectedFormFields: string[];
  expectedPrimaryAction: string;
  addTestData(dom: JSDOM): void;
  expectPersisted(dom: JSDOM): void;
}

const starterSpec: Spec = {
  name: 'יומן מחמצת חי',
  summary: 'יומן מעקב שמסייע לאופה להבין מתי מחמצת ביתית מוכנה לשימוש.',
  product_type: 'יומן תהליך למחמצת ביתית',
  core_value: 'לזהות מוכנות של מחמצת לפי סימני תהליך שנצפו בפועל.',
  primary_workflow: 'רישום מדידה ותצפית, השוואת נפח וטמפרטורה, והחלטה אם להתחיל אפייה.',
  users: ['אופים ביתיים שמתחזקים מחמצת'],
  navigation: 'מסלול יחיד סביב כלי התצפית והיסטוריית ההאכלות.',
  interaction_model: 'רישום מדידות קצר והשוואתן לסימני התסיסה של היום.',
  visual_direction: 'כלי תצפית חמים עם צנצנת מדידה, סימוני גובה וטיימליין אנכי.',
  avoid_patterns: ['לוח KPI גנרי שאינו מסביר תהליך תסיסה'],
  screens: [{
    name: 'צנצנת', purpose: 'מעקב אחר תהליך התסיסה הנוכחי',
    layout: 'צנצנת מדידה גדולה לצד סרגל גובה וטופס תצפית ממוקד',
    primary_action: 'תיעוד תצפית', unique_elements: ['סרגל גובה המחמצת'],
  }],
  data: [{ entity: 'תצפית תסיסה', fields: ['נפח', 'טמפרטורה', 'ריח'] }],
  flows: ['רישום נפח וריח והצגת מצב התסיסה המעודכן.'],
  design: { primary: '#8b4513', background: '#fff8ed', style: 'כלי תצפית למחמצת' },
  external_requirements: [],
  success_criteria: ['שמירת מדידה חדשה', 'הצגת שינוי מצב לאחר רישום'],
  assumptions: ['המדידות נרשמות מקומית במכשיר'],
};

const cases: FreeformCase[] = [
  {
    request: 'יומן למחמצת ביתית שמראה לפי נפח וריח מתי היא מוכנה',
    spec: starterSpec,
    design: {
      primary: '#854d0e', background: '#fff7ed', text: '#292524', accent: '#16a34a', font: 'Arial', radius: 20,
      style: 'כלי מדידה של מאפייה ביתית, עם סימני גובה חמים וציר תצפיות.',
      visual_direction: 'גווני קמח וענבר; הצנצנת והגבהים הם מוקד חזותי, לא לוח נתונים.',
      layout_principles: ['כלי התצפית בראש המסך', 'מדידות צמודות לסרגל גובה', 'היסטוריה בציר אנכי'],
      signature_elements: ['סרגל גובה המחמצת', 'חיווי בועות תסיסה', 'ציר האכלות'],
      navigation: 'מסך תצפית מרכזי עם מעבר להיסטוריה.',
      interaction_model: 'מדידה נשמרת ומעדכנת את מצב התסיסה באופן מקומי.',
      avoid_patterns: ['גריד KPI גנרי'],
      components: ['צנצנת מדידה', 'סרגל גובה', 'תווית תסיסה', 'טופס האכלה'],
      screens: [{ name: 'צנצנת', layout: 'איור צנצנת גבוה עם סרגל גובה, לצד אזור רישום קומפקטי.' }],
    },
    files: [
      { path: 'index.html', content: `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>יומן מחמצת חי</title><link rel="stylesheet" href="styles.css"></head><body><main data-product-screen="צנצנת" class="ferment"><svg viewBox="0 0 24 24" aria-hidden="true" width="28" height="28"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2"/></svg><header><p>יומן אפייה ביתי</p><h1>המחמצת שלך</h1><p>בדקי את הקצב, לא את השעון.</p></header><section class="jar" aria-label="מד גובה המחמצת"><div data-product-signature="סרגל-גובה-המחמצת" class="rise"><span>פי 2</span><span>שיא</span><span>התחלה</span></div><div data-product-signature="חיווי-בועות-תסיסה" class="bubbles" aria-label="בועות תסיסה">○　●　○</div><p id="readiness" aria-live="polite">עוד אין תצפית היום</p></section><form id="observation"><label for="rise-value">גובה המחמצת בס״מ</label><input id="rise-value" name="rise" type="number" min="0" step="0.5" required><label for="aroma">ריח</label><select id="aroma" name="aroma"><option value="פירותי">פירותי</option><option value="חמצמץ">חמצמץ</option></select><button type="submit">תיעוד תצפית</button></form><section><h2>האכלות אחרונות</h2><ol id="feed-log" data-product-signature="ציר-האכלות"></ol></section><button id="ask-ai" type="button">שאלי על התסיסה</button><p id="ai-answer" aria-live="polite"></p></main><script src="app.js" defer></script></body></html>` },
      { path: 'styles.css', content: ':root{font-family:Arial,sans-serif;background:#fff7ed;color:#292524}body{margin:0;padding:20px}.ferment{max-width:680px;margin:auto}header{padding:20px;border-bottom:1px solid #d6a76c}.jar{margin:22px 0;padding:24px;border-radius:48% 48% 24px 24px;background:#ffedd5;text-align:center}.rise{display:grid;gap:16px;border-inline-start:4px solid #854d0e;padding:12px;text-align:right}.bubbles{font-size:30px;color:#16a34a}form{display:grid;gap:10px;padding:18px;background:white;border-radius:18px}input,select,button{font:inherit;padding:12px;border-radius:10px}button{border:0;background:#854d0e;color:white;cursor:pointer}li{padding:8px;border-bottom:1px solid #e7d4bb}:root{--surface:#ffffff;--muted:#64748b;--border:#e2e8f0;--radius:14px;--space:16px;--shadow:0 8px 24px rgba(15,23,42,.12)}h1{letter-spacing:-.02em}h2{margin-block:18px 8px}p{line-height:1.55}label{font-weight:600}input:hover,select:hover{border-color:var(--muted)}button:hover{filter:brightness(1.08)}button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid var(--border);outline-offset:2px}button:active{transform:translateY(1px)}button:disabled{opacity:.45;cursor:not-allowed}li{line-height:1.5}section{box-shadow:var(--shadow)}@media (min-width:768px){main{padding-inline:32px}form{grid-template-columns:1fr auto;align-items:end}}@media (prefers-reduced-motion:reduce){*{transition:none;animation:none}}' },
      { path: 'app.js', content: `const KEY='starter-observations:v1';function read(){try{return JSON.parse(localStorage.getItem(KEY)||'[]')}catch{return []}}function draw(){const rows=read();const list=document.getElementById('feed-log');list.replaceChildren();rows.forEach((row)=>{const li=document.createElement('li');li.textContent=row.rise+' ס״מ · '+row.aroma;list.appendChild(li)});document.getElementById('readiness').textContent=rows.length?'נרשמה תצפית; בדקי את העלייה והבועות לפני אפייה.':'עוד אין תצפית היום'}document.getElementById('observation').addEventListener('submit',(event)=>{event.preventDefault();const form=event.currentTarget;const rows=read();rows.unshift({rise:form.elements.rise.value,aroma:form.elements.aroma.value});localStorage.setItem(KEY,JSON.stringify(rows));draw()});document.getElementById('ask-ai').addEventListener('click',()=>{const output=document.getElementById('ai-answer');if(!window.SuperAgentAI){output.textContent='תשובת AI זמינה בתצוגה המקדימה בלבד';return}window.SuperAgentAI.ask('האם המחמצת מוכנה?').then((answer)=>output.textContent=answer).catch((error)=>output.textContent=error.message)});draw();` },
    ],
    storageKey: 'starter-observations:v1',
    expectedScreen: 'צנצנת',
    expectedSignatures: ['סרגל-גובה-המחמצת', 'חיווי-בועות-תסיסה', 'ציר-האכלות'],
    expectedFormFields: ['rise', 'aroma'],
    expectedPrimaryAction: 'תיעוד תצפית',
    addTestData(dom) {
      const { document, Event } = dom.window;
      (document.querySelector('#rise-value') as HTMLInputElement).value = '8';
      (document.querySelector('#aroma') as HTMLSelectElement).value = 'פירותי';
      document.querySelector('#observation')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    },
    expectPersisted(dom) {
      const data = JSON.parse(dom.window.localStorage.getItem(this.storageKey) || '[]');
      expect(data[0]).toEqual({ rise: '8', aroma: 'פירותי' });
      expect(dom.window.document.querySelector('#feed-log')?.textContent).toContain('8 ס״מ');
    },
  },
  {
    request: 'לוח שכונתי להשאלת חפצים, עם בקשת השאלה וסימון זמינות',
    spec: {
      name: 'מדף משותף',
      summary: 'לוח שכונתי שמציג ציוד זמין ומאפשר לבקש השאלה ולתאם החזרה.',
      product_type: 'לוח קהילתי להשאלת ציוד',
      core_value: 'למצוא ציוד פנוי קרוב ולנהל בקשת השאלה ברורה.',
      primary_workflow: 'בחירת פריט זמין, שליחת בקשת השאלה, ותיעוד חזרתו למדף.',
      users: ['שכנים שמשאילים ציוד שימושי'],
      navigation: 'מדף פריטים ראשי עם פעולות בקשה והחזרה לכל פריט.',
      interaction_model: 'בחירת פריט משנה את מצב הזמינות ונשמרת ברשומת המדף.',
      visual_direction: 'מדף מצויר עם פריטים בעלי צללית, תווית שכן ומצב זמינות.',
      avoid_patterns: ['טופס CRM או לוח מדדים גנרי'],
      screens: [{ name: 'המדף', purpose: 'גילוי פריטים זמינים בשכונה', layout: 'מדף אופקי מאויר עם פריטים נבחרים ותגי זמינות', primary_action: 'בקשת השאלה', unique_elements: ['תג זמינות על פריט'] }],
      data: [{ entity: 'פריט מושאל', fields: ['שם חפץ', 'מצב זמינות'] }],
      flows: ['בקשת חפץ ושינוי מצב הפריט לזמין או שמור.'],
      design: { primary: '#2563eb', background: '#eff6ff', style: 'מדף חפצים קהילתי' },
      external_requirements: [],
      success_criteria: ['בקשת השאלה נשמרת', 'מצב פריט מתעדכן לאחר פעולה'],
      assumptions: ['הנתונים נשמרים מקומית כהדגמה'],
    },
    design: {
      primary: '#1d4ed8', background: '#eff6ff', text: '#172554', accent: '#f97316', font: 'Arial', radius: 8,
      style: 'מדף שכונתי פתוח, תוויות נייר וצלליות של ציוד שימושי.',
      visual_direction: 'רקע כחול בהיר, מדפים אופקיים, תוויות נייר כתומות ופריטים מופרדים לפי זמינות.',
      layout_principles: ['פריטים יושבים על מדף אופקי', 'זמינות מסומנת על כל פריט', 'פעולת השאלה צמודה לפריט'],
      signature_elements: ['תג זמינות על פריט', 'מסילת מדף שכונתית', 'חותמת שכן משאיל'],
      navigation: 'מדף יחיד עם מסנן זמין ובקשות פתוחות.',
      interaction_model: 'בקשת השאלה משנה את תג הזמינות ושומרת את המצב.',
      avoid_patterns: ['כרטיסי KPI'],
      components: ['מסילת מדף', 'תג זמינות', 'חותמת שכן', 'פעולת השאלה'],
      screens: [{ name: 'המדף', layout: 'מסילת מדף רחבה עם שני פריטים, תגי זמינות ופעולת השאלה.' }],
    },
    files: [
      { path: 'index.html', content: `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>מדף משותף</title><link rel="stylesheet" href="styles.css"></head><body><main data-product-screen="המדף" class="shelf"><svg viewBox="0 0 24 24" aria-hidden="true" width="28" height="28"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2"/></svg><header><p>מחזור חפצים מקומי</p><h1>מדף משותף</h1><p>דברים שימושיים עוברים מיד ליד.</p></header><section class="shelf-rail" data-product-signature="מסילת-מדף-שכונתית"><article class="object"><span class="stamp" data-product-signature="חותמת-שכן-משאיל">מאת: נועה</span><h2>מקדחה</h2><span class="availability" data-product-signature="תג-זמינות-על-פריט">זמין</span><button type="button" data-request="drill">בקשת השאלה</button></article></section><form id="add-item"><label for="item-name">איזה חפץ להוסיף למדף?</label><input id="item-name" name="item" required><button type="submit">הוספה למדף</button></form><p id="status" aria-live="polite">המדף פתוח להשאלות</p><button id="ask-ai" type="button">עזרה בבחירת ציוד</button><p id="ai-answer" aria-live="polite"></p><ul id="items" aria-label="פריטים שהוספת"></ul></main><script src="app.js" defer></script></body></html>` },
      { path: 'styles.css', content: ':root{font-family:Arial,sans-serif;background:#eff6ff;color:#172554}body{margin:0;padding:18px}.shelf{max-width:760px;margin:auto}header{padding:18px 4px}.shelf-rail{display:flex;align-items:end;min-height:245px;padding:18px;border-bottom:16px solid #1d4ed8;background:linear-gradient(#eff6ff,#dbeafe)}.object{width:min(100%,300px);padding:18px;background:#fff;border:2px solid #93c5fd;border-radius:18px 18px 6px 6px;box-shadow:0 12px 0 -6px #60a5fa}.stamp,.availability{display:inline-block;padding:5px 9px;background:#ffedd5;color:#9a3412;border-radius:999px}.availability{background:#dcfce7;color:#166534}button,input{font:inherit;padding:11px;border-radius:8px}button{border:0;background:#1d4ed8;color:#fff;cursor:pointer}form{display:grid;gap:10px;margin-top:22px;padding:18px;background:#fff;border-radius:16px}li{margin:8px 0}:root{--surface:#ffffff;--muted:#64748b;--border:#e2e8f0;--radius:14px;--space:16px;--shadow:0 8px 24px rgba(15,23,42,.12)}h1{letter-spacing:-.02em}h2{margin-block:18px 8px}p{line-height:1.55}label{font-weight:600}input:hover,select:hover{border-color:var(--muted)}button:hover{filter:brightness(1.08)}button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid var(--border);outline-offset:2px}button:active{transform:translateY(1px)}button:disabled{opacity:.45;cursor:not-allowed}li{line-height:1.5}section{box-shadow:var(--shadow)}@media (min-width:768px){main{padding-inline:32px}form{grid-template-columns:1fr auto;align-items:end}}@media (prefers-reduced-motion:reduce){*{transition:none;animation:none}}' },
      { path: 'app.js', content: `const KEY='shared-shelf:v1';
function read(){try{return JSON.parse(localStorage.getItem(KEY)||'{"items":[],"requests":[]}')}catch{return {items:[],requests:[]}}}
function save(value){localStorage.setItem(KEY,JSON.stringify(value))}
function renderRequestState(){const requested=read().requests.some((request)=>request.item==='מקדחה'&&request.status==='pending');const button=document.querySelector('[data-request="drill"]');if(requested){button.textContent='הבקשה נשלחה';button.disabled=true;const badge=document.querySelector('.availability');badge.textContent='בקשה פתוחה';badge.dataset.status='pending';document.getElementById('status').textContent='בקשת ההשאלה נשמרה'}}
document.querySelector('[data-request="drill"]').addEventListener('click',()=>{const state=read();if(!state.requests.some((request)=>request.item==='מקדחה'&&request.status==='pending'))state.requests.push({item:'מקדחה',status:'pending'});save(state);renderRequestState()});
document.getElementById('add-item').addEventListener('submit',(event)=>{event.preventDefault();const form=event.currentTarget;const state=read();state.items.push({name:form.elements.item.value,status:'available'});save(state);const li=document.createElement('li');li.textContent=form.elements.item.value+' · זמין';document.getElementById('items').appendChild(li);document.getElementById('status').textContent='החפץ נוסף למדף'});
document.getElementById('ask-ai').addEventListener('click',()=>{const output=document.getElementById('ai-answer');if(!window.SuperAgentAI){output.textContent='תשובת AI זמינה בתצוגה המקדימה בלבד';return}window.SuperAgentAI.ask('איזה ציוד כדאי להשאיל?').then((answer)=>output.textContent=answer).catch((error)=>output.textContent=error.message)});
renderRequestState();
` },
    ],
    storageKey: 'shared-shelf:v1',
    expectedScreen: 'המדף',
    expectedSignatures: ['מסילת-מדף-שכונתית', 'חותמת-שכן-משאיל', 'תג-זמינות-על-פריט'],
    expectedFormFields: ['item'],
    expectedPrimaryAction: 'בקשת השאלה',
    addTestData(dom) {
      dom.window.document.querySelector<HTMLButtonElement>('[data-request="drill"]')!.click();
    },
    expectPersisted(dom) {
      const data = JSON.parse(dom.window.localStorage.getItem(this.storageKey) || '{}');
      expect(data.requests).toContainEqual({ item: 'מקדחה', status: 'pending' });
      expect(dom.window.document.querySelector('[data-request="drill"]')?.textContent).toContain('הבקשה נשלחה');
      expect(dom.window.document.querySelector('.availability')?.textContent).toBe('בקשה פתוחה');
    },
  },

  {
    request: 'קלפי לימוד למבחן עם שאלות ניקוד וסבב חזרה על טעויות',
    spec: {
      name: 'קלף אחרון', summary: 'כלי תרגול קצר שמציג שאלה, בודק תשובה ומחזיר טעויות לסבב חזרה.',
      product_type: 'מערכת למידה בכרטיסיות', core_value: 'לתרגל שליפה פעילה ולחזור רק על טעויות.',
      primary_workflow: 'קריאת שאלה, כתיבת תשובה, בדיקת תוצאה והעברת טעויות לסבב נוסף.',
      users: ['לומדים שמתכוננים למבחן'], navigation: 'מסך תרגול יחיד עם מצב שאלה וסבב טעויות.',
      interaction_model: 'שליחת תשובה מעדכנת ניקוד, התקדמות ותור חזרה.',
      visual_direction: 'כרטיס לימוד גדול עם סימון התקדמות וערימת טעויות.',
      avoid_patterns: ['לוח KPI עסקי גנרי'],
      screens: [{ name: 'תרגול', purpose: 'מענה על שאלות וחזרה על טעויות', layout: 'כרטיס שאלה מרכזי עם פס התקדמות', primary_action: 'בדיקת תשובה', unique_elements: ['כרטיס שאלה', 'מד התקדמות', 'ערימת טעויות'] }],
      data: [{ entity: 'תשובת תרגול', fields: ['שאלה', 'תשובה', 'נכונות'] }],
      flows: ['בדיקת תשובה ושמירת טעות לסבב חזרה.'],
      design: { primary: '#6d28d9', background: '#f5f3ff', style: 'כרטיסיות לימוד' },
      external_requirements: [], success_criteria: ['ניקוד מתעדכן', 'טעות נשמרת לסבב חזרה'], assumptions: ['התרגול נשמר מקומית'],
    },
    design: {
      primary: '#6d28d9', background: '#f5f3ff', text: '#2e1065', accent: '#f59e0b', font: 'Arial', radius: 22,
      style: 'כרטיסיית לימוד סגולה עם סימון התקדמות וערימת טעויות.',
      visual_direction: 'כרטיס גדול במרכז, פס התקדמות דק ואזור חזרה נפרד.',
      layout_principles: ['השאלה במרכז', 'התשובה צמודה לכרטיס', 'טעויות נשארות בתור חזרה'],
      signature_elements: ['כרטיס שאלה', 'מד התקדמות', 'ערימת טעויות', 'כפתור רמז'],
      navigation: 'מסך תרגול יחיד עם סבב טעויות.',
      interaction_model: 'תשובה נבדקת ומעדכנת ניקוד ותור חזרה.',
      avoid_patterns: ['גריד KPI עסקי'], components: ['כרטיס שאלה', 'פס התקדמות', 'תור טעויות', 'כפתור רמז'],
      screens: [{ name: 'תרגול', layout: 'כרטיס שאלה מרכזי עם שדה תשובה ופס התקדמות.' }],
    },
    files: [
      { path: 'index.html', content: `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>קלף אחרון</title><link rel="stylesheet" href="styles.css"></head><body><main data-product-screen="תרגול"><svg viewBox="0 0 24 24" aria-hidden="true" width="28" height="28"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2"/></svg><header><p>תרגול ממוקד</p><h1>קלף אחרון</h1><p id="progress" data-product-signature="מד-התקדמות">שאלה 1 מתוך 1 · ניקוד 0</p></header><section class="flashcard" data-product-signature="כרטיס-שאלה"><h2>מהי בירת צרפת?</h2><form id="answer-form"><label for="answer">התשובה שלך</label><input id="answer" name="answer" required><button type="submit">בדיקת תשובה</button></form><p id="feedback" aria-live="polite"></p></section><section><h2>סבב חזרה</h2><ol id="mistakes" data-product-signature="ערימת-טעויות"></ol></section><button id="ask-ai" type="button" data-product-signature="כפתור-רמז">רמז מהסוכן</button><p id="ai-answer" aria-live="polite"></p></main><script src="app.js" defer></script></body></html>` },
      { path: 'styles.css', content: ':root{font-family:Arial,sans-serif;background:#f5f3ff;color:#2e1065}body{margin:0;padding:20px}.flashcard{max-width:620px;margin:24px auto;padding:24px;background:white;border-radius:22px;box-shadow:0 12px 35px #2e106522}header{max-width:620px;margin:auto}form{display:grid;gap:12px}input,button{font:inherit;padding:13px;border-radius:12px}button{border:0;background:#6d28d9;color:white}li{padding:8px;border-bottom:1px solid #ddd6fe}:root{--surface:#ffffff;--muted:#64748b;--border:#e2e8f0;--radius:14px;--space:16px;--shadow:0 8px 24px rgba(15,23,42,.12)}h1{letter-spacing:-.02em}h2{margin-block:18px 8px}p{line-height:1.55}label{font-weight:600}input:hover,select:hover{border-color:var(--muted)}button:hover{filter:brightness(1.08)}button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid var(--border);outline-offset:2px}button:active{transform:translateY(1px)}button:disabled{opacity:.45;cursor:not-allowed}li{line-height:1.5}section{box-shadow:var(--shadow)}@media (min-width:768px){main{padding-inline:32px}form{grid-template-columns:1fr auto;align-items:end}}@media (prefers-reduced-motion:reduce){*{transition:none;animation:none}}' },
      { path: 'app.js', content: `const KEY='flashcard-study:v1';function read(){try{return JSON.parse(localStorage.getItem(KEY)||'{"score":0,"mistakes":[]}')}catch{return {score:0,mistakes:[]}}}function draw(){const s=read();document.getElementById('progress').textContent='שאלה 1 מתוך 1 · ניקוד '+s.score;const list=document.getElementById('mistakes');list.replaceChildren();s.mistakes.forEach((m)=>{const li=document.createElement('li');li.textContent=m;list.appendChild(li)})}document.getElementById('answer-form').addEventListener('submit',(event)=>{event.preventDefault();const state=read();const answer=document.getElementById('answer').value.trim();if(answer==='פריז'){state.score+=1;document.getElementById('feedback').textContent='נכון! נקודה נוספה.'}else{if(!state.mistakes.includes('מהי בירת צרפת?'))state.mistakes.push('מהי בירת צרפת?');document.getElementById('feedback').textContent='ננסה שוב בסבב הטעויות.'}localStorage.setItem(KEY,JSON.stringify(state));draw()});document.getElementById('ask-ai').addEventListener('click',()=>{const out=document.getElementById('ai-answer');if(!window.SuperAgentAI){out.textContent='רמז AI זמין בתצוגה המקדימה בלבד';return}window.SuperAgentAI.ask('תן רמז לשאלה: מהי בירת צרפת?').then((a)=>out.textContent=a).catch((e)=>out.textContent=e.message)});draw();` },
    ],
    storageKey: 'flashcard-study:v1',
    expectedScreen: 'תרגול',
    expectedSignatures: ['כרטיס-שאלה', 'מד-התקדמות', 'ערימת-טעויות', 'כפתור-רמז'],
    expectedFormFields: ['answer'],
    expectedPrimaryAction: 'בדיקת תשובה',
    addTestData(dom) {
      const { document, Event } = dom.window;
      (document.querySelector('#answer') as HTMLInputElement).value = 'ליון';
      document.querySelector('#answer-form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    },
    expectPersisted(dom) {
      const state = JSON.parse(dom.window.localStorage.getItem(this.storageKey) || '{}');
      expect(state.mistakes).toContain('מהי בירת צרפת?');
      expect(dom.window.document.querySelector('#mistakes')?.textContent).toContain('מהי בירת צרפת?');
    },
  },
];

function modelReplies(testCase: FreeformCase) {
  const files = testCase.files.map((file) => `=== FILE: ${file.path} ===\n${file.content}\n=== END FILE ===`).join('\n');
  return [
    textReply(JSON.stringify(testCase.spec)),
    ...(testCase.request.includes('קלפי') ? [textReply(JSON.stringify(testCase.spec))] : []),
    textReply(JSON.stringify(testCase.design)),
    textReply(files),
    textReply(JSON.stringify({ summary: 'בדיקת מוצר מקומית עברה', scores: { originality: 8, design: 8, completeness: 8, interaction: 8, mobile: 8 }, issues: [] })),
    ...(testCase.request.includes('קלפי') ? [textReply(files), textReply(JSON.stringify({ summary: 'בדיקת מוצר מקומית עברה', scores: { originality: 8, design: 8, completeness: 8, interaction: 8, mobile: 8 }, issues: [] })), textReply(files), textReply(JSON.stringify({ summary: 'בדיקת מוצר מקומית עברה', scores: { originality: 8, design: 8, completeness: 8, interaction: 8, mobile: 8 }, issues: [] })), textReply(files), textReply(JSON.stringify({ summary: 'בדיקת מוצר מקומית עברה', scores: { originality: 8, design: 8, completeness: 8, interaction: 8, mobile: 8 }, issues: [] })), textReply(files), textReply(JSON.stringify({ summary: 'בדיקת מוצר מקומית עברה', scores: { originality: 8, design: 8, completeness: 8, interaction: 8, mobile: 8 }, issues: [] }))] : []),
  ];
}

function launchPreview(files: GenFile[], seed: Record<string, string> = {}) {
  const sent: any[] = [];
  const dom = new JSDOM(bundle(files, PREVIEW_AI_BRIDGE_TAG), {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://p1.superagent.invalid/',
    beforeParse(window: any) {
      window.ReactNativeWebView = { postMessage: (message: string) => sent.push(JSON.parse(message)) };
      for (const [key, value] of Object.entries(seed)) window.localStorage.setItem(key, value);
      Object.defineProperty(window.HTMLElement.prototype, 'innerText', { get() { return this.textContent; } });
    },
  });
  return { dom, sent };
}

function snapshot(dom: JSDOM): Record<string, string> {
  const storage: Record<string, string> = {};
  for (let i = 0; i < dom.window.localStorage.length; i++) {
    const key = dom.window.localStorage.key(i)!;
    storage[key] = dom.window.localStorage.getItem(key)!;
  }
  return storage;
}

describe('free-form builder acceptance (mocked model; not live inference)', () => {
  test.each(cases)('builds, QA-tests, previews, and reloads a distinct request: $request', async (testCase) => {
    const db = await testDb();
    const fake = fakeGemini(modelReplies(testCase));
    const deps = {
      db,
      engine: () => new GeminiEngine({ apiKey: 'TEST_ONLY', fetchImpl: fake.impl, sleep: async () => {} }),
      runtimeTest: (html: string) => jsdomRuntimeTest(html),
      log: async (_line: string) => {},
      isCancelled: async () => false,
      saveCheckpoint: async (_checkpoint: unknown) => {},
    };
    const project = await repo.createBuilderProject(db, 'אפליקציה חדשה', testCase.request);
    const report = await buildApp(deps as any, project.id, {});

    expect(report.passed).toBe(true);
    expect(report.productionReady).toBe(true);
    expect(report.runtime?.done).toBe(true);
    expect(report.runtime?.errors).toEqual([]);
    expect(report.runtime?.formStorageWrites).toBeGreaterThan(0);
    expect(report.runtime?.storageReadBackFailures).toBe(0);
    expect(report.issues.filter((issue) => issue.severity !== 'minor')).toEqual([]);
    expect(fake.calls.length).toBeGreaterThanOrEqual(4);

    const savedProject = await repo.getBuilderProject(db, project.id);
    expect(savedProject).toMatchObject({ status: 'ready', current_version: 1 });
    expect(savedProject?.description).toBe(testCase.request);
    expect(JSON.parse(savedProject!.spec).primary_workflow).toBe(testCase.spec.primary_workflow);
    const savedFiles = (await repo.listBuilderFiles(db, project.id, 1)).map(({ path, content }) => ({ path, content }));
    expect(savedFiles).toHaveLength(3);
    const renderedMarkup = new JSDOM(savedFiles.find((file) => file.path === 'index.html')!.content).window.document;
    expect(Array.from(renderedMarkup.querySelectorAll('[data-product-screen]')).map((node) => node.getAttribute('data-product-screen'))).toEqual([testCase.expectedScreen]);
    expect(Array.from(renderedMarkup.querySelectorAll('[data-product-signature]')).map((node) => node.getAttribute('data-product-signature')).sort()).toEqual([...testCase.expectedSignatures].sort());
    expect(Array.from(renderedMarkup.querySelectorAll('form input, form select')).map((node) => node.getAttribute('name'))).toEqual(testCase.expectedFormFields);
    expect(Array.from(renderedMarkup.querySelectorAll('button')).map((node) => node.textContent?.trim())).toContain(testCase.expectedPrimaryAction);

    // Exercise the saved app in the same isolated preview bundle and verify the host bridge boundary.
    const first = launchPreview(savedFiles);
    testCase.addTestData(first.dom);
    testCase.expectPersisted(first.dom);
    first.dom.window.document.querySelector<HTMLButtonElement>('#ask-ai')!.click();
    expect(first.sent).toHaveLength(1);
    expect(first.sent[0]).toMatchObject({ channel: PREVIEW_AI_CHANNEL, type: 'request' });
    first.dom.window.__saPreviewAiReply({
      channel: PREVIEW_AI_CHANNEL,
      type: 'reply',
      requestId: first.sent[0].requestId,
      text: `תשובת AI מדומה למוצר: ${testCase.spec.name}`,
    });
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(first.dom.window.document.querySelector('#ai-answer')?.textContent).toContain(`תשובת AI מדומה למוצר: ${testCase.spec.name}`);

    const persisted = snapshot(first.dom);
    first.dom.window.close();
    const reopened = launchPreview(savedFiles, persisted);
    testCase.expectPersisted(reopened.dom);
    reopened.dom.window.close();

    expect(savedFiles.find((file) => file.path === 'index.html')?.content).not.toBe(
      cases.find((candidate) => candidate !== testCase)?.files.find((file) => file.path === 'index.html')?.content,
    );
  });
});
