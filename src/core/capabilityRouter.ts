export type CapabilityClass = 'builders' | 'creators' | 'doers' | 'info';

export interface CapabilityRoute {
  primary: CapabilityClass;
  secondary: CapabilityClass[];
  freeForm: true;
  requiresApproval: boolean;
  reasonHe: string;
}

const BUILD_RE = /(בנה|לבנות|תבנה|אפליקצי|אתר|קוד|סקריפט|טופס|דשבורד|פרויקט|קומפוננט|בונה|build|app|website|code|script|api|component|fix|bug|patch)/i;
const CREATE_RE = /(צור|ליצור|תצור|תייצר|צייר|תמונה|וידאו|קליפ|סרטון|שיר|מוזיק|קול|דיבור|פודקאסט|לוגו|עיצוב|אייקון|איור|כתוב|מאמר|פוסט|תסריט|create|generate|image|video|music|audio|voice|tts|logo|design|write|story)/i;
const DO_RE = /(פתח|תפתח|שלח|תשלח|התקשר|חייג|תזכורת|יומן|פגישה|מחק|תמחק|הפעל|כבה|נווט|סע|שמור|הורד|העלה|סרוק|תשלום|שלם|send|open|call|remind|schedule|delete|toggle|navigate|download|upload|buy|pay|book|install)/i;
const SENSITIVE_RE = /(שלח|תשלח|מחק|תמחק|שלם|תשלום|קנה|העבר|סיסמ|הרשאה|התקן|הסר|send|delete|remove|pay|buy|transfer|password|permission|install|uninstall)/i;

/**
 * ניתוב פתוח לכל בקשה חופשית — בלי רשימה סגורה ובלי תבניות.
 * שכבות מידע (info) נשארות מאחור ואינן נספרות כבונים, יוצרים או עושים.
 */
export function routeAnyRequest(prompt: string): CapabilityRoute {
  const p = prompt.trim();
  const hits: CapabilityClass[] = [];
  // מדיה/תוכן מפורש (תמונה, לוגו, וידאו) גובר על מילים כלליות כמו 'פרויקט'
  const strongCreate = /(תמונה|לוגו|וידאו|קליפ|סרטון|שיר|מוזיק|פודקאסט|אייקון|איור|image|video|music|logo)/i.test(p);
  if (strongCreate) { hits.push('creators'); if (BUILD_RE.test(p)) hits.push('builders'); }
  else { if (BUILD_RE.test(p)) hits.push('builders'); if (CREATE_RE.test(p)) hits.push('creators'); }
  if (DO_RE.test(p)) hits.push('doers');

  const requiresApproval = SENSITIVE_RE.test(p);

  if (hits.length === 0) {
    return {
      primary: 'info',
      secondary: [],
      freeForm: true,
      requiresApproval: false,
      reasonHe: 'שאילתת מידע/עיון חופשית — מועברת לשכבת מידע.',
    };
  }

  const [primary, ...secondary] = hits;
  const labels: Record<CapabilityClass, string> = {
    builders: 'בונה (יצירת קוד/מוצר חופשי)',
    creators: 'יוצר (תוכן/מדיה/קול חופשי)',
    doers: 'עושה (ביצוע פעולה בטלפון/אפליקציה)',
    info: 'מידע',
  };

  return {
    primary,
    secondary,
    freeForm: true,
    requiresApproval,
    reasonHe: requiresApproval
      ? `בקשה חופשית (${labels[primary]}) — כוללת פעולה רגישה ותעצור לאישורך.`
      : `בקשה חופשית (${labels[primary]}) — מוכנה לביצוע ללא תבנית סגורה.`,
  };
}
