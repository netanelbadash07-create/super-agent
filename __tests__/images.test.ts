import * as repo from '../src/db/repo';
import { testDb } from './helpers';
import { bytesToBase64 } from '../src/lib/b64';
import { generateImage, imageUrl } from '../src/core/images';

const png = new Uint8Array(2000).map((_, i) => i % 256);
const fakeFetch = (mime: string, status = 200, body: Uint8Array = png) => (async () => ({ ok: status < 400, status, headers: { get: () => mime }, arrayBuffer: async () => body.buffer })) as any;

test('base64 matches the standard encoding', () => {
  const s = 'SUPER AGENT ✓';
  const bytes = new TextEncoder().encode(s);
  expect(bytesToBase64(bytes)).toBe(Buffer.from(s).toString('base64'));
  expect(bytesToBase64(new Uint8Array([1, 2]))).toBe('AQI=');
  expect(bytesToBase64(png)).toBe(Buffer.from(png).toString('base64'));
});

test('image address is the free service, with the size asked for', () => {
  const u = imageUrl('a red bicycle', 1280, 720);
  expect(u.startsWith('https://image.pollinations.ai/prompt/a%20red%20bicycle?')).toBe(true);
  expect(u).toContain('width=1280');
  expect(u).toContain('height=720');
});

test('a filter block page or an error is explained, not saved as a picture', async () => {
  await expect(generateImage('x', { fetchImpl: fakeFetch('text/html') })).rejects.toThrow('רימון');
  await expect(generateImage('x', { fetchImpl: fakeFetch('image/png', 502) })).rejects.toThrow('502');
  await expect(generateImage('x', { fetchImpl: fakeFetch('image/png', 200, new Uint8Array(10)) })).rejects.toThrow('ריקה');
  await expect(generateImage('  ')).rejects.toThrow('תיאור');
});

test('create_image saves the picture; text tools leave it alone; search skips its data', async () => {
  const { TOOL_MAP } = require('../src/agent/tools');
  const db = await testDb();
  const ctx: any = { db, device: {}, engine: () => null, runId: null, fetchImpl: fakeFetch('image/png') };
  const r = await TOOL_MAP.create_image.execute({ title: 'אופניים', prompt: 'a red bicycle', shape: 'wide' }, ctx);
  expect(r.ok && r.verified).toBe(true);
  const id = r.data.id;
  const d = await repo.getDocument(db, id);
  expect(d!.format).toBe('image');
  expect(d!.content.startsWith('data:image/png;base64,')).toBe(true);
  const read = await TOOL_MAP.read_document.execute({ id }, ctx);
  expect(JSON.stringify(read.data)).not.toContain('base64');
  expect((await TOOL_MAP.export_document.execute({ id, as: 'pdf' }, ctx)).ok).toBe(false);
  expect((await TOOL_MAP.update_document.execute({ id, content: 'x' }, ctx)).ok).toBe(false);
  expect(await repo.searchDocuments(db, 'AAEC')).toHaveLength(0);
  expect(await repo.searchDocuments(db, 'אופניים')).toHaveLength(1);
});

test('a picture from the file center lands on its slide and in the PDF, and Word gets its description', async () => {
  const JSZip = require('jszip');
  const { exportDocument } = require('../src/core/exportDoc');
  const { slidesFromMarkdown, checkOfficeFile } = require('../src/lib/office');
  const { markdownToHtml } = require('../src/lib/markdown');
  const db = await testDb();
  const pic = await repo.createDocument(db, 'לוגו', 'image', `data:image/png;base64,${bytesToBase64(png)}`);
  const md = `# פתיחה\n- מטרה\n---\n# המוצר\n![המוצר שלנו](doc:${pic.id})\n- נקודה אחת\n---\n# סיום\n- תודה`;
  const s = slidesFromMarkdown(md);
  expect(s[1]).toMatchObject({ title: 'המוצר', bullets: ['נקודה אחת'], imageRef: pic.id });
  const files: Record<string, string> = {};
  let html = '';
  const device: any = { writeFile: async (n: string, c: string) => { files[n] = c; return n; }, fileExists: async () => true, htmlToPdf: async (h: string) => { html = h; return 'x.pdf'; } };
  const d = await repo.createDocument(db, 'מצגת', 'md', md);
  const r = await exportDocument(device, d, 'pptx', (id: number) => repo.getDocument(db, id));
  expect(r.verified).toBe(true);
  const zip = await JSZip.loadAsync(files['מצגת.pptx'], { base64: true });
  expect(Object.keys(zip.files)).toContain('ppt/media/image3.png');
  expect(await zip.file('ppt/slides/slide3.xml').async('string')).toContain('<p:pic>');
  expect(await zip.file('ppt/slides/_rels/slide3.xml.rels').async('string')).toContain('../media/image3.png');
  expect(await zip.file('ppt/slides/slide2.xml').async('string')).not.toContain('<p:pic>');
  expect((await checkOfficeFile(files['מצגת.pptx'], 'pptx')).ok).toBe(true);
  await exportDocument(device, d, 'pdf', (id: number) => repo.getDocument(db, id));
  expect(html).toContain('<img alt="המוצר שלנו" src="data:image/png;base64,');
  await exportDocument(device, d, 'docx', (id: number) => repo.getDocument(db, id));
  const docx = await JSZip.loadAsync(files['מצגת.docx'], { base64: true });
  expect(await docx.file('word/document.xml').async('string')).toContain('תמונה: המוצר שלנו');
  expect(markdownToHtml('![x](javascript:alert(1))')).not.toContain('<img');
});

test('picture size is read from the file so it keeps its shape on a slide', () => {
  const { imageSize, fitBox } = require('../src/lib/office');
  const pngHead = Buffer.from('89504e470d0a1a0a0000000d4948445200000500000002d008020000', 'hex'); // 1280x720
  expect(imageSize(pngHead.toString('base64'))).toEqual({ w: 1280, h: 720 });
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0xe0, 0x02, 0x80, 0x03, 0, 0, 0, 0, 0, 0]);
  expect(imageSize(jpg.toString('base64'))).toEqual({ w: 640, h: 480 });
  expect(imageSize('bm90IGFuIGltYWdl')).toBeNull();
  expect(fitBox({ w: 1280, h: 720 }, 0, 0, 1000, 1000)).toEqual({ x: 0, y: 219, w: 1000, h: 563 });
});

describe('short videos', () => {
  const v = require('../src/core/video');
  test('storyboard: lengths kept within the limit, colors checked, scenes need text', () => {
    const sb = v.parseStoryboard(JSON.stringify({ title: 'פרחים', palette: { bg: 'red', fg: '#ffffff' }, scenes: [...Array(12)].map((_, i) => ({ text: `סצנה ${i}`, imagePrompt: 'flowers', seconds: 9 })).concat([{ text: '', imagePrompt: '', seconds: 1 }]) }));
    expect(sb.scenes).toHaveLength(12);
    expect(v.totalSeconds(sb)).toBeLessThanOrEqual(60);
    expect(sb.palette.bg).toBe('#0f172a');
    expect(v.parseStoryboard('{"scenes": []}')).toBeNull();
  });
  test('no model: the video is built from her own description', async () => {
    const engine = { generate: async () => { throw Object.assign(new Error('x'), { hebrew: 'אין חיבור' }); } };
    const r = await v.planVideo(engine, 'פתיחת חנות. מבצע לחג! בואו לבקר', 20);
    expect(r.storyboard.scenes.map((s: any) => s.text)).toEqual(['פתיחת חנות.', 'מבצע לחג!', 'בואו לבקר']);
    expect(r.note).toContain('ישר מהתיאור');
  });
  test('player page carries the scenes and can record', () => {
    const sb = v.fallbackStoryboard('שלום עולם', 10);
    sb.scenes[0].imageId = 7;
    const html = v.videoPlayerHtml(sb, { 7: 'data:image/png;base64,AAAA' });
    expect(html).toContain('MediaRecorder');
    expect(html).toContain('data:image/png;base64,AAAA');
    expect(html).not.toContain('</script><script');
  });
  test('pictures: one per scene, waiting between them, stopping when the service is blocked', async () => {
    const sb = v.fallbackStoryboard('א. ב. ג', 12);
    const waits: number[] = [];
    let n = 0;
    const r = await v.addScenePictures(sb, async () => { n++; if (n === 2) throw new Error('שירות התמונות חסום כנראה בסינון'); return 100 + n; }, { waitMs: 46000, sleep: async (ms: number) => { waits.push(ms); } });
    expect(r.added).toBe(1);
    expect(r.storyboard.scenes[0].imageId).toBe(101);
    expect(r.storyboard.scenes[1].imageId).toBeNull();
    expect(waits).toEqual([46000]);
    expect(r.failed[0]).toContain('חסום');
  });
});
