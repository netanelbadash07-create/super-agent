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
  await expect(generateImage('x', { fetchImpl: fakeFetch('text/html') })).rejects.toThrow('לא הצלחתי ליצור תמונה');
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

describe('live AI video & word-based image editing', () => {
  const { generateLiveVideo, nativeVideoPlayerHtml, isValidVideoBytes } = require('../src/core/video');
  const { editImage } = require('../src/core/images');
  const { TOOL_MAP } = require('../src/agent/tools');
  const { isVideoDataUrl } = require('../src/lib/b64');

  const fakeMp4 = (() => {
    const b = new Uint8Array(8000);
    b[4] = 0x66; b[5] = 0x74; b[6] = 0x79; b[7] = 0x70;
    return b;
  })();

  test('isValidVideoBytes accepts real MP4/WebM headers and rejects HTML or tiny payloads', () => {
    expect(isValidVideoBytes(fakeMp4)).toBe(true);
    expect(isValidVideoBytes(new TextEncoder().encode('<html>blocked</html>'))).toBe(false);
    expect(isValidVideoBytes(new Uint8Array(200))).toBe(false);
  });

  test('generateLiveVideo fails over automatically across free providers and returns playable binary MP4', async () => {
    const calls: string[] = [];
    const fetchImpl: any = async (url: string) => {
      calls.push(url);
      if (url.includes('gen.pollinations.ai')) return { ok: false, status: 429, headers: { get: () => 'application/json' }, arrayBuffer: async () => new ArrayBuffer(0) };
      if (url.endsWith('/gradio_api/call/text_to_video')) return { ok: true, status: 200, json: async () => ({ event_id: 'ev123' }) };
      if (url.includes('/gradio_api/call/text_to_video/ev123')) return { ok: true, status: 200, text: async () => 'event: complete\ndata: [{"video":{"url":"https://lightricks-ltx-video-distilled.hf.space/gradio_api/file=/tmp/out.mp4"}}]\n' };
      if (url.endsWith('/tmp/out.mp4')) return { ok: true, status: 200, headers: { get: () => 'video/mp4' }, arrayBuffer: async () => fakeMp4.buffer };
      return { ok: false, status: 404, headers: { get: () => 'text/plain' }, arrayBuffer: async () => new ArrayBuffer(0) };
    };
    const r = await generateLiveVideo('A red paper boat sailing across a puddle', {
      fetchImpl,
      providers: [{ id: 'pollinations_key', key: 'sk_test_key_123456' }],
    });
    expect(r.mime).toBe('video/mp4');
    expect(r.source).toBe('LTX-Video Free');
    expect(isVideoDataUrl(r.dataUrl)).toBe(true);
    expect(r.bytes).toBe(fakeMp4.length);
    expect(calls.some((u) => u.includes('gen.pollinations.ai'))).toBe(true);
    expect(calls.some((u) => u.includes('gradio_api/call/text_to_video'))).toBe(true);
  });

  test('nativeVideoPlayerHtml renders big HTML5 video player and never dumps invalid blob text', () => {
    const validUrl = `data:video/mp4;base64,${bytesToBase64(fakeMp4)}`;
    const html = nativeVideoPlayerHtml(validUrl, 'סירת נייר');
    expect(html).toContain('<video id="v" controls playsinline');
    expect(html).toContain('data:video/mp4;base64,');
    const badHtml = nativeVideoPlayerHtml('blob:https://evil.example/raw-text', 'פגום');
    expect(badHtml).not.toContain('blob:https://evil.example');
  });

  test('create_video requires external-provider approval, saves live MP4, and read_document never leaks base64 blob', async () => {
    expect(TOOL_MAP.create_video.risk).toBe('approval');
    expect(TOOL_MAP.create_image.risk).toBe('approval');
    expect(TOOL_MAP.edit_image.risk).toBe('approval');
    const db = await testDb();
    const fetchImpl: any = async (url: string) => {
      if (url.endsWith('/gradio_api/call/text_to_video')) return { ok: true, status: 200, json: async () => ({ event_id: 'ev9' }) };
      if (url.includes('/gradio_api/call/text_to_video/ev9')) return { ok: true, status: 200, text: async () => 'event: complete\ndata: [{"video":{"url":"https://lightricks-ltx-video-distilled.hf.space/gradio_api/file=/tmp/v9.mp4"}}]\n' };
      return { ok: true, status: 200, headers: { get: () => 'video/mp4' }, arrayBuffer: async () => fakeMp4.buffer };
    };
    const ctx: any = { db, device: {}, engine: () => null, runId: null, fetchImpl };
    const created = await TOOL_MAP.create_video.execute({ title: 'סירת נייר', description: 'red paper boat' }, ctx);
    expect(created.ok && created.verified).toBe(true);
    expect(created.data.mode).toBe('live_ai');
    const read = await TOOL_MAP.read_document.execute({ id: created.data.id }, ctx);
    expect(read.ok).toBe(true);
    expect(JSON.stringify(read.data)).not.toContain('base64');
  });

  test('editImage and edit_image tool edit an existing picture from words at zero cost', async () => {
    const db = await testDb();
    const orig = await repo.createDocument(db, 'ספרייה בירושלים', 'image', `data:image/png;base64,${bytesToBase64(png)}`);
    const seenUrls: string[] = [];
    const fetchImpl: any = async (url: string) => {
      seenUrls.push(url);
      return { ok: true, status: 200, headers: { get: () => 'image/jpeg' }, arrayBuffer: async () => png.buffer };
    };
    const edited = await editImage('הפוך ללילה עם כוכבים', { baseDescription: 'ספרייה בירושלים', fetchImpl, providers: [] });
    expect(edited.mime).toBe('image/jpeg');
    expect(seenUrls[0]).toContain('image.pollinations.ai');
    const ctx: any = { db, device: {}, engine: () => null, runId: null, fetchImpl };
    const r = await TOOL_MAP.edit_image.execute({ id: orig.id, instruction: 'שמי לילה וגחליליות' }, ctx);
    expect(r.ok && r.verified).toBe(true);
    const saved = await repo.getDocument(db, r.data.id);
    expect(saved!.format).toBe('image');
    expect(saved!.content.startsWith('data:image/jpeg;base64,')).toBe(true);
  });

  test('isValidImageBytes validates real PNG/JPEG/WebP signatures and rejects HTML/tiny payloads', () => {
    const { isValidImageBytes } = require('../src/core/images');
    const validPng = new Uint8Array(2000);
    validPng.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    const validJpg = new Uint8Array(2000);
    validJpg.set([0xff, 0xd8, 0xff, 0xe0], 0);
    const validWebp = new Uint8Array(2000);
    validWebp.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50], 0);
    expect(isValidImageBytes(validPng)).toBe(true);
    expect(isValidImageBytes(validJpg)).toBe(true);
    expect(isValidImageBytes(validWebp)).toBe(true);
    expect(isValidImageBytes(new TextEncoder().encode('<html>blocked</html>'))).toBe(false);
    expect(isValidImageBytes(new Uint8Array(200))).toBe(false);
  });

  test('editImage performs real keyless image-to-image upload and fails over automatically from FLUX.1-Kontext to Qwen-Image-Edit', async () => {
    const validPng = new Uint8Array(2400);
    validPng.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    const validWebp = new Uint8Array(2600);
    validWebp.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50], 0);
    const beforeDataUrl = `data:image/png;base64,${bytesToBase64(validPng)}`;
    const calls: string[] = [];
    const fetchImpl: any = async (url: string) => {
      calls.push(url);
      if (url.includes('flux-1-kontext-dev')) {
        return { ok: false, status: 503, headers: { get: () => 'text/plain' }, text: async () => 'busy', json: async () => ({}) };
      }
      if (url.includes('qwen-image-edit') && url.endsWith('/gradio_api/upload')) {
        return { ok: true, status: 200, json: async () => ['/tmp/gradio/in.png'] };
      }
      if (url.includes('qwen-image-edit') && url.endsWith('/gradio_api/call/infer')) {
        return { ok: true, status: 200, json: async () => ({ event_id: 'ev-qwen-1' }) };
      }
      if (url.includes('qwen-image-edit') && url.includes('/gradio_api/call/infer/ev-qwen-1')) {
        return { ok: true, status: 200, text: async () => 'event: complete\ndata: [{"url":"https://qwen-qwen-image-edit.hf.space/gradio_api/file=/tmp/out.webp"}]\n' };
      }
      if (url.endsWith('/tmp/out.webp')) {
        return { ok: true, status: 200, headers: { get: () => 'image/webp' }, arrayBuffer: async () => validWebp.buffer };
      }
      return { ok: false, status: 404, headers: { get: () => 'text/plain' }, arrayBuffer: async () => new ArrayBuffer(0) };
    };
    const r = await editImage('Turn daytime into warm night with a desk lamp', {
      sourceImageDataUrl: beforeDataUrl,
      seed: 42,
      fetchImpl,
      providers: [],
    });
    expect(r.source).toBe('Qwen-Image-Edit Free');
    expect(r.mime).toBe('image/webp');
    expect(r.bytes).toBe(validWebp.length);
    expect(calls.some((u) => u.includes('flux-1-kontext-dev'))).toBe(true);
    expect(calls.some((u) => u.includes('qwen-image-edit') && u.endsWith('/gradio_api/upload'))).toBe(true);
  });
});
