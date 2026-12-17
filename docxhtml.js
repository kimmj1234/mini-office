// .docx(XML) → 편집 가능한 HTML. 글자 서식(굵게/기울임/밑줄/색/크기/글꼴/형광펜), 문단 정렬·들여쓰기·줄간격,
// 제목, 글머리/번호 목록, 표, 그림, 링크를 읽는다. 머리글/바닥글/각주/도형은 읽지 않는다.
const DocxHtml = (() => {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const kids = (n, name) => (n ? [...n.children].filter((c) => c.localName === name) : []);
  const kid = (n, name) => kids(n, name)[0];
  const attr = (n, a) => (n ? n.getAttribute('w:' + a) : null);
  const on = (n) => !!n && !['0', 'false', 'none'].includes(attr(n, 'val') ?? '1');
  const HL = { yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', magenta: '#ff00ff', blue: '#0000ff', red: '#ff0000', darkBlue: '#000080', darkCyan: '#008080', darkGreen: '#008000', darkMagenta: '#800080', darkRed: '#800000', darkYellow: '#808000', darkGray: '#808080', lightGray: '#c0c0c0', black: '#000000' };
  const HEX = /^[0-9a-fA-F]{6}$/;

  function convert(raw) {
    const xml = (s) => new DOMParser().parseFromString(s, 'application/xml');
    const doc = xml(raw.doc);
    if (doc.querySelector('parsererror')) throw new Error('document.xml 해석 실패');
    // 목록 종류(글머리/번호) 표: numId → ilvl → fmt
    const numFmt = {};
    if (raw.numbering) {
      const nd = xml(raw.numbering), abs = {};
      for (const a of nd.getElementsByTagName('w:abstractNum')) {
        const m = {}; for (const l of kids(a, 'lvl')) m[attr(l, 'ilvl')] = attr(kid(l, 'numFmt'), 'val');
        abs[attr(a, 'abstractNumId')] = m;
      }
      for (const n of nd.getElementsByTagName('w:num')) numFmt[attr(n, 'numId')] = abs[attr(kid(n, 'abstractNumId'), 'val')] || {};
    }
    const listType = (numId, lvl) => ((numFmt[numId] || {})[lvl] === 'bullet' ? 'ul' : (numFmt[numId] || {})[lvl] ? 'ol' : 'ul');

    function runHTML(r) {
      const pr = kid(r, 'rPr');
      const css = [];
      let open = '', close = '';
      if (pr) {
        if (on(kid(pr, 'b'))) css.push('font-weight:bold');
        if (on(kid(pr, 'i'))) css.push('font-style:italic');
        const dec = [];
        if (on(kid(pr, 'u'))) dec.push('underline');
        if (on(kid(pr, 'strike'))) dec.push('line-through');
        if (dec.length) css.push('text-decoration:' + dec.join(' '));
        const c = attr(kid(pr, 'color'), 'val'); if (c && HEX.test(c)) css.push('color:#' + c);
        const sz = +attr(kid(pr, 'sz'), 'val'); if (sz > 0 && sz < 400) css.push(`font-size:${sz / 2}pt`);
        const f = kid(pr, 'rFonts'), fn = f && (attr(f, 'ascii') || attr(f, 'eastAsia') || attr(f, 'hAnsi'));
        if (fn) css.push(`font-family:'${fn.replace(/[^\w \-가-힣.]/g, '')}'`);
        const h = attr(kid(pr, 'highlight'), 'val'); if (h && HL[h]) css.push('background-color:' + HL[h]);
        const sh = attr(kid(pr, 'shd'), 'fill'); if (!h && sh && HEX.test(sh)) css.push('background-color:#' + sh);
        const va = attr(kid(pr, 'vertAlign'), 'val');
        if (va === 'subscript') { open = '<sub>'; close = '</sub>'; } else if (va === 'superscript') { open = '<sup>'; close = '</sup>'; }
      }
      let inner = '';
      for (const c of r.children) {
        if (c.localName === 't') inner += esc(c.textContent);
        else if (c.localName === 'tab') inner += '&emsp;';
        else if (c.localName === 'br' || c.localName === 'cr') inner += '<br>';
        else if (['drawing', 'pict', 'object', 'AlternateContent'].includes(c.localName)) inner += imageHTML(c);
      }
      if (!inner) return '';
      return css.length ? `<span style="${css.join(';')}">${open}${inner}${close}</span>` : open + inner + close;
    }
    // 그림: DrawingML(w:drawing, AlternateContent 안 포함) 또는 옛 VML(w:pict). 한 묶음에서 첫 그림만 쓴다
    function imageHTML(dr) {
      const blip = dr.getElementsByTagName('a:blip')[0];
      let id, w = 0, h = 0;
      if (blip) {
        id = blip.getAttribute('r:embed') || blip.getAttribute('r:link');
        const ext = dr.getElementsByTagName('wp:extent')[0];
        if (ext) { w = Math.round(+ext.getAttribute('cx') / 9525); h = Math.round(+ext.getAttribute('cy') / 9525); }
      } else {
        const vi = dr.getElementsByTagName('v:imagedata')[0];
        if (!vi) return '';
        id = vi.getAttribute('r:id') || vi.getAttribute('o:relid');
        const st = (dr.getElementsByTagName('v:shape')[0] || dr).getAttribute('style') || '', n = (k) => { const m = new RegExp(k + ':\\s*([\\d.]+)(pt|px)?').exec(st); return m ? Math.round(+m[1] * (m[2] === 'pt' ? 4 / 3 : 1)) : 0; };
        w = n('width'); h = n('height');
      }
      const src = id && raw.media[id];
      if (!src) return '';
      return `<img src="${esc(src)}"${w > 0 && w < 5000 && h > 0 ? ` width="${w}" height="${h}"` : ''}>`;
    }
    // 문단 안: 글 덩어리(r)와 링크, 그리고 변경 추적(ins)·콘텐츠 컨트롤(sdt)·스마트 태그 같은 감싸는 요소 안의 글/그림까지
    const WRAP = ['ins', 'smartTag', 'sdt', 'sdtContent', 'fldSimple', 'customXml', 'moveTo', 'bdo', 'dir'];
    function inlineHTML(p) {
      let out = '';
      const walk = (n) => {
        for (const c of n.children) {
          if (c.localName === 'r') out += runHTML(c);
          else if (c.localName === 'hyperlink') {
            const rel = raw.rels[c.getAttribute('r:id')], inner = [...c.children].filter((x) => x.localName === 'r').map(runHTML).join('') + [...c.children].filter((x) => WRAP.includes(x.localName)).map((x) => inlineHTML(x)).join('');
            out += rel && /^(https?:|mailto:)/i.test(rel) ? `<a href="${esc(rel)}">${inner}</a>` : inner;
          } else if (WRAP.includes(c.localName)) walk(c);
        }
      };
      walk(p);
      return out;
    }
    function paraProps(p) {
      const pr = kid(p, 'pPr'), css = [];
      let tag = 'p', num = null;
      if (pr) {
        const st = attr(kid(pr, 'pStyle'), 'val') || '';
        const hm = /^heading\s*(\d)$/i.exec(st); if (hm) tag = 'h' + Math.min(6, +hm[1]); else if (/^title$/i.test(st)) tag = 'h1';
        const jc = attr(kid(pr, 'jc'), 'val');
        const al = { left: 'left', start: 'left', center: 'center', right: 'right', end: 'right', both: 'justify', distribute: 'justify' }[jc]; if (al) css.push('text-align:' + al);
        const ind = +attr(kid(pr, 'ind'), 'left') || +attr(kid(pr, 'ind'), 'start'); if (ind > 0 && ind < 20000) css.push(`margin-left:${Math.round(ind / 15)}px`);
        const sp = kid(pr, 'spacing'), line = sp && +attr(sp, 'line');
        if (line > 0 && (!attr(sp, 'lineRule') || attr(sp, 'lineRule') === 'auto')) css.push(`line-height:${Math.round((line / 240) * 100) / 100}`);
        const np = kid(pr, 'numPr');
        if (np) num = { id: attr(kid(np, 'numId'), 'val'), lvl: +attr(kid(np, 'ilvl'), 'val') || 0 };
        if (num && num.id === '0') num = null;
      }
      return { tag, css: css.join(';'), num };
    }
    function blocks(container) {
      let out = '', stack = [];
      const closeTo = (n) => { while (stack.length > n) out += `</li></${stack.pop()}>`; };
      // 블록 단계의 감싸는 요소(콘텐츠 컨트롤 sdt, 변경 추적 ins)는 펼쳐서 안의 문단·표를 읽는다
      const flat = (c) => [...c.children].flatMap((x) => (['sdt', 'sdtContent', 'ins', 'customXml', 'smartTag'].includes(x.localName) ? flat(x) : [x]));
      for (const n of flat(container)) {
        if (n.localName === 'p') {
          const { tag, css, num } = paraProps(n), inner = inlineHTML(n) || '<br>';
          if (num) {
            const t = listType(num.id, num.lvl), lvl = Math.min(num.lvl, 5);
            closeTo(lvl + 1);
            if (stack.length === lvl + 1 && stack[lvl] !== t) closeTo(lvl);
            if (stack.length === lvl + 1) out += '</li><li' + (css ? ` style="${css}"` : '') + '>';
            else while (stack.length < lvl + 1) { stack.push(t); out += `<${t}><li${stack.length === lvl + 1 && css ? ` style="${css}"` : ''}>`; }
            out += inner;
          } else {
            closeTo(0);
            out += `<${tag}${css ? ` style="${css}"` : ''}>${inner}</${tag}>`;
          }
        } else if (n.localName === 'tbl') {
          closeTo(0);
          out += '<table><tbody>' + kids(n, 'tr').map((tr) => '<tr>' + kids(tr, 'tc').map((tc) => {
            const span = +attr(kid(kid(tc, 'tcPr'), 'gridSpan'), 'val') || 1;
            return `<td${span > 1 ? ` colspan="${Math.min(span, 50)}"` : ''}>${blocks(tc) || '<br>'}</td>`;
          }).join('') + '</tr>').join('') + '</tbody></table>';
        }
      }
      closeTo(0);
      return out;
    }
    const body = doc.getElementsByTagName('w:body')[0];
    return body ? blocks(body) : '';
  }
  return { convert };
})();
