import * as repo from '../src/db/repo';
import { testDb } from './helpers';
import { chartSvg, chartProblem, chartLines, chartDataUrl } from '../src/lib/chart';

const spec = { type: 'bar' as const, title: 'הכנסות לפי חודש', labels: ['ינואר', 'פברואר', 'מרץ'], values: [1200, 3400.5, -300], unit: '₪' };

test('chart checks catch bad input', () => {
  expect(chartProblem(spec)).toBeNull();
  expect(chartProblem({ ...spec, values: [1, 2] })).toContain('אותו מספר');
  expect(chartProblem({ ...spec, type: 'pie' })).toContain('שליליים');
  expect(chartProblem({ ...spec, values: [1, NaN, 2] })).toContain('מספרים');
  expect(chartProblem({ ...spec, type: 'radar' as any })).toContain('סוג');
});

test('bar, line and pie draw real SVG with the labels and values, escaped', () => {
  for (const type of ['bar', 'line', 'pie'] as const) {
    const s = chartSvg({ ...spec, type, values: type === 'pie' ? [1, 2, 3] : spec.values, labels: ['א<b>', 'ב', 'ג'] });
    expect(s.startsWith('<svg')).toBe(true);
    expect(s).toContain('הכנסות לפי חודש');
    expect(s).toContain('א&lt;b&gt;');
    expect(s).not.toContain('<b>');
  }
  expect(chartSvg(spec)).toContain('>3,400.5<');
  expect(chartLines(spec)).toEqual(['ינואר: 1,200 ₪', 'פברואר: 3,400.5 ₪', 'מרץ: -300 ₪']);
  expect(Buffer.from(chartDataUrl(spec).split(',')[1], 'base64').toString('utf8')).toContain('הכנסות לפי חודש');
});

test('create_chart saves it; Excel gets the numbers, PDF the drawing, slides the numbers', async () => {
  const JSZip = require('jszip');
  const { TOOL_MAP } = require('../src/agent/tools');
  const { exportDocument } = require('../src/core/exportDoc');
  const db = await testDb();
  const ctx: any = { db, device: {}, engine: () => null, runId: null };
  const r = await TOOL_MAP.create_chart.execute({ title: 'שעות מסך', type: 'line', labels: ['א', 'ב'], values: [3, 5], unit: 'שעות' }, ctx);
  expect(r.ok && r.verified).toBe(true);
  expect((await TOOL_MAP.create_chart.execute({ title: 'x', type: 'pie', labels: ['א'], values: [-1] }, ctx)).ok).toBe(false);
  const chart = (await repo.getDocument(db, r.data.id))!;
  const files: Record<string, string> = {}; let html = '';
  const device: any = { writeFile: async (n: string, c: string) => { files[n] = c; return n; }, fileExists: async () => true, htmlToPdf: async (h: string) => { html = h; return 'x.pdf'; } };
  await exportDocument(device, chart, 'xlsx');
  const x = await JSZip.loadAsync(files['שעות מסך.xlsx'], { base64: true });
  const sheet = await x.file('xl/worksheets/sheet1.xml').async('string');
  expect(sheet).toContain('שעות');
  expect(sheet).toMatch(/<v>5<\/v>|>5</);
  await exportDocument(device, chart, 'pdf');
  expect(html).toContain('src="data:image/svg+xml;base64,');
  const deck = await repo.createDocument(db, 'מצגת', 'md', `# פתיחה\n- שלום\n---\n# מסך\n![שעות](doc:${chart.id})`);
  await exportDocument(device, deck, 'pptx', (id: number) => repo.getDocument(db, id));
  const p = await JSZip.loadAsync(files['מצגת.pptx'], { base64: true });
  expect(await p.file('ppt/slides/slide3.xml').async('string')).toContain('ב: 5 שעות');
  expect((await TOOL_MAP.update_document.execute({ id: chart.id, content: 'לא JSON' }, ctx)).ok).toBe(false);
});
