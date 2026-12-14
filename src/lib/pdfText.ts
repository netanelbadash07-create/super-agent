// Pull the text out of a PDF without any service, so a PDF can live in the file center as text.
// Covers what phones and office apps usually make: compressed streams, object streams and
// ToUnicode maps (Hebrew included). Scanned PDFs (pictures of text) have no text to pull.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const pako = require('pako');

type Obj = { dict: string; stream?: Uint8Array };

const latin1 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(b.subarray(i, i + 0x8000))); return s; };
const bytesOf = (s: string) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff; return b; };

function inflate(data: Uint8Array): Uint8Array | null {
  try { return pako.inflate(data); } catch { /* try raw */ }
  try { return pako.inflateRaw(data); } catch { return null; }
}

function decodeStream(dict: string, raw: Uint8Array): Uint8Array | null {
  if (!/\/Filter/.test(dict)) return raw;
  if (/\/FlateDecode/.test(dict) && !/\/(DCTDecode|JPXDecode|CCITTFaxDecode|JBIG2Decode|LZWDecode)/.test(dict)) return inflate(raw);
  return null;
}

/** Every object in the file, compressed object streams included, by object number. */
function readObjects(src: string): Map<number, Obj> {
  const objs = new Map<number, Obj>();
  const re = /(\d+)\s+\d+\s+obj\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const start = m.index + m[0].length;
    const end = src.indexOf('endobj', start);
    if (end < 0) break;
    let body = src.slice(start, end);
    let stream: Uint8Array | undefined;
    const si = body.search(/stream\r?\n/);
    if (si >= 0 && /^\s*<</.test(body)) {
      const dict = body.slice(0, si);
      const dataStart = body.indexOf('\n', si) + 1;
      let dataEnd = body.lastIndexOf('endstream');
      if (dataEnd < 0) dataEnd = body.length;
      const lenM = dict.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/);
      const len = lenM ? parseInt(lenM[1], 10) : -1;
      const raw = body.slice(dataStart, len >= 0 && dataStart + len <= dataEnd ? dataStart + len : dataEnd).replace(/\r?\n$/, '');
      const dec = decodeStream(dict, bytesOf(raw));
      if (dec) stream = dec;
      body = dict;
    }
    objs.set(parseInt(m[1], 10), { dict: body, stream });
    re.lastIndex = end;
  }
  // Objects packed inside object streams.
  for (const o of Array.from(objs.values())) {
    if (!/\/Type\s*\/ObjStm/.test(o.dict) || !o.stream) continue;
    const n = parseInt(o.dict.match(/\/N\s+(\d+)/)?.[1] ?? '0', 10);
    const first = parseInt(o.dict.match(/\/First\s+(\d+)/)?.[1] ?? '0', 10);
    const s = latin1(o.stream);
    const head = s.slice(0, first).trim().split(/\s+/).map((x) => parseInt(x, 10));
    for (let i = 0; i < n; i++) {
      const num = head[i * 2], off = head[i * 2 + 1];
      const next = i + 1 < n ? head[(i + 1) * 2 + 1] : s.length - first;
      if (!objs.has(num)) objs.set(num, { dict: s.slice(first + off, first + next) });
    }
  }
  return objs;
}

const refs = (s: string) => Array.from(s.matchAll(/(\d+)\s+\d+\s+R/g)).map((x) => parseInt(x[1], 10));
const dictValue = (dict: string, key: string) => {
  const i = dict.indexOf('/' + key);
  if (i < 0) return '';
  let rest = dict.slice(i + key.length + 1).trimStart();
  if (rest.startsWith('<<')) { let depth = 0, j = 0; for (; j < rest.length; j++) { if (rest.startsWith('<<', j)) { depth++; j++; } else if (rest.startsWith('>>', j)) { depth--; j++; if (depth === 0) break; } } return rest.slice(0, j + 1); }
  if (rest.startsWith('[')) return rest.slice(0, rest.indexOf(']') + 1);
  return rest.match(/^\d+\s+\d+\s+R|^\/?[^\s/<>\[\]]+/)?.[0] ?? '';
};
const deref = (objs: Map<number, Obj>, v: string) => { const r = refs(v); return r.length && /^\d+\s+\d+\s+R$/.test(v.trim()) ? objs.get(r[0])?.dict ?? '' : v; };

type CMap = { map: Map<number, string>; bytes: number };
const utf16 = (hex: string) => { let s = ''; for (let i = 0; i + 3 < hex.length + 0; i += 4) s += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16)); return s; };
function parseCMap(text: string): CMap {
  const map = new Map<number, string>();
  let bytes = 1;
  const cs = text.match(/begincodespacerange\s*<([0-9a-fA-F]+)>/);
  if (cs) bytes = Math.max(1, cs[1].length / 2);
  for (const block of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))
    for (const p of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) { map.set(parseInt(p[1], 16), utf16(p[2])); bytes = Math.max(bytes, p[1].length / 2); }
  for (const block of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const p of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<[0-9a-fA-F]+>|\[[^\]]*\])/g)) {
      const lo = parseInt(p[1], 16), hi = parseInt(p[2], 16);
      bytes = Math.max(bytes, p[1].length / 2);
      if (p[3].startsWith('[')) { const list = Array.from(p[3].matchAll(/<([0-9a-fA-F]+)>/g)).map((x) => utf16(x[1])); for (let c = lo; c <= hi && c - lo < list.length; c++) map.set(c, list[c - lo]); }
      else { const base = p[3].slice(1, -1); const last = parseInt(base.slice(-4), 16); for (let c = lo; c <= hi && c - lo < 65536; c++) map.set(c, utf16(base.slice(0, -4)) + String.fromCharCode(last + c - lo)); }
    }
  }
  return { map, bytes };
}

// Content stream tokens: strings, hex strings, arrays, names, numbers and operators.
function* tokens(s: string): Generator<{ t: 'str' | 'num' | 'op' | 'name' | 'arr'; v: any }> {
  let i = 0;
  const readLiteral = () => {
    let depth = 1, out = ''; i++;
    while (i < s.length && depth > 0) {
      const c = s[i];
      if (c === '\\') {
        const n = s[i + 1];
        const esc: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' };
        if (esc[n] !== undefined) { out += esc[n]; i += 2; continue; }
        if (/[0-7]/.test(n)) { const oct = s.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)![0]; out += String.fromCharCode(parseInt(oct, 8)); i += 1 + oct.length; continue; }
        if (n === '\r' || n === '\n') { i += n === '\r' && s[i + 2] === '\n' ? 3 : 2; continue; }
        out += n; i += 2; continue;
      }
      if (c === '(') depth++;
      if (c === ')') { depth--; if (depth === 0) { i++; break; } }
      out += c; i++;
    }
    return out;
  };
  const readHex = () => { const e = s.indexOf('>', i); const h = s.slice(i + 1, e).replace(/\s+/g, ''); i = e + 1; let out = ''; for (let k = 0; k < h.length; k += 2) out += String.fromCharCode(parseInt((h.slice(k, k + 2) + '0').slice(0, 2), 16)); return out; };
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '%') { while (i < s.length && s[i] !== '\n' && s[i] !== '\r') i++; continue; }
    if (c === '(') { yield { t: 'str', v: readLiteral() }; continue; }
    if (c === '<' && s[i + 1] === '<') { i += 2; yield { t: 'op', v: '<<' }; continue; }
    if (c === '>' && s[i + 1] === '>') { i += 2; yield { t: 'op', v: '>>' }; continue; }
    if (c === '<') { yield { t: 'str', v: readHex() }; continue; }
    if (c === '[') {
      i++; const arr: any[] = [];
      while (i < s.length && s[i] !== ']') {
        if (/\s/.test(s[i])) { i++; continue; }
        if (s[i] === '(') arr.push(readLiteral());
        else if (s[i] === '<') arr.push(readHex());
        else { const m = s.slice(i).match(/^[-+]?\d*\.?\d+/); if (m) { arr.push(parseFloat(m[0])); i += m[0].length; } else i++; }
      }
      i++; yield { t: 'arr', v: arr }; continue;
    }
    if (c === '/') { const m = s.slice(i + 1).match(/^[^\s/<>\[\]()%{}]*/)![0]; i += 1 + m.length; yield { t: 'name', v: m }; continue; }
    const num = s.slice(i, i + 32).match(/^[-+]?\d*\.?\d+/);
    if (num) { i += num[0].length; yield { t: 'num', v: parseFloat(num[0]) }; continue; }
    const op = s.slice(i).match(/^[^\s/<>\[\]()%]+/);
    if (op) { i += op[0].length; yield { t: 'op', v: op[0] }; continue; }
    i++;
  }
}

const HEB = /[֐-׿]/;
/** PDFs store right-to-left lines in drawing order; put Hebrew lines back into reading order. */
export function fixRtlLine(line: string): string {
  if (!HEB.test(line)) return line;
  const rev = Array.from(line).reverse().join('');
  // Numbers and Latin words were reversed too; turn each run back.
  return rev.replace(/[A-Za-z0-9@#$%&*+=_.,:;'"\/\\-]*[A-Za-z0-9][A-Za-z0-9@#$%&*+=_.,:;'"\/\\-]*/g, (w) => Array.from(w).reverse().join(''))
    .replace(/[()\[\]{}<>]/g, (b) => ({ '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<' } as Record<string, string>)[b]);
}

/** Does the stored text look like it was written in visual (drawing) order? */
const looksVisual = (lines: string[]) => {
  // A Hebrew line that ends with a final letter's regular form at its start is a strong sign of reversed order.
  let rev = 0, fwd = 0;
  for (const l of lines) {
    // A Hebrew line drawn left to right shows its full stop or comma first.
    if (/[\u05D0-\u05EA]/.test(l)) { if (/^[.,:;!?]/.test(l)) rev++; if (/[.,:;!?]$/.test(l)) fwd++; }
  }
  for (const l of lines) for (const w of l.split(/\s+/)) {
    if (!/^[א-ת]{2,}$/.test(w)) continue;
    if (/^[ךםןףץ]/.test(w)) rev++;
    if (/[ךםןףץ]$/.test(w)) fwd++;
  }
  return rev > fwd;
};

/** The readable text of a PDF, page by page. Empty when the PDF holds only pictures. */
export function pdfToText(bytes: Uint8Array): string {
  const src = latin1(bytes);
  if (!src.startsWith('%PDF')) throw new Error('הקובץ לא נראה כמו PDF.');
  if (/\/Encrypt\s/.test(src)) throw new Error('ה־PDF מוגן בסיסמה, ואי אפשר לקרוא אותו.');
  const objs = readObjects(src);

  const fontMaps = new Map<number, CMap>();
  const fontFor = (num: number): CMap | null => {
    if (fontMaps.has(num)) return fontMaps.get(num)!;
    const d = objs.get(num)?.dict ?? '';
    let tu = refs(dictValue(d, 'ToUnicode'))[0];
    if (tu == null) { const desc = refs(dictValue(d, 'DescendantFonts')); if (desc.length) tu = refs(dictValue(deref(objs, `${desc[0]} 0 R`), 'ToUnicode'))[0]; }
    const st = tu != null ? objs.get(tu)?.stream : undefined;
    const cm = st ? parseCMap(latin1(st)) : null;
    if (cm) fontMaps.set(num, cm);
    return cm;
  };

  // Pages in order, following the page tree from the catalog.
  const pages: number[] = [];
  const walk = (num: number, seen = new Set<number>()) => {
    if (seen.has(num)) return; seen.add(num);
    const d = objs.get(num)?.dict ?? '';
    if (/\/Type\s*\/Pages\b/.test(d)) for (const k of refs(dictValue(d, 'Kids'))) walk(k, seen);
    else if (/\/Type\s*\/Page\b/.test(d)) pages.push(num);
  };
  const root = Array.from(objs.entries()).find(([, o]) => /\/Type\s*\/Catalog/.test(o.dict));
  if (root) walk(refs(dictValue(root[1].dict, 'Pages'))[0]);
  if (!pages.length) for (const [n, o] of objs) if (/\/Type\s*\/Page\b/.test(o.dict)) pages.push(n);

  const out: string[] = [];
  for (const p of pages) {
    const pd = objs.get(p)!.dict;
    let res = deref(objs, dictValue(pd, 'Resources'));
    // Resources may be inherited from a parent Pages node.
    let parent = refs(dictValue(pd, 'Parent'))[0];
    while (!res && parent != null) { const pp = objs.get(parent)?.dict ?? ''; res = deref(objs, dictValue(pp, 'Resources')); parent = refs(dictValue(pp, 'Parent'))[0]; }
    const fontDict = deref(objs, dictValue(res, 'Font'));
    const fonts = new Map<string, number>();
    for (const m of fontDict.matchAll(/\/([^\s/<>\[\]]+)\s+(\d+)\s+\d+\s+R/g)) fonts.set(m[1], parseInt(m[2], 10));
    const contents = refs(dictValue(pd, 'Contents'));
    const stream = contents.map((c) => objs.get(c)?.stream).filter(Boolean).map((s) => latin1(s!)).join('\n');

    const lines: string[] = [];
    let cm: CMap | null = null;
    // Each piece of text is placed at a point; pieces on the same height form a line.
    let x = 0, y = 0, leading = 0, freshRun = true;
    type Run = { x: number; text: string };
    let runs: Run[] = [], lineY: number | null = null;
    const stack: any[] = [];
    const flush = () => {
      if (!runs.length) return;
      const joined = (list: Run[]) => list.reduce((acc, r) => acc && r.text && !/\s$/.test(acc) && !/^[\s.,;:!?)\]]/.test(r.text) ? acc + ' ' + r.text : acc + r.text, '');
      const all = runs.map((r) => r.text).join('');
      const heb = (all.match(/[\u0590-\u05FF]/g) ?? []).length, lat = (all.match(/[A-Za-z]/g) ?? []).length;
      // Pieces left to right, as drawn. Right-to-left lines are turned into reading order afterwards.
      let text = joined([...runs].sort((p, q) => p.x - q.x));
      // In a right-to-left paragraph a final full stop is drawn at the far left of an English line.
      if (heb <= lat) text = text.replace(/^([.,;:!?])\s*(.+)$/, '$2$1');
      text = text.replace(/\s+/g, ' ').trim();
      if (text) lines.push(text);
      runs = [];
    };
    const show = (raw: string) => {
      if (lineY != null && Math.abs(y - lineY) > 1) flush();
      let txt = '';
      if (cm) { for (let i = 0; i + cm.bytes <= raw.length; i += cm.bytes) { let code = 0; for (let k = 0; k < cm.bytes; k++) code = code * 256 + raw.charCodeAt(i + k); txt += cm.map.get(code) ?? ''; } }
      else txt = raw.replace(/[\x00-\x08\x0e-\x1f]/g, '');
      if (freshRun || !runs.length) runs.push({ x, text: txt }); else runs[runs.length - 1].text += txt;
      lineY = y; freshRun = false;
    };
    for (const tk of tokens(stream)) {
      if (tk.t !== 'op') { stack.push(tk.v); if (stack.length > 12) stack.shift(); continue; }
      const op = tk.v;
      const n = (k: number) => { const v = stack[stack.length - k]; return typeof v === 'number' ? v : 0; };
      if (op === 'BT') { x = 0; y = 0; freshRun = true; }
      else if (op === 'Tf') { const name = stack[stack.length - 2]; cm = typeof name === 'string' && fonts.has(name) ? fontFor(fonts.get(name)!) : null; }
      else if (op === 'TL') leading = n(1);
      else if (op === 'Td') { x += n(2); y += n(1); freshRun = true; }
      else if (op === 'TD') { x += n(2); y += n(1); leading = -n(1); freshRun = true; }
      else if (op === 'Tm') { x = n(2); y = n(1); freshRun = true; }
      else if (op === 'T*') { y -= leading || 12; freshRun = true; }
      else if (op === 'Tj') show(String(stack[stack.length - 1] ?? ''));
      else if (op === "'" || op === '"') { y -= leading || 12; freshRun = true; show(String(stack[stack.length - 1] ?? '')); }
      else if (op === 'TJ') { for (const part of (stack[stack.length - 1] ?? []) as any[]) { if (typeof part === 'number') { const r = runs[runs.length - 1]; if (part < -180 && r && !r.text.endsWith(' ')) r.text += ' '; } else show(part); } }
      stack.length = 0;
    }
    flush();
    out.push((looksVisual(lines) ? lines.map(fixRtlLine) : lines).join('\n'));
  }
  return out.filter((x) => x.trim()).join('\n\n').trim();
}
