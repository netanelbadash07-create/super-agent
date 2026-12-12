import JSZip from 'jszip';
import type { GenFile } from './files';

/** Full project as a ZIP (base64), with a README in Hebrew. */
export async function zipProject(name: string, version: number, files: GenFile[], specJson: string): Promise<string> {
  const zip = new JSZip();
  const root = zip.folder(safeName(name))!;
  for (const f of files) root.file(f.path, f.content);
  root.file('spec.json', specJson);
  root.file('README.md', `# ${name}\n\nגרסה ${version}, נוצרה ב־SUPER AGENT.\n\n## איך מריצים\nפותחים את index.html בדפדפן. אין צורך בהתקנה או באינטרנט.\nהנתונים נשמרים בדפדפן (localStorage).\n\n## קבצים\n${files.map((f) => `- ${f.path}`).join('\n')}\n`);
  return zip.generateAsync({ type: 'base64', compression: 'DEFLATE' });
}

export function safeName(s: string): string {
  return (s.replace(/[^\p{L}\p{N}_ -]/gu, '').trim().replace(/\s+/g, '-') || 'app').slice(0, 40);
}
