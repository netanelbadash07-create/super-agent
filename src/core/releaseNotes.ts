// What each version added, shown once in "מה חדש" after an update.
export const RELEASE_NOTES: Record<string, string[]> = {
  '1.5.1': ['אם מודל AI נכשל, הסוכן עובר לבא בתור, ובסוף מסביר מה קרה בכל אחד.', 'הסבר מיוחד לסינון רימון, עם הכתובות שצריך לפתוח.'],
  '1.6.0': ['שליטה בטלפון: קריאת המסך, פתיחת אפליקציות, לחיצה, הקלדה וגלילה, כל לחיצה באישורך. מפעילים בהגדרות › שליטה בטלפון.', 'סיכום "מה חדש" בכל פתיחה.'],
  '1.6.1': ['סבב רקע בערך כל 15 דקות גם כשהאפליקציה סגורה: אוטומציות, גיבוי לענן וזמן מסך.', 'זמן מסך וסיכום התראות, אחרי שמפעילים את הגישה בהגדרות › שליטה בטלפון.', 'קריאת היומן של הטלפון, ומרחבים לפרויקטים (אישי, עבודה ועוד).'],
  '1.6.2': ['תמונות במרכז הקבצים: ייבוא מהגלריה, ויצירת תמונה מתיאור בחינם.', 'מצגות מעוצבות יותר: תמונה בשקופית, קו הדגשה ומספרי שקופיות. תמונה נכנסת גם ל־PDF.', 'מנהל המשימות: "מה עכשיו" בראש מסך המשימות, ומשימה לא מתחילה לפני שהמשימות שהיא תלויה בהן הסתיימו.'],
  '1.6.3': ['תרשימים: עמודות, קו ועוגה מהמספרים שלך. מופיעים במרכז הקבצים, ב־PDF כציור, ב־Excel כטבלה ובשקופית.'],
};

const parts = (v: string) => v.split('.').map((x) => parseInt(x, 10) || 0);
export function newer(a: string, b: string): boolean {
  const x = parts(a), y = parts(b);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

/** Notes for every version after `from` up to and including `to`, oldest first. */
export function notesBetween(from: string, to: string): string[] {
  return Object.keys(RELEASE_NOTES).filter((v) => newer(v, from) && !newer(v, to)).sort((a, b) => (newer(a, b) ? 1 : -1)).flatMap((v) => RELEASE_NOTES[v]);
}
