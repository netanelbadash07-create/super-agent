import type { Db } from '../db/types';
import * as repo from '../db/repo';
import type { AiEngine } from '../ai/gemini';
import { roleById } from '../agent/roles';
import { parseFileBlocks, staticCheck, securityCheck, runtimeIssues, bundle, TEST_HARNESS, LIMITS, type GenFile, type RuntimeReport, type StaticIssue } from './files';

export interface BuilderDeps {
  db: Db;
  engine: () => AiEngine;
  /** The engine for one role (planner, designer, developer, qa), when she gave that role its own model. */
  engineFor?: (role: string) => AiEngine;
  /** Runs the bundled HTML in an isolated browser and returns the harness report (null on timeout). */
  runtimeTest: (html: string, projectId: number) => Promise<RuntimeReport | null>;
  log: (line: string) => Promise<void>;
  isCancelled: () => Promise<boolean>;
  saveCheckpoint: (cp: Checkpoint) => Promise<void>;
}

export interface Spec {
  name: string; summary: string; users: string[];
  screens: { name: string; purpose: string; elements?: string[]; layout?: string; primary_action?: string; unique_elements?: string[] }[];
  data: { entity: string; fields: string[] }[];
  flows: string[];
  product_type?: string; product_playbook?: string; core_value?: string; primary_workflow?: string; navigation?: string; interaction_model?: string; visual_direction?: string; avoid_patterns?: string[];
  design: { primary: string; background: string; style: string; text?: string; accent?: string; surface?: string; muted_text?: string; border?: string; font?: string; radius?: number; typography?: string; spacing?: string; elevation?: string; components?: string[]; screens?: { name: string; layout: string }[]; visual_direction?: string; layout_principles?: string[]; signature_elements?: string[]; navigation?: string; interaction_model?: string; avoid_patterns?: string[] };
  external_requirements?: string[];
  success_criteria: string[]; assumptions: string[];
}

export interface Checkpoint {
  stage?: 'spec' | 'code' | 'qa' | 'modify_code' | 'done';
  operation?: 'build' | 'modify';
  version?: number;
  baseVersion?: number;
  request?: string;
  fixRounds?: number;
  report?: QaReport;
}
export const QUALITY_SCORE_BAR = 8;

export interface QualityScores {
  originality: number;
  design: number;
  completeness: number;
  interaction: number;
  mobile: number;
}

export interface DesignCraftAudit {
  cssBytes: number;
  rulesetCount: number;
  cssVarCount: number;
  mediaQueryCount: number;
  interactiveStateCount: number;
  hasReducedMotion: boolean;
  svgCount: number;
  usesPlannedPrimary: boolean;
  usesPlannedBackground: boolean;
  findings: string[];
}

export interface FixRoundSummary {
  round: number;
  scores?: QualityScores;
  summary: string;
  issueCount: number;
}

export interface FixContext {
  round?: number;
  maxRounds?: number;
  review?: string;
  scores?: QualityScores;
  designFixes?: string[];
  designAudit?: DesignCraftAudit;
  previousRounds?: FixRoundSummary[];
}

export interface QaReport {
  passed: boolean;
  productionReady: boolean;
  integrationGaps: string[];
  issues: StaticIssue[];
  runtime: RuntimeReport | null;
  review: string;
  scores?: QualityScores;
  designFixes?: string[];
  designAudit?: DesignCraftAudit;
}

const FILE_FORMAT = `החזר את כל הקבצים בפורמט הזה בדיוק, בלי שום טקסט אחר:
=== FILE: index.html ===
(התוכן המלא)
=== END FILE ===
=== FILE: styles.css ===
...
=== END FILE ===
=== FILE: app.js ===
...
=== END FILE ===`;

const TECH_RULES = `כללים טכניים מחייבים:
- אפליקציית ווב בקבצים index.html, styles.css, app.js (מותר עוד קבצי js/css אם צריך). JavaScript רגיל בלבד, בלי ספריות ובלי קישורים לאינטרנט, כדי שתעבוד גם בלי רשת.
- עברית מלאה, <html lang="he" dir="rtl">, viewport לטלפון ונגישות מלאה (label לשדות, ניגודיות טובה, אזורי לחיצה נוחים).
- כל הנתונים נשמרים ב־localStorage תחת מפתח אחד עם שם האפליקציה, עם טיפול בשגיאות JSON.
- בחר ניווט שמתאים למוצר ולא תבנית קבועה: טאבים תחתונים, סרגל צד, שלבים, סביבת עבודה, ניווט היררכי או ניווט אחר לפי הצורך. אין חובה להשתמש בטאבים.
- עיצוב חייב להיות ייחודי לסוג המוצר ולמשתמשים שלו. אל תשתמש בפריסת Dashboard/כרטיסים/רשימות גנרית אלא אם זה באמת מתאים למוצר.
- כל כפתור עובד. כל טופס בודק קלט ומציג הודעת שגיאה ברורה. אין alert למשוב רגיל; השתמש בהודעות בתוך העמוד.
- אם האפיון דורש AI בתוך המוצר, הפעולה תופעל רק בלחיצת משתמש דרך window.SuperAgentAI.ask(text) בתצוגה המקדימה של SUPER AGENT; לעולם אין להשתמש ב-fetch, להטמיע מפתח או לשלוח בקשה אוטומטית בטעינת המסך. אם ה-bridge אינו זמין (למשל בקובץ ZIP), הצג מצב ברור שה-AI זמין רק ב-Preview. שמור שיחה רק ב-localStorage אם היא חלק מהותי מהמוצר.
- בלי eval, בלי new Function, ואסור להשתמש ב־innerHTML, outerHTML או insertAdjacentHTML כלל — בנה DOM אך ורק עם document.createElement, textContent, replaceChildren ו־document.createElementNS (בדיקת האבטחה פוסלת כל innerHTML).
- רף ממשק מקצועי: הגדר design tokens כ־CSS variables לצבעים, ריווח, טיפוגרפיה, צללים ורדיוסים; בנה היררכיית כותרות וטקסט עקבית, קומפוזיציה מדויקת, מצבי hover/focus-visible/disabled/loading/empty/error/success לפי הצורך. אין להשאיר מראה ברירת מחדל של דפדפן.
- מובייל קודם: בדוק רוחב 360px ללא גלילה אופקית, התאם גם לטאבלט/דסקטופ עם breakpoints, שמור על אזורי לחיצה נוחים, ואל תכווץ מסך דסקטופ לטלפון.
- גרפים ומדדים חייבים להציג נתונים עקביים עם הרשומות במוצר; השתמש ב־SVG או CSS כשצריך המחשה, עם תוויות וערכים קריאים. אין גרפים דקורטיביים חסרי משמעות או נתונים שמוצגים כנתוני אמת כשאלה נתוני דוגמה.
- השתמש בפרטי UI איכותיים ומדויקים: אייקונים עקביים (SVG), ריווח מאוזן, קווי הפרדה, משטחים, מצבי אינטראקציה ומשוב ברור. שמור על נגישות, ניגודיות ותמיכה ב־prefers-reduced-motion.
- כל מסך ורכיב חתימה מסומנים ב־index.html עצמו (data-product-screen / data-product-signature), לא רק ב־JavaScript. מעבר בין מסכים נעשה בהחלפת class (למשל .screen:not(.is-active){display:none}); על אלמנט מסומן אסור לשים את המאפיין hidden, aria-hidden="true" או style="display:none", כי הבדיקה תחשיב אותו כחסר.
- קוד מלא ושלם בכל קובץ. אסור לכתוב TODO או "שאר הקוד".`;


/** A reusable finish-quality contract: reference images set craft quality, never product structure. */
export const VISUAL_FINISH_CONTRACT = `רף גימור חזותי מחייב — איכות של מוצר מסחרי, לא של אבטיפוס:
- זהות מוצרית: צור שפה שנובעת מהבעיה, מהקהל ומהפעולה המרכזית. אסור להעתיק את מבנה מסכי ההשראה או למחזר אותה תבנית בין קטגוריות.
- קומפוזיציה: בנה היררכיה ברורה עם אזור מוביל, תוכן ראשי, אזורים משניים ופעולה ראשית בולטת. השתמש בגריד/חלוקה/חלל לבן במכוון; אל תערום כרטיסים ללא סיבה.
- טיפוגרפיה: קבע סולם עקבי לכותרת, כותרות משנה, גוף, תוויות ונתונים. מספרים חשובים מקבלים היררכיה, טקסט משני נשאר קריא, ושורות אינן ארוכות מדי.
- צבע ומשטחים: השתמש בצבעים בעלי תפקיד מוגדר (רקע, משטח, טקסט, פעולה, הצלחה/אזהרה/שגיאה), עומק עדין, גבולות וצללים עקביים. אל תשתמש בגרדיאנט או בזוהר כתחליף להיררכיה.
- רכיבים: אייקונים באותה שפה חזותית, כפתורים עם מצבי hover/focus/pressed/disabled/loading, שדות עם label ושגיאה, וטבלאות/גרפים רק כשהם משרתים משימה אמיתית. אל תשתמש באימוג׳י כאייקון מוצר מרכזי.
- עומק מוצרי: מלא את המסכים בתוכן אמין ורלוונטי לתחום, דוגמאות שמסומנות כדוגמאות, מצבי empty/loading/error/success, פעולות משניות, חיפוש/סינון/מיון כשנדרשים, ומשוב מיידי לפעולות.
- רספונסיביות: תכנן בנפרד מובייל 360px ודסקטופ. במובייל שמור על היררכיה, אזורי לחיצה נוחים וניווט מתאים; בדסקטופ נצל רוחב עם סרגל צד/עמודות/טבלאות רק אם הם טבעיים למוצר. אין גלילה אופקית.
- גימור: יישור מדויק, ריווח עקבי, קצוות ורדיוסים מכוונים, מעברי מצב עדינים, תמיכה ב-prefers-reduced-motion וניגודיות נגישה. כל פרט חזותי צריך לתמוך בהבנה או בפעולה.
- מבחן הסיום: אם מחליפים את שם המוצר והצבעים ועדיין אפשר להשתמש באותו ממשק עבור מוצר מסוג אחר — העיצוב גנרי ויש לתכנן אותו מחדש. אם המסך נראה כמו wireframe, CRUD בסיסי או גריד כרטיסים אקראי — הוא לא מוכן.`;

function repairHebrewJson(s: string): string {
  return s.replace(/([א-ת])"([א-ת])/g, '$1״$2').replace(/,(\s*[}\]])/g, '$1');
}

function extractJson(text: string): any {
  const t = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try { return JSON.parse(t); } catch {
    const m = t.match(/\{[\s\S]*\}/);
    if (m) {
      try { return JSON.parse(m[0]); } catch {
        return JSON.parse(repairHebrewJson(m[0]));
      }
    }
    throw new Error('תשובת המודל לא הייתה JSON תקין');
  }
}

/** Validates the short free-form brief accepted by the app studio. */
export function freeformDescriptionIssue(description: string): string | null {
  const words = description.trim().split(/\s+/u).filter(Boolean);
  if (words.length < 5) return 'צריך לתאר את הרעיון ב־5 מילים לפחות.';
  if (words.length > 10) return 'כדי להתחיל, קצר את התיאור ל־10 מילים לכל היותר.';
  return null;
}

/** Section 21, step 1: up to 4 short questions whose answers would change what gets built. Empty when the request is clear. */
export async function clarifyingQuestions(engine: AiEngine, description: string): Promise<string[]> {
  const res = await engine.generate({
    system: roleById('planner')!.system,
    json: true, temperature: 0.3, maxOutputTokens: 1500,
    contents: [{ role: 'user', parts: [{ text: `בקשת הבנייה של המשתמש היא: "${description}"
אילו שאלות קצרות (עד 4) הכי ישנו את מה שנבנה? שאל רק מה שבאמת חסר ואי אפשר להניח בסבירות. אם הבקשה ברורה, החזר רשימה ריקה.
החזר JSON בלבד: {"questions": ["..."]}` }] }],
  });
  const j = extractJson(res.text);
  return (Array.isArray(j?.questions) ? j.questions : []).map(String).map((q: string) => q.trim()).filter(Boolean).slice(0, 4);
}

/** Folds the answers into the request so the plan uses them. */
export function withAnswers(description: string, qa: { q: string; a: string }[]): string {
  const answered = qa.filter((x) => x.a.trim());
  return answered.length ? `${description}\n\nתשובות לשאלות הבהרה:\n${answered.map((x) => `- ${x.q} ${x.a.trim()}`).join('\n')}` : description;
}

/** Forces discovery from the user's actual problem before category heuristics are considered. */
export const PRODUCT_DISCOVERY_CONTRACT = `חוזה גילוי מוצר — חובה לפני בחירת מסכים או עיצוב:
1. נסח את הבעיה שהמשתמש מנסה לפתור, מי חווה אותה, באיזה רגע ולמה הפתרונות הקיימים אינם מספיקים.
2. זהה את האובייקטים והשחקנים האמיתיים בתחום (אנשים, פריטים, אירועים, החלטות, משאבים או תהליכים). אל תמציא ישויות CRUD רק כדי למלא מודל נתונים.
3. תאר את לולאת הערך המרכזית: טריגר → קלט/בחירה → פעולה → תוצאה → משוב או צעד המשך. כל מסך חייב לשרת שלב או צורך ממשי בלולאה.
4. בחר מודל אינטראקציה לפי אופי הפעולה: קנבס, עורך, ציר זמן, מפה, שיחה, פיד, לוח, טבלה, סימולטור, משחק, זרימת שלבים או שילוב מוצדק. אין ברירת מחדל של Dashboard.
5. הגדר מצבי קצה רלוונטיים: אין נתונים, אין תוצאות, קלט לא תקין, פעולה שנכשלה, ביטול, חזרה ושמירה. אל תוסיף מצבים שאינם הגיוניים למוצר.
6. בדוק שכל מסך, ישות ופעולה נובעים מהבעיה המקורית. הסר רכיבים גנריים שאפשר להדביק לכל מוצר בלי שינוי.
7. אם הרעיון חדש או חוצה קטגוריות, שמור על המודל הייחודי שלו; אל תכפה עליו קטגוריה מוכרת ואל תחליף אותו בגרסת CRM/חנות/Dashboard.
8. הפרד בין יכולת מקומית שאפשר לממש בקבצים לבין יכולת שדורשת שרת, ספק חיצוני, נתוני אמת או הרשאות. אל תציג תלות חיצונית כאילו היא כבר מחוברת.`;

const PRODUCT_PLAYBOOK_GUIDANCE = `בחר מסלול מוצר לפי התחום — אלה עקרונות חשיבה, לא תבניות להעתקה:
- חנות/מסחר: גילוי מוצרים → חיפוש/סינון → פרטי מוצר → סל → סיכום הזמנה. תן למוצר ולתהליך הקנייה להיות מרכז החוויה; אין להציג תשלום אמיתי אם אין ספק סליקה מחובר.
- קהילה/רשת חברתית: פיד תוכן → יצירה/פרסום → תגובות/תגובות מהירות → פרופיל/גילוי. בנה אינטראקציות חברתיות, לא Dashboard של כרטיסים.
- ניהול/CRM: תור עבודה או לוח → פרטי רשומה → שינוי סטטוס/שיוך → היסטוריה/סינון. בחר טבלה, לוח או ציר זמן לפי העבודה עצמה.
- לימוד: מסלול לימוד → שיעור → תרגול/בחינה → משוב והתקדמות. התקדמות הלומד היא חלק מרכזי מהממשק.
- כלי AI: קלט/הנחיה → מצב עבודה/טעינה → תוצאה → עריכה/העתקה/ייצוא → היסטוריה. אין להעמיד פנים שיש יצירת AI אמיתית אם ספק לא מחובר.
- הזמנות/תורים: בחירת שירות → בחירת מועד פנוי → פרטי הזמנה → אישור וניהול הזמנה. אין להציג זמינות חיה ללא backend.
- פיננסים: הזנת תנועה → סיווג → תמונת מצב/תקופה → פירוט ודוחות. אין להעמיד פנים שיש חיבור לבנק.\n- השקעות: תיק והקצאת נכסים → ביצועי תקופה → פירוט החזקות → רשימת מעקב/יומן פעולות; הפרד נתוני דוגמה משוק חי והימנע מהצגת ייעוץ אישי.\n- ניהול פרויקטים: פורטפוליו → פרויקט → ספרינט/לוח משימות → תלות ואבן דרך → עומס צוות וסיכונים → דוחות; קישור בין כל ישות וסטטוס.
- מוזיקה/מדיה: גילוי/חיפוש → דף יצירה → נגן/תוכן → שמירה/היסטוריה. תן לתוכן עצמו להיות מוקד החוויה.
- משחקים: לולאת משחק, חוקים, משאבים, מצב ניצחון/הפסד, שלבים/מפה והתקדמות; הממשק צריך לשרת את המשחק עצמו.
- משלוחים/לוגיסטיקה: יצירת הזמנה, הקצאה, מסלול, סטטוסים ומעקב; אין לטעון שיש מיקום חי בלי חיבור אמיתי.
- בית ספר/חינוך: חוויות שונות לתלמיד, מורה ומנהל לפי הצורך; שיעורים, מטלות, הגשות, משוב והתקדמות.
- בריאות/כושר: מטרות, תוכנית, רישום פעילות ומדדים, מגמות ותזכורות; נתוני דוגמה מסומנים בבירור.
- שוק דו-צדדי/עבודה: חוויות נפרדות למציע ולמחפש, התאמה, הצעות, התקשרות וסטטוסים.
- טיולים/אירועים/נדל״ן: תכנן סביב מפה, מסלול, ציר זמן, גילוי או גלריה לפי אופי המוצר.
- רעיונות שלא מתאימים לאף סעיף: אל תכפה קטגוריה. הסק את המודל, הפעולות והחוויה מהבעיה שהמוצר פותר.
אל תוסיף את כל המסכים בכל מוצר. בחר רק זרימות שמשרתות את בקשת המשתמש, והמציא קומפוזיציה ומודל ניווט המתאימים למוצר הספציפי.`;

/** Domain-specific product workflow guidance, passed through planning, design and code generation. */
export function productPlaybookFor(productType: string): string {
  const t = String(productType ?? '').toLowerCase();
  // Discovery hints only: these are not templates and never restrict free-form ideas.
  if (/משחק|אסטרטג|פאזל|הרפתק|game|strategy|puzzle|adventure/.test(t)) return 'משחק: הגדר לולאת משחק, מטרת ניצחון/הפסד, חוקים, משאבים, התקדמות, רמות או מפה, משוב לשחקן ושמירת מצב. בחר ממשק לפי ז׳אנר המשחק; אל תציג Dashboard עסקי.';
  if (/משלוח|שליח|לוגיסט|הובלה|delivery|courier|logistics/.test(t)) return 'משלוחים ולוגיסטיקה: הזמנה, כתובת/מסלול, הקצאת שליח, סטטוסים לאורך הדרך, מעקב ועדכונים. בלי מיקום או backend חי, הצג סימולציה מקומית מסומנת ולא מעקב אמיתי.';
  if (/בית ספר|כיתה|מורה|תלמיד|school|classroom|teacher|student/.test(t)) return 'מערכת חינוך: הפרד תהליכי תלמיד, מורה ומנהל לפי הצורך; שיעורים, מטלות, הגשות, משוב, נוכחות והתקדמות. בחר סביבת כיתה או לוח מטלות לפי הפעולה המרכזית.';
  if (/בריאות|כושר|רווחה|תזונה|אימון|wellness|health|fitness|nutrition/.test(t)) return 'בריאות וכושר: מטרות, תוכנית אישית, רישום פעילות/מדדים, מגמות, תזכורות ומשוב. הימנע מאבחון רפואי והבהר כשנתונים הם דוגמה.';
  if (/שוק|מרקטפלייס|נותני שירות|פרילנס|עצמאי|עבודה|משרות|marketplace|freelance|jobs|gig/.test(t)) return 'שוק דו-צדדי/עבודה: צד מבקש וצד מספק, פרופילים, התאמה/חיפוש, הצעות, תהליך התקשרות, סטטוסים ואמון. תכנן זרימות נפרדות לכל תפקיד.';
  if (/טיול|נסיעות|תיירות|מסלול|travel|trip|tourism/.test(t)) return 'טיולים: גילוי יעדים, בניית מסלול לפי ימים/מפה, פרטי מקום, שמירת תוכנית ושינויים. המפה והמסלול הם חלק מהחוויה ולא קישוט.';
  if (/אירוע|כרטיסים|כנס|event|ticket|conference/.test(t)) return 'אירועים: גילוי אירוע, פרטי אירוע, הרשמה/כרטיס, לוח זמנים, משתתפים ועדכונים; בחר ציר זמן או חוויית כרטיסים לפי המטרה.';
  if (/נדל.?ן|דירות|נכסים|real estate|property|rent/.test(t)) return 'נדל״ן: גילוי נכסים, חיפוש וסינון, גלריה/מפה, פרטי נכס, השוואה ופנייה; התוכן החזותי והמאפיינים מובילים את החוויה.';
  if (/חנות|מסחר|קניות|store|commerce|shop/.test(t)) return 'מסחר: גילוי וחיפוש מוצרים, פרטי מוצר, סל, סיכום הזמנה; בלי תשלום אמיתי ללא ספק סליקה.';
  if (/קהילה|חברתי|רשת חברתית|social|community/.test(t)) return 'קהילה: פיד, יצירה, תגובות, פרופיל וגילוי; חוויה חברתית ולא Dashboard.';
  if (/לימוד|למידה|קורס|חינוך|education|learning|course/.test(t)) return 'לימוד: מסלול, שיעור, תרגול/בחינה, משוב והתקדמות.';
  if (/בינה מלאכותית|כלי ai|ai tool|assistant|מחולל|generator/.test(t)) return 'כלי AI: קלט, מצב יצירה, תוצאה, עריכה/ייצוא והיסטוריה; לא לזייף ספק AI מחובר.';
  if (/תורים|הזמנות|booking|reservation|appointment/.test(t)) return 'הזמנות: שירות, מועד, פרטי הזמנה, אישור וניהול; בלי זמינות חיה ללא backend.';
  if (/השקעות|תיק השקעות|בורסה|מניות|קרנות|portfolio|investment|stocks|trading/.test(t)) return 'השקעות ותיק פיננסי: תמונת תיק ונכסים, הקצאה, ביצועי תקופות, גרפי תשואה, פירוט החזקות, רשימת מעקב ויומן פעולות; הפרד בין נתוני דוגמה לנתוני שוק חיים ואל תציג המלצות השקעה כאילו הן ייעוץ אישי.';
  if (/כספים|פיננס|תקציב|חשבונ|finance|budget|accounting/.test(t)) return 'פיננסים: הזנת תנועה, סיווג, תמונת מצב, תקופות ופירוט; בלי להעמיד פנים שיש חיבור לבנק.';
  if (/מוזיקה|שירים|מדיה|music|media|lyrics/.test(t)) return 'מדיה: גילוי/חיפוש, דף יצירה, נגן/תוכן, שמירה והיסטוריה.';
  if (/ניהול פרויקטים|ניהול צוות|project management|team management|project pulse/.test(t)) return 'ניהול פרויקטים וצוותים: פורטפוליו פרויקטים, ספרינטים, משימות ותלויות, לוחות זמנים, אבני דרך, קיבולת ועומסי צוות, סיכונים, פעילות ודוחות; חבר בין משימה, אחראי, מועד, סטטוס והשפעה.';
  if (/ניהול|crm|פרויקטים|משימות|admin|management|dashboard/.test(t)) return 'ניהול: תור עבודה/לוח, פרטי רשומה, שינוי סטטוס, סינון והיסטוריה; בחר תצוגה לפי המשימה.';
  return 'רעיון חופשי: אין להניח קטגוריה מוכרת. גזור את המוצר מהבעיה, המשתמשים והפעולה המרכזית; המצא מודל נתונים, זרימות, אינטראקציות ומבנה ניווט שמתאימים לרעיון גם אם הוא לא דומה לאף קטגוריה קיימת.';
}
const roleEng = (deps: BuilderDeps, role: string) => deps.engineFor?.(role) ?? deps.engine();

function layoutSimilarity(a: string, b: string): number {
  const stop = new Set(['מסך', 'אזור', 'המסך', 'רכיב', 'כולל', 'מרכזי', 'ראשי', 'משני', 'עם', 'של', 'על', 'את', 'לפי', 'המשתמש']);
  const tokens = (v: string) => new Set(v.toLowerCase().replace(/[^א-תךםןףץa-z0-9]+/gi, ' ').split(/\s+/).filter((x) => x.length > 2 && !stop.has(x)));
  const x = tokens(a), y = tokens(b);
  if (!x.size || !y.size) return 0;
  const common = [...x].filter((v) => y.has(v)).length;
  return common / (x.size + y.size - common);
}

/** Reject shallow or template-like product plans before any code is generated. */
export function specQualityIssues(s: any): string[] {
  const issues: string[] = [];
  // Compare user-authored labels consistently without treating harmless whitespace/case differences as distinct.
  const normalized = (value: any) => String(value ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  if (typeof s?.name !== 'string' || s.name.trim().length < 2) issues.push('שם מוצר ברור חסר');
  if (typeof s?.summary !== 'string' || s.summary.trim().length < 12) issues.push('תיאור קצר של המוצר חסר או כללי מדי');
  if (typeof s?.product_type !== 'string' || s.product_type.trim().length < 3) issues.push('סוג מוצר מדויק חסר');
  if (typeof s?.core_value !== 'string' || s.core_value.trim().length < 12) issues.push('הערך המרכזי למשתמש לא מוגדר מספיק');
  if (typeof s?.primary_workflow !== 'string' || s.primary_workflow.trim().length < 20) issues.push('הזרימה המרכזית לא מתוארת מתחילתה ועד סופה');
  if (!Array.isArray(s?.users) || !s.users.some((x: any) => String(x).trim().length > 3)) issues.push('קהל היעד חסר');
  if (!Array.isArray(s?.screens) || !s.screens.length) issues.push('לא הוגדרו מסכים');
  else {
    if (s.screens.length > 8) issues.push('תוכנית המוצר חורגת מהמגבלה של 8 מסכים');
    const names = new Set<string>();
    for (const screen of s.screens) {
      if (!String(screen?.name ?? '').trim()) issues.push('יש מסך בלי שם');
      else if (names.has(normalized(screen.name))) issues.push(`שם המסך "${screen.name}" חוזר`);
      else names.add(normalized(screen.name));
      if (String(screen?.purpose ?? '').trim().length < 8) issues.push(`מטרת המסך "${screen?.name ?? '?'}" לא ברורה`);
      if (String(screen?.layout ?? '').trim().length < 20) issues.push(`הפריסה של המסך "${screen?.name ?? '?'}" כללית או חסרה`);
      if (String(screen?.primary_action ?? '').trim().length < 5) issues.push(`הפעולה המרכזית במסך "${screen?.name ?? '?'}" חסרה`);
      const unique = Array.isArray(screen?.unique_elements) ? screen.unique_elements.map((x: any) => String(x).trim()).filter((x: string) => x.length >= 4) : [];
      if (!unique.length) issues.push(`למסך "${screen?.name ?? '?'}" חסרים רכיבים ייחודיים שמבדילים אותו ממסכים גנריים`);
      if (screen?.elements !== undefined) {
        if (!Array.isArray(screen.elements)) issues.push(`רשימת הרכיבים במסך "${screen?.name ?? '?'}" אינה תקינה`);
        else {
          const elements = screen.elements.map((x: any) => String(x ?? '').trim());
          if (elements.some((x: string) => x.length < 2)) issues.push(`במסך "${screen?.name ?? '?'}" יש רכיב ללא תיאור ברור`);
          if (new Set(elements.map((x: string) => normalized(x))).size !== elements.length) issues.push(`במסך "${screen?.name ?? '?'}" יש רכיבים כפולים`);
        }
      }
    }
    const uniqueElements = s.screens.flatMap((screen: any) => (Array.isArray(screen?.unique_elements) ? screen.unique_elements : []).map((x: any) => normalized(x)).filter(Boolean));
    if (new Set(uniqueElements).size !== uniqueElements.length) issues.push('אותו רכיב ייחודי הוקצה ליותר ממסך אחד; יש להגדיר לכל מסך חתימה מוצרית משלו');
    if (s.screens.length > 1) {
      const purposes = s.screens.map((screen: any) => normalized(screen?.purpose));
      if (purposes.every(Boolean) && new Set(purposes).size !== purposes.length) issues.push('לכמה מסכים הוגדרה אותה מטרה; יש להפריד בין תפקידיהם במוצר');
      const actions = s.screens.map((screen: any) => normalized(screen?.primary_action));
      if (actions.every(Boolean) && new Set(actions).size !== actions.length) issues.push('לכמה מסכים הוגדרה אותה פעולה ראשית; יש להגדיר פעולה ייעודית לכל מסך');
    }
    if (s.screens.length > 1) {
      const layouts = s.screens.map((x: any) => String(x?.layout ?? ''));
      if (new Set(layouts.map((x: string) => normalized(x).replace(/[^א-תךםןףץa-z0-9]+/gi, ' '))).size < 2) issues.push('כל המסכים משתמשים באותה פריסה');
      else {
        for (let i = 0; i < layouts.length; i++) for (let j = i + 1; j < layouts.length; j++) {
          if (layoutSimilarity(layouts[i], layouts[j]) >= 0.72) issues.push('הפריסות של ' + s.screens[i].name + ' ו־' + s.screens[j].name + ' דומות מדי מבחינה מבנית');
        }
      }
    }
  }
  if (typeof s?.navigation !== 'string' || s.navigation.trim().length < 12) issues.push('לא נבחר מבנה ניווט שמתאים למוצר');
  if (typeof s?.interaction_model !== 'string' || s.interaction_model.trim().length < 18) issues.push('מודל האינטראקציה לא מוגדר');
  if (typeof s?.visual_direction !== 'string' || s.visual_direction.trim().length < 25) issues.push('חסרה שפה חזותית קונקרטית');
  if (!Array.isArray(s?.avoid_patterns) || !s.avoid_patterns.some((x: any) => String(x).trim().length >= 4)) issues.push('לא הוגדרו דפוסים גנריים שאסור לממש במוצר הזה');
  if (!Array.isArray(s?.flows) || !s.flows.length) issues.push('לא הוגדרו זרימות משתמש');
  else {
    if (s.flows.length > 12) issues.push('תוכנית המוצר חורגת מהמגבלה של 12 זרימות משתמש');
    const flows = s.flows.map((x: any) => String(x ?? '').trim());
    if (flows.some((x: string) => x.length < 20)) issues.push('כל זרימת משתמש חייבת לתאר פעולה ותוצאה, ולא רק כותרת קצרה');
    if (new Set(flows.map((x: string) => normalized(x))).size !== flows.length) issues.push('נמצאו זרימות משתמש כפולות; יש לתאר מסלולים שונים במוצר');
  }
  if (!Array.isArray(s?.data)) issues.push('מודל הנתונים חייב להיות מערך ישויות מפורש');
  else {
    if (s.data.length > 20) issues.push('מודל הנתונים חורג מהמגבלה של 20 ישויות');
    const entities = new Set<string>();
    for (const entity of s.data) {
      const name = String(entity?.entity ?? '').trim();
      const key = normalized(name);
      if (name.length < 2) issues.push('נמצאה ישות נתונים ללא שם ברור');
      else if (entities.has(key)) issues.push(`ישות הנתונים "${name}" מוגדרת יותר מפעם אחת`);
      else entities.add(key);
      if (!Array.isArray(entity?.fields) || entity.fields.length < 2) issues.push(`לישות "${name || '?'}" נדרשים לפחות שני שדות נתונים מוגדרים`);
      else {
        const fields = entity.fields.map((x: any) => normalized(x));
        if (fields.some((x: string) => !x)) issues.push(`לישות "${name || '?'}" יש שדה ריק`);
        if (new Set(fields).size !== fields.length) issues.push(`לישות "${name || '?'}" יש שדות כפולים`);
      }
    }
  }
  const requirements = s?.external_requirements;
  if (requirements !== undefined) {
    if (!Array.isArray(requirements)) issues.push('רשימת הדרישות החיצוניות אינה תקינה');
    else {
      if (requirements.length > 12) issues.push('תוכנית המוצר חורגת מהמגבלה של 12 דרישות חיצוניות');
      const values = requirements.map((x: any) => String(x ?? '').trim());
      if (values.some((x: string) => x.length < 4)) issues.push('כל דרישה חיצונית חייבת להסביר איזה חיבור או שירות נדרש');
      if (new Set(values.map((x: string) => normalized(x))).size !== values.length) issues.push('נמצאו דרישות חיצוניות כפולות');
    }
  }
  if (!s?.design || typeof s.design !== 'object' || Array.isArray(s.design)) issues.push('חסרה הגדרת שפה חזותית בסיסית');
  else {
    const color = (value: any) => typeof value === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value.trim());
    if (!color(s.design.primary)) issues.push('צבע המותג הראשי אינו קוד HEX תקין');
    if (!color(s.design.background)) issues.push('צבע הרקע אינו קוד HEX תקין');
  }
  if (!Array.isArray(s?.success_criteria) || s.success_criteria.length < 2) issues.push('נדרשים לפחות שני קריטריוני הצלחה');
  else {
    if (s.success_criteria.length > 12) issues.push('תוכנית המוצר חורגת מהמגבלה של 12 קריטריוני הצלחה');
    const criteria = s.success_criteria.map((x: any) => String(x ?? '').trim());
    if (criteria.some((x: string) => x.length < 12)) issues.push('קריטריוני הצלחה חייבים להיות מדידים ומפורטים, לא כותרות כלליות');
    if (new Set(criteria.map((x: string) => normalized(x))).size !== criteria.length) issues.push('נמצאו קריטריוני הצלחה כפולים');
  }
  return issues;
}

export async function makeSpec(deps: BuilderDeps, description: string): Promise<Spec> {
  const planner = roleById('planner')!, designer = roleById('designer')!;
  const targetedPlaybook = productPlaybookFor(description);
  let problems: string[] = [];
  let lastError = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await roleEng(deps, 'planner').generate({
        system: `${planner.system}\\n${designer.system}`,
        json: true, temperature: attempt === 0 ? 0.35 : 0.25, maxOutputTokens: 10000,
        contents: [{ role: 'user', parts: [{ text: `תכנן מוצר אמיתי ומובחן לפי הבקשה. אל תתחיל מתבנית מוכנה ואל תניח שכל מוצר הוא Dashboard. קודם זהה את סוג המוצר, המשתמשים, הפעולה המרכזית והחוויה המתאימה לו.

הבקשה: ${description}

חשוב על המוצר עצמו מתוך הבעיה והפעולה, ולא מתוך קטלוג קטגוריות. קודם יישם את חוזה גילוי המוצר הבא:\n${PRODUCT_DISCOVERY_CONTRACT}\n\nרק לאחר מכן השתמש בקטגוריות מוכרות כרמזים אפשריים, ולעולם אל תכפה אותן על רעיון חופשי. חשוב על המוצר עצמו: האם זו חנות, כלי יצירה, מערכת ניהול, קהילה, לימוד, בריאות, פיננסים, משחק, כלי עבודה, מערכת הזמנות או משהו אחר? בחר מבנה ומודל אינטראקציה שמתאימים דווקא אליו. תן לכל מסך תפקיד שונה, פעולה ראשית, פריסה מפורטת ורכיבים ייחודיים. הגדר מודל נתונים וזרימות עסקיות רלוונטיות; אל תוסיף התחברות, תשלומים או שרת אם אינם נחוצים. אל תחזור על אותו מבנה בכל המסכים.

מסלול מוצר ממוקד לפי הבקשה (השתמש בו ככיוון ראשוני, וסטה ממנו אם פרטי הבקשה מצדיקים זאת):\n${targetedPlaybook}\n\nמדריכי חשיבה משלימים לפי סוג מוצר (בחר רק מה שרלוונטי, אל תעתיק תבנית):\n${PRODUCT_PLAYBOOK_GUIDANCE}

${problems.length ? `התוכנית הקודמת לא עברה בדיקת איכות. תקן את כל הנקודות הבאות: ${problems.join('; ')}. אל תשמיט שדות ואל תחזיר טקסט כללי.` : ''}

החזר JSON בלבד במבנה:
{"name":"...","summary":"...","product_type":"סוג המוצר המדויק","core_value":"הערך המרכזי למשתמש","primary_workflow":"המסלול המרכזי מתחילתו ועד סופו","users":["..."],"navigation":"סוג הניווט והסיבה לבחירה","interaction_model":"איך המשתמש עובד עם המוצר בפועל","visual_direction":"כיוון עיצוב מקורי וקונקרטי: אווירה, קומפוזיציה, היררכיה, טיפוגרפיה ושימוש בצבע","avoid_patterns":["תבניות גנריות שאסור להשתמש בהן כאן"],"screens":[{"name":"...","purpose":"...","elements":["..."],"layout":"פריסת המסך הספציפית, כולל אזורים והיררכיה","primary_action":"הפעולה החשובה במסך","unique_elements":["רכיבים ייחודיים למסך"]}],"data":[{"entity":"...","fields":["..."]}],"flows":["..."],"design":{"primary":"#hex","background":"#hex","style":"כיוון חזותי קצר"},"external_requirements":["רק שירותים חיצוניים שבאמת נדרשים למוצר: התחברות, מסד נתונים משותף, תשלומים, דוא״ל וכו׳; מערך ריק אם אין צורך"],"success_criteria":["קריטריון שאפשר לבדוק"],"assumptions":["..."]}
עד 8 מסכים ועד 12 קריטריונים. אל תמלא שדות במילים כלליות כמו 'מודרני', 'נקי' או 'יפה'; פרט החלטות אמיתיות.` }] }],
      });
      const s = extractJson(res.text);
      problems = specQualityIssues(s);
      if (problems.length) continue;
      return {
        name: String(s.name), summary: String(s.summary ?? ''), users: s.users.map(String), screens: s.screens,
        data: Array.isArray(s.data) ? s.data : [], flows: s.flows.map(String),
        product_type: String(s.product_type), product_playbook: productPlaybookFor(String(s.product_type)), core_value: String(s.core_value), primary_workflow: String(s.primary_workflow),
        navigation: String(s.navigation), interaction_model: String(s.interaction_model), visual_direction: String(s.visual_direction),
        avoid_patterns: Array.isArray(s.avoid_patterns) ? s.avoid_patterns.map(String).slice(0, 10) : [],
        design: s.design ?? { primary: '#2563eb', background: '#ffffff', style: '' },
        external_requirements: Array.isArray(s.external_requirements) ? s.external_requirements.map(String).filter(Boolean).slice(0, 12) : [],
        success_criteria: s.success_criteria.map(String), assumptions: Array.isArray(s.assumptions) ? s.assumptions.map(String) : [],
      };
    } catch (e: any) {
      lastError = String(e?.message ?? e).slice(0, 160);
      problems = [`תשובת התכנון לא תקינה: ${lastError}`];
    }
  }
  throw new Error(`תכנון המוצר לא עבר בדיקת איכות גם אחרי ניסיון תיקון: ${problems.join('; ')}`);
}

const HEX = /^#[0-9a-fA-F]{6}$/;
/** Relative brightness, for checking that text can be read on its background. */
function luminance(hex: string) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
export function contrast(a: string, b: string) { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); }

/** Stable identifiers used to prove that generated UI contains every planned screen and signature component. */
export function implementationContractToken(value: string): string {
  return String(value).toLowerCase().normalize('NFKC').replace(/[^א-תa-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 64);
}

/** A contract marker must belong to a real, non-hidden opening tag, never a comment or hidden placeholder. */
function hasVisibleContractMarker(html: string, attribute: string, token: string): boolean {
  // Only inspect literal document markup. Tag-like text inside scripts or styles is not a rendered element.
  const source = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, '');
  const tags = source.match(/<[a-z][^>]*>/gi) ?? [];
  const marker = new RegExp('(?:^|\\s)' + attribute + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s"\'=<>]+))', 'i');
  const hidden = /(?:^|\s)hidden(?:\s|=|\/?>)|\baria-hidden\s*=\s*(?:"true"|'true'|true(?=\s|\/?>))|\bstyle\s*=\s*(?:"[^"]*display\s*:\s*none\b[^"]*"|'[^']*display\s*:\s*none\b[^']*'|[^\s>]*display\s*:\s*none\b)/i;
  return tags.some((tag) => {
    const match = tag.match(marker);
    const value = match?.[1] ?? match?.[2] ?? match?.[3];
    return value === token && !hidden.test(tag);
  });
}

/** Require explicit implementation markers on visible elements in the actual HTML. */
export function implementationContractIssues(spec: Spec, files: GenFile[]): StaticIssue[] {
  const html = files.find((f) => f.path === 'index.html')?.content ?? '';
  const issues: StaticIssue[] = [];
  for (const screen of spec.screens ?? []) {
    const token = implementationContractToken(screen.name);
    if (token && !hasVisibleContractMarker(html, 'data-product-screen', token)) issues.push({ severity: 'major', file: 'index.html', message: 'מימוש חסר: המסך "' + screen.name + '" לא סומן על רכיב גלוי בממשק כ־data-product-screen="' + token + '"' });
  }
  const signatures = Array.from(new Set([
    ...(spec.design?.signature_elements ?? []),
    ...(spec.screens ?? []).flatMap((screen) => screen.unique_elements ?? []),
  ].map((value) => String(value).trim()).filter(Boolean)));
  for (const signature of signatures) {
    const token = implementationContractToken(signature);
    if (token && !hasVisibleContractMarker(html, 'data-product-signature', token)) issues.push({ severity: 'major', file: 'index.html', message: 'מימוש חסר: רכיב החתימה "' + signature + '" לא קיים כרכיב גלוי בממשק עם data-product-signature="' + token + '" (ודא שאין עליו hidden או aria-hidden="true")' });
  }
  return issues;
}

const SCORE_LABELS: Record<keyof QualityScores, { he: string; targetFile: string }> = {
  originality: { he: 'מקוריות', targetFile: 'index.html' },
  design: { he: 'עיצוב', targetFile: 'styles.css' },
  completeness: { he: 'שלמות', targetFile: 'app.js' },
  interaction: { he: 'אינטראקציה', targetFile: 'app.js' },
  mobile: { he: 'מובייל', targetFile: 'styles.css' },
};

/** Parse and validate the 5-axis 1-10 quality scorecard when returned by the QA critic. */
export function parseQualityScores(raw: any): QualityScores | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new Error('דוח ה־QA מכיל אובייקט ציונים לא תקין');
  const keys: (keyof QualityScores)[] = ['originality', 'design', 'completeness', 'interaction', 'mobile'];
  const out = {} as QualityScores;
  for (const k of keys) {
    const n = Number(raw[k]);
    if (!Number.isFinite(n) || n < 1 || n > 10) {
      throw new Error(`דוח ה־QA מכיל ציון לא תקין עבור ${SCORE_LABELS[k].he} (נדרש מספר בין 1 ל־10)`);
    }
    out[k] = Math.round(n * 10) / 10;
  }
  return out;
}

/** Enforce the >= 8 bar across all 5 quality dimensions without weakening the rubric. */
export function qualityScoreIssues(scores: QualityScores | undefined, designFixes: string[] = []): StaticIssue[] {
  // No scorecard means the >= 8 bar was never measured; that is a blocking gap, not a pass.
  if (!scores) return [{ severity: 'major', file: '*', message: `דוח ה־QA חסר ציוני איכות בחמישה מדדים; אי אפשר לאשר מוצר בלי מדידה מול רף ${QUALITY_SCORE_BAR}/10` }];
  const issues: StaticIssue[] = [];
  const keys: (keyof QualityScores)[] = ['originality', 'design', 'completeness', 'interaction', 'mobile'];
  for (const k of keys) {
    const val = scores[k];
    if (val < QUALITY_SCORE_BAR) {
      const meta = SCORE_LABELS[k];
      const hint = k === 'design' && designFixes.length ? ` — נדרש: ${designFixes.slice(0, 3).join('; ')}` : '';
      issues.push({
        severity: 'major',
        file: meta.targetFile,
        message: `QA ציון ${meta.he}: ${val}/10 (מתחת לרף ${QUALITY_SCORE_BAR}/10)${hint}`,
      });
    }
  }
  return issues;
}

/** Deterministic audit of visual craft, design-system tokens, responsive breakpoints and states. */
export function auditDesignCraft(spec: Spec, files: GenFile[]): DesignCraftAudit {
  const html = files.find((f) => f.path === 'index.html')?.content ?? '';
  const css = files.filter((f) => /\.css$/i.test(f.path)).map((f) => f.content).join('\n');
  const inlineStyles = Array.from(html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi), (m) => m[1]).join('\n');
  const fullCss = `${css}\n${inlineStyles}`.trim();
  const cssBytes = utf8Length(fullCss);
  const rulesetCount = (fullCss.match(/\{[^{}]+\}/g) ?? []).length;
  const cssVarCount = (fullCss.match(/--[a-z0-9-]+\s*:/gi) ?? []).length;
  const mediaQueryCount = (fullCss.match(/@media\b/gi) ?? []).length;
  const interactiveStateCount = (fullCss.match(/:(?:hover|focus-visible|focus|active|disabled)\b/gi) ?? []).length;
  const hasReducedMotion = /prefers-reduced-motion/i.test(fullCss);
  const svgCount = (html.match(/<svg\b/gi) ?? []).length;
  const norm = (v?: string) => String(v ?? '').trim().toLowerCase();
  const lowerCss = fullCss.toLowerCase();
  // #fff and #ffffff are the same planned color; accept either spelling.
  const colorPresent = (v?: string) => {
    const c = norm(v);
    if (!c) return true;
    if (lowerCss.includes(c)) return true;
    const m = c.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/);
    if (m) return lowerCss.includes(`#${m[1]}${m[1]}${m[2]}${m[2]}${m[3]}${m[3]}`);
    const m6 = c.match(/^#([0-9a-f])\1([0-9a-f])\2([0-9a-f])\3$/);
    return !!m6 && lowerCss.includes(`#${m6[1]}${m6[2]}${m6[3]}`);
  };
  const usesPlannedPrimary = colorPresent(spec.design?.primary);
  const usesPlannedBackground = colorPresent(spec.design?.background);

  const findings: string[] = [];
  if (cssVarCount < 6) findings.push(`חסרים design tokens ב־CSS (נמצאו ${cssVarCount} משתני --*; נדרשים לפחות 6 לצבעים, משטחים, טיפוגרפיה, ריווח ורדיוסים)`);
  if (mediaQueryCount < 1) findings.push('חסר @media breakpoint מפורש להתאמה בין מובייל 360px למסכים רחבים');
  if (interactiveStateCount < 3) findings.push(`חסרים מצבי אינטראקציה ב־CSS (:hover / :focus-visible / :disabled — נמצאו רק ${interactiveStateCount})`);
  if (!hasReducedMotion) findings.push('חסרה תמיכה ב־@media (prefers-reduced-motion: reduce)');
  if (!usesPlannedPrimary) findings.push(`צבע המותג המתוכנן (${spec.design?.primary}) לא מוטמע ב־styles.css`);
  if (!usesPlannedBackground) findings.push(`צבע הרקע המתוכנן (${spec.design?.background}) לא מוטמע ב־styles.css`);
  if (rulesetCount < 18) findings.push(`קובץ ה־CSS דליל מדי (${rulesetCount} כללי עיצוב בלבד) — נדרשת מערכת עיצוב שלמה למשטחים, טיפוגרפיה, פריסות ומצבים`);
  if (svgCount < 1) findings.push('חסרים אייקונים או אלמנטים גרפיים ב־SVG לזהות המוצר');

  return {
    cssBytes, rulesetCount, cssVarCount, mediaQueryCount, interactiveStateCount,
    hasReducedMotion, svgCount, usesPlannedPrimary, usesPlannedBackground, findings,
  };
}

/** Measured design-craft findings gate QA: a shallow CSS system cannot pass on model scores alone. */
export function designAuditIssues(audit: DesignCraftAudit): StaticIssue[] {
  return audit.findings.map((message) => ({
    severity: 'major' as const,
    file: /SVG/.test(message) ? 'index.html' : 'styles.css',
    message: `ביקורת עיצוב מדודה: ${message}`,
  }));
}

/** Derive an executable, product-specific CSS token & DOM contract blueprint directly from spec (zero shared templates). */
export function buildDesignBlueprint(spec: Spec): string {
  const d = spec.design ?? { primary: '#2563eb', background: '#ffffff', style: '' };
  const isLight = HEX.test(d.background ?? '') ? luminance(d.background) > 0.4 : true;
  const text = HEX.test(d.text ?? '') ? d.text! : isLight ? '#111827' : '#f9fafb';
  const surface = HEX.test(d.surface ?? '') ? d.surface! : isLight ? '#ffffff' : '#18202c';
  const muted = HEX.test(d.muted_text ?? '') ? d.muted_text! : isLight ? '#4b5563' : '#9ca3af';
  const border = HEX.test(d.border ?? '') ? d.border! : isLight ? '#e5e7eb' : '#2d3748';
  const accent = HEX.test(d.accent ?? '') ? d.accent! : d.primary;
  const radius = Number.isFinite(Number(d.radius)) ? Number(d.radius) : 12;

  const screenTokens = (spec.screens ?? []).map((s) => {
    const token = implementationContractToken(s.name);
    const designed = d.screens?.find((x) => x.name.trim().toLowerCase() === s.name.trim().toLowerCase())?.layout;
    return `- מסך "${s.name}" -> data-product-screen="${token}" | פריסה: ${designed || s.layout || s.purpose} | פעולה ראשית: ${s.primary_action || '—'}`;
  });
  const sigSet = Array.from(new Set([
    ...(d.signature_elements ?? []),
    ...(spec.screens ?? []).flatMap((s) => s.unique_elements ?? []),
  ].map((v) => String(v).trim()).filter(Boolean)));
  const sigTokens = sigSet.map((sig) => `- "${sig}" -> data-product-signature="${implementationContractToken(sig)}"`);

  return [
    'תכנית מימוש קונקרטית שנגזרת ישירות מאפיון המוצר (ללא תבנית משותפת):',
    '1. הגדר ב־styles.css בלוק :root עם Design Tokens אמיתיים התואמים לצבעי האפיון:',
    `   --bg: ${d.background}; --surface: ${surface}; --text: ${text}; --muted: ${muted}; --primary: ${d.primary}; --accent: ${accent}; --border: ${border}; --radius: ${radius}px;`,
    '   הוסף גם סולם ריווח (--space-1..--space-6), סולם טיפוגרפיה (--text-xs..--text-2xl), וצללים עדינים (--shadow-sm, --shadow-md) התואמים לאופי המוצר.',
    d.typography ? `   טיפוגרפיה מתוכננת: ${d.typography}` : '',
    d.elevation ? `   עומק ומשטחים מתוכננים: ${d.elevation}` : '',
    '2. מסכים מחייבים ומזהי חוזה מדויקים (העתק את המזהים בדיוק על אלמנטים גלויים ב־index.html):',
    ...screenTokens,
    '3. רכיבי חתימה וייחודיות מחייבים (כל אחד על אלמנט גלוי ב־index.html — לעולם אל תשים aria-hidden="true" או hidden על אלמנט שנושא data-product-screen או data-product-signature):',
    ...sigTokens,
    '4. רף עיצוב ומובייל מחייב ב־styles.css:',
    '   - מובייל 360px ללא גלילה אופקית (overflow-x: clip/hidden בטוח, min-width: 0 בילדים של grid/flex, אזורי לחיצה >= 44px).',
    '   - @media (min-width: 768px) שמעצב מחדש את הפריסה לדסקטופ/טאבלט בצורה טבעית למוצר (לא רק מתיחה).',
    '   - מצבי :hover, :focus-visible (טבעת פוקוס ברורה), :active, :disabled ו־@media (prefers-reduced-motion: reduce).',
    '   - אייקוני SVG עקביים ומדויקים ב־index.html, טיפוגרפיה מובחנת עם היררכיה ברורה, והפרדת משטחים נקייה בלי עומס כרטיסים גנרי.',
  ].filter(Boolean).join('\n');
}

function needsDesignElevation(issues: StaticIssue[], ctx?: FixContext): boolean {
  if (ctx?.scores && (ctx.scores.design < QUALITY_SCORE_BAR || ctx.scores.originality < QUALITY_SCORE_BAR || ctx.scores.mobile < QUALITY_SCORE_BAR)) {
    return true;
  }
  if ((ctx?.designFixes?.length ?? 0) > 0) return true;
  if ((ctx?.designAudit?.findings.length ?? 0) >= 3) return true;
  return issues.some((i) => i.severity !== 'minor' && (
    /\.css$/i.test(i.file) || /עיצוב|מקוריות|מובייל|גנרי|קומפוזיציה|פריסה|טיפוגרפיה|גלילה אופקית|360px|design token/i.test(i.message)
  ));
}

/** The designer's own step: colors, type, spacing and each screen's layout, checked for readable contrast.
 *  An incomplete design is regenerated once and then rejected; generic defaults are never substituted. */
function designQualityIssues(d: any, spec: Spec): string[] {
  const problems: string[] = [];
  if (typeof d?.visual_direction !== 'string' || d.visual_direction.trim().length < 35) problems.push('חסרה שפה חזותית מפורטת ומזוהה (לפחות 35 תווים)');
  if (!Array.isArray(d?.layout_principles) || d.layout_principles.filter((x: any) => String(x).trim()).length < 3) problems.push('נדרשים לפחות 3 עקרונות פריסה קונקרטיים');
  if (!Array.isArray(d?.signature_elements) || d.signature_elements.filter((x: any) => String(x).trim()).length < 3) problems.push('נדרשים לפחות 3 אלמנטים חזותיים ייחודיים למוצר');
  if (!Array.isArray(d?.components) || d.components.filter((x: any) => String(x).trim()).length < 4) problems.push('נדרשים לפחות 4 רכיבי ממשק ייחודיים ושימושיים');
  const normalizeScreenName = (value: any) => String(value ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  const rawLayouts = Array.isArray(d?.screens) ? d.screens : [];
  const namedLayouts = rawLayouts.filter((s: any) => s && typeof s.name === 'string' && s.name.trim());
  if (namedLayouts.length !== rawLayouts.length) problems.push('יש קומפוזיציה ללא שם מסך תקין');
  const declaredNames: string[] = namedLayouts.map((s: any) => normalizeScreenName(s.name));
  const expectedNames = new Set((spec.screens ?? []).map((s) => normalizeScreenName(s.name)));
  const counts = new Map<string, number>();
  for (const name of declaredNames) counts.set(name, (counts.get(name) ?? 0) + 1);
  if (Array.from(counts.values()).some((count) => count > 1)) problems.push('המעצב החזיר קומפוזיציה כפולה לאותו מסך; נדרשת הגדרה אחת ייחודית לכל מסך');
  if (declaredNames.some((name) => !expectedNames.has(name))) problems.push('המעצב החזיר קומפוזיציה למסך שלא קיים באפיון המוצר');
  const layouts = namedLayouts.filter((s: any) => typeof s.layout === 'string' && s.layout.trim().length >= 25);
  const layoutNames = layouts.map((s: any) => normalizeScreenName(s.name));
  const names = new Set(layoutNames);
  const missing = (spec.screens ?? []).filter((s) => !names.has(normalizeScreenName(s.name))).map((s) => s.name);
  if (missing.length) problems.push(`חסרה קומפוזיציה מפורטת למסכים: ${missing.join(', ')}`);
  const uniqueLayouts = new Set(layouts.map((s: any) => String(s.layout).toLowerCase().replace(/[^א-תa-z0-9]+/gi, ' ').trim()));
  if (spec.screens.length > 1 && uniqueLayouts.size < Math.min(2, spec.screens.length)) problems.push('הפריסות חוזרות על עצמן במקום להתאים לתפקיד של כל מסך');
  for (let i = 0; i < layouts.length; i++) for (let j = i + 1; j < layouts.length; j++) {
    if (layoutSimilarity(String(layouts[i].layout), String(layouts[j].layout)) >= 0.72) problems.push('הפריסות של ' + layouts[i].name + ' ו־' + layouts[j].name + ' דומות מדי מבחינה מבנית');
  }
  if (typeof d?.navigation !== 'string' || d.navigation.trim().length < 8) problems.push('חסר הסבר על מבנה הניווט');
  if (typeof d?.interaction_model !== 'string' || d.interaction_model.trim().length < 12) problems.push('חסר מודל אינטראקציה שמסביר איך משתמשים במוצר');
  return problems;
}

/** The design stage is mandatory: an incomplete design must be regenerated, never silently replaced by generic defaults. */
export async function designUi(deps: BuilderDeps, spec: Spec): Promise<{ design: Spec['design']; note: string }> {
  const designer = roleById('designer')!;
  let problems: string[] = [];
  let lastError = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await roleEng(deps, 'designer').generate({
        system: designer.system, json: true, temperature: 0.55, maxOutputTokens: 12000,
        contents: [{ role: 'user', parts: [{ text: `אתה מעצב מוצר בכיר. צור שפה חזותית מקורית למוצר הזה, לא ערכת UI גנרית:
רף איכות חזותית מחייב לפי דוגמאות הייחוס של המשתמש (הן רף גימור בלבד, לא אפיון מוצר ולא תבניות להעתקה): השתמש בתמונות רק כדי להבין את רמת המקצועיות. אסור להסיק מהן את סוג האפליקציה, קהל היעד, המסכים, התוכן או הפיצ'רים של הבקשה הנוכחית. כל אלה נקבעים רק לפי תיאור המשתמש והאפיון שנבנה ממנו. אל תעתיק שמות, נתונים, מסכים או קומפוזיציות ייחודיות מהתמונות. במוצר ניהול פרויקטים, ממשק עשיר ומלוטש עם היררכיית נתונים ברורה, מדדי התקדמות, גרפים, עומסי צוות, אבני דרך, פעילות ועדכוני AI כאשר הם רלוונטיים; במוצר פיננסי, חוויית מובייל פרימיום עם טיפוגרפיה מדויקת, צבעוניות עמוקה ומאופקת, נתוני תיק בולטים, גרף ביצועים, פירוט החזקות וניווט ייעודי. אל תעתיק את המוצרים שבתמונות ואל תכפה את הרכיבים האלה על תחומים אחרים. למד מהן את רמת הגימור: צפיפות מידע מאוזנת, גרפים אמיתיים ולא קישוט, ריווח עקבי, אייקונים עקביים, מצבי אינטראקציה, היררכיה מקצועית, פרטים קטנים ועיצוב רספונסיבי. לכל רעיון אחר המצא שפה חזותית באותה רמת איכות שמתאימה למהות המוצר.
${JSON.stringify({ name: spec.name, summary: spec.summary, product_type: spec.product_type, product_playbook: spec.product_playbook, core_value: spec.core_value, primary_workflow: spec.primary_workflow, navigation: spec.navigation, interaction_model: spec.interaction_model, visual_direction: spec.visual_direction, avoid_patterns: spec.avoid_patterns, screens: spec.screens, first_design: spec.design })}
תכנן מערכת עיצוב שלמה ומפורטת: קומפוזיציה, היררכיית מידע, טיפוגרפיה, צבע, ריווח, צורות, משטחים, אייקונים/איורים ורכיבים. הגדר חתימה חזותית שאפשר לזהות גם בלי לראות את שם האפליקציה. כל מסך חייב לקבל קומפוזיציה שונה לפי המשימה שלו. לכל מסך הגדר אזור מרכזי, אזורים משניים, פעולה ראשית, התנהגות אינטראקטיבית ופרט חזותי ייחודי. אל תסתפק בהחלפת צבעים של אותה תבנית. אל תבחר Dashboard עם כרטיסים אם זה לא המודל הטבעי של המוצר. הימנע מכותרת עליונה + גריד של כרטיסים + טאבים תחתונים כברירת מחדל.
${problems.length ? `הניסיון הקודם לא עבר בדיקת איכות. תקן במפורש: ${problems.join('; ')}. אל תחזיר תשובה חלקית.` : ''}
החזר JSON בלבד: {"primary":"#hex","background":"#hex","surface":"#hex","text":"#hex","muted_text":"#hex","border":"#hex","accent":"#hex","font":"...","radius":12,"typography":"סולם גדלים ומשקלים לכותרת/משנה/גוף/נתונים","spacing":"שיטת ריווח וקצב אוויר","elevation":"עומק, גבולות וצללים","style":"תיאור חזותי קונקרטי","visual_direction":"תיאור מלא של שפת העיצוב","layout_principles":["לפחות 3 עקרונות קונקרטיים"],"signature_elements":["לפחות 3 אלמנטים חזותיים מזוהים של המוצר"],"navigation":"מבנה הניווט הנבחר","interaction_model":"דפוס האינטראקציה","avoid_patterns":["..."],"components":["לפחות 4 רכיבים ייחודיים"],"screens":[{"name":"שם מדויק מהרשימה","layout":"קומפוזיציה מפורטת של המסך, לא רק רשימת רכיבים"}]}
${spec.screens.map((s) => `חובה להגדיר מסך "${s.name}" (מטרה: ${s.purpose})`).join('\n')}` }] }],
      });
      const d = extractJson(res.text);
      if (!d || !HEX.test(d.primary ?? '') || !HEX.test(d.background ?? '')) problems = ['חסרים צבע ראשי או צבע רקע תקינים'];
      else problems = designQualityIssues(d, spec);
      if (problems.length) continue;
      const textColor = HEX.test(d.text ?? '') ? d.text : luminance(d.background) > 0.4 ? '#111827' : '#f9fafb';
      const fixedText = contrast(textColor, d.background) >= 4.5 ? textColor : luminance(d.background) > 0.4 ? '#111827' : '#f9fafb';
      const isLightBg = luminance(d.background) > 0.4;
      const surfaceColor = HEX.test(d.surface ?? '') ? d.surface : isLightBg ? '#ffffff' : '#18202c';
      const mutedColor = HEX.test(d.muted_text ?? '') ? d.muted_text : isLightBg ? '#4b5563' : '#9ca3af';
      const borderColor = HEX.test(d.border ?? '') ? d.border : isLightBg ? '#e2e8f0' : '#2d3748';
      const design: Spec['design'] = {
        primary: d.primary, background: d.background, surface: surfaceColor, text: fixedText, muted_text: mutedColor, border: borderColor,
        accent: HEX.test(d.accent ?? '') ? d.accent : d.primary,
        font: String(d.font ?? 'system-ui').slice(0, 60),
        radius: Math.max(0, Math.min(28, Number(d.radius) || 12)),
        typography: d.typography ? String(d.typography).slice(0, 300) : undefined,
        spacing: d.spacing ? String(d.spacing).slice(0, 200) : undefined,
        elevation: d.elevation ? String(d.elevation).slice(0, 200) : undefined,
        style: String(d.style ?? '').slice(0, 500),
        visual_direction: String(d.visual_direction).slice(0, 1200),
        layout_principles: d.layout_principles.map(String).slice(0, 10),
        signature_elements: d.signature_elements.map(String).slice(0, 12),
        navigation: String(d.navigation).slice(0, 300),
        interaction_model: String(d.interaction_model).slice(0, 300),
        avoid_patterns: Array.isArray(d.avoid_patterns) ? d.avoid_patterns.map(String).slice(0, 10) : (spec.avoid_patterns ?? []),
        components: d.components.map(String).slice(0, 16),
        screens: d.screens.map((s: any) => ({ name: String(s.name), layout: String(s.layout).slice(0, 700) })).slice(0, 10),
      };
      const note = fixedText !== textColor ? 'צבע הטקסט שונה כדי שיהיה קריא על הרקע' : `ניגודיות טקסט ${contrast(fixedText, design.background).toFixed(1)}:1`;
      return { design, note };
    } catch (e: any) {
      lastError = String(e?.message ?? e).slice(0, 120);
      problems = [`תשובת העיצוב לא תקינה: ${lastError}`];
    }
  }
  throw new Error(`העיצוב לא עבר את בדיקת האיכות גם אחרי ניסיון תיקון: ${problems.join('; ')}`);
}

/** Phone layout floor for every generated app: long select options and flex or grid children may shrink instead of
 *  pushing the page sideways. Zero specificity (:where) on desktop; on phones min-width is forced to 0, because a row of fixed min-width cards (3x120px) pushed a 360px page 48px sideways. */
const LAYOUT_GUARD = '/* sa-layout-guard */\n:where(*,*::before,*::after){box-sizing:border-box}\n:where(html,body){max-width:100%;overflow-x:clip}\n:where(body *){min-width:0}\n:where(select,input,textarea,img,svg,video,canvas,table){max-width:100%}\n@media (max-width:480px){body *{min-width:0!important;max-width:100%}}\n';
export function withLayoutGuard(files: GenFile[]): GenFile[] {
  return files.map((f) => (f.path === 'styles.css' && !f.content.includes('/* sa-layout-guard */') ? { ...f, content: LAYOUT_GUARD + f.content } : f));
}

/** UTF-8 size without Node's Buffer, which neither the browser nor React Native has. */
function utf8Length(s: string): number {
  let n = 0;
  for (const ch of s) { const c = ch.codePointAt(0)!; n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; }
  return n;
}

export async function generateCode(deps: BuilderDeps, spec: Spec): Promise<GenFile[]> {
  const dev = roleById('developer')!, arch = roleById('architect')!, designer = roleById('designer')!;
  const blueprint = buildDesignBlueprint(spec);
  const res = await roleEng(deps, 'developer').generate({
    system: `${designer.system}\n${arch.system}\n${dev.system}`, temperature: 0.4, maxOutputTokens: 60000,
    contents: [{ role: 'user', parts: [{ text: `בנה מוצר שלם, בעל זהות ייחודית, לפי האפיון:\n${JSON.stringify(spec, null, 1)}\n\nגבול יכולות מחייב: המנוע הנוכחי בונה אפליקציית ווב מקומית ללא שרת, ללא מסד נתונים מרוחק וללא ספקי צד שלישי. אם external_requirements אינו ריק, אל תעמיד פנים שחיבור כזה קיים ואל תשמור סודות או תשלומים מקומית. בנה הדגמת זרימה מקומית בטוחה בלבד, הצג בבירור מה דורש חיבור חיצוני, ואל תציג את המוצר כמוכן לייצור.\n\n${blueprint}\n\nחוזה מימוש העיצוב — חובה:\n${VISUAL_FINISH_CONTRACT}\n\n1. קרא את כל אובייקט האפיון והעיצוב שמופיע למעלה. אל תתייחס אליו כהשראה כללית: תרגם בפועל את visual_direction, layout_principles, signature_elements, components, navigation, interaction_model ואת screens[].layout ל־HTML, CSS ו־JavaScript.\n2. לכל מסך באפיון בנה קומפוזיציה ייחודית לפי layout שלו. אל תסתפק בשינוי כותרת או צבע.\n3. כל signature_element חייב להופיע כרכיב ממשי ומזוהה בממשק, עם התנהגות או תוכן מתאים. אל תכתוב אותו רק כהערה או טקסט.\n3א. כל unique_element שמוגדר בתוך screens[] חייב להופיע כרכיב ממשי, גלוי ומזוהה במסך המתאים; אל תחליף אותו בטקסט הסברי בלבד.\n4. צור זהות מוצרית שלמה: היררכיית טיפוגרפיה, מערכת ריווח, צבעי תפקיד, צורות, משטחים, אייקונים/איורים מקוריים ב־SVG ופרטי מיקרו־אינטראקציה. אל תשתמש בהם כקישוט ללא תפקיד.\n5. מסך הבית חייב להציג את הפעולה המרכזית של המוצר באופן מיידי, לא רק כותרת וכרטיסי קיצור. משתמש חדש צריך להבין מה לעשות תוך שניות.\n6. אל תשתמש בפריסת Dashboard, כרטיסים, רשימות או טאבים כברירת מחדל. השתמש בהם רק אם הם הממשק הטבעי של סוג המוצר.\n7. כל מסך חייב לכלול תוכן אמיתי, מצבי ריק/שגיאה/הצלחה היכן שרלוונטי ואינטראקציות עובדות. אין כפתורי דמה.\n8. לפני סיום, בדוק בעצמך שכל מסך, רכיב חתימה וזרימה מרכזית מהאפיון אכן ממומשים בקוד.\n9. חובה לסמן כל מסך ב־HTML באמצעות data-product-screen="<מזהה>" וכל רכיב חתימה באמצעות data-product-signature="<מזהה>". המזהה הוא הטקסט באותיות קטנות עם רווחים וסימני פיסוק שהוחלפו במקף; הסימון חייב להיות על הרכיב הממשי, לא בהערה או באלמנט מוסתר.
10. אל תשתמש בעיצוב שהיה יכול להתאים באותה מידה לאפליקציה מסוג אחר.\n11. רמת הגימור חייבת להרגיש כמו מוצר SaaS/מובייל מסחרי של צוות מקצועי: פרטים צפופים אך קריאים, היררכיה ברורה, מערכת צבעים וטיפוגרפיה עקבית, אייקונים איכותיים, גרפים/טבלאות לפי הצורך, אנימציות עדינות ומשוב מיידי. אל תסיים בשלד CRUD או מסך טופס בסיסי אם המוצר דורש סביבת עבודה עשירה.\n12. ודא שהפריסה נראית שלמה ומדויקת ברוחב 360px ובמסכים רחבים; בנה התאמות אמיתיות ולא רק הקטנת רכיבים.\n\n${TECH_RULES}\n\n${FILE_FORMAT}` }] }],
  });
  const files = parseFileBlocks(res.text);
  if (!files.length) throw new Error('המודל לא החזיר קבצים בפורמט הנדרש');
  return withLayoutGuard(files);
}

export async function fixCode(deps: BuilderDeps, spec: Spec, files: GenFile[], issues: StaticIssue[], request?: string, ctx?: FixContext): Promise<GenFile[]> {
  const dev = roleById('developer')!, designer = roleById('designer')!, arch = roleById('architect')!;
  const elevateDesign = !request && needsDesignElevation(issues, ctx);
  const blueprint = buildDesignBlueprint(spec);
  const audit = ctx?.designAudit ?? auditDesignCraft(spec, files);
  const problems = issues.map((i) => `- [${i.severity}] ${i.file}: ${i.message}`).join('\n');
  const current = files.map((f) => `=== FILE: ${f.path} ===\n${f.content}\n=== END FILE ===`).join('\n');

  const critiqueSections: string[] = [];
  if (ctx?.review) critiqueSections.push(`סיכום ביקורת ה־QA האחרונה:\n${ctx.review}`);
  if (ctx?.scores) {
    const s = ctx.scores;
    const weak = (['originality', 'design', 'completeness', 'interaction', 'mobile'] as (keyof QualityScores)[])
      .filter((k) => s[k] < QUALITY_SCORE_BAR)
      .map((k) => `${SCORE_LABELS[k].he} (${s[k]}/10)`);
    critiqueSections.push(
      `ציוני הביקורת מול רף ${QUALITY_SCORE_BAR}/10: מקוריות ${s.originality}, עיצוב ${s.design}, שלמות ${s.completeness}, אינטראקציה ${s.interaction}, מובייל ${s.mobile}.` +
      (weak.length ? `\nהמדדים שחייבים לקפוץ ל־${QUALITY_SCORE_BAR}+ בסבב הזה: ${weak.join(', ')}.` : ''),
    );
  }
  if (ctx?.designFixes?.length) {
    critiqueSections.push(`הוראות תיקון עיצוב ספציפיות מהביקורת:\n${ctx.designFixes.map((x) => `- ${x}`).join('\n')}`);
  }
  if (audit.findings.length) {
    critiqueSections.push(`ממצאי ביקורת CSS ועיצוב מדודים (חובה לתקן את כולם):\n${audit.findings.map((x) => `- ${x}`).join('\n')}`);
  }
  if (ctx?.previousRounds?.length) {
    critiqueSections.push(
      `היסטוריית סבבים קודמים (אסור לחזור על תיקון שטחי שכבר נכשל):\n` +
      ctx.previousRounds.map((r) => {
        const sc = r.scores ? ` [ציונים: מקוריות ${r.scores.originality}, עיצוב ${r.scores.design}, שלמות ${r.scores.completeness}, אינטראקציה ${r.scores.interaction}, מובייל ${r.scores.mobile}]` : '';
        return `- סבב ${r.round}: ${r.issueCount} בעיות${sc} — ${r.summary}`;
      }).join('\n'),
    );
  }

  const task = request
    ? `בקשת שינוי מהמשתמשת: ${request}\nבצע את השינוי במלואו.${problems ? `\nוגם תקן את הבעיות:\n${problems}` : ''}`
    : elevateDesign
      ? `שדרוג עיצוב ומבנה עמוק (סבב ${ctx?.round ?? 1} מתוך ${ctx?.maxRounds ?? MAX_FIX_ROUNDS}) — אסור להסתפק בתיקון קוסמטי קטן!\nבעיות לתיקון:\n${problems}\n\nבצע שכתוב מלא ומעמיק של styles.css (וכן שדרוג מבנה ו־SVG ב־index.html והאינטראקציות ב־app.js היכן שנדרש) כדי להעלות כל מדד ל־${QUALITY_SCORE_BAR}+/10: היררכיית טיפוגרפיה חדה, שכבות משטח וגבולות נקיים, אייקוני SVG מקוריים, קומפוזיציה ייחודית לכל מסך, אפס גלילה אופקית ב־360px, ושמירת כל הלוגיקה העובדת ו־localStorage.`
      : `תקן את הבעיות שנמצאו בבדיקות:\n${problems}`;

  const outputRule = elevateDesign
    ? 'החזר את כל הקבצים ששינית (בפרט styles.css מלא ומשודרג, ו־index.html / app.js אם נדרש), כל קובץ במלואו בלי קיצורים.'
    : 'החזר רק את הקבצים ששינית, כל קובץ במלואו.';

  const res = await roleEng(deps, 'developer').generate({
    system: elevateDesign ? `${designer.system}\n${arch.system}\n${dev.system}` : dev.system,
    temperature: elevateDesign ? 0.45 : 0.2,
    maxOutputTokens: 60000,
    contents: [{ role: 'user', parts: [{ text: `אפיון:\n${JSON.stringify(spec)}\n\n${blueprint}\n\n${critiqueSections.length ? critiqueSections.join('\n\n') + '\n\n' : ''}הקבצים הנוכחיים:\n${current}\n\n${task}\n\n${VISUAL_FINISH_CONTRACT}\n\nשימור איכות העיצוב: שמור על visual_direction, layout_principles, signature_elements, components והקומפוזיציה של כל מסך כפי שהוגדרו באפיון. אם התיקון נוגע למסך או לרכיב חתימה, תקן אותו בלי להחזיר את הממשק לתבנית גנרית. אל תסיר אינטראקציות או פרטים חזותיים ייחודיים כדי לקצר קוד.\n\n${TECH_RULES}\n\n${outputRule}\n${FILE_FORMAT}` }] }],
  });
  const changed = parseFileBlocks(res.text);
  if (!changed.length) throw new Error('המודל לא החזיר קבצים מתוקנים');
  const map = new Map(files.map((f) => [f.path, f]));
  for (const c of changed) map.set(c.path, c);
  return withLayoutGuard(Array.from(map.values()));
}

/** If the product plan contains persisted data entities, require runtime evidence of a local write. */
export function dataPersistenceIssues(spec: Pick<Spec, 'data'>, runtime: RuntimeReport | null): StaticIssue[] {
  if (!spec.data.length || !runtime?.done || (runtime.interactionStorageWrites ?? 0) > 0) return [];
  return [{ severity: 'major', file: '*', message: 'האפיון כולל נתונים, אבל בדיקת הריצה לא זיהתה שמירה ל־localStorage' }];
}
/** A QA report is complete only with a summary, a typed findings list and the full 5-axis scorecard. */
function validateQaReport(j: any, files: GenFile[]): QualityScores {
  if (typeof j?.summary !== 'string' || !j.summary.trim()) {
    throw new Error('דוח ה־QA חסר סיכום ביקורת תקין');
  }
  if (!Array.isArray(j?.issues)) {
    throw new Error('דוח ה־QA חסרה רשימת ממצאים תקינה');
  }
  if (j.issues.some((item: any) => !item || !['critical', 'major', 'minor'].includes(item.severity) || typeof item.message !== 'string' || !item.message.trim() || (item.file !== undefined && typeof item.file !== 'string'))) {
    throw new Error('דוח ה־QA מכיל ממצא בפורמט לא תקין');
  }
  const knownFiles = new Set(files.map((file) => file.path));
  if (j.issues.some((item: any) => item.file !== undefined && item.file !== '*' && !knownFiles.has(item.file))) {
    throw new Error('דוח ה־QA מפנה לקובץ שאינו קיים בפרויקט');
  }
  const scores = parseQualityScores(j.scores);
  if (!scores) {
    throw new Error(`דוח ה־QA חסר ציוני איכות בחמישה מדדים; אי אפשר לאשר מוצר בלי מדידה מול רף ${QUALITY_SCORE_BAR}/10`);
  }
  return scores;
}

export async function runQa(deps: BuilderDeps, projectId: number, spec: Spec, files: GenFile[]): Promise<QaReport> {
  const issues = staticCheck(files);
  issues.push(...implementationContractIssues(spec, files));
  const security = securityCheck(files);
  issues.push(...security);
  await deps.log(security.length ? `בדיקת אבטחה: ${security.length} ממצאים (${security.filter((i) => i.severity !== 'minor').length} חשובים)` : 'בדיקת אבטחה: לא נמצאו בעיות');
  let runtime: RuntimeReport | null = null;
  if (!issues.some((i) => i.severity === 'critical' && i.file === 'index.html')) {
    try {
      runtime = await deps.runtimeTest(bundle(files, TEST_HARNESS), projectId);
      if (!runtime) {
        issues.push({ severity: 'major', file: '*', message: 'בדיקת הריצה לא החזירה תוצאה. אין לסמן את האפליקציה כתקינה בלי אימות התנהגותי; יש לבדוק את סביבת ההרצה ולנסות שוב.' });
      } else {
        issues.push(...runtimeIssues(runtime));
        issues.push(...dataPersistenceIssues(spec, runtime));
      }
    } catch (e: any) {
      const reason = String(e?.message ?? e).slice(0, 180);
      issues.push({ severity: 'major', file: '*', message: `בדיקת הריצה נכשלה ולא אומתה: ${reason}. אין לסמן את האפליקציה כתקינה בלי בדיקה התנהגותית מוצלחת.` });
    }
  }
  const designAudit = auditDesignCraft(spec, files);
  issues.push(...designAuditIssues(designAudit));
  let review = '';
  let scores: QualityScores | undefined;
  let designFixes: string[] | undefined;
  try {
    const qa = roleById('qa')!;
    const runtimeSummary = runtime
      ? `ריצה: ${runtime.buttons} כפתורים (${runtime.effectiveClicks ?? 0} משפיעים, ${runtime.inertButtons ?? 0} ללא השפעה), ${runtime.interactionStorageWrites ?? 0} כתיבות localStorage, גלילה אופקית: ${runtime.horizontalOverflow ? `כן (${runtime.overflowPx ?? 0}px)` : 'לא'}, אזורי לחיצה קטנים מ־36px: ${runtime.smallTapTargets ?? 0}`
      : 'ריצה: לא זמינה';
    const auditSummary = `מדידת CSS ועיצוב: ${designAudit.cssBytes} בתים, ${designAudit.rulesetCount} כללי CSS, ${designAudit.cssVarCount} משתני --*, ${designAudit.mediaQueryCount} @media, ${designAudit.interactiveStateCount} מצבי אינטראקציה, ${designAudit.svgCount} SVG.` +
      (designAudit.findings.length ? ` חוסרים מדודים: ${designAudit.findings.join(' | ')}` : ' כל בדיקות ה־CSS הבסיסיות קיימות.');
    const qaPrompt = `בדוק את הקוד מול קריטריוני ההצלחה וגם בצע ביקורת מוצר ועיצוב קפדנית (רף מעבר ${QUALITY_SCORE_BAR}/10 בכל מדד). בדוק שהאפליקציה באמת ייחודית לסוג המוצר, שהמסכים אינם וריאציות של אותה תבנית, ושיש בה זרימות ופעולות אמיתיות. בדוק אחד-אחד שכל layout, signature_element ו־screens[].unique_elements שהוגדרו באפיון קיבלו מימוש חזותי והתנהגותי בקוד. זהה פער בין העיצוב שהובטח לבין מה שבאמת נבנה. דווח על בעיות קונקרטיות ולא על העדפות אישיות.\n${VISUAL_FINISH_CONTRACT}\n\nרף בדיקה מקצועי: דוגמאות הייחוס הן מדד לגימור חזותי בלבד ואינן מקור לאפיון, למסכים או לפיצ'רים. בדוק שהמוצר נבנה לפי בקשת המשתמש בלבד, ושלא הועתקו ממנו תוכן או מבנה מוצרי. בדוק שהמוצר נראה כמו מוצר מסחרי שעבר עבודת מעצב ומתכנת מנוסים, ולא כמו דמו גנרי. בדוק היררכיית מידע, טיפוגרפיה, עקביות ריווח, איכות אייקונים, גרפים/טבלאות רלוונטיים, מצבי hover/focus/empty/error/success, משוב לפעולות, תוכן אמין ומיקרו-אינטראקציות. בדוק בנפרד שהממשק שלם ברוחב 360px ללא גלילה אופקית, ושיש התאמה למסכים רחבים. במערכת ניהול פרויקטים בדוק שמדדים, גרפים, עומסי צוות, אבני דרך ופעילות מוצגים רק אם הם משרתים את האפיון ובאופן עשיר וקריא; במוצר פיננסי בדוק תיק, ביצועים, החזקות וניווט מובייל ברמה פרימיום. אלה רפי גימור בלבד, לא תבניות. אם האפליקציה נראית כמו CRUD בסיסי, גריד כרטיסים גנרי או מסך טופס פשוט במקום מוצר שלם, החזר בעיות major עם הוראות תיקון מדויקות.\n${runtimeSummary}\n${auditSummary}
אפיון מוצר: ${JSON.stringify({ product_type: spec.product_type, core_value: spec.core_value, primary_workflow: spec.primary_workflow, navigation: spec.navigation, visual_direction: spec.visual_direction, screens: spec.screens, design: spec.design, external_requirements: spec.external_requirements ?? [] })}\nקריטריוני הצלחה: ${JSON.stringify(spec.success_criteria)}
קבצים:
${files.map((f) => `--- ${f.path}\n${f.content.slice(0, LIMITS.maxFileBytes)}`).join('\n')}
דרג בכנות מ־1 עד 10 כל אחד מ־5 המדדים (רף מעבר ${QUALITY_SCORE_BAR}): originality (מקוריות), design (עיצוב וגימור), completeness (שלמות זרימות), interaction (אינטראקציה ומשוב), mobile (מובייל 360px).
החזר JSON תקין בלבד (בתוך מחרוזות בעברית השתמש בגרשיים ״ או בגרש בודד ולא במירכאות כפולות " לא מוברחות): {"summary":"...","scores":{"originality":8,"design":8,"completeness":8,"interaction":8,"mobile":8},"design_fixes":["הוראת תיקון CSS/קומפוזיציה מדויקת אם עיצוב או מובייל מתחת ל־8"],"issues":[{"severity":"critical|major|minor","file":"...","message":"..."}]}. אם המסכים נראים גנריים או כל מדד מתחת ל־${QUALITY_SCORE_BAR}, זהה בדיוק מה חסר ואיזה שינוי קונקרטי ב־styles.css/index.html/app.js יעלה את הציון ל־${QUALITY_SCORE_BAR}+.`;
    let j: any;
    let qaRetryReason = '';
    for (let qaTry = 0; qaTry < 2; qaTry++) {
      const res = await roleEng(deps, 'qa').generate({
        system: qa.system, json: true, temperature: 0.1, maxOutputTokens: 6000,
        contents: [{ role: 'user', parts: [{ text: qaTry === 0 ? qaPrompt : `${qaPrompt}\n\nחשוב מאוד: הניסיון הקודם לא החזיר דוח QA שלם (${qaRetryReason}). החזר אובייקט JSON תקין בלבד, עם summary, scores בחמישה מדדים ו־issues, ללא מירכאות כפולות לא מוברחות בתוך מחרוזות.` }] }],
      });
      try {
        j = extractJson(res.text);
        // Syntactically valid JSON is not a completed review: validate the whole
        // report (including the scorecard) and retry once before failing closed.
        scores = validateQaReport(j, files);
        break;
      } catch (qaErr: any) {
        qaRetryReason = String(qaErr?.message ?? qaErr).slice(0, 180);
        if (qaTry === 1) throw qaErr;
      }
    }
    designFixes = Array.isArray(j.design_fixes) ? j.design_fixes.map((x: any) => String(x).trim()).filter(Boolean).slice(0, 8) : undefined;
    review = j.summary.trim();
    for (const i of j.issues.slice(0, 10)) {
      if (['critical', 'major', 'minor'].includes(i.severity)) issues.push({ severity: i.severity, file: String(i.file ?? '*'), message: `QA: ${String(i.message ?? '')}` });
    }
    issues.push(...qualityScoreIssues(scores, designFixes));
  } catch (e: any) {
    review = `סקירת ה־QA לא הושלמה: ${e?.message ?? e}`;
  }
  const scoreNote = scores ? ` · ציונים: מקוריות ${scores.originality}, עיצוב ${scores.design}, שלמות ${scores.completeness}, אינטראקציה ${scores.interaction}, מובייל ${scores.mobile}` : '';
  review = `${review}${scoreNote}${review ? ' · ' : ''}בדיקת אבטחה: ${security.length ? `${security.length} ממצאים` : 'לא נמצאו בעיות'}`;
  const qaCompleted = !review.startsWith('סקירת ה־QA לא הושלמה');
  const scoresPass = !!scores && Object.values(scores).every((v) => v >= QUALITY_SCORE_BAR);
  const passed = qaCompleted && scoresPass && !issues.some((i) => i.severity === 'critical' || i.severity === 'major') && !!runtime?.done;
  const integrationGaps = (spec.external_requirements ?? []).map(String).filter(Boolean);
  return { passed, productionReady: passed && integrationGaps.length === 0, integrationGaps, issues, runtime, review, scores, designFixes, designAudit };
}

const MAX_FIX_ROUNDS = 2;

async function stopIfCancelled(deps: BuilderDeps, projectId: number): Promise<void> {
  if (await deps.isCancelled()) {
    await repo.updateBuilderProject(deps.db, projectId, { status: 'cancelled' });
    throw new Error('cancelled');
  }
}

async function testAndFix(deps: BuilderDeps, projectId: number, spec: Spec, files: GenFile[], cp: Checkpoint): Promise<{ files: GenFile[]; report: QaReport }> {
  let report = await runQa(deps, projectId, spec, files);
  await stopIfCancelled(deps, projectId);
  const scoreSummary = (r: QaReport) => r.scores
    ? ` [מקוריות ${r.scores.originality}, עיצוב ${r.scores.design}, שלמות ${r.scores.completeness}, אינטראקציה ${r.scores.interaction}, מובייל ${r.scores.mobile}]`
    : '';
  await deps.log(`בדיקות: ${report.passed ? 'עברו' : 'נכשלו'} (${report.issues.filter((i) => i.severity !== 'minor').length} בעיות משמעותיות)${scoreSummary(report)}`);
  let rounds = cp.fixRounds ?? 0;
  const previousRounds: FixRoundSummary[] = [];
  while (!report.passed && rounds < MAX_FIX_ROUNDS) {
    await stopIfCancelled(deps, projectId);
    rounds++;
    const majorIssues = report.issues.filter((i) => i.severity !== 'minor');
    const ctx: FixContext = {
      round: rounds,
      maxRounds: MAX_FIX_ROUNDS,
      review: report.review,
      scores: report.scores,
      designFixes: report.designFixes,
      designAudit: report.designAudit,
      previousRounds: previousRounds.slice(),
    };
    const elevating = needsDesignElevation(majorIssues, ctx);
    await deps.log(`סבב תיקון ${rounds} מתוך ${MAX_FIX_ROUNDS}${elevating ? ' (כולל שדרוג עיצוב ו־CSS)' : ''}`);
    previousRounds.push({ round: rounds - 1, scores: report.scores, summary: report.review, issueCount: majorIssues.length });
    files = await fixCode(deps, spec, files, majorIssues, undefined, ctx);
    await stopIfCancelled(deps, projectId);
    // Persist the repaired files before another potentially long QA run so an interruption cannot discard this fix.
    if (Number.isInteger(cp.version) && cp.version! > 0) {
      await repo.saveBuilderFiles(deps.db, projectId, cp.version!, files);
    }
    await deps.saveCheckpoint({ ...cp, fixRounds: rounds });
    report = await runQa(deps, projectId, spec, files);
    await deps.log(`בדיקות אחרי תיקון: ${report.passed ? 'עברו' : 'נכשלו'}${scoreSummary(report)}`);
  }
  return { files, report };
}

/** Full build: spec → code → test/fix → version 1 (or the next version). Resumes from the checkpoint. */
export async function buildApp(deps: BuilderDeps, projectId: number, cp: Checkpoint): Promise<QaReport> {
  const p = await repo.getBuilderProject(deps.db, projectId);
  if (!p) throw new Error('הפרויקט לא נמצא');
  if (cp.stage === 'done' && cp.report) return cp.report;

  let spec: Spec;
  if (cp.stage && cp.stage !== 'spec' && p.spec !== '{}') {
    spec = JSON.parse(p.spec);
  } else {
    await repo.updateBuilderProject(deps.db, projectId, { status: 'planning' });
    await deps.log('מנתח את סוג המוצר, קהל היעד והפעולה המרכזית — בלי תבנית קבועה');
    spec = await makeSpec(deps, p.description);
    await stopIfCancelled(deps, projectId);
    await deps.log('מעצב המוצר בונה שפה חזותית מקורית וקומפוזיציה ייחודית לכל מסך');
    const ui = await designUi(deps, spec);
    await stopIfCancelled(deps, projectId);
    spec = { ...spec, design: ui.design };
    await deps.log(`עיצוב: ${ui.note}`);
    await repo.updateBuilderProject(deps.db, projectId, { spec: JSON.stringify(spec), name: p.name === 'אפליקציה חדשה' ? spec.name : p.name });
    cp = { stage: 'code' };
    await deps.saveCheckpoint(cp);
    await deps.log(`תוכנית: ${spec.screens.length} מסכים, ${spec.success_criteria.length} קריטריוני הצלחה`);
  }
  await stopIfCancelled(deps, projectId);

  let version: number;
  let files: GenFile[];
  if (cp.stage === 'qa') {
    version = Number(cp.version);
    if (!Number.isInteger(version) || version < 1) throw new Error('נקודת החידוש של בדיקות האיכות חסרה מספר גרסה תקין');
    files = (await repo.listBuilderFiles(deps.db, projectId, version)).map(({ path, content }) => ({ path, content }));
    if (!files.length) throw new Error('לא נמצאו קובצי האפליקציה שנשמרו לפני בדיקות האיכות; יש להפעיל בנייה מחדש');
    await deps.log(`ממשיך מבדיקות האיכות של גרסה ${version} מהקבצים שכבר נשמרו`);
  } else {
    await repo.updateBuilderProject(deps.db, projectId, { status: 'coding' });
    await deps.log('כותב את קבצי האפליקציה');
    version = (p.current_version || 0) + 1;
    files = await generateCode(deps, spec);
    await stopIfCancelled(deps, projectId);
    await repo.saveBuilderFiles(deps.db, projectId, version, files);
    await deps.log(`נכתבו ${files.length} קבצים: ${files.map((f) => f.path).join(', ')}`);
    cp = { stage: 'qa', version, fixRounds: 0 };
    await deps.saveCheckpoint(cp);
  }

  await repo.updateBuilderProject(deps.db, projectId, { status: 'testing' });
  const out = await testAndFix(deps, projectId, spec, files, cp);
  await stopIfCancelled(deps, projectId);
  files = out.files;
  await repo.saveBuilderFiles(deps.db, projectId, version, files);
  await repo.updateBuilderProject(deps.db, projectId, { status: out.report.passed ? (out.report.productionReady ? 'ready' : 'needs_integration') : 'needs_fix', current_version: version });
  await deps.saveCheckpoint({ stage: 'done', version, report: out.report });
  return out.report;
}

/** Change request: new version from the current one, then test/fix. Resumes safely from its persisted checkpoint. */
export async function modifyApp(deps: BuilderDeps, projectId: number, request: string, checkpoint: Checkpoint = {}): Promise<QaReport> {
  const p = await repo.getBuilderProject(deps.db, projectId);
  if (!p || !p.current_version) throw new Error('אין גרסה קיימת לשנות');
  if (checkpoint.stage === 'done' && checkpoint.operation === 'modify' && checkpoint.report) return checkpoint.report;
  const resuming = checkpoint.operation === 'modify';
  if (resuming && checkpoint.request !== request) throw new Error('בקשת השינוי אינה תואמת לנקודת השמירה; השינוי לא חודש.');
  const baseVersion = resuming ? Number(checkpoint.baseVersion) : p.current_version;
  if (!Number.isInteger(baseVersion) || baseVersion < 1 || baseVersion !== p.current_version) {
    throw new Error('גרסת הבסיס השתנתה מאז נקודת השמירה; לא יידרס שינוי של משתמש אחר. יש ליצור בקשת שינוי חדשה.');
  }
  const version = resuming ? Number(checkpoint.version) : baseVersion + 1;
  if (!Number.isInteger(version) || version !== baseVersion + 1) throw new Error('נקודת החידוש של שינוי האפליקציה אינה מכילה מספר גרסה תקין');
  const spec: Spec = JSON.parse(p.spec);
  let next: GenFile[];
  let cp: Checkpoint;
  if (resuming && checkpoint.stage === 'qa') {
    next = (await repo.listBuilderFiles(deps.db, projectId, version)).map(({ path, content }) => ({ path, content }));
    if (!next.length) throw new Error('קובצי השינוי שנשמרו לפני בדיקות האיכות חסרים; לא ניתן להמשיך בבטחה.');
    cp = checkpoint;
    await deps.log(`ממשיך בדיקות שינוי בגרסה ${version} מהקבצים שנשמרו`);
  } else {
    const files = (await repo.listBuilderFiles(deps.db, projectId, baseVersion)).map(({ path, content }) => ({ path, content }));
    if (!files.length) throw new Error('קובצי גרסת הבסיס חסרים; השינוי לא התחיל.');
    await repo.updateBuilderProject(deps.db, projectId, { status: 'coding' });
    await deps.log(`מבצע שינוי: ${request}`);
    await deps.saveCheckpoint({ operation: 'modify', stage: 'modify_code', version, baseVersion, request, fixRounds: 0 });
    next = await fixCode(deps, spec, files, [], request);
    await stopIfCancelled(deps, projectId);
    // Persist the new version before any QA call so a restart never loses a completed code-generation step.
    await repo.saveBuilderFiles(deps.db, projectId, version, next);
    cp = { operation: 'modify', stage: 'qa', version, baseVersion, request, fixRounds: 0 };
    await deps.saveCheckpoint(cp);
  }
  await repo.updateBuilderProject(deps.db, projectId, { status: 'testing' });
  const out = await testAndFix(deps, projectId, spec, next, cp);
  await stopIfCancelled(deps, projectId);
  next = out.files;
  await repo.saveBuilderFiles(deps.db, projectId, version, next);
  await repo.updateBuilderProject(deps.db, projectId, { status: out.report.passed ? (out.report.productionReady ? 'ready' : 'needs_integration') : 'needs_fix', current_version: version });
  await deps.saveCheckpoint({ operation: 'modify', stage: 'done', version, baseVersion, request, report: out.report });
  return out.report;
}
