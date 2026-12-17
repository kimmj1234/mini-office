const fs = require('fs');
const path = require('path');
const JSZip = require('jszip');

const FILTERS = {
  doc: [{ name: 'Word 문서', extensions: ['docx'] }],
  slide: [{ name: '프레젠테이션', extensions: ['pptx'] }],
  hwp: [{ name: '한글 문서(hwpx)', extensions: ['hwpx'] }, { name: 'Word 문서(docx) — 한글이 없는 사람에게 보낼 때', extensions: ['docx'] }],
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
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml' };
// 관계 파일의 Target(상대 경로 또는 /word/... 절대 경로)을 zip 안 경로로
const partPath = (base, t) => path.posix.normalize(t.startsWith('/') ? t.slice(1) : base + t);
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
  return { kind, file, data: await readHwpx(zip, names) };
}

// hwpx: 문단은 글자 문자열, 그림은 {img, w, h}(px). 표 안의 문단도 순서대로 한 줄씩 읽는다
async function readHwpx(zip, names) {
  const hpf = zip.file('Contents/content.hpf') ? await zip.file('Contents/content.hpf').async('string') : '', href = {}, media = {};
  for (const m of hpf.matchAll(/<opf:item\b[^>]*>/g)) { const id = (m[0].match(/\bid="([^"]*)"/) || [])[1], h = (m[0].match(/\bhref="([^"]*)"/) || [])[1]; if (id && h) href[id] = h; }
  const img = async (id) => {
    if (!(id in media)) {
      const f = (href[id] && zip.file(partPath('', href[id]))) || zip.file(names.find((n) => n.toLowerCase().startsWith('bindata/' + id.toLowerCase() + '.')) || '#');
      const mime = f && MIME[path.extname(f.name).slice(1).toLowerCase()];
      media[id] = mime ? `data:${mime};base64,` + (await f.async('base64')) : null;
    }
    return media[id];
  };
  const out = [], TOK = /<hp:p[ >]|<\/hp:p>|<hp:t(?:\s[^>]*)?>([\s\S]*?)<\/hp:t>|<hp:pic\b[\s\S]*?<\/hp:pic>/g;
  for (const n of names.filter((n) => /^Contents\/section\d+\.xml$/.test(n)).sort(bySeq)) {
    const xml = await zip.file(n).async('string');
    let open = false, had = false, text = '';
    for (const m of xml.matchAll(TOK)) {
      const t = m[0];
      if (t.startsWith('<hp:p ') || t === '<hp:p>') { if (open && text !== '') { out.push(text); had = true; } open = true; had = false; text = ''; }
      else if (t === '</hp:p>') { if (text !== '' || !had) out.push(text); open = false; had = false; text = ''; }
      else if (t.startsWith('<hp:pic')) {
        const id = (t.match(/binaryItemIDRef="([^"]+)"/) || [])[1], src = id && (await img(id));
        if (text !== '') { out.push(text); text = ''; }
        if (src) {
          const sz = t.match(/<hp:curSz width="(\d+)" height="(\d+)"/) || t.match(/<hp:sz width="(\d+)"[^>]*height="(\d+)"/) || t.match(/<hp:orgSz width="(\d+)" height="(\d+)"/);
          let w = sz ? Math.round(+sz[1] / 75) : 0, h = sz ? Math.round(+sz[2] / 75) : 0; // 1/7200인치 → px
          if (w > 600) { h = Math.round((h * 600) / w); w = 600; }
          out.push({ img: src, w: w || 200, h: h || 150 }); had = true;
        }
      } else text += unesc((m[1] || '').replace(/<[^>]+>/g, ''));
    }
    if (open && text !== '') out.push(text);
  }
  return out;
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
      const f = zip.file(partPath('word/', t)), mime = MIME[path.extname(t).slice(1).toLowerCase()];
      if (f && mime) raw.media[id] = `data:${mime};base64,` + (await f.async('base64'));
    }
  }
  const html = (await require('mammoth').convertToHtml({ buffer: buf })).value;
  return { html, raw: raw.doc ? raw : null };
}

async function readSlides(zip, names) {
  const out = [], pres = zip.file('ppt/presentation.xml') ? await zip.file('ppt/presentation.xml').async('string') : '', sz = pres.match(/<p:sldSz cx="(\d+)" cy="(\d+)"/), size = { cx: sz ? +sz[1] : 9144000, cy: sz ? +sz[2] : 5143500 };
  for (const n of names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort(bySeq)) {
    const num = n.match(/(\d+)\.xml$/)[1];
    const xml = await zip.file(n).async('string');
    const paras = [...xml.matchAll(/<a:p[ >][\s\S]*?<\/a:p>/g)].map((m) => texts(m[0], /<a:t[^>]*>([\s\S]*?)<\/a:t>/g)).filter(Boolean);
    const s = { title: paras[0] || '', body: paras.slice(1), notes: '', bg: '#' + (hex((xml.match(/<p:bg>[\s\S]*?<a:srgbClr val="([0-9A-Fa-f]{6})"/) || [])[1]) || 'FFFFFF'), imgs: [] };
    const nf = zip.file(`ppt/notesSlides/notesSlide${num}.xml`);
    if (nf) s.notes = [...(await nf.async('string')).matchAll(/<a:p[ >][\s\S]*?<\/a:p>/g)].map((m) => texts(m[0], /<a:t[^>]*>([\s\S]*?)<\/a:t>/g)).filter((t) => t && !/^\d+$/.test(t)).join('\n');
    const rels = zip.file(`ppt/slides/_rels/slide${num}.xml.rels`), media = {};
    if (rels) {
      for (const m of (await rels.async('string')).matchAll(/<Relationship [^>]*>/g)) {
        const id = m[0].match(/\bId="([^"]+)"/), t = m[0].match(/Target="([^"]+)"/), ty = m[0].match(/Type="([^"]+)"/);
        if (!id || !t || !ty || !ty[1].endsWith('/image')) continue;
        const f = zip.file(partPath('ppt/slides/', t[1])), mime = MIME[path.extname(t[1]).slice(1).toLowerCase()];
        if (f && mime) media[id[1]] = `data:${mime};base64,` + (await f.async('base64'));
      }
    }
    // 그림: 슬라이드 위에서의 위치·크기를 슬라이드 크기에 대한 비율로 읽는다(<p:pic> 순서 = 앞뒤 순서)
    for (const m of xml.matchAll(/<p:pic>[\s\S]*?<\/p:pic>/g)) {
      const id = m[0].match(/r:embed="([^"]+)"/), off = m[0].match(/<a:off x="(-?\d+)" y="(-?\d+)"/), ext = m[0].match(/<a:ext cx="(\d+)" cy="(\d+)"/);
      if (!id || !media[id[1]]) continue;
      s.imgs.push(off && ext ? { d: media[id[1]], x: +off[1] / size.cx, y: +off[2] / size.cy, w: +ext[1] / size.cx, h: +ext[2] / size.cy } : media[id[1]]);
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

async function hwpxBuffer(items) {
  const imgs = []; // BinData에 넣을 그림
  const NS = 'xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core"';
  const zip = new JSZip();
  zip.file('mimetype', 'application/hwp+zip', { compression: 'STORE' });
  zip.file('version.xml', '<?xml version="1.0" encoding="UTF-8"?><hv:HCFVersion xmlns:hv="http://www.hancom.co.kr/hwpml/2011/version" tagetApplication="WORDPROCESSOR" major="5" minor="0" micro="5" buildNumber="0" os="1" xmlVersion="1.2" application="MiniOffice" appVersion="1.0"/>');
  zip.file('META-INF/container.xml', '<?xml version="1.0" encoding="UTF-8"?><ocf:container xmlns:ocf="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf"><ocf:rootfiles><ocf:rootfile full-path="Contents/content.hpf" media-type="application/hwpml-package+xml"/></ocf:rootfiles></ocf:container>');
  const body = items.map((it, i) => {
    if (typeof it === 'string') return `<hp:p id="${i}" paraPrIDRef="0" styleIDRef="0"><hp:run charPrIDRef="0"><hp:t>${esc(it)}</hp:t></hp:run></hp:p>`;
    const g = /^data:image\/(png|jpeg|gif|bmp|webp);base64,(.+)$/.exec(it.img || '');
    if (!g) return '';
    const n = imgs.length + 1, ext = g[1] === 'jpeg' ? 'jpg' : g[1], W = Math.round((it.w || 200) * 75), H = Math.round((it.h || 150) * 75), id = `image${n}`;
    imgs.push({ id, ext, mime: g[1] === 'jpeg' ? 'image/jpeg' : 'image/' + g[1], b64: g[2] });
    const m = (k) => `<hc:${k} e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/>`;
    return `<hp:p id="${i}" paraPrIDRef="0" styleIDRef="0"><hp:run charPrIDRef="0"><hp:pic id="${1000 + n}" zOrder="${n}" numberingType="PICTURE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" href="" groupLevel="0" instid="${2000 + n}" reverse="0"><hp:offset x="0" y="0"/><hp:orgSz width="${W}" height="${H}"/><hp:curSz width="${W}" height="${H}"/><hp:flip horizontal="0" vertical="0"/><hp:rotationInfo angle="0" centerX="${W >> 1}" centerY="${H >> 1}" rotateimage="1"/><hp:renderingInfo>${m('transMatrix')}${m('scaMatrix')}${m('rotMatrix')}</hp:renderingInfo><hc:imgRect><hc:pt0 x="0" y="0"/><hc:pt1 x="${W}" y="0"/><hc:pt2 x="${W}" y="${H}"/><hc:pt3 x="0" y="${H}"/></hc:imgRect><hc:imgClip left="0" right="${W}" top="0" bottom="${H}"/><hp:inMargin left="0" right="0" top="0" bottom="0"/><hc:imgDim dimwidth="${W}" dimheight="${H}"/><hc:img binaryItemIDRef="${id}" bright="0" contrast="0" effect="REAL_PIC" alpha="0"/><hp:effects/><hp:sz width="${W}" widthRelTo="ABSOLUTE" height="${H}" heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="PARA" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/><hp:outMargin left="0" right="0" top="0" bottom="0"/></hp:pic></hp:run></hp:p>`;
  }).join('');
  for (const im of imgs) zip.file(`BinData/${im.id}.${im.ext}`, im.b64, { base64: true });
  zip.file('Contents/content.hpf', `<?xml version="1.0" encoding="UTF-8"?><opf:package xmlns:opf="http://www.idpf.org/2007/opf/" version="" unique-identifier="" id=""><opf:manifest><opf:item id="header" href="Contents/header.xml" media-type="application/xml"/><opf:item id="section0" href="Contents/section0.xml" media-type="application/xml"/>${imgs.map((im) => `<opf:item id="${im.id}" href="BinData/${im.id}.${im.ext}" media-type="${im.mime}" isEmbeded="1"/>`).join('')}</opf:manifest><opf:spine><opf:itemref idref="header" linear="yes"/><opf:itemref idref="section0" linear="yes"/></opf:spine></opf:package>`);
  zip.file('Contents/header.xml', `<?xml version="1.0" encoding="UTF-8"?><hh:head ${NS} version="1.2" secCnt="1"><hh:refList/></hh:head>`);
  zip.file('Contents/section0.xml', `<?xml version="1.0" encoding="UTF-8"?><hs:sec ${NS}>${body}</hs:sec>`);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

// ---- docx 저장: 블록 {t:'p'|'table'} 목록 ----
const clean = (t) => String(t ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, ''); // XML 1.0에서 쓸 수 없는 글자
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
      text: clean(r.t), bold: r.b, italics: r.i, underline: r.u ? {} : undefined, strike: r.s, subScript: r.sub, superScript: r.sup,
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
  // 표 칸 안에는 문단과 겹친 표가 들어갈 수 있고, 칸은 반드시 문단으로 끝나야 Word가 연다
  const cellKids = (cell) => { const k = cell.map((x) => block(x)); if (!k.length || !(k.at(-1) instanceof D.Paragraph)) k.push(new D.Paragraph('')); return k; };
  const block = (b) => b.t === 'table'
    ? new D.Table({ width: { size: 9000, type: D.WidthType.DXA }, rows: b.rows.map((row) => new D.TableRow({ children: row.map((cell) => new D.TableCell({ children: cellKids(cell) })) })) })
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
    sl.addText((s.body || []).map((t) => ({ text: t, options: { bullet: true, breakLine: true } })), { x: 0.6, y: 1.6, w: 8.8, h: 3.6, fontSize: s.bsz || 20, valign: 'top', color, align });
    (s.imgs || []).forEach((v, i) => { // 그림: 비율 좌표 → 인치(슬라이드 10 x 5.625)
      const m = typeof v === 'string' ? { d: v, x: 0.06 + (i % 4) * 0.22, y: 0.69, w: 0.2, h: 0.25 } : v;
      const g = /^data:(image\/(?:png|jpeg|gif));base64,(.+)$/.exec(m.d || '');
      if (g) sl.addImage({ data: `${g[1]};base64,${g[2]}`, x: m.x * 10, y: m.y * 5.625, w: m.w * 10, h: m.h * 5.625 });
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
      const cached = sh.vals && sh.vals[r + ',' + c];
      cell.value = raw.startsWith('=') && raw.length > 1 ? (cached === undefined ? { formula: raw.slice(1) } : { formula: raw.slice(1), result: cached }) : NUM.test(raw) ? Number(raw) : raw;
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
