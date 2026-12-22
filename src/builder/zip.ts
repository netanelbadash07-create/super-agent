import JSZip from 'jszip';
import type { GenFile } from './files';

/** Full project as a ZIP (base64), with a README in Hebrew. */
export async function zipProject(name: string, version: number, files: GenFile[], specJson: string): Promise<string> {
  const zip = new JSZip();
  const root = zip.folder(safeName(name))!;
  for (const f of files) root.file(f.path, f.content);
  root.file('spec.json', specJson);
  let externalRequirements: string[] = [];
  try {
    const spec = JSON.parse(specJson);
    externalRequirements = Array.isArray(spec?.external_requirements)
      ? spec.external_requirements.map((x: unknown) => String(x).trim()).filter(Boolean)
      : [];
  } catch { /* the original spec file is still included for inspection */ }
  const integrationStatus = [
    '# מצב אינטגרציות',
    '',
    '**סוג חבילה: אפליקציה מקומית בלבד.**',
    '',
    '- הנתונים נשמרים בדפדפן במכשיר שבו פותחים את האפליקציה.',
    '- אין סנכרון ענן או מסד נתונים מרוחק בחבילה הזו.',
    '- לא נוצרו אוטומטית מערכת משתמשים, הרשאות שרת, תשלומים או API חיצוני.',
    '- אין להכניס מפתחות סודיים לקובצי HTML או JavaScript בצד הלקוח.',
    '',
    ...(externalRequirements.length
      ? ['## חיבורים שנדרשים ועדיין לא כלולים', '', ...externalRequirements.map((x) => `- ${x}`), '', 'יש להשלים ולאמת את החיבורים האלה בצד שרת לפני שימוש בנתונים אמיתיים או פרסום כמוצר production.']
      : ['## דרישות חיצוניות', '', 'לא הוגדרו דרישות חיצוניות באפיון. החבילה עדיין מקומית ואינה כוללת backend.']),
    '',
  ].join('\n');
  root.file('INTEGRATION_STATUS.md', integrationStatus);
  root.file('README.md', `# ${name}\n\nגרסה ${version}, נוצרה ב־SUPER AGENT.\n\n## איך מריצים\nפותחים את index.html בדפדפן. אין צורך בהתקנה או באינטרנט.\nהנתונים נשמרים בדפדפן (localStorage) ואינם מסתנכרנים בין מכשירים.\n\n## מגבלות חבילה\nזו גרסה מקומית. אין backend, מסד נתונים מרוחק, התחברות משתמשים או תשלומים. אם נדרשים חיבורים חיצוניים, קראו את INTEGRATION_STATUS.md לפני שימוש במידע אמיתי.\n\n## קבצים\n${files.map((f) => `- ${f.path}`).join('\n')}\n- INTEGRATION_STATUS.md\n`);
  return zip.generateAsync({ type: 'base64', compression: 'DEFLATE' });
}

export function safeName(s: string): string {
  return (s.replace(/[^\p{L}\p{N}_ -]/gu, '').trim().replace(/\s+/g, '-') || 'app').slice(0, 40);
}
