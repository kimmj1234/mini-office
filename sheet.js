// 표 계산: 수식, 셀 서식, 범위 선택, 행/열 편집, 정렬, 여러 시트, 실행취소
const Sheet = (() => {
  const NUMRE = /^-?(0|[1-9]\d*)(\.\d+)?$/;
  const E = (m) => new Error(m);
  let M, S, anchor, focus, undo, redo, editing, dragging;
  let grid, table, ed, nb, fb, tabs, dims;

  const colName = (n) => { let s = ''; for (n++; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
  const parseRef = (s) => { const m = /^([A-Z]+)(\d+)$/.exec(s.toUpperCase()); let c = 0; for (const ch of m[1]) c = c * 26 + ch.charCodeAt(0) - 64; return { c: c - 1, r: +m[2] - 1 }; };

  // ---------- 수식 계산 (eval 없이 직접 파싱) ----------
  const TOK = /\s*(?:(\d+\.?\d*|\.\d+)|"((?:[^"]|"")*)"|([A-Za-z_][A-Za-z_0-9]*)(?=\()|(\$?[A-Za-z]{1,3}\$?\d+:\$?[A-Za-z]{1,3}\$?\d+)|(\$?[A-Za-z]{1,3}\$?\d+)|(<=|>=|<>|[-+*\/^(),<>=&%]))/y;
  function evaluate(src, get) {
    const toks = [];
    for (let i = 0; i < src.length;) {
      TOK.lastIndex = i;
      const m = TOK.exec(src);
      if (!m) { if (/^\s*$/.test(src.slice(i))) break; throw E('#NAME?'); }
      i = TOK.lastIndex;
      if (m[1] !== undefined) toks.push({ t: 'n', v: parseFloat(m[1]) });
      else if (m[2] !== undefined) toks.push({ t: 's', v: m[2].replace(/""/g, '"') });
      else if (m[3]) toks.push({ t: 'f', v: m[3].toUpperCase() });
      else if (m[4]) toks.push({ t: 'r', v: m[4].replace(/\$/g, '') });
      else if (m[5]) toks.push({ t: 'c', v: m[5].replace(/\$/g, '') });
      else toks.push({ t: 'o', v: m[6] });
    }
    let p = 0;
    const peek = () => toks[p];
    const isOp = (v) => peek() && peek().t === 'o' && peek().v === v;
    const num = (v) => {
      if (Array.isArray(v)) throw E('#VALUE!');
      if (v === '' || v == null) return 0;
      const n = typeof v === 'number' ? v : Number(v);
      if (Number.isNaN(n)) throw E('#VALUE!');
      return n;
    };
    const CMP = ['=', '<>', '<', '>', '<=', '>='];
    function cmp() {
      let a = concat();
      while (peek() && peek().t === 'o' && CMP.includes(peek().v)) {
        const o = toks[p++].v, b = concat();
        const [x, y] = typeof a === 'string' || typeof b === 'string' ? [String(a), String(b)] : [num(a), num(b)];
        a = o === '=' ? x === y : o === '<>' ? x !== y : o === '<' ? x < y : o === '>' ? x > y : o === '<=' ? x <= y : x >= y;
      }
      return a;
    }
    function concat() { let a = add(); while (isOp('&')) { p++; a = String(a) + String(add()); } return a; }
    function add() { let a = mul(); while (isOp('+') || isOp('-')) { const o = toks[p++].v, b = mul(); a = o === '+' ? num(a) + num(b) : num(a) - num(b); } return a; }
    function mul() {
      let a = pow();
      while (isOp('*') || isOp('/')) {
        const o = toks[p++].v, b = pow();
        if (o === '*') a = num(a) * num(b); else { const d = num(b); if (d === 0) throw E('#DIV/0!'); a = num(a) / d; }
      }
      return a;
    }
    function pow() { let a = unary(); while (isOp('^')) { p++; a = Math.pow(num(a), num(unary())); } return a; }
    function unary() { if (isOp('-')) { p++; return -num(unary()); } if (isOp('+')) { p++; return num(unary()); } return post(); }
    function post() { let a = prim(); while (isOp('%')) { p++; a = num(a) / 100; } return a; }
    function prim() {
      const t = toks[p++];
      if (!t) throw E('#ERR');
      if (t.t === 'n' || t.t === 's') return t.v;
      if (t.t === 'c') { const { c, r } = parseRef(t.v); return get(c, r); }
      if (t.t === 'r') {
        const [a, b] = t.v.split(':').map(parseRef), out = [];
        for (let r = Math.min(a.r, b.r); r <= Math.max(a.r, b.r); r++) for (let c = Math.min(a.c, b.c); c <= Math.max(a.c, b.c); c++) out.push(get(c, r));
        return out;
      }
      if (t.t === 'f') {
        if (!isOp('(')) throw E('#NAME?');
        p++;
        const args = [];
        if (!isOp(')')) do { args.push(cmp()); } while (isOp(',') && ++p);
        if (!isOp(')')) throw E('#ERR');
        p++;
        return call(t.v, args);
      }
      if (t.t === 'o' && t.v === '(') { const v = cmp(); if (!isOp(')')) throw E('#ERR'); p++; return v; }
      throw E('#ERR');
    }
    function call(name, args) {
      const nums = args.flat().filter((v) => typeof v === 'number');
      switch (name) {
        case 'SUM': return nums.reduce((a, b) => a + b, 0);
        case 'AVERAGE': if (!nums.length) throw E('#DIV/0!'); return nums.reduce((a, b) => a + b, 0) / nums.length;
        case 'MIN': return nums.length ? Math.min(...nums) : 0;
        case 'MAX': return nums.length ? Math.max(...nums) : 0;
        case 'COUNT': return nums.length;
        case 'COUNTA': return args.flat().filter((v) => v !== '').length;
        case 'ABS': return Math.abs(num(args[0]));
        case 'SQRT': { const x = num(args[0]); if (x < 0) throw E('#NUM!'); return Math.sqrt(x); }
        case 'ROUND': { const f = Math.pow(10, args[1] === undefined ? 0 : num(args[1])); return Math.round(num(args[0]) * f) / f; }
        case 'IF': return args[0] ? args[1] : args[2] ?? false;
        default: throw E('#NAME?');
      }
    }
    const v = cmp();
    if (p < toks.length) throw E('#ERR');
    return Array.isArray(v) ? v[0] : v;
  }

  function valueAt(c, r, stack) {
    const raw = (S.rows[r] || [])[c] ?? '';
    if (raw.length > 1 && raw[0] === '=') {
      const k = r + ',' + c;
      if (stack.has(k) || stack.size > 200) throw E('#REF!');
      stack.add(k);
      try { return evaluate(raw.slice(1), (cc, rr) => valueAt(cc, rr, stack)); } finally { stack.delete(k); }
    }
    return raw !== '' && NUMRE.test(raw) ? Number(raw) : raw;
  }
  const NF = { '0.00': (v) => v.toFixed(2), '#,##0': (v) => Math.round(v).toLocaleString('ko-KR'), '0%': (v) => Math.round(v * 100) + '%', '"₩"#,##0': (v) => '₩' + Math.round(v).toLocaleString('ko-KR') };
  function display(c, r) {
    let v;
    try { v = valueAt(c, r, new Set()); } catch (e) { return String(e.message).startsWith('#') ? e.message : '#ERR'; }
    if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
    if (typeof v === 'number') { const f = NF[S.st[r + ',' + c]?.nf]; return f ? f(v) : String(Math.round(v * 1e10) / 1e10); }
    return v;
  }

  // ---------- 모델 ----------
  const raw = (r, c) => (S.rows[r] || [])[c] ?? '';
  const setRaw = (r, c, v) => { const row = (S.rows[r] ||= []); while (row.length < c) row.push(''); row[c] = v; };
  const used = () => { let R = 0, C = 0; S.rows.forEach((row, r) => row.forEach((v, c) => { if (v !== '' && v != null) { R = Math.max(R, r + 1); C = Math.max(C, c + 1); } })); return { R, C }; };
  const snap = () => { window.markDirty && window.markDirty(); undo.push(JSON.stringify({ rows: S.rows, st: S.st, cw: S.cw })); if (undo.length > 60) undo.shift(); redo = []; };
  const restoreSnap = (j) => { Object.assign(S, JSON.parse(j)); build(); };
  const sel = () => ({ r0: Math.min(anchor.r, focus.r), r1: Math.max(anchor.r, focus.r), c0: Math.min(anchor.c, focus.c), c1: Math.max(anchor.c, focus.c) });
  const cells = (fn) => { const b = sel(); for (let r = b.r0; r <= b.r1; r++) for (let c = b.c0; c <= b.c1; c++) fn(r, c); };

  // ---------- 화면 ----------
  function paintCell(td) {
    const r = +td.dataset.r, c = +td.dataset.c, s = S.st[r + ',' + c] || {};
    const text = display(c, r);
    td.textContent = text;
    td.style.fontWeight = s.b ? '700' : '';
    td.style.fontStyle = s.i ? 'italic' : '';
    td.style.textDecoration = s.u ? 'underline' : '';
    td.style.color = s.c ? '#' + s.c : '';
    td.style.background = s.f ? '#' + s.f : '';
    const isNum = text !== '' && (NUMRE.test(String(text).replace(/[,₩%]/g, '')) || typeof valueAt === 'undefined');
    td.style.textAlign = s.a === 'centre' ? 'center' : s.a || (isNum ? 'right' : '');
  }
  const tdAt = (r, c) => table.rows[r + 1]?.cells[c + 1];
  const refresh = () => table.querySelectorAll('td').forEach(paintCell);
  function paintSel() {
    const b = sel();
    table.querySelectorAll('td.sel,td.act').forEach((t) => t.classList.remove('sel', 'act'));
    for (let r = b.r0; r <= b.r1; r++) for (let c = b.c0; c <= b.c1; c++) tdAt(r, c)?.classList.add('sel');
    tdAt(anchor.r, anchor.c)?.classList.add('act');
    nb.value = b.r0 === b.r1 && b.c0 === b.c1 ? colName(anchor.c) + (anchor.r + 1) : `${colName(b.c0)}${b.r0 + 1}:${colName(b.c1)}${b.r1 + 1}`;
    fb.value = raw(anchor.r, anchor.c);
    tdAt(anchor.r, anchor.c)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function build() {
    const u = used();
    dims = { R: Math.max(100, u.R + 20), C: Math.max(26, u.C + 3) };
    let h = '<thead><tr><th class="corner"></th>';
    for (let c = 0; c < dims.C; c++) h += `<th class="ch" data-c="${c}" style="${S.cw[c] ? `min-width:${S.cw[c]}px;width:${S.cw[c]}px` : ''}">${colName(c)}<i class="rs" data-c="${c}"></i></th>`;
    h += '</tr></thead><tbody>';
    for (let r = 0; r < dims.R; r++) {
      h += `<tr><th class="rh" data-r="${r}">${r + 1}</th>`;
      for (let c = 0; c < dims.C; c++) h += `<td data-r="${r}" data-c="${c}"></td>`;
      h += '</tr>';
    }
    table.innerHTML = h + '</tbody>';
    refresh(); paintSel(); drawTabs();
  }
  function drawTabs() {
    tabs.innerHTML = '';
    M.sheets.forEach((sh, i) => {
      const t = UI.mk('button', { className: 'tab' + (i === M.active ? ' on' : ''), textContent: sh.name });
      t.onclick = () => { if (i !== M.active) switchTo(i); };
      t.ondblclick = () => {
        t.contentEditable = 'true'; t.focus(); getSelection().selectAllChildren(t);
        const done = () => { t.contentEditable = 'false'; const n = t.textContent.trim().replace(/[\\/?*[\]:]/g, '_').slice(0, 31); sh.name = n || sh.name; drawTabs(); };
        t.onblur = done; t.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); t.blur(); } };
      };
      tabs.append(t);
    });
  }
  function switchTo(i) { commit(); M.active = i; S = M.sheets[i]; undo = []; redo = []; anchor = focus = { r: 0, c: 0 }; build(); }

  // ---------- 편집 ----------
  function startEdit(initial) {
    const td = tdAt(anchor.r, anchor.c);
    if (!td) return;
    td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    editing = { r: anchor.r, c: anchor.c };
    Object.assign(ed.style, { left: td.offsetLeft + 'px', top: td.offsetTop + 'px', width: Math.max(td.offsetWidth, 120) + 'px', height: td.offsetHeight + 'px' });
    ed.value = initial ?? raw(anchor.r, anchor.c);
    ed.hidden = false; ed.focus();
  }
  function commit(move) {
    if (!editing) return;
    const { r, c } = editing, v = ed.value;
    editing = null; ed.hidden = true;
    if (v !== raw(r, c)) { snap(); setRaw(r, c, v); }
    refresh(); grid.focus();
    if (move) moveSel(move.dr, move.dc, false); else paintSel();
  }
  function cancelEdit() { editing = null; ed.hidden = true; grid.focus(); }
  function moveSel(dr, dc, extend) {
    const f = { r: Math.max(0, Math.min(dims.R - 1, focus.r + dr)), c: Math.max(0, Math.min(dims.C - 1, focus.c + dc)) };
    if (extend) focus = f; else anchor = focus = f;
    paintSel();
  }
  const prune = (o) => { for (const k of Object.keys(o)) if (!Object.keys(o[k]).length) delete o[k]; };
  function setStyle(prop, val) {
    snap();
    cells((r, c) => { const k = r + ',' + c, s = (S.st[k] ||= {}); if (val === undefined || val === '') delete s[prop]; else s[prop] = val; });
    prune(S.st); refresh();
  }
  function toggle(prop) {
    const on = !(S.st[anchor.r + ',' + anchor.c] || {})[prop];
    setStyle(prop, on ? 1 : undefined);
  }
  function clearRange() { snap(); cells((r, c) => { if (S.rows[r]) S.rows[r][c] = ''; }); refresh(); paintSel(); }

  function shift(axis, at, delta) {
    snap();
    const st = {}, cw = {};
    const mv = (i) => (axis === 'r' ? i : i);
    for (const [k, s] of Object.entries(S.st)) {
      let [r, c] = k.split(',').map(Number);
      const i = axis === 'r' ? r : c;
      let n = i;
      if (delta > 0) n = i >= at ? i + 1 : i; else if (i === at) continue; else n = i > at ? i - 1 : i;
      if (axis === 'r') r = n; else c = n;
      st[r + ',' + c] = s;
    }
    if (axis === 'r') { if (delta > 0) S.rows.splice(at, 0, []); else S.rows.splice(at, 1); }
    else {
      S.rows.forEach((row) => { if (delta > 0) row.splice(at, 0, ''); else row.splice(at, 1); });
      for (const [k, w] of Object.entries(S.cw)) { const i = +k; if (delta > 0) cw[i >= at ? i + 1 : i] = w; else if (i !== at) cw[i > at ? i - 1 : i] = w; }
      S.cw = cw;
    }
    S.st = st; build();
  }
  function sortBy(asc) {
    const b = sel(), u = used();
    const r0 = b.r0 === b.r1 ? 0 : b.r0, r1 = b.r0 === b.r1 ? u.R - 1 : b.r1, col = anchor.c;
    if (r1 <= r0) return;
    snap();
    const idx = Array.from({ length: r1 - r0 + 1 }, (_, i) => r0 + i);
    const key = (r) => { const v = raw(r, col); return v === '' ? null : NUMRE.test(v) ? Number(v) : v; };
    idx.sort((a, c2) => {
      const x = key(a), y = key(c2);
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1; // 빈 칸은 항상 뒤
      const cmpv = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'ko');
      return asc ? cmpv : -cmpv;
    });
    const old = idx.map((r) => S.rows[r] || []), pos = new Map(idx.map((r, i) => [r, r0 + i]));
    old.forEach((row, i) => { S.rows[r0 + i] = row; });
    const st = {};
    for (const [k, s] of Object.entries(S.st)) { const [r, c] = k.split(',').map(Number); st[(pos.get(r) ?? r) + ',' + c] = s; }
    S.st = st; build();
  }
  function autoSum() {
    const b = sel();
    snap();
    if (b.r0 === b.r1 && b.c0 === b.c1) {
      let r = b.r0 - 1;
      while (r >= 0 && NUMRE.test(raw(r, b.c0))) r--;
      if (r === b.r0 - 1) { S_undo(); return; }
      setRaw(b.r0, b.c0, `=SUM(${colName(b.c0)}${r + 2}:${colName(b.c0)}${b.r0})`);
    } else {
      for (let c = b.c0; c <= b.c1; c++) setRaw(b.r1 + 1, c, `=SUM(${colName(c)}${b.r0 + 1}:${colName(c)}${b.r1 + 1})`);
    }
    build();
  }
  const S_undo = () => { undo.pop(); };
  const doUndo = () => { if (!undo.length) return; window.markDirty && window.markDirty(); redo.push(JSON.stringify({ rows: S.rows, st: S.st, cw: S.cw })); restoreSnap(undo.pop()); };
  const doRedo = () => { if (!redo.length) return; window.markDirty && window.markDirty(); undo.push(JSON.stringify({ rows: S.rows, st: S.st, cw: S.cw })); restoreSnap(redo.pop()); };

  // ---------- 그리기 ----------
  function draw(data, stage, tools) {
    M = data && data.sheets && data.sheets.length ? data : { sheets: [{ name: 'Sheet1', rows: [], st: {}, cw: {} }] };
    M.active = 0; S = M.sheets[0]; undo = []; redo = []; editing = null; anchor = focus = { r: 0, c: 0 };
    stage.className = 'flush';
    stage.innerHTML = '<div id="sh"><div id="shbar"><input id="nb" readonly><b>fx</b><input id="fb"></div><div id="shgrid" tabindex="0"><table id="gt"></table><input id="ed" hidden></div><div id="shtabs"></div></div>';
    grid = stage.querySelector('#shgrid'); table = stage.querySelector('#gt'); ed = stage.querySelector('#ed');
    nb = stage.querySelector('#nb'); fb = stage.querySelector('#fb'); tabs = stage.querySelector('#shtabs');
    toolbar(tools); events(); build(); grid.focus();
  }
  function toolbar(t) {
    const B = UI.btn;
    const I = UI.ib;
    t.append(
      I('undo', doUndo, '실행 취소 (Ctrl+Z)'), I('redo', doRedo, '다시 실행 (Ctrl+Y)'), UI.sep(),
      I('bold', () => toggle('b'), '굵게 (Ctrl+B)'), I('italic', () => toggle('i'), '기울임 (Ctrl+I)'), I('underline', () => toggle('u'), '밑줄 (Ctrl+U)'), UI.sep(),
      I('alignl', () => setStyle('a', 'left'), '왼쪽 맞춤'), I('alignc', () => setStyle('a', 'center'), '가운데 맞춤'), I('alignr', () => setStyle('a', 'right'), '오른쪽 맞춤'), UI.sep(),
      UI.color('fontcolor', '#d93025', (v) => setStyle('c', v.slice(1).toUpperCase()), '글자색'),
      UI.color('fill', '#ffe14d', (v) => setStyle('f', v.slice(1).toUpperCase()), '채우기 색'),
      I('eraser', () => setStyle('f', undefined), '채우기 없음'), UI.sep(),
      UI.sel([['', '표시 형식'], ['General', '일반'], ['0.00', '숫자 0.00'], ['#,##0', '천 단위 #,##0'], ['0%', '백분율'], ['"₩"#,##0', '통화(₩)']], (v) => setStyle('nf', v === 'General' ? undefined : v), '표시 형식'), UI.sep(),
      I('rowadd', () => shift('r', anchor.r, 1), '행 삽입'), I('rowdel', () => shift('r', anchor.r, -1), '행 삭제'),
      I('coladd', () => shift('c', anchor.c, 1), '열 삽입'), I('coldel', () => shift('c', anchor.c, -1), '열 삭제'), UI.sep(),
      I('sortasc', () => sortBy(true), '오름차순 정렬 (선택한 열 기준)'), I('sortdesc', () => sortBy(false), '내림차순 정렬 (선택한 열 기준)'), I('sum', autoSum, '자동 합계', '합계'), UI.sep(),
      I('sheetadd', () => { commit(); M.sheets.push({ name: 'Sheet' + (M.sheets.length + 1), rows: [], st: {}, cw: {} }); switchTo(M.sheets.length - 1); }, '시트 추가'),
      I('sheetdel', () => { if (M.sheets.length < 2) return; commit(); M.sheets.splice(M.active, 1); M.active = Math.min(M.active, M.sheets.length - 1); S = M.sheets[M.active]; undo = []; redo = []; anchor = focus = { r: 0, c: 0 }; build(); }, '시트 삭제'),
    );
  }
  function events() {
    const cellOf = (e) => e.target.closest?.('td');
    grid.addEventListener('mousedown', (e) => {
      if (e.target === ed) return;
      if (e.target.classList?.contains('rs')) { resize(e); return; }
      commit();
      const td = cellOf(e), ch = e.target.closest?.('th.ch'), rh = e.target.closest?.('th.rh');
      e.preventDefault(); grid.focus();
      if (td) { const p = { r: +td.dataset.r, c: +td.dataset.c }; if (e.shiftKey) focus = p; else anchor = focus = p; dragging = true; }
      else if (ch) { anchor = { r: 0, c: +ch.dataset.c }; focus = { r: dims.R - 1, c: +ch.dataset.c }; }
      else if (rh) { anchor = { r: +rh.dataset.r, c: 0 }; focus = { r: +rh.dataset.r, c: dims.C - 1 }; }
      paintSel();
    });
    grid.addEventListener('mouseover', (e) => { const td = cellOf(e); if (dragging && td) { focus = { r: +td.dataset.r, c: +td.dataset.c }; paintSel(); } });
    document.addEventListener('mouseup', () => { dragging = false; });
    grid.addEventListener('dblclick', (e) => { if (cellOf(e)) startEdit(); });
    ed.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); commit({ dr: e.shiftKey ? -1 : 1, dc: 0 }); }
      else if (e.key === 'Tab') { e.preventDefault(); commit({ dr: 0, dc: e.shiftKey ? -1 : 1 }); }
      else if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); }
    });
    ed.addEventListener('input', () => { fb.value = ed.value; });
    fb.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { snap(); setRaw(anchor.r, anchor.c, fb.value); refresh(); grid.focus(); }
      else if (e.key === 'Escape') { fb.value = raw(anchor.r, anchor.c); grid.focus(); }
    });
    grid.addEventListener('keydown', (e) => {
      if (e.target === ed) return;
      const k = e.key, mod = e.ctrlKey || e.metaKey, l = k.toLowerCase();
      if (mod) {
        if (l === 'b') toggle('b'); else if (l === 'i') toggle('i'); else if (l === 'u') toggle('u');
        else if (l === 'z') doUndo(); else if (l === 'y') doRedo(); else return;
        e.preventDefault(); return;
      }
      const D = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[k];
      if (D) { e.preventDefault(); moveSel(D[0], D[1], e.shiftKey); }
      else if (k === 'Enter' || k === 'F2') { e.preventDefault(); startEdit(); }
      else if (k === 'Tab') { e.preventDefault(); moveSel(0, e.shiftKey ? -1 : 1, false); }
      else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); clearRange(); }
      else if (k.length === 1 && !e.altKey) { e.preventDefault(); startEdit(''); ed.value = k; fb.value = k; }
    });
    const tsv = () => { const b = sel(); const out = []; for (let r = b.r0; r <= b.r1; r++) { const row = []; for (let c = b.c0; c <= b.c1; c++) row.push(raw(r, c)); out.push(row.join('\t')); } return out.join('\n'); };
    grid.addEventListener('copy', (e) => { if (editing) return; e.clipboardData.setData('text/plain', tsv()); e.preventDefault(); });
    grid.addEventListener('cut', (e) => { if (editing) return; e.clipboardData.setData('text/plain', tsv()); e.preventDefault(); clearRange(); });
    grid.addEventListener('paste', (e) => {
      if (editing) return;
      e.preventDefault();
      const rows = e.clipboardData.getData('text/plain').replace(/\r/g, '').replace(/\n$/, '').split('\n').map((l) => l.split('\t'));
      if (!rows.length || (rows.length === 1 && rows[0][0] === '')) return;
      snap();
      rows.forEach((row, i) => row.forEach((v, j) => setRaw(anchor.r + i, anchor.c + j, v)));
      focus = { r: anchor.r + rows.length - 1, c: anchor.c + Math.max(...rows.map((r) => r.length)) - 1 };
      build();
    });
  }
  function resize(e) {
    e.preventDefault(); e.stopPropagation();
    const c = +e.target.dataset.c, th = e.target.parentElement, x0 = e.clientX, w0 = th.offsetWidth;
    const move = (m) => { const w = Math.max(30, w0 + m.clientX - x0); th.style.width = th.style.minWidth = w + 'px'; S.cw[c] = w; };
    const up = () => { document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); };
    document.addEventListener('mousemove', move); document.addEventListener('mouseup', up);
  }
  function collect() {
    commit();
    return { sheets: M.sheets.map((sh) => {
      const rows = sh.rows.map((r) => Array.from(r || [], (v) => v ?? ''));
      while (rows.length && rows.at(-1).every((v) => v === '')) rows.pop();
      // 수식의 계산 결과도 함께 저장한다(수식을 다시 계산하지 않는 뷰어·미리보기에서도 값이 보이게)
      const keep = S, vals = {}; S = sh;
      try { rows.forEach((r, ri) => r.forEach((v, ci) => { if (typeof v === 'string' && v.length > 1 && v[0] === '=') { try { const x = valueAt(ci, ri, new Set()); if (typeof x === 'number' && Number.isFinite(x) || typeof x === 'string' || typeof x === 'boolean') vals[ri + ',' + ci] = x; } catch { /* 오류 값은 저장하지 않는다 */ } } })); } finally { S = keep; }
      return { name: sh.name, rows: rows.map((r) => { let n = r.length; while (n && r[n - 1] === '') n--; return r.slice(0, n); }), st: sh.st, cw: sh.cw, vals };
    }) };
  }
  return { draw, collect, evaluate, undo: () => doUndo(), redo: () => doRedo() };
})();
