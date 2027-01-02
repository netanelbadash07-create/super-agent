import * as fs from 'fs';
import { runtimeIssues } from '../src/builder/files';
import { runQa, withLayoutGuard } from '../src/builder/pipeline';

test('the critic sees a long file whole, not cut in the middle', async () => {
  let prompt = '';
  const engine: any = () => ({ models: [], generate: async (r: any) => { prompt = r.contents[0].parts[0].text; return { text: '{"summary":"ok","issues":[]}' }; } });
  const long = `/*${'x'.repeat(60000)}*/\nconst END_OF_FILE_MARK = 1;`;
  await runQa({ engine, log: async () => {}, runtimeTest: async () => null } as any, 1, { screens: [], data: [], success_criteria: [] } as any, [{ path: 'index.html', content: '<html lang="he" dir="rtl"></html>' }, { path: 'app.js', content: long }]);
  expect(prompt).toContain('END_OF_FILE_MARK');
});

test('generated styles get the phone layout floor once, and the app design stays after it', () => {
  const [css] = withLayoutGuard(withLayoutGuard([{ path: 'styles.css', content: 'body{margin:0}' }]));
  expect(css.content.split('sa-layout-guard')).toHaveLength(2);
  expect(css.content.endsWith('body{margin:0}')).toBe(true);
  // A row of fixed min-width cards must not push a 360px phone sideways.
  expect(css.content).toContain('@media (max-width:480px){body *{min-width:0!important');
  expect(css.content).toContain('overflow-x:clip');
});

test('content cut off on a phone is a major issue even when scrollWidth reports no overflow', () => {
  const base: any = { done: true, textLength: 100, buttons: 1, errors: [], consoleErrors: [], clicked: 0, effectiveClicks: 0, inertButtons: 0, actionEffects: 0, inputs: 0, forms: 0, storageWrites: 0, horizontalOverflow: false, viewportWidth: 360 };
  expect(runtimeIssues({ ...base, clippedElements: ['p.wide (160px)'] }).some((i) => i.severity === 'major' && i.message.includes('תוכן חתוך'))).toBe(true);
});

test("app code never uses Node's Buffer, which the browser and React Native lack", () => {
  const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
  expect([...walk('src'), ...walk('app')].filter((f) => /\bBuffer\./.test(fs.readFileSync(f, 'utf8')))).toEqual([]);
});
