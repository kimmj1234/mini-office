const fs = require('fs');
const path = require('path');
const JSZip = require('jszip');

const FILTERS = {
  doc: [{ name: 'Word 문서', extensions: ['docx'] }],
  slide: [{ name: '프레젠테이션', extensions: ['pptx'] }],
  hwp: [{ name: '한글 문서(hwpx)', extensions: ['hwpx'] }],
  sheet: [{ name: '통합 문서', extensions: ['xlsx'] }],
  paint: [{ name: '이미지', extensions: ['png', 'jpg', 'jpeg'] }],
  vector: [{ name: 'SVG 벡터 그래픽', extensions: ['svg'] }],
  cad: [{ name: 'DXF 도면', extensions: ['dxf'] }],
};
const KIND = { docx: 'doc', pptx: 'slide', hwpx: 'hwp', xlsx: 'sheet', png: 'paint', jpg: 'paint', jpeg: 'paint', gif: 'paint', webp: 'paint', bmp: 'paint', svg: 'vector', dxf: 'cad' };
const IMG = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' };
const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const texts = (xml, re) => [...xml.matchAll(re)].map((m) => unesc(m[1])).join('');
const bySeq = (a, b) => a.replace(/\D/g, '') - b.replace(/\D/g, '');
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif' };
const NUM = /^-?(0|[1-9]\d*)(\.\d+)?$/;
const hex = (argb) => (argb && argb.length >= 6 ? argb.slice(-6).toUpperCase() : undefined);

async function readFile(file) {
  const ext = path.extname(file).slice(1).toLowerCase();
  const kind = KIND[ext];
  if (!kind) throw new Error(`지원하지 않는 형식입니다(.${ext}). 열 수 있는 형식: .docx .pptx .hwpx .xlsx .png .jpg .svg .dxf — 옛 형식(.doc .ppt .hwp .xls)은 원래 프로그램에서 새 형식으로 저장한 뒤 열어 주세요.`);
  if (kind === 'paint') return { kind, file, data: `data:${IMG[ext]};base64,` + fs.readFileSync(file).toString('base64') };
  if (kind === 'vector' || kind === 'cad') return { kind, file, data: fs.readFileSync(file, 'utf8') };
  const buf = fs.readFileSync(file);
  if (kind === 'doc') return { kind, file, data: await readDocx(buf) };
  if (kind === 'sheet') return { kind, file, data: await readSheets(buf) };
  const zip = await JSZip.loadAsync(buf);
  const names = Object.keys(zip.files);
  if (kind === 'slide') return { kind, file, data: await readSlides(zip, names) };
  const paras = [];
  for (const n of names.filter((n) => /^Contents\/section\d+\.xml$/.test(n)).sort(bySeq)) {
    const xml = await zip.file(n).async('string');
    for (const m of xml.matchAll(/<hp:p[ >][\s\S]*?<\/hp:p>/g)) paras.push(texts(m[0], /<hp:t>([\s\S]*?)<\/hp:t>/g));
  }
  return { kind, file, data: paras };
}

// docx: 서식 보존 변환용 원본(raw)과, 실패 시 대신 쓸 mammoth 변환 결과(html)를 함께 돌려준다
async function readDocx(buf) {
  const zip = await JSZip.loadAsync(buf);
  const text = async (n) => (zip.file(n) ? zip.file(n).async('string') : null);
  const raw = { doc: await text('word/document.xml'), numbering: await text('word/numbering.xml'), rels: {}, media: {} };
  const relXml = (await text('word/_rels/document.xml.rels')) || '';
  for (const m of relXml.matchAll(/<Relationship [^>]*>/g)) {
    const id = (m[0].match(/\bId="([^"]+)"/) || [])[1], t = (m[0].match(/Target="([^"]+)"/) || [])[1], ty = (m[0].match(/Type="([^"]+)"/) || [])[1] || '';
    if (!id || !t) continue;
    if (ty.endsWith('/hyperlink')) raw.rels[id] = t;
    else if (ty.endsWith('/image')) {
      const f = zip.file(path.posix.normalize('word/' + t)), mime = MIME[path.extname(t).slice(1).toLowerCase()];
      if (f && mime) raw.media[id] = `data:${mime};base64,` + (await f.async('base64'));
    }
  }
  const html = (await require('mammoth').convertToHtml({ buffer: buf })).value;
  return { html, raw: raw.doc ? raw : null };
}

async function readSlides(zip, names) {
  const out = [];
  for (const n of names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort(bySeq)) {
    const num = n.match(/(\d+)\.xml$/)[1];
    const xml = await zip.file(n).async('string');
    const paras = [...xml.matchAll(/<a:p[ >][\s\S]*?<\/a:p>/g)].map((m) => texts(m[0], /<a:t[^>]*>([\s\S]*?)<\/a:t>/g)).filter(Boolean);
    const s = { title: paras[0] || '', body: paras.slice(1), notes: '', bg: '#' + (hex((xml.match(/<p:bg>[\s\S]*?<a:srgbClr val="([0-9A-Fa-f]{6})"/) || [])[1]) || 'FFFFFF'), imgs: [] };
    const nf = zip.file(`ppt/notesSlides/notesSlide${num}.xml`);
    if (nf) s.notes = [...(await nf.async('string')).matchAll(/<a:p[ >][\s\S]*?<\/a:p>/g)].map((m) => texts(m[0], /<a:t[^>]*>([\s\S]*?)<\/a:t>/g)).filter((t) => t && !/^\d+$/.test(t)).join('\n');
    const rels = zip.file(`ppt/slides/_rels/slide${num}.xml.rels`);
    if (rels) {
      for (const m of (await rels.async('string')).matchAll(/<Relationship [^>]*>/g)) {
        const t = m[0].match(/Target="([^"]+)"/), ty = m[0].match(/Type="([^"]+)"/);
        if (!t || !ty || !ty[1].endsWith('/image')) continue;
        const f = zip.file(path.posix.normalize('ppt/slides/' + t[1]));
        const mime = MIME[path.extname(t[1]).slice(1).toLowerCase()];
        if (f && mime) s.imgs.push(`data:${mime};base64,` + (await f.async('base64')));
      }
    }
    out.push(s);
  }
  return out;
}

async function readSheets(buf) {
  const wb = new (require('exceljs').Workbook)();
  await wb.xlsx.load(buf);
  const sheets = wb.worksheets.map((ws) => {
    const rows = [], st = {}, cw = {};
    for (let c = 1; c <= ws.columnCount; c++) { const w = ws.getColumn(c).width; if (w) cw[c - 1] = Math.round(w * 7); }
    ws.eachRow({ includeEmpty: false }, (row, r) => {
      row.eachCell({ includeEmpty: false }, (cell, c) => {
        const v = cell.value;
        (rows[r - 1] ||= [])[c - 1] = v && typeof v === 'object' && v.formula ? '=' + v.formula : cell.text ?? '';
        const s = {};
        if (cell.font?.bold) s.b = 1;
        if (cell.font?.italic) s.i = 1;
        if (cell.font?.underline) s.u = 1;
        if (hex(cell.font?.color?.argb)) s.c = hex(cell.font.color.argb);
        if (cell.alignment?.horizontal) s.a = cell.alignment.horizontal;
        if (cell.fill?.type === 'pattern' && hex(cell.fill.fgColor?.argb)) s.f = hex(cell.fill.fgColor.argb);
        if (cell.numFmt && cell.numFmt !== 'General') s.nf = cell.numFmt;
        if (Object.keys(s).length) st[`${r - 1},${c - 1}`] = s;
      });
    });
    for (let r = 0; r < rows.length; r++) rows[r] = Array.from(rows[r] || [], (x) => x ?? '');
    return { name: ws.name, rows, st, cw };
  });
  return { sheets: sheets.length ? sheets : [{ name: 'Sheet1', rows: [], st: {}, cw: {} }] };
}

async function hwpxBuffer(paras) {
  const NS = 'xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core"';
  const zip = new JSZip();
  zip.file('mimetype', 'application/hwp+zip', { compression: 'STORE' });
  zip.file('version.xml', '<?xml version="1.0" encoding="UTF-8"?><hv:HCFVersion xmlns:hv="http://www.hancom.co.kr/hwpml/2011/version" tagetApplication="WORDPROCESSOR" major="5" minor="0" micro="5" buildNumber="0" os="1" xmlVersion="1.2" application="MiniOffice" appVersion="1.0"/>');
  zip.file('META-INF/container.xml', '<?xml version="1.0" encoding="UTF-8"?><ocf:container xmlns:ocf="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf"><ocf:rootfiles><ocf:rootfile full-path="Contents/content.hpf" media-type="application/hwpml-package+xml"/></ocf:rootfiles></ocf:container>');
  zip.file('Contents/content.hpf', `<?xml version="1.0" encoding="UTF-8"?><opf:package xmlns:opf="http://www.idpf.org/2007/opf/" version="" unique-identifier="" id=""><opf:manifest><opf:item id="header" href="Contents/header.xml" media-type="application/xml"/><opf:item id="section0" href="Contents/section0.xml" media-type="application/xml"/></opf:manifest><opf:spine><opf:itemref idref="header" linear="yes"/><opf:itemref idref="section0" linear="yes"/></opf:spine></opf:package>`);
  zip.file('Contents/header.xml', `<?xml version="1.0" encoding="UTF-8"?><hh:head ${NS} version="1.2" secCnt="1"><hh:refList/></hh:head>`);
  const body = paras.map((t, i) => `<hp:p id="${i}" paraPrIDRef="0" styleIDRef="0"><hp:run charPrIDRef="0"><hp:t>${esc(t)}</hp:t></hp:run></hp:p>`).join('');
  zip.file('Contents/section0.xml', `<?xml version="1.0" encoding="UTF-8"?><hs:sec ${NS}>${body}</hs:sec>`);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

// ---- docx 저장: 블록 {t:'p'|'table'} 목록 ----
function docBuffer(blocks) {
  const D = require('docx');
  const HL = [null, D.HeadingLevel.HEADING_1, D.HeadingLevel.HEADING_2, D.HeadingLevel.HEADING_3, D.HeadingLevel.HEADING_4, D.HeadingLevel.HEADING_5, D.HeadingLevel.HEADING_6];
  const AL = { left: D.AlignmentType.LEFT, center: D.AlignmentType.CENTER, right: D.AlignmentType.RIGHT, both: D.AlignmentType.JUSTIFIED };
  const run = (r) => {
    if (r.br) return new D.TextRun({ break: 1 });
    if (r.img) {
      const m = /^data:image\/(png|jpeg|gif);base64,(.+)$/.exec(r.img);
      if (!m) return new D.TextRun('');
      return new D.ImageRun({ type: m[1] === 'jpeg' ? 'jpg' : m[1], data: Buffer.from(m[2], 'base64'), transformation: { width: r.w || 200, height: r.h || 150 } });
    }
    const tr = new D.TextRun({
      text: r.t, bold: r.b, italics: r.i, underline: r.u ? {} : undefined, strike: r.s, subScript: r.sub, superScript: r.sup,
      color: r.link ? '0563C1' : r.color, size: r.sz ? Math.round(r.sz * 2) : undefined, font: r.font,
      shading: r.hl ? { type: D.ShadingType.CLEAR, fill: r.hl, color: 'auto' } : undefined,
    });
    return r.link ? new D.ExternalHyperlink({ link: r.link, children: [tr] }) : tr;
  };
  const para = (p) => new D.Paragraph({
    heading: HL[p.h || 0] || undefined,
    alignment: AL[p.align],
    numbering: p.list ? { reference: p.list, level: Math.min(p.lvl || 0, 2) } : undefined,
    indent: p.ind ? { left: Math.round(p.ind * 15) } : undefined,
    spacing: p.lh ? { line: Math.round(240 * p.lh) } : undefined,
    children: p.runs.map(run),
  });
  const block = (b) => b.t === 'table'
    ? new D.Table({ width: { size: 100, type: D.WidthType.PERCENTAGE }, rows: b.rows.map((row) => new D.TableRow({ children: row.map((cell) => new D.TableCell({ children: cell.length ? cell.map(para) : [new D.Paragraph('')] })) })) })
    : para(b);
  const lv = (fmt, txt) => [0, 1, 2].map((level) => ({ level, format: fmt, text: fmt === 'bullet' ? txt : `%${level + 1}.`, alignment: D.AlignmentType.LEFT, style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } } }));
  const doc = new D.Document({
    styles: { default: { document: { run: { font: '맑은 고딕', size: 22 } } } },
    numbering: { config: [{ reference: 'ul', levels: lv('bullet', '•') }, { reference: 'ol', levels: lv('decimal') }] },
    sections: [{ children: blocks.map(block) }],
  });
  return D.Packer.toBuffer(doc);
}

async function slideBuffer(slides) {
  const P = new (require('pptxgenjs'))();
  for (const s of slides) {
    const sl = P.addSlide();
    const bg = (s.bg || '#FFFFFF').replace('#', '');
    sl.background = { color: bg };
    const color = (s.color || '#222222').replace('#', '');
    const align = s.align || 'left';
    sl.addText(s.title || '', { x: 0.6, y: 0.4, w: 8.8, h: 1, fontSize: s.tsz || 32, bold: true, color, align });
    sl.addText((s.body || []).map((t) => ({ text: t, options: { bullet: true, breakLine: true } })), { x: 0.6, y: 1.6, w: 8.8, h: s.imgs?.length ? 2.2 : 3.6, fontSize: s.bsz || 20, valign: 'top', color, align });
    (s.imgs || []).slice(0, 4).forEach((d, i) => {
      const m = /^data:(image\/(?:png|jpeg|gif));base64,(.+)$/.exec(d);
      if (m) sl.addImage({ data: `${m[1]};base64,${m[2]}`, x: 0.6 + i * 2.2, y: 3.9, w: 2, h: 1.4, sizing: { type: 'contain', w: 2, h: 1.4 } });
    });
    if (s.notes) sl.addNotes(s.notes);
  }
  return P.write({ outputType: 'nodebuffer' });
}

async function sheetBuffer(data) {
  const wb = new (require('exceljs').Workbook)();
  for (const sh of data.sheets) {
    const ws = wb.addWorksheet(String(sh.name || 'Sheet').replace(/[\\/?*[\]:]/g, '_').slice(0, 31));
    sh.rows.forEach((row, r) => row.forEach((raw, c) => {
      if (raw === '' || raw == null) return;
      const cell = ws.getCell(r + 1, c + 1);
      cell.value = raw.startsWith('=') && raw.length > 1 ? { formula: raw.slice(1) } : NUM.test(raw) ? Number(raw) : raw;
    }));
    for (const [k, s] of Object.entries(sh.st || {})) {
      const [r, c] = k.split(',').map(Number);
      const cell = ws.getCell(r + 1, c + 1);
      if (s.b || s.i || s.u || s.c) cell.font = { bold: !!s.b, italic: !!s.i, underline: !!s.u, color: s.c ? { argb: 'FF' + s.c } : undefined };
      if (s.a) cell.alignment = { horizontal: s.a };
      if (s.f) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + s.f } };
      if (s.nf) cell.numFmt = s.nf;
    }
    for (const [c, px] of Object.entries(sh.cw || {})) ws.getColumn(Number(c) + 1).width = px / 7;
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

async function toBuffer(kind, data) {
  if (kind === 'doc') return docBuffer(data);
  if (kind === 'slide') return slideBuffer(data);
  if (kind === 'hwp') return hwpxBuffer(data);
  if (kind === 'vector' || kind === 'cad') return Buffer.from(String(data), 'utf8');
  return sheetBuffer(data);
}

module.exports = { FILTERS, KIND, readFile, toBuffer };
