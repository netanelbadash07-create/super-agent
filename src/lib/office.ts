import { hebrewError } from '../core/hebrewError';
// Real Office files (.docx, .xlsx, .pptx) built from Markdown / rows with JSZip, right-to-left for Hebrew.
// No extra library, works on the phone and in tests. Output is base64.
import JSZip from 'jszip';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

type Block =
  | { t: 'h'; level: number; text: string }
  | { t: 'p'; text: string }
  | { t: 'li'; text: string; ordered: boolean }
  | { t: 'table'; rows: string[][] };

export function parseMarkdown(md: string): Block[] {
  const out: Block[] = [];
  const lines = md.replace(/\r/g, '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trimEnd();
    if (!l.trim()) continue;
    const h = l.match(/^(#{1,6})\s+(.*)$/);
    if (h) { out.push({ t: 'h', level: Math.min(h[1].length, 3), text: h[2] }); continue; }
    if (/^\s*\|.*\|\s*$/.test(l)) {
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
        const cells = lines[i].trim().slice(1, -1).split('|').map((c) => c.trim());
        if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells);
        i++;
      }
      i--; out.push({ t: 'table', rows }); continue;
    }
    const li = l.match(/^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/);
    if (li) { out.push({ t: 'li', text: li[2], ordered: !!li[1] }); continue; }
    if (/^---+$/.test(l.trim())) continue;
    out.push({ t: 'p', text: l.trim() });
  }
  return out;
}

/** Split "**bold** text" into runs. */
function runs(text: string): { text: string; bold: boolean }[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
  return parts.map((p) => (p.startsWith('**') && p.endsWith('**') ? { text: p.slice(2, -2), bold: true } : { text: p.replace(/[*_`]/g, ''), bold: false }));
}

// ---------------- DOCX ----------------
function wRuns(text: string, extra = '') {
  return runs(text).map((r) => `<w:r><w:rPr>${extra}${r.bold ? '<w:b/><w:bCs/>' : ''}<w:rtl/></w:rPr><w:t xml:space="preserve">${esc(r.text)}</w:t></w:r>`).join('');
}
function wPara(text: string, style?: string, prefix = '') {
  return `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}<w:bidi/><w:jc w:val="right"/></w:pPr>${prefix ? wRuns(prefix) : ''}${wRuns(text)}</w:p>`;
}

export async function makeDocx(title: string, markdown: string): Promise<string> {
  const blocks = parseMarkdown(markdown);
  let n = 0;
  const body = [wPara(title, 'Title')];
  for (const b of blocks) {
    if (b.t === 'h') body.push(wPara(b.text, `Heading${b.level}`));
    else if (b.t === 'p') body.push(wPara(b.text));
    else if (b.t === 'li') { n = b.ordered ? n + 1 : 0; body.push(wPara(b.text, 'ListParagraph', b.ordered ? `${n}. ` : '• ')); }
    else {
      const cols = Math.max(...b.rows.map((r) => r.length));
      const grid = `<w:tblGrid>${Array.from({ length: cols }, () => `<w:gridCol w:w="${Math.floor(9000 / cols)}"/>`).join('')}</w:tblGrid>`;
      const rows = b.rows.map((r, ri) => `<w:tr>${Array.from({ length: cols }, (_, ci) => `<w:tc><w:tcPr><w:tcW w:w="${Math.floor(9000 / cols)}" w:type="dxa"/>${ri === 0 ? '<w:shd w:val="clear" w:color="auto" w:fill="DDEBE4"/>' : ''}</w:tcPr><w:p><w:pPr><w:bidi/><w:jc w:val="right"/></w:pPr>${wRuns(r[ci] ?? '', ri === 0 ? '<w:b/>' : '')}</w:p></w:tc>`).join('')}</w:tr>`).join('');
      body.push(`<w:tbl><w:tblPr><w:bidiVisual/><w:tblStyle w:val="TableGrid"/><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="999999"/>`).join('')}</w:tblBorders></w:tblPr>${grid}${rows}</w:tbl>`);
      body.push(wPara(''));
    }
  }
  const zip = new JSZip();
  zip.file('[Content_Types].xml', `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`);
  zip.file('_rels/.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`);
  zip.file('docProps/core.xml', `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(title)}</dc:title><dc:creator>SUPER AGENT</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().slice(0, 19)}Z</dcterms:created></cp:coreProperties>`);
  zip.file('word/_rels/document.xml.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  const font = '<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>';
  const st = (id: string, name: string, sz: number, bold: boolean, color = '000000') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/><w:bidi/></w:pPr><w:rPr>${font}${bold ? '<w:b/><w:bCs/>' : ''}<w:color w:val="${color}"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr></w:style>`;
  zip.file('word/styles.xml', `${XML}<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr>${font}<w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="he-IL" w:bidi="he-IL"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:bidi/><w:spacing w:after="120" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${st('Title', 'Title', 40, true, '0B6E4F')}${st('Heading1', 'heading 1', 32, true, '0B6E4F')}${st('Heading2', 'heading 2', 28, true, '1F4E3D')}${st('Heading3', 'heading 3', 24, true)}<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:right="360"/><w:bidi/></w:pPr></w:style><w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/></w:style></w:styles>`);
  zip.file('word/document.xml', `${XML}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/><w:bidi/></w:sectPr></w:body></w:document>`);
  return zip.generateAsync({ type: 'base64', compression: 'DEFLATE' });
}

// ---------------- XLSX ----------------
function colName(i: number) { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }

/** Rows from CSV text or a Markdown table. Numbers stay numbers. */
export function rowsFromText(text: string): string[][] {
  const t = text.replace(/^﻿/, '');
  const md = parseMarkdown(t).find((b) => b.t === 'table') as { rows: string[][] } | undefined;
  if (md) return md.rows;
  return t.split(/\r?\n/).filter((l) => l.trim()).map((line) => {
    const cells: string[] = []; let cur = ''; let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true; else if (ch === ',') { cells.push(cur); cur = ''; } else cur += ch;
    }
    cells.push(cur); return cells.map((c) => c.trim());
  });
}

export async function makeXlsx(sheetName: string, rows: (string | number)[][]): Promise<string> {
  const isNum = (v: string | number) => typeof v === 'number' || (/^-?\d+(\.\d+)?$/.test(String(v).trim()) && String(v).trim().length < 16);
  const widths = rows.reduce<number[]>((w, r) => { r.forEach((c, i) => { w[i] = Math.max(w[i] ?? 8, Math.min(50, String(c).length + 2)); }); return w; }, []);
  const data = rows.map((r, ri) => `<row r="${ri + 1}">${r.map((c, ci) => {
    const ref = `${colName(ci)}${ri + 1}`; const s = ri === 0 ? ' s="1"' : '';
    return isNum(c) && ri > 0 ? `<c r="${ref}"${s}><v>${Number(c)}</v></c>` : `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${esc(String(c))}</t></is></c>`;
  }).join('')}</row>`).join('');
  const name = esc(sheetName.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'גיליון1');
  const zip = new JSZip();
  zip.file('[Content_Types].xml', `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`);
  zip.file('_rels/.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  zip.file('xl/workbook.xml', `${XML}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`);
  zip.file('xl/_rels/workbook.xml.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  zip.file('xl/styles.xml', `${XML}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDDEBE4"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`);
  zip.file('xl/worksheets/sheet1.xml', `${XML}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0">${rows.length > 1 ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ''}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>${widths.length ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : ''}<sheetData>${data}</sheetData></worksheet>`);
  return zip.generateAsync({ type: 'base64', compression: 'DEFLATE' });
}

// ---------------- PPTX ----------------
export interface Slide { title: string; bullets: string[]; imageRef?: number }
/** A picture to put on a slide: base64 bytes and the file type. */
export interface SlideImage { b64: string; ext: 'png' | 'jpeg' | 'gif' }

const IMG_REF = /!\[[^\]]*\]\(doc:(\d+)\)/;
/** "---" separates slides; the first heading is the slide title, list items and lines are bullets.
 *  A line ![תיאור](doc:12) puts picture #12 from the file center on that slide. */
export function slidesFromMarkdown(md: string): Slide[] {
  return md.replace(/\r/g, '').split(/\n-{3,}\n/).map((raw) => {
    const ref = raw.match(IMG_REF);
    const chunk = raw.split('\n').filter((l) => !IMG_REF.test(l)).join('\n');
    const blocks = parseMarkdown(chunk);
    const h = blocks.find((b) => b.t === 'h') as { text: string } | undefined;
    const bullets = blocks.filter((b) => b !== h).flatMap((b) => (b.t === 'table' ? b.rows.map((r) => r.join(' · ')) : b.t === 'h' ? [b.text] : [b.text]));
    return { title: h?.text ?? bullets.shift() ?? '', bullets: bullets.slice(0, 10), ...(ref ? { imageRef: Number(ref[1]) } : {}) };
  }).filter((s) => s.title || s.bullets.length || s.imageRef);
}

const A = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const EMU_W = 12192000, EMU_H = 6858000;
function aPara(text: string, size: number, bold: boolean, color: string, bullet: boolean) {
  return `<a:p><a:pPr algn="r" rtl="1"${bullet ? ' marL="342900" indent="-342900"' : ''}>${bullet ? '<a:buFont typeface="Arial"/><a:buChar char="•"/>' : '<a:buNone/>'}</a:pPr>${runs(text).map((r) => `<a:r><a:rPr lang="he-IL" sz="${size}" b="${bold || r.bold ? 1 : 0}" dirty="0"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="Arial"/><a:cs typeface="Arial"/></a:rPr><a:t>${esc(r.text)}</a:t></a:r>`).join('')}</a:p>`;
}
function textBox(id: number, name: string, x: number, y: number, w: number, h: number, paras: string) {
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square" rtlCol="1"><a:normAutofit/></a:bodyPr><a:lstStyle/>${paras}</p:txBody></p:sp>`;
}

function rect(id: number, x: number, y: number, w: number, h: number, color: string) {
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Accent"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>`;
}
function picture(id: number, rId: string, x: number, y: number, w: number, h: number) {
  return `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Picture"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
}

/** Width and height from a PNG, GIF or JPEG header, so a picture keeps its shape on the slide. */
export function imageSize(b64: string): { w: number; h: number } | null {
  try {
    const bin = atob(b64.slice(0, 200_000));
    const at = (i: number) => bin.charCodeAt(i);
    if (bin.startsWith('\x89PNG')) return { w: (at(16) << 24 | at(17) << 16 | at(18) << 8 | at(19)) >>> 0, h: (at(20) << 24 | at(21) << 16 | at(22) << 8 | at(23)) >>> 0 };
    if (bin.startsWith('GIF8')) return { w: at(6) | at(7) << 8, h: at(8) | at(9) << 8 };
    if (at(0) === 0xff && at(1) === 0xd8) {
      let i = 2;
      while (i + 9 < bin.length) {
        if (at(i) !== 0xff) { i++; continue; }
        const m = at(i + 1), len = at(i + 2) << 8 | at(i + 3);
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: at(i + 7) << 8 | at(i + 8), h: at(i + 5) << 8 | at(i + 6) };
        i += 2 + len;
      }
    }
  } catch { /* not an image we can read */ }
  return null;
}

/** Fit a w×h picture inside a box, centred, keeping its shape. */
export function fitBox(size: { w: number; h: number } | null, x: number, y: number, bw: number, bh: number) {
  if (!size || !size.w || !size.h) return { x, y, w: bw, h: bh };
  const k = Math.min(bw / size.w, bh / size.h);
  const w = Math.round(size.w * k), h = Math.round(size.h * k);
  return { x: x + Math.round((bw - w) / 2), y: y + Math.round((bh - h) / 2), w, h };
}

export async function makePptx(title: string, slides: Slide[], images: Record<number, SlideImage> = {}): Promise<string> {
  const all: Slide[] = [{ title, bullets: [] }, ...slides];
  const zip = new JSZip();
  const slideCT = all.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join('');
  zip.file('[Content_Types].xml', `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>${slideCT}</Types>`);
  zip.file('_rels/.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>`);
  zip.file('ppt/presentation.xml', `${XML}<p:presentation ${A} rtl="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${all.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 3}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${EMU_W}" cy="${EMU_H}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`);
  zip.file('ppt/_rels/presentation.xml.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>${all.map((_, i) => `<Relationship Id="rId${i + 3}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`).join('')}</Relationships>`);
  const emptyTree = '<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>';
  zip.file('ppt/slideMasters/slideMaster1.xml', `${XML}<p:sldMaster ${A}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="06150F"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`);
  zip.file('ppt/slideMasters/_rels/slideMaster1.xml.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>`);
  zip.file('ppt/slideLayouts/slideLayout1.xml', `${XML}<p:sldLayout ${A} type="blank" preserve="1">${emptyTree.replace('<p:cSld>', '<p:cSld name="Blank">')}<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`);
  zip.file('ppt/slideLayouts/_rels/slideLayout1.xml.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`);
  const clr = (n: string, v: string) => `<a:${n}><a:srgbClr val="${v}"/></a:${n}>`;
  zip.file('ppt/theme/theme1.xml', `${XML}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="SUPER AGENT"><a:themeElements><a:clrScheme name="SA">${clr('dk1', '000000')}${clr('lt1', 'FFFFFF')}${clr('dk2', '06150F')}${clr('lt2', 'E8F5EE')}${clr('accent1', '39E6A0')}${clr('accent2', '2B8C67')}${clr('accent3', 'F5B841')}${clr('accent4', '4FA3F7')}${clr('accent5', 'E5534B')}${clr('accent6', '9AA5A0')}${clr('hlink', '39E6A0')}${clr('folHlink', '2B8C67')}</a:clrScheme><a:fontScheme name="SA"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface="Arial"/></a:majorFont><a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface="Arial"/></a:minorFont></a:fontScheme><a:fmtScheme name="SA"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`);
  all.forEach((s, i) => {
    const first = i === 0;
    const img = s.imageRef != null ? images[s.imageRef] : undefined;
    const W = EMU_W - 1200000;
    // Right-to-left: text on the right, the picture (when there is one) on the left half.
    const textX = img ? EMU_W / 2 + 150000 : 600000, textW = img ? EMU_W / 2 - 750000 : W;
    const shapes = first
      ? rect(4, 0, 0, EMU_W, 120000, '39E6A0') + textBox(2, 'Title', 600000, 2200000, W, 1400000, aPara(s.title, 4400, true, '39E6A0', false)) + textBox(3, 'Subtitle', 600000, 3700000, W, 800000, aPara(`נוצר ב־SUPER AGENT · ${new Date().toLocaleDateString('he-IL')}`, 2000, false, 'B8C7BF', false))
      : textBox(2, 'Title', textX, 400000, textW, 1000000, aPara(s.title, 3200, true, '39E6A0', false))
        + rect(4, textX + textW - 1400000, 1380000, 1400000, 50000, '39E6A0')
        + textBox(3, 'Body', textX, 1550000, textW, EMU_H - 2200000, (s.bullets.length ? s.bullets : ['']).map((b) => aPara(b, s.bullets.length > 6 || img ? 1800 : 2200, false, 'F2F7F4', true)).join(''))
        + (img ? (() => { const b = fitBox(imageSize(img.b64), 600000, 900000, EMU_W / 2 - 900000, EMU_H - 1800000); return picture(5, 'rId2', b.x, b.y, b.w, b.h); })() : '')
        + textBox(6, 'Number', EMU_W - 1600000, EMU_H - 600000, 1000000, 400000, aPara(String(i), 1200, false, '7F8F87', false));
    zip.file(`ppt/slides/slide${i + 1}.xml`, `${XML}<p:sld ${A}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${shapes}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`);
    if (img) zip.file(`ppt/media/image${i + 1}.${img.ext}`, img.b64, { base64: true });
    zip.file(`ppt/slides/_rels/slide${i + 1}.xml.rels`, `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>${img ? `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image${i + 1}.${img.ext}"/>` : ''}</Relationships>`);
  });
  return zip.generateAsync({ type: 'base64', compression: 'DEFLATE' });
}

/** Structural check: the file opens as a ZIP and has the parts Office needs. */
export async function checkOfficeFile(base64: string, kind: 'docx' | 'xlsx' | 'pptx'): Promise<{ ok: boolean; detail: string }> {
  try {
    const z = await JSZip.loadAsync(base64, { base64: true });
    const need = { docx: ['[Content_Types].xml', 'word/document.xml'], xlsx: ['[Content_Types].xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml'], pptx: ['[Content_Types].xml', 'ppt/presentation.xml', 'ppt/slides/slide1.xml'] }[kind];
    const missing = need.filter((n) => !z.file(n));
    if (missing.length) return { ok: false, detail: `חסרים חלקים: ${missing.join(', ')}` };
    for (const n of Object.keys(z.files).filter((f) => f.endsWith('.xml'))) {
      const x = await z.file(n)!.async('string');
      if (!x.startsWith('<?xml')) return { ok: false, detail: `קובץ פנימי לא תקין: ${n}` };
    }
    return { ok: true, detail: `${Object.keys(z.files).length} חלקים, מבנה ${kind} תקין` };
  } catch (e: any) { return { ok: false, detail: `הקובץ לא נפתח: ${e?.message ?? e}` }; }
}
