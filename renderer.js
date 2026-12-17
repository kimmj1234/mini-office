const $ = (s) => document.querySelector(s);
const stage = $('#stage'), tools = $('#tools');
let cur = { kind: null, file: null };
// 알림: 하단 상태줄 + (kind가 있으면) 떠 있는 알림
const msg = (t, kind) => { $('#status').textContent = t; if (kind) toast(t, kind); };
function toast(t, kind = 'ok') {
  let box = $('#toasts'); if (!box) { box = UI.mk('div', { id: 'toasts' }); document.body.append(box); }
  const el = UI.mk('div', { className: 'toast ' + kind }, UI.mk('i', { textContent: kind === 'err' ? '!' : kind === 'info' ? 'i' : '✓' }), UI.mk('span', { textContent: t }));
  box.append(el); setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, kind === 'err' ? 4500 : 2200);
}
// 저장 확인창. 0=저장 1=저장 안 함 2=취소
function askSave(name) {
  if (window.__askAnswer !== undefined) return Promise.resolve(window.__askAnswer); // 자동 시험용
  return new Promise((res) => {
    const done = (v) => { back.remove(); document.removeEventListener('keydown', key, true); res(v); };
    const b = (cls, text, v) => UI.mk('button', { className: cls, textContent: text, onclick: () => done(v) });
    const save = b('pri', '저장', 0);
    const back = UI.mk('div', { className: 'dlg-back' }, UI.mk('div', { className: 'dlg', role: 'alertdialog' },
      Object.assign(UI.mk('div', { className: 'di' }), { innerHTML: Icons.svg('save') }),
      UI.mk('h3', { textContent: `"${name}"의 변경 내용을 저장할까요?` }),
      UI.mk('p', { textContent: '저장하지 않으면 마지막 저장 이후에 바꾼 내용이 사라집니다.' }),
      UI.mk('div', { className: 'db' }, save, b('dng', '저장 안 함', 1), b('', '취소', 2)),
      UI.mk('div', { className: 'dk', textContent: 'Enter 저장 · Esc 취소' })));
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); done(2); } else if (e.key === 'Enter' && !/BUTTON/.test(e.target.tagName)) { e.preventDefault(); done(0); } e.stopPropagation(); };
    document.addEventListener('keydown', key, true); document.body.append(back); save.focus();
  });
}
const base = (f) => f.split(/[\\/]/).pop();
const escH = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

// ================= 문서 / 한글 편집기 =================
const Ed = (() => {
  let page, kind, saved = null;
  const B = UI.btn;
  document.addEventListener('selectionchange', () => {
    if (!page) return;
    const s = getSelection();
    if (s.rangeCount && page.contains(s.anchorNode)) saved = s.getRangeAt(0).cloneRange();
  });
  const restore = () => { page.focus(); if (saved) { const s = getSelection(); s.removeAllRanges(); s.addRange(saved); } };
  const keepSel = () => { const s = getSelection(); if (s.rangeCount && page.contains(s.anchorNode)) saved = s.getRangeAt(0).cloneRange(); };
  const ex = (cmd, arg) => { restore(); document.execCommand('styleWithCSS', false, true); document.execCommand(cmd, false, arg); keepSel(); count(); };
  const setSize = (pt) => {
    restore();
    document.execCommand('styleWithCSS', false, false);
    document.execCommand('fontSize', false, '7');
    document.execCommand('styleWithCSS', false, true);
    const spans = [];
    page.querySelectorAll('font[size="7"]').forEach((f) => { const sp = document.createElement('span'); sp.style.fontSize = pt + 'pt'; sp.append(...f.childNodes); f.replaceWith(sp); spans.push(sp); });
    if (spans.length) { const rg = document.createRange(); rg.setStartBefore(spans[0]); rg.setEndAfter(spans.at(-1)); const s = getSelection(); s.removeAllRanges(); s.addRange(rg); }
    keepSel(); count();
  };
  const selBlocks = () => (saved ? [...page.children].filter((ch) => saved.intersectsNode(ch)) : []);
  const cellOf = () => { const n = saved && saved.startContainer; return (n && (n.nodeType === 1 ? n : n.parentElement))?.closest('td,th'); };

  function insertTable(r, c) {
    r = Math.max(1, Math.min(30, +r || 2)); c = Math.max(1, Math.min(12, +c || 2));
    const row = '<tr>' + '<td><br></td>'.repeat(c) + '</tr>';
    ex('insertHTML', `<table><tbody>${row.repeat(r)}</tbody></table><p><br></p>`);
  }
  function tableOp(op) {
    const td = cellOf(); if (!td) return msg('표 안의 칸을 먼저 선택하세요');
    const tr = td.parentElement, tb = td.closest('table'), idx = td.cellIndex;
    const blank = (cell) => { const n = cell.cloneNode(false); n.innerHTML = '<br>'; return n; };
    if (op === 'addRow') { const n = tr.cloneNode(true); n.querySelectorAll('td,th').forEach((x) => { x.innerHTML = '<br>'; }); tr.after(n); }
    else if (op === 'addCol') [...tb.rows].forEach((row) => { const c = row.cells[idx]; if (c) c.after(blank(c)); });
    else if (op === 'delRow') { if (tb.rows.length > 1) tr.remove(); else tb.remove(); }
    else if (op === 'delCol') { if (tr.cells.length > 1) [...tb.rows].forEach((row) => row.cells[idx]?.remove()); else tb.remove(); }
    else if (op === 'delTable') tb.remove();
    count();
  }

  // 찾기 / 바꾸기
  const textNodes = () => { const w = document.createTreeWalker(page, NodeFilter.SHOW_TEXT), out = []; for (let n; (n = w.nextNode());) out.push(n); return out; };
  function findNext(q) {
    if (!q) return false;
    const nodes = textNodes(), s = getSelection();
    const start = saved && !saved.collapsed ? saved.endContainer : saved?.startContainer, off = saved ? (saved.collapsed ? saved.startOffset : saved.endOffset) : 0;
    let i = Math.max(0, nodes.indexOf(start)), first = true;
    for (let n = 0; n <= nodes.length; n++, first = false) {
      const node = nodes[(i + n) % nodes.length]; if (!node) return false;
      const hay = node.nodeValue.toLowerCase(), from = n === 0 && start === node ? off : 0;
      const at = hay.indexOf(q.toLowerCase(), from);
      if (at >= 0) { const r = document.createRange(); r.setStart(node, at); r.setEnd(node, at + q.length); s.removeAllRanges(); s.addRange(r); saved = r.cloneRange(); node.parentElement.scrollIntoView({ block: 'center' }); return true; }
    }
    return false;
  }
  function replaceOne(q, rep) {
    if (!q) return;
    if (saved && !saved.collapsed && saved.toString().toLowerCase() === q.toLowerCase()) { restore(); document.execCommand('insertText', false, rep); }
    msg(findNext(q) ? '찾았습니다' : '더 이상 없습니다');
  }
  function replaceAll(q, rep) {
    if (!q) return;
    const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    let n = 0;
    textNodes().forEach((t) => { const v = t.nodeValue.replace(re, () => { n++; return rep; }); if (v !== t.nodeValue) t.nodeValue = v; });
    msg(n + '건 바꿨습니다'); count();
  }

  function count() {
    const t = page.innerText || '';
    $('#cnt').textContent = `글자 ${t.replace(/\n/g, '').length} · 공백 제외 ${t.replace(/\s/g, '').length} · 단어 ${(t.match(/\S+/g) || []).length}`;
  }

  // 그림 선택: 누르면 크기 조정 막대와 모서리 손잡이가 나온다
  let selImg = null, ibar = null, ihd = null;
  function clearImg() { if (selImg) selImg.classList.remove('imgsel'); selImg = null; ibar && ibar.remove(); ihd && ihd.remove(); ibar = ihd = null; }
  function placeImg() {
    if (!selImg || !selImg.isConnected) return clearImg();
    const r = selImg.getBoundingClientRect();
    ibar.style.left = Math.max(8, r.left) + 'px'; ibar.style.top = r.bottom + 10 + 'px';
    ihd.style.left = r.right - 7 + 'px'; ihd.style.top = r.bottom - 7 + 'px';
  }
  function sizeImg(wpx) {
    const ar = (selImg.naturalHeight || 1) / (selImg.naturalWidth || 1);
    wpx = Math.max(16, Math.min(1200, Math.round(wpx)));
    selImg.removeAttribute('style'); selImg.classList.add('imgsel'); selImg.width = wpx; selImg.height = Math.round(wpx * ar);
    window.markDirty && window.markDirty(); placeImg();
  }
  function pickImg(img) {
    clearImg(); selImg = img; img.classList.add('imgsel');
    const pw = page.clientWidth - 168, B = (t, f, tip) => UI.mk('button', { textContent: t, title: tip, onmousedown: (e) => e.preventDefault(), onclick: f });
    const num = UI.mk('input', { type: 'number', min: 16, max: 1200, value: Math.round(img.width), title: '너비(px)', onkeydown: (e) => { e.stopPropagation(); if (e.key === 'Enter') sizeImg(+num.value || img.width); } });
    ibar = UI.mk('div', { id: 'imgbar' }, ...[25, 50, 75, 100].map((p) => B(p + '%', () => sizeImg((pw * p) / 100), '문서 너비의 ' + p + '%')), B('원본', () => sizeImg(img.naturalWidth), '원래 크기'), num, B('삭제', () => { const im = selImg; clearImg(); im.remove(); window.markDirty && window.markDirty(); }, '그림 지우기'));
    ihd = UI.mk('div', { id: 'imgh', title: '끌어서 크기 조정' });
    ihd.onpointerdown = (e) => {
      e.preventDefault(); const x0 = e.clientX, w0 = img.width;
      const mv = (m) => sizeImg(w0 + m.clientX - x0), up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); num.value = Math.round(img.width); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up);
    };
    document.body.append(ibar, ihd); placeImg();
  }

  function draw(k, data, stage_, tools_) {
    kind = k; saved = null; clearImg();
    stage_.className = '';
    const r1 = UI.row(), r2 = UI.row(), r3 = UI.row();
    const fam = ['Pretendard Variable', '맑은 고딕', '굴림', '돋움', '바탕', '궁서', 'Noto Sans KR', 'Nanum Gothic', 'IBM Plex Sans KR', 'Gowun Dodum', 'Noto Serif KR', 'Nanum Myeongjo', 'Gowun Batang', 'Song Myung', 'Black Han Sans', 'Do Hyeon', 'Jua', 'Gaegu', 'Hi Melody', 'Nanum Pen Script', 'Nanum Brush Script', 'Sunflower', 'Yeon Sung', 'Cute Font', 'East Sea Dokdo', 'Stylish', 'Poor Story', 'Gamja Flower', 'Single Day', 'Dokdo', 'Kirang Haerang', 'Gugi', 'Hahmlet', 'Arial', 'Times New Roman', 'Courier New'];
    const I = UI.ib;
    if (k === 'doc') {
      r1.append(
        I('undo', () => ex('undo'), '실행 취소 (Ctrl+Z)'), I('redo', () => ex('redo'), '다시 실행 (Ctrl+Y)'), UI.sep(),
        UI.sel([['', '글꼴'], ...fam], (v) => ex('fontName', v), '글꼴'),
        UI.sel([['', '크기'], 8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 72], (v) => setSize(+v), '글자 크기(pt)'), UI.sep(),
        I('bold', () => ex('bold'), '굵게 (Ctrl+B)'), I('italic', () => ex('italic'), '기울임 (Ctrl+I)'), I('underline', () => ex('underline'), '밑줄 (Ctrl+U)'), I('strike', () => ex('strikeThrough'), '취소선'),
        I('sub', () => ex('subscript'), '아래 첨자'), I('sup', () => ex('superscript'), '위 첨자'), UI.sep(),
        UI.color('fontcolor', '#d93025', (v) => ex('foreColor', v), '글자색'), UI.color('marker', '#ffe14d', (v) => ex('hiliteColor', v), '형광펜'), I('eraser', () => ex('removeFormat'), '서식 지우기'),
      );
      r2.append(
        UI.sel([['', '스타일'], ['P', '본문'], ['H1', '제목 1'], ['H2', '제목 2'], ['H3', '제목 3'], ['H4', '제목 4']], (v) => ex('formatBlock', v), '문단 스타일'), UI.sep(),
        I('alignl', () => ex('justifyLeft'), '왼쪽 맞춤'), I('alignc', () => ex('justifyCenter'), '가운데 맞춤'), I('alignr', () => ex('justifyRight'), '오른쪽 맞춤'), I('alignj', () => ex('justifyFull'), '양쪽 맞춤'), UI.sep(),
        I('ul', () => ex('insertUnorderedList'), '글머리 기호 목록'), I('ol', () => ex('insertOrderedList'), '번호 목록'), I('outdent', () => ex('outdent'), '내어쓰기'), I('indent', () => ex('indent'), '들여쓰기'),
        UI.sel([['', '줄 간격'], '1.0', '1.15', '1.5', '2.0'], (v) => selBlocks().forEach((b) => { b.style.lineHeight = v; }), '줄 간격'), UI.sep(),
      );
      const tr = UI.num(3, 1, 30, '행'), tc = UI.num(3, 1, 12, '열');
      const url = UI.text('링크 주소 https://', 160);
      r3.append(
        I('table', () => insertTable(tr.value, tc.value), '표 삽입', '표'), tr, '×', tc, UI.sep(),
        I('rowadd', () => tableOp('addRow'), '행 추가'), I('rowdel', () => tableOp('delRow'), '행 삭제'), I('coladd', () => tableOp('addCol'), '열 추가'), I('coldel', () => tableOp('delCol'), '열 삭제'), I('tabledel', () => tableOp('delTable'), '표 삭제'), UI.sep(),
        I('image', () => UI.pickImage((d, err) => (err ? msg(err) : ex('insertImage', d))), '그림 넣기', '그림'),
        I('play', () => UI.pickVideo((d, err, name) => (err ? msg(err) : ex('insertHTML', `<video controls src="${d}" data-name="${escH(name).replace(/"/g, '&quot;')}"></video><p><br></p>`))), '영상 넣기 (편집기에서 재생, docx에는 파일 이름만 저장)', '영상'), UI.sep(),
        url, I('link', () => { const u = /^(https?:|mailto:)/i.test(url.value.trim()) ? url.value.trim() : 'https://' + url.value.trim(); if (url.value.trim()) ex('createLink', u); }, '링크 걸기'), I('unlink', () => ex('unlink'), '링크 해제'),
      );
    } else {
      r1.append(I('undo', () => ex('undo'), '실행 취소 (Ctrl+Z)'), I('redo', () => ex('redo'), '다시 실행 (Ctrl+Y)'), UI.sep(), I('image', () => UI.pickImage((d, err) => (err ? msg(err) : ex('insertImage', d))), '그림 넣기', '그림'), UI.mk('span', { className: 'hint', textContent: '글자와 그림만 저장됩니다(서식·표는 글자로 저장)' }), UI.sep());
    }
    // 공통: 찾기/바꾸기, 확대, 인쇄, PDF
    const f = UI.text('찾을 내용'), rp = UI.text('바꿀 내용');
    f.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); msg(findNext(f.value) ? '찾았습니다' : '찾을 수 없습니다'); } });
    const rf = k === 'doc' ? r2 : r1;
    rf.append(
      f, I('search', () => msg(findNext(f.value) ? '찾았습니다' : '찾을 수 없습니다'), '찾기'), rp, UI.btn('바꾸기', () => replaceOne(f.value, rp.value), '바꾸기'), UI.btn('모두 바꾸기', () => replaceAll(f.value, rp.value), '모두 바꾸기'), UI.sep(),
      I('print', () => window.print(), '인쇄 (Ctrl+P)'), I('pdf', async () => { const r = await api.pdf(); if (r) msg(r.error ? 'PDF 실패: ' + r.error : 'PDF 저장: ' + r.file); }, 'PDF로 저장', 'PDF'),
    );
    tools_.append(r1, ...(k === 'doc' ? [r2, r3] : []));

    page = UI.mk('div', { className: 'page ' + k, id: 'page', contentEditable: 'true', spellcheck: false });
    page.innerHTML = k === 'doc' ? data || '<p><br></p>' : (data.length ? data : ['']).map((t) => (typeof t === 'string' ? `<div>${escH(t) || '<br>'}</div>` : `<div><img src="${escH(t.img).replace(/"/g, '&quot;')}" width="${t.w}" height="${t.h}"></div>`)).join('');
    page.addEventListener('input', count);
    page.addEventListener('click', (e) => { if (e.target.tagName === 'IMG') pickImg(e.target); else clearImg(); });
    page.addEventListener('input', clearImg); stage_.addEventListener('scroll', placeImg); addEventListener('resize', placeImg);
    page.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a[href]'); if (a && (e.ctrlKey || e.metaKey)) { e.preventDefault(); api.external(a.href); } else if (a) msg('Ctrl + 클릭으로 링크를 엽니다'); });
    if (k === 'hwp') page.addEventListener('paste', (e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); });
    stage_.append(page); count();
  }

  // ---------- 화면 → 저장 데이터 ----------
  const hex = (c) => {
    if (!c) return undefined;
    let m = /^#([0-9a-f]{6})$/i.exec(c); if (m) return m[1].toUpperCase();
    m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(c); if (m) return (m[1] + m[1] + m[2] + m[2] + m[3] + m[3]).toUpperCase();
    m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(c);
    if (m && (m[4] === undefined || +m[4] > 0)) return [m[1], m[2], m[3]].map((x) => (+x).toString(16).padStart(2, '0')).join('').toUpperCase();
    return undefined;
  };
  const pt = (s) => { const m = /^([\d.]+)(pt|px)$/.exec(s); return m ? (m[2] === 'pt' ? +m[1] : Math.round(+m[1] * 0.75 * 2) / 2) : undefined; };
  function inline(n, st, out) {
    if (n.nodeType === 3) { if (n.nodeValue) out.push({ t: n.nodeValue.replace(/ /g, ' '), ...st }); return; }
    if (n.nodeType !== 1) return;
    const tag = n.tagName, cs = n.style;
    if (tag === 'BR') { out.push({ br: 1 }); return; }
    if (tag === 'VIDEO') { out.push({ t: '▶ 영상: ' + (n.dataset.name || '영상'), i: 1 }); return; }
    if (tag === 'IMG') {
      let w = n.width || n.naturalWidth || 200, h = n.height || n.naturalHeight || 150;
      if (w > 600) { h = Math.round((h * 600) / w); w = 600; }
      out.push({ img: asPng(n), w, h }); return;
    }
    const s = { ...st }, td = cs.textDecorationLine || cs.textDecoration || '';
    if (tag === 'B' || tag === 'STRONG' || /^(bold|[6-9]00)$/.test(cs.fontWeight)) s.b = 1;
    if (tag === 'I' || tag === 'EM' || cs.fontStyle === 'italic') s.i = 1;
    if (tag === 'U' || td.includes('underline')) s.u = 1;
    if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL' || td.includes('line-through')) s.s = 1;
    if (tag === 'SUB') s.sub = 1;
    if (tag === 'SUP') s.sup = 1;
    if (cs.color) s.color = hex(cs.color);
    if (cs.backgroundColor) s.hl = hex(cs.backgroundColor);
    if (cs.fontSize) s.sz = pt(cs.fontSize);
    if (cs.fontFamily) s.font = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim();
    if (tag === 'FONT') { if (n.color) s.color = hex(n.color); if (n.face) s.font = n.face; }
    if (tag === 'A') { const h = n.getAttribute('href') || ''; if (/^(https?:|mailto:)/i.test(h)) s.link = h; }
    n.childNodes.forEach((c) => inline(c, s, out));
  }
  // docx는 png·jpg·gif만 담을 수 있어서 webp·bmp·svg 그림은 png로 바꿔 저장한다
  const asPng = (img) => {
    if (/^data:image\/(png|jpeg|gif);base64,/.test(img.src)) return img.src;
    try { const c = document.createElement('canvas'); c.width = img.naturalWidth || 200; c.height = img.naturalHeight || 150; c.getContext('2d').drawImage(img, 0, 0); return c.toDataURL('image/png'); } catch { return ''; }
  };
  const BLOCK = /^(P|H[1-6]|DIV|BLOCKQUOTE|PRE|UL|OL|TABLE)$/;
  function attrs(el, ctx) {
    const a = { ...ctx }, cs = el.style;
    const h = /^H([1-6])$/.exec(el.tagName); if (h) a.h = +h[1];
    if (cs.textAlign) a.align = cs.textAlign === 'justify' ? 'both' : cs.textAlign;
    if (cs.lineHeight && !Number.isNaN(parseFloat(cs.lineHeight))) a.lh = parseFloat(cs.lineHeight);
    if (cs.marginLeft) a.ind = (a.ind || 0) + (parseFloat(cs.marginLeft) || 0);
    return a;
  }
  function runsOf(nodes) {
    const runs = []; nodes.forEach((n) => inline(n, {}, runs));
    while (runs.length && runs.at(-1).br) runs.pop(); // 크롬이 줄 끝에 붙이는 <br>
    return runs.length ? runs : [{ t: '' }];
  }
  function blocksOf(root, ctx = {}) {
    const out = []; let pend = [];
    const flush = () => { if (pend.some((n) => n.nodeType !== 3 || n.nodeValue.trim())) out.push({ t: 'p', ...ctx, runs: runsOf(pend) }); pend = []; };
    for (const n of root.childNodes) {
      if (n.nodeType !== 1) { pend.push(n); continue; }
      if (n.tagName === 'UL' || n.tagName === 'OL') { flush(); listBlocks(n, 0, out, ctx); }
      else if (n.tagName === 'TABLE') { flush(); out.push({ t: 'table', rows: [...n.rows].map((tr) => [...tr.cells].map((td) => { const b = blocksOf(td); return b.length ? b : [{ t: 'p', runs: [{ t: '' }] }]; })) }); }
      else if (BLOCK.test(n.tagName)) {
        flush();
        const a = attrs(n, ctx);
        if ([...n.children].some((c) => BLOCK.test(c.tagName))) out.push(...blocksOf(n, a));
        else out.push({ t: 'p', ...a, runs: runsOf([...n.childNodes]) });
      } else pend.push(n);
    }
    flush();
    return out;
  }
  function listBlocks(list, lvl, out, ctx) {
    const type = list.tagName === 'OL' ? 'ol' : 'ul';
    for (const li of list.children) {
      if (li.tagName !== 'LI') continue;
      const a = attrs(li, ctx), own = [...li.childNodes].filter((c) => !(c.nodeType === 1 && /^(UL|OL)$/.test(c.tagName)));
      const lr = runsOf(own); while (lr.length > 1 && lr[0].br) lr.shift();
      out.push({ t: 'p', ...a, list: type, lvl, runs: lr });
      [...li.children].filter((c) => /^(UL|OL)$/.test(c.tagName)).forEach((c) => listBlocks(c, lvl + 1, out, ctx));
    }
  }
  const collectDoc = () => { const b = blocksOf(page); return b.length ? b : [{ t: 'p', runs: [{ t: '' }] }]; };
  // 한글 문서: 문단은 글자, 그림은 {img,w,h}
  const imgItem = (im) => { let w = im.width || im.naturalWidth || 200, h = im.height || im.naturalHeight || 150; if (w > 600) { h = Math.round((h * 600) / w); w = 600; } return { img: asPng(im), w, h }; };
  const collectText = () => [...page.childNodes].flatMap((n) => {
    if (n.nodeType === 3) return [n.nodeValue];
    if (n.tagName === 'IMG') return [imgItem(n)];
    const ims = [...n.querySelectorAll('img')], text = (n.innerText ?? n.textContent).replace(/\n$/, '');
    return ims.length ? [...(text.trim() ? [text] : []), ...ims.map(imgItem)] : [text];
  });
  return { draw, collect: () => (kind === 'doc' ? collectDoc() : collectText()), count, exec: ex, undo: () => ex('undo'), redo: () => ex('redo') };
})();

// ================= 앱 공통 =================
function show(kind, data, file) {
  cur = { kind, file: file || null };
  document.body.dataset.app = kind;
  tools.innerHTML = ''; stage.innerHTML = ''; stage.className = ''; $('#cnt').textContent = '';
  if (kind === 'doc' && data && typeof data === 'object') {
    let html = data.html;
    try { if (data.raw) html = DocxHtml.convert(data.raw); } catch (e) { console.warn('서식 변환 실패, 기본 변환 사용:', e); }
    data = html;
  }
  if (kind === 'doc' || kind === 'hwp') Ed.draw(kind, data, stage, tools);
  else if (kind === 'slide') Slides.draw(data, stage, tools);
  else if (kind === 'sheet') Sheet.draw(data, stage, tools);
  else EDITORS[kind].draw(data, stage, tools);
  dirty = false; title(file);
}
// ---------- 홈 화면 ----------
const KINDS = { doc: ['문서', '.docx', '#2f6bff', 'appdoc'], slide: ['프레젠테이션', '.pptx', '#f0592b', 'appslide'], hwp: ['한글', '.hwpx', '#12a08a', 'apphwp'], sheet: ['표 계산', '.xlsx', '#1f9d55', 'appsheet'], paint: ['이미지 편집', '.png .jpg', '#8b5cf6', 'appimg'], vector: ['벡터 그래픽', '.svg', '#e0457b', 'appvec'], cad: ['도면 (CAD)', '.dxf', '#3d4f6b', 'appcad'] };
const recents = () => { try { return JSON.parse(localStorage.getItem('recent')) || []; } catch { return []; } };
const addRecent = (file, kind) => { if (file) localStorage.setItem('recent', JSON.stringify([{ file, kind, t: Date.now() }, ...recents().filter((x) => x.file !== file)].slice(0, 10))); };
const ago = (t) => { const m = Math.floor((Date.now() - t) / 60000); return m < 1 ? '방금' : m < 60 ? m + '분 전' : m < 1440 ? Math.floor(m / 60) + '시간 전' : Math.floor(m / 1440) + '일 전'; };
function home() {
  cur = { kind: null, file: null }; dirty = false;
  document.body.dataset.app = 'home';
  tools.innerHTML = ''; stage.innerHTML = ''; $('#cnt').textContent = ''; title(null); document.title = '홈';
  const rc = recents();
  stage.innerHTML = `<div id="home">
    <h2>새로 만들기</h2>
    <div class="cards">${Object.entries(KINDS).map(([k, [n, ext, c, ic]]) => `<button class="card" data-k="${k}" style="--c:${c}"><div class="ci">${Icons.svg(ic)}</div><b>${n}</b><span>${ext}</span></button>`).join('')}</div>
    <div class="sec"><h2>파일 열기</h2><div class="openbox" id="dz"><p>내 컴퓨터의 문서를 열어 보세요.<br>파일을 이 칸으로 끌어다 놓아도 됩니다. (.docx .pptx .hwpx .xlsx .png .jpg .svg .dxf)</p><button id="hopen">${Icons.svg('open')}파일 열기</button></div></div>
    <div class="sec"><h2>최근 문서${rc.length ? '<button class="clear" id="hclr">목록 지우기</button>' : ''}</h2>
    <div class="recent">${rc.length ? rc.map((x, i) => { const [n, , c, ic] = KINDS[x.kind]; return `<button class="rec" data-i="${i}" style="--c:${c}"><div class="ri">${Icons.svg(ic)}</div><div><b>${escH(base(x.file))}</b><small>${escH(x.file)}</small></div><time>${ago(x.t)}</time></button>`; }).join('') : '<div class="empty">아직 연 문서가 없습니다</div>'}</div></div>
  </div>`;
  const h = $('#home');
  h.querySelectorAll('.card').forEach((b) => { b.onclick = () => create(b.dataset.k); });
  api.recoveryList().then((l) => { // 닫기 전에 저장하지 못한 이름 없는 문서
    if (!l.length || !$('#home')) return;
    const box = UI.mk('div', { className: 'recov' }, UI.mk('b', { textContent: '자동 저장된 문서가 있습니다' }));
    for (const x of l) {
      const n = KINDS[x.kind][0];
      box.append(UI.mk('button', { textContent: n + ' 복구', onclick: async () => { const r = await api.recoveryOpen(x.kind); if (r && !r.error) { show(r.kind, r.data, null); window.markDirty(); } else msg('복구 실패', 'err'); } }), UI.mk('button', { textContent: '버리기', onclick: () => { api.recoveryDiscard(x.kind); box.remove(); } }));
    }
    h.prepend(box);
  });
  $('#hopen').onclick = () => openFile();
  h.querySelectorAll('.rec').forEach((b) => { b.onclick = () => openFile(rc[b.dataset.i].file); });
  if ($('#hclr')) $('#hclr').onclick = () => { localStorage.removeItem('recent'); home(); };
  const dz = $('#dz');
  dz.addEventListener('dragenter', () => dz.classList.add('drag')); dz.addEventListener('dragleave', () => dz.classList.remove('drag')); dz.addEventListener('drop', () => dz.classList.remove('drag'));
}
function title(f) { $('#fname').textContent = (f ? base(f) : '(저장 안 됨)') + (dirty ? ' ●' : ''); $('#fname').title = f || ''; document.title = (dirty ? '● ' : '') + (f ? base(f) + ' - ' : '') + '미니오피스'; }
const EDITORS = { doc: Ed, hwp: Ed, slide: Slides, sheet: Sheet, paint: Paint, vector: Vector, cad: Cad };
const collect = () => EDITORS[cur.kind].collect();

// ---------- 저장 안 된 변경 ----------
let dirty = false, rev = 0;
window.markDirty = () => { rev++; if (cur.kind && !dirty) { dirty = true; title(cur.file); } };
window.__isDirty = () => dirty && !!cur.kind;
window.__closeFlow = () => proceed(); // 창을 닫을 때 main이 호출. true면 닫는다
const discardRecovery = () => { if (cur.kind && !cur.file) api.recoveryDiscard(cur.kind); };
stage.addEventListener('input', () => window.markDirty(), true); // 문서·슬라이드·표 입력
stage.addEventListener('paste', () => window.markDirty(), true); stage.addEventListener('cut', () => window.markDirty(), true);
// 저장 안 된 내용이 있으면 저장/저장 안 함/취소를 묻는다. true면 계속 진행.
async function proceed() {
  if (!dirty || !cur.kind) return true;
  const r = await askSave(cur.file ? base(cur.file) : '제목 없음');
  if (r === 2) return false;
  if (r === 0 && !(await save(false))) return false;
  if (r === 1) discardRecovery();
  return true;
}
async function openFile(file) {
  const r = await api.open(file);
  if (!r) return;
  if (r.error) { if (file) localStorage.setItem('recent', JSON.stringify(recents().filter((x) => x.file !== file))); return msg('열기 실패: ' + r.error, 'err'); }
  if (!(await proceed())) return;
  show(r.kind, r.data, r.file); addRecent(r.file, r.kind); msg('열었습니다', 'info');
}
// 새 버전 알림(자동으로 내려받은 뒤 다시 시작을 묻는다)
api.onUpdate((d) => {
  let bar = $('#updbar');
  if (d.state === 'downloading') return toast(`새 버전 ${d.version}을(를) 내려받는 중입니다`, 'info');
  if (!bar) { bar = UI.mk('div', { id: 'updbar' }); document.body.append(bar); }
  bar.innerHTML = '';
  bar.append(UI.mk('span', { textContent: `새 버전 ${d.version}이(가) 준비됐습니다` }),
    UI.mk('button', { className: 'pri', textContent: '지금 다시 시작', onclick: async () => { if (await proceed()) api.installUpdate(); } }),
    UI.mk('button', { textContent: '나중에(종료할 때 자동 설치)', onclick: () => bar.remove() }));
});
async function save(saveAs) {
  if (!cur.kind) { msg('먼저 문서를 만들거나 열어 주세요'); return false; }
  const my = rev, r = await api.save({ kind: cur.kind, file: cur.file, data: collect(), saveAs });
  if (!r) return false;
  if (r.error) {
    if (['EBUSY', 'EPERM', 'EACCES'].includes(r.code)) { msg('다른 프로그램에서 열려 있거나 쓸 수 없는 위치입니다. 다른 이름으로 저장합니다', 'err'); return saveAs ? false : save(true); }
    msg('저장 실패: ' + r.error, 'err'); return false;
  }
  cur.file = r.file; if (my === rev) dirty = false; addRecent(r.file, cur.kind); title(r.file); msg('저장했습니다: ' + r.file, 'ok');
  return true;
}
// ---------- 10초 자동 저장 ----------
let saving = false;
async function autosave() {
  if (localStorage.getItem('autosave') === '0' || !dirty || !cur.kind || saving) return;
  const ed = $('#ed'); if (cur.kind === 'sheet' && ed && !ed.hidden) return; // 셀 입력 중에는 건너뛴다
  const my = rev; saving = true;
  try {
    const r = await api.save({ kind: cur.kind, file: cur.file, data: collect(), auto: true }), t = new Date().toLocaleTimeString('ko-KR');
    if (!r) return;
    if (r.error) msg('자동 저장 실패: ' + r.error);
    else if (r.recovery) msg(`자동 저장됨 ${t} (복구용 임시 사본 · 파일로 저장하려면 Ctrl+S)`);
    else { cur.file = r.file; if (my === rev) { dirty = false; title(cur.file); } msg('자동 저장됨 ' + t); }
  } finally { saving = false; }
}
setInterval(autosave, 10000);
window.__autosave = autosave;
const NEW = { doc: () => show('doc', ''), slide: () => show('slide', []), hwp: () => show('hwp', []), sheet: () => show('sheet', null), paint: () => show('paint', null), vector: () => show('vector', ''), cad: () => show('cad', '') };
const create = async (k) => { if (await proceed()) NEW[k](); };
$('#open').onclick = () => openFile();
$('#save').onclick = () => save(false);
$('#saveas').onclick = () => save(true);
// 파일 끌어다 놓기
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) openFile(api.pathOf(f)); });

// 상단 버튼에 아이콘 넣기
const TOPI = { '#setbtn': 'gear', '#homebtn': 'home', '#newbtn': 'plus', '#open': 'open', '#saveas': 'saveas', '#save': 'save' };
for (const [sel, ic] of Object.entries(TOPI)) $(sel).insertAdjacentHTML('afterbegin', Icons.svg(ic));

const goHome = async () => { if (await proceed()) home(); };
$('#homebtn').onclick = goHome;
home();
api.onOpen((f) => openFile(f)); // 파일 더블클릭 / 다른 창에서 넘어온 파일

window.__open = openFile; // 테스트용
window.__collect = collect;
window.__save = (file) => api.save({ kind: cur.kind, file, data: collect() });

// ---------- 확대/축소 (상태 막대 버튼, Ctrl +/-/0, Ctrl+휠·핀치) ----------
const Z = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
function setZoom(z) {
  z = Math.min(3, Math.max(0.5, z)); api.setZoom(z); localStorage.setItem('zoom', z);
  $('#zv').textContent = Math.round(z * 100) + '%';
}
const stepZoom = (d) => { const c = api.getZoom(); setZoom(d > 0 ? Z.find((v) => v > c + 0.001) || 3 : [...Z].reverse().find((v) => v < c - 0.001) || 0.5); };
$('#zo').onclick = () => stepZoom(-1); $('#zi').onclick = () => stepZoom(1); $('#zv').onclick = () => setZoom(1);
document.addEventListener('wheel', (e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom(api.getZoom() * (e.deltaY < 0 ? 1.08 : 1 / 1.08)); } }, { passive: false });
setZoom(+localStorage.getItem('zoom') || 1);

// ---------- 새로 만들기 메뉴 · 설정 · 단축키 ----------
const menu = UI.mk('div', { id: 'newmenu', hidden: true });
Object.entries(KINDS).forEach(([k, [n, ext, c, ic]], i) => {
  const b = UI.mk('button'); b.style.setProperty('--c', c);
  b.innerHTML = `<span class="mi">${Icons.svg(ic)}</span><span>${n}</span><small>${ext}</small>`;
  b.onclick = () => { menu.hidden = true; create(k); };
  menu.append(b);
});
document.body.append(menu);
$('#newbtn').onclick = (e) => { e.stopPropagation(); const r = $('#newbtn').getBoundingClientRect(); menu.style.left = r.left + 'px'; menu.style.top = r.bottom + 6 + 'px'; menu.hidden = !menu.hidden; };
document.addEventListener('mousedown', (e) => { if (!menu.hidden && !menu.contains(e.target) && e.target.closest('#newbtn') === null) menu.hidden = true; });

function openSettings() {
  const on = localStorage.getItem('autosave') !== '0';
  const chk = UI.mk('input', { type: 'checkbox', checked: on, onchange: () => localStorage.setItem('autosave', chk.checked ? '1' : '0') });
  Keys.openSettings(UI.mk('label', { className: 'kauto' }, chk, '10초마다 자동 저장 (열어 둔 파일에는 바로 저장하고, 이름 없는 문서는 복구용 사본을 둡니다)'));
}
$('#setbtn').onclick = openSettings;

Keys.setKindFn(() => cur.kind);
{
  const K = Keys.define, F = '파일 · 화면', E = '편집', field = (e) => e && /^(INPUT|TEXTAREA)$/.test(e.target.tagName);
  K('save', '저장', F, 'Ctrl+S', () => { save(false); });
  K('saveAs', '다른 이름으로 저장', F, 'Ctrl+Shift+S', () => { save(true); });
  K('open', '파일 열기', F, 'Ctrl+O', () => { openFile(); });
  K('home', '홈 화면', F, 'Ctrl+Shift+H', goHome);
  K('settings', '설정 열기', F, 'Ctrl+,', openSettings);
  K('print', '인쇄', F, 'Ctrl+P', () => { if (!cur.kind) return false; window.print(); });
  Object.entries(KINDS).forEach(([k, [n]], i) => K('new.' + k, '새로 만들기: ' + n, F, 'Ctrl+Alt+' + (i + 1), () => create(k)));
  K('zoomIn', '화면 확대', F, ['Ctrl+=', 'Ctrl+Shift+='], () => stepZoom(1));
  K('zoomOut', '화면 축소', F, 'Ctrl+-', () => stepZoom(-1));
  K('zoomReset', '화면 100%', F, 'Ctrl+0', () => setZoom(1));
  const hist = (d) => (e) => { if (!cur.kind || field(e)) return false; const ed = EDITORS[cur.kind]; (d < 0 ? ed.undo : ed.redo)(); };
  K('undo', '되돌리기 (전으로)', E, 'Ctrl+Z', hist(-1));
  K('redo', '다시 실행 (앞으로)', E, ['Ctrl+Y', 'Ctrl+Shift+Z'], hist(1));
  const D = ['doc'], X = (c) => () => Ed.exec(c);
  const G = '문서 서식';
  K('bold', '굵게', G, 'Ctrl+B', X('bold'), D); K('italic', '기울임', G, 'Ctrl+I', X('italic'), D); K('underline', '밑줄', G, 'Ctrl+U', X('underline'), D); K('strike', '취소선', G, 'Ctrl+Shift+X', X('strikeThrough'), D);
  K('alignL', '왼쪽 맞춤', G, 'Ctrl+L', X('justifyLeft'), D); K('alignC', '가운데 맞춤', G, 'Ctrl+E', X('justifyCenter'), D); K('alignR', '오른쪽 맞춤', G, 'Ctrl+R', X('justifyRight'), D); K('alignJ', '양쪽 맞춤', G, 'Ctrl+J', X('justifyFull'), D);
  K('ul', '글머리 기호 목록', G, 'Ctrl+Shift+8', X('insertUnorderedList'), D); K('ol', '번호 목록', G, 'Ctrl+Shift+7', X('insertOrderedList'), D);
  const SL = ['slide'];
  K('present', '발표 시작', '프레젠테이션', 'F5', () => Slides.present(), SL); K('slideAdd', '새 슬라이드', '프레젠테이션', 'Ctrl+M', () => Slides.add(), SL); K('slideDup', '슬라이드 복제', '프레젠테이션', 'Ctrl+D', () => Slides.dup(), SL);
}
window.__keys = Keys;
