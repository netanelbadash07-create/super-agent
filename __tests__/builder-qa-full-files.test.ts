import { runQa } from '../src/builder/pipeline';

test('the critic sees a long file whole, not cut in the middle', async () => {
  let prompt = '';
  const engine: any = () => ({ models: [], generate: async (r: any) => { prompt = r.contents[0].parts[0].text; return { text: '{"summary":"ok","issues":[]}' }; } });
  const long = `/*${'x'.repeat(60000)}*/\nconst END_OF_FILE_MARK = 1;`;
  await runQa({ engine, log: async () => {}, runtimeTest: async () => null } as any, 1, { screens: [], data: [], success_criteria: [] } as any, [{ path: 'index.html', content: '<html lang="he" dir="rtl"></html>' }, { path: 'app.js', content: long }]);
  expect(prompt).toContain('END_OF_FILE_MARK');
});
