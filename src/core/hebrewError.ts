/** Every error shown to the user is Hebrew. Raw provider/OS messages stay in logs only. */
const RULES: [RegExp, string][] = [
  [/רימון/, 'שירות התמונות חסום כנראה בסינון. אפשר לבקש מרימון לפתוח את הכתובת.'],
  [/network request failed|failed to fetch|load failed|unreachable|econn|enotfound|socket/i, 'אין חיבור לרשת כרגע. בדקו את החיבור ונסו שוב.'],
  [/timeout|timed out|abort/i, 'הבקשה לקחה יותר מדי זמן. נסו שוב.'],
  [/api key|apikey|unauthorized|401|403|permission denied|forbidden/i, 'המפתח או ההרשאה נדחו. בדקו את המפתח בהגדרות.'],
  [/rate limit|429|quota|too many requests/i, 'השירות עמוס או שהמכסה נגמרה. נסו שוב מאוחר יותר.'],
  [/bad_key|invalid.*key/i, 'מפתח לא תקין.'],
  [/no such function|does not exist|pgrst202/i, 'הפעולה עוד לא הופעלה בשרת. ייתכן שצריך להריץ מיגרציה.'],
  [/run not found/i, 'הריצה לא נמצאה.'],
  [/not found|404/i, 'לא נמצא מה שחיפשנו.'],
  [/db not ready|database.*not/i, 'מסד הנתונים עוד לא מוכן. נסו שוב בעוד רגע.'],
  [/request too long|too large|413/i, 'הבקשה ארוכה מדי לשירות. קצרו ונסו שוב.'],
  [/unknown provider/i, 'ספק לא מוכר. בדקו את ההגדרות.'],
  [/unsupported cloud rpc|cloud not configured|not configured/i, 'הענן עוד לא חובר.'],
  [/no secure random/i, 'המכשיר לא סיפק מקור אקראי בטוח.'],
];

export function hebrewError(e: unknown): string {
  const anyE: any = e as any;
  if (anyE?.hebrew) return String(anyE.hebrew);
  const raw = String(anyE?.message ?? e ?? '').trim();
  if (!raw) return 'משהו נכשל. נסו שוב.';
  for (const [re, he] of RULES) if (re.test(raw)) return he;
  // Do not leak raw provider/OS text when it is mixed with Hebrew (for example a Hebrew prefix plus an English stack message).
  if (/[\u0590-\u05FF]/.test(raw) && !/[A-Za-z]{2,}/.test(raw)) return raw;
  return 'משהו נכשל. נסו שוב, ואם זה חוזר, בדקו את ההגדרות.';
}
