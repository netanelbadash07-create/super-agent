import { buildApp } from '../src/builder/pipeline';
import { testDb, fakeGemini, textReply } from './helpers';
import { GeminiEngine } from '../src/ai/gemini';
import { jsdomRuntimeTest } from './jsdomRunner';
import * as repo from '../src/db/repo';

const scenarios = [
  {
    category: 'מסחר', description: 'חנות אונליין למוצרי ספורט', productType: 'חנות מסחר מקוונת',
    workflow: 'גילוי מוצר, בחירת מידה, הוספה לסל ואישור סיכום הזמנה',
    entity: 'פריט בסל', field: 'שם מוצר', signature: 'מסלול בחירת מוצר ומידה',
    signatures: ['מדף מוצרים חזותי', 'בורר מידות אינטראקטיבי', 'סיכום סל צדדי'],
    title: 'חנות ציוד ספורט', action: 'הוספה לסל', storage: 'sports-cart',
  },
  {
    category: 'רשת חברתית', description: 'רשת חברתית לשיתוף תמונות', productType: 'קהילת שיתוף תמונות',
    workflow: 'יצירת פוסט, פרסום בפיד, תגובה ושמירת פריטים אהובים',
    entity: 'פרסום', field: 'תיאור הפרסום', signature: 'זרם פרסומים קהילתי',
    signatures: ['פיד תמונות רציף', 'מחבר פרסום מהיר', 'פעולות תגובה ואהבה'],
    title: 'קהילת תמונות', action: 'פרסום בפיד', storage: 'photo-feed',
  },
  {
    category: 'CRM', description: 'מערכת CRM לניהול לקוחות', productType: 'מערכת ניהול קשרי לקוחות',
    workflow: 'פתיחת כרטיס לקוח, עדכון סטטוס ותיעוד המעקב הבא',
    entity: 'לקוח', field: 'שם לקוח', signature: 'תור מעקבים לפי דחיפות',
    signatures: ['תור מעקבים לפי דחיפות', 'כרטיס לקוח מפורט', 'ציר זמן קשר'],
    title: 'מרכז קשרי לקוחות', action: 'שמירת לקוח', storage: 'crm-clients',
  },
  {
    category: 'בריאות וכושר', description: 'אפליקציית בריאות וכושר', productType: 'מעקב אימונים ורווחה',
    workflow: 'בחירת יעד, רישום אימון ומעקב אחר התקדמות אישית',
    entity: 'אימון', field: 'סוג אימון', signature: 'יומן אימונים שבועי',
    signatures: ['יומן אימונים שבועי', 'מד התקדמות ליעד', 'רישום פעילות מהיר'],
    title: 'מסלול הכושר שלי', action: 'שמירת אימון', storage: 'fitness-workouts',
  },
  {
    category: 'כלי AI', description: 'כלי AI לכתיבת תוכן', productType: 'סביבת עבודה ליצירת תוכן בעזרת AI',
    workflow: 'כתיבת הנחיה, הצגת טיוטה מקומית, עריכה ושמירת תוצאה',
    entity: 'טיוטה', field: 'הנחיית כתיבה', signature: 'סביבת ניסוח והנחיה',
    signatures: ['עורך הנחיות ממוקד', 'אזור טיוטה ותוצאה', 'היסטוריית יצירות'],
    title: 'סטודיו כתיבה', action: 'שמירת טיוטה', storage: 'ai-writing-drafts',
  },
] as const;

function token(value: string): string {
  return value.toLowerCase().replace(/[^א-תךםןףץa-z0-9]+/gi, '-').replace(/^-|-$/g, '');
}

describe('five-category app builder runtime regression', () => {
  test.each(scenarios)('$category completes a distinct build and passes runtime QA', async (scenario) => {
    const spec = {
      name: scenario.title,
      summary: `מוצר ייעודי עבור ${scenario.category} עם זרימת עבודה ממוקדת למשתמש.`,
      product_type: scenario.productType,
      core_value: `לאפשר למשתמש להשלים את תהליך ${scenario.category} בצורה ברורה.`,
      primary_workflow: scenario.workflow,
      users: ['משתמשי המוצר'],
      navigation: `ניווט ייעודי לזרימת ${scenario.category} ולאזורי העבודה שלה`,
      interaction_model: `המשתמש מבצע את הפעולה המרכזית ומקבל משוב מיידי בזרימת ${scenario.category}`,
      visual_direction: `שפה חזותית ייחודית ל${scenario.category}, עם קומפוזיציה ממוקדת ותוכן תחומי ברור`,
      avoid_patterns: ['Dashboard גנרי שאינו קשור לזרימת המוצר'],
      screens: [{
        name: 'ראשי',
        purpose: `השלמת הפעולה המרכזית של ${scenario.category}`,
        elements: [...scenario.signatures],
        layout: `סביבת עבודה ייעודית ל${scenario.category} עם אזור פעולה מרכזי ותוכן תחומי`,
        primary_action: scenario.action,
        unique_elements: [scenario.signature],
      }],
      data: [{ entity: scenario.entity, fields: [scenario.field, 'תאריך יצירה'] }],
      flows: [scenario.workflow],
      design: { primary: '#155e75', background: '#ffffff', style: `עיצוב ייעודי ל${scenario.category}` },
      external_requirements: [],
      success_criteria: ['הפעולה המרכזית עובדת', 'הנתונים נשמרים ונקראים בחזרה'],
      assumptions: ['הבדיקה משתמשת בנתונים מקומיים לדוגמה'],
    };
    const design = {
      primary: '#155e75', background: '#ffffff', text: '#111827', accent: '#ea580c',
      font: 'Arial', radius: 14, style: `שפה חזותית ל${scenario.category}`,
      visual_direction: `קומפוזיציה מקצועית המותאמת ל${scenario.category} ולפעולה המרכזית`,
      layout_principles: ['פעולה מרכזית ברורה', 'היררכיית מידע תחומית', 'התאמה למובייל'],
      signature_elements: [...scenario.signatures],
      navigation: `ניווט ממוקד ל${scenario.category}`,
      interaction_model: `פעולות ישירות עם משוב ברור ב${scenario.category}`,
      avoid_patterns: ['כרטיסי KPI גנריים'],
      components: ['אזור עבודה ייעודי', 'בקר פעולה', 'תצוגת נתונים', 'משוב מצב'],
      screens: [{ name: 'ראשי', layout: `קומפוזיציה ייעודית ל${scenario.category} עם ${scenario.signature}` }],
    };
    const signatureMarkup = [...scenario.signatures, scenario.signature]
      .map((value) => `<span data-product-signature="${token(value)}">${value}</span>`).join('');
    const html = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${scenario.title}</title><link rel="stylesheet" href="styles.css"></head><body><main data-product-screen="ראשי"><svg viewBox="0 0 24 24" aria-hidden="true" width="28" height="28"><circle cx="12" cy="12" r="10" fill="none" stroke="#155e75" stroke-width="2"/></svg><header><h1>${scenario.title}</h1><p>סביבת עבודה ייעודית: ${scenario.category}</p></header><section aria-label="רכיבי מוצר">${signatureMarkup}</section><form id="work"><label for="entry">${scenario.field}</label><input id="entry" name="entry" required><button type="submit">${scenario.action}</button></form><p id="status" aria-live="polite">מוכן לעבודה</p></main><script src="app.js"></script></body></html>`;
    const css = `:root{font-family:Arial,sans-serif;color:#111827;background:#f8fafc}body{margin:0;padding:24px}main{max-width:720px;margin:auto;background:white;padding:24px;border-radius:14px}header{border-bottom:3px solid #155e75;padding-bottom:16px}section{display:grid;gap:12px;margin:24px 0}section span{padding:12px;border-inline-start:4px solid #ea580c;background:#f1f5f9}form{display:grid;gap:12px}input,button{font:inherit;padding:12px;border-radius:8px}button{background:#155e75;color:white;border:0;cursor:pointer}button:focus-visible,input:focus-visible{outline:3px solid #ea580c;outline-offset:2px}@media(min-width:700px){section{grid-template-columns:repeat(2,minmax(0,1fr))}}:root{--surface:#ffffff;--bg:#ffffff;--primary:#155e75;--muted:#64748b;--border:#e2e8f0;--radius:14px;--space:16px;--shadow:0 8px 24px rgba(15,23,42,.12)}h1{letter-spacing:-.02em}h2{margin-block:18px 8px}p{line-height:1.55}label{font-weight:600}input:hover,select:hover{border-color:var(--muted)}button:hover{filter:brightness(1.08)}button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid var(--border);outline-offset:2px}button:active{transform:translateY(1px)}button:disabled{opacity:.45;cursor:not-allowed}li{line-height:1.5}section{box-shadow:var(--shadow)}@media (min-width:768px){main{padding-inline:32px}form{grid-template-columns:1fr auto;align-items:end}}@media (prefers-reduced-motion:reduce){*{transition:none;animation:none}}`;
    const js = `const form=document.getElementById('work');const input=document.getElementById('entry');const status=document.getElementById('status');const key=${JSON.stringify(scenario.storage)};form.addEventListener('submit',event=>{event.preventDefault();const value=input.value.trim();if(!value){status.textContent='יש למלא ערך';return;}let values=[];try{values=JSON.parse(localStorage.getItem(key)||'[]');}catch{}values.push(value);localStorage.setItem(key,JSON.stringify(values));status.textContent='נשמר בהצלחה';});`;
    const generated = `=== FILE: index.html ===\n${html}\n=== END FILE ===\n=== FILE: styles.css ===\n${css}\n=== END FILE ===\n=== FILE: app.js ===\n${js}\n=== END FILE ===`;
    const fake = fakeGemini([
      textReply(JSON.stringify(spec)),
      textReply(JSON.stringify(design)),
      textReply(generated),
      textReply(JSON.stringify({ summary: `בדיקת מוצר ${scenario.category} עברה`, scores: { originality: 8, design: 8, completeness: 8, interaction: 8, mobile: 8 }, issues: [] })),
    ]);
    const db = await testDb();
    const engine = () => new GeminiEngine({ apiKey: 'TEST_ONLY', fetchImpl: fake.impl, sleep: async () => {} });
    const deps = {
      db, engine,
      runtimeTest: (bundled: string) => jsdomRuntimeTest(bundled),
      log: async (_line: string) => {},
      isCancelled: async () => false,
      saveCheckpoint: async () => {},
    };
    const project = await repo.createBuilderProject(db, 'אפליקציה חדשה', scenario.description);
    const report = await buildApp(deps as any, project.id, {});
    expect(report.passed).toBe(true);
    expect(report.productionReady).toBe(true);
    expect(report.runtime?.done).toBe(true);
    expect(report.runtime?.formStorageWrites).toBeGreaterThan(0);
    expect(report.runtime?.storageReadBackFailures).toBe(0);
    expect(report.issues.filter((issue) => issue.severity !== 'minor')).toEqual([]);
    const saved = await repo.getBuilderProject(db, project.id);
    expect(saved?.status).toBe('ready');
    expect(saved?.spec).toContain(scenario.productType);
    const output = await repo.listBuilderFiles(db, project.id, 1);
    expect(output.find((file) => file.path === 'index.html')?.content).toContain(`data-product-signature="${token(scenario.signature)}"`);
    expect(output.find((file) => file.path === 'app.js')?.content).toContain(scenario.storage);
  });
});
