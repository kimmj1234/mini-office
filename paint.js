// 이미지 편집(포토샵형): 레이어, 브러시·지우개·페인트통·스포이트·도형·글자·이동·사각형 선택, 보정 필터, 회전·뒤집기·크기·자르기, 되돌리기.
// 저장은 보이는 레이어를 합친 PNG(또는 JPG). 레이어 정보는 파일에 남지 않는다.
const Paint = (() => {
  const TOOLS = [['move', 'tmove', '이동', 'V'], ['marquee', 'tmarq', '사각형 선택', 'M'], ['brush', 'tbrush', '브러시', 'B'], ['eraser', 'eraser', '지우개', 'E'], ['fill', 'tbucket', '페인트 통', 'G'],
    ['picker', 'tpick', '스포이트', 'I'], ['line', 'tline', '직선', 'L'], ['rect', 'trect', '사각형', 'U'], ['ellipse', 'tellipse', '타원', 'O'], ['text', 'ttext', '글자', 'T']];
  let W, H, L, act, tool, fg, bg, size, alpha, shapeFill, sel, U, R, view, vx, wrap, root, layersBox, toolBtns, sizeSel, opSel, loadToken = 0;
  const mkc = (w = W, h = H) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const ctxOf = (c) => c.getContext('2d', { willReadFrequently: true });
  const dirty = () => window.markDirty && window.markDirty();
  const layer = (name, fill) => { const c = mkc(); if (fill) { const x = ctxOf(c); x.fillStyle = fill; x.fillRect(0, 0, W, H); } return { name, c, vis: true, op: 1 }; };
  const cur = () => L[act];
  const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

  // ---------- 되돌리기 ----------
  const snapshot = () => ({ W, H, act, L: L.map((l) => ({ name: l.name, vis: l.vis, op: l.op, img: ctxOf(l.c).getImageData(0, 0, W, H) })) });
  function apply(s) {
    W = s.W; H = s.H; act = s.act; sel = null;
    L = s.L.map((l) => { const c = mkc(); ctxOf(c).putImageData(l.img, 0, 0); return { name: l.name, c, vis: l.vis, op: l.op }; });
    fitView(); layersUI(); refresh();
  }
  const push = () => { U.push(snapshot()); const max = Math.max(5, Math.min(40, Math.floor(3e8 / (W * H * 4 * L.length)))); while (U.length > max) U.shift(); R = []; dirty(); };
  const undo = () => { if (!U || !U.length) return; R.push(snapshot()); apply(U.pop()); dirty(); };
  const redo = () => { if (!R || !R.length) return; U.push(snapshot()); apply(R.pop()); dirty(); };

  // ---------- 화면 ----------
  function fitView() { view.width = W; view.height = H; wrap.style.width = W + 'px'; wrap.style.height = H + 'px'; $('#psize').textContent = `${W} × ${H}px`; }
  function refresh(extra) {
    vx.clearRect(0, 0, W, H);
    for (const l of L) if (l.vis) { vx.globalAlpha = l.op; vx.drawImage(l.c, 0, 0); }
    vx.globalAlpha = 1;
    if (extra) extra(vx);
    if (sel) { vx.save(); vx.lineWidth = 1; vx.strokeStyle = '#fff'; vx.strokeRect(sel.x + .5, sel.y + .5, sel.w, sel.h); vx.setLineDash([6, 4]); vx.strokeStyle = '#000'; vx.strokeRect(sel.x + .5, sel.y + .5, sel.w, sel.h); vx.restore(); }
  }
  const pos = (e) => { const r = view.getBoundingClientRect(); return { x: Math.round((e.clientX - r.left) * (W / r.width)), y: Math.round((e.clientY - r.top) * (H / r.height)) }; };

  // ---------- 그리기 ----------
  function seg(x, a, b, eraser) {
    x.save(); x.lineCap = x.lineJoin = 'round'; x.lineWidth = size; x.strokeStyle = eraser ? '#000' : fg;
    x.globalCompositeOperation = eraser ? 'destination-out' : 'source-over';
    x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.stroke(); x.restore();
  }
  function shape(x, t, a, b) {
    x.save(); x.lineWidth = size; x.strokeStyle = fg; x.fillStyle = fg; x.lineCap = 'round'; x.lineJoin = 'round'; x.globalAlpha = alpha;
    x.beginPath();
    if (t === 'line') { x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); } else if (t === 'rect') x.rect(a.x, a.y, b.x - a.x, b.y - a.y);
    else x.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2, 0, 0, Math.PI * 2);
    if (t !== 'line' && shapeFill) x.fill(); else x.stroke();
    x.restore();
  }
  function flood(sx, sy) {
    const x = ctxOf(cur().c), id = x.getImageData(0, 0, W, H), d = id.data, i0 = (sy * W + sx) * 4, t = [d[i0], d[i0 + 1], d[i0 + 2], d[i0 + 3]], tol = 28;
    const [r, g, b] = hexRgb(fg), seen = new Uint8Array(W * H), ok = (i) => Math.abs(d[i] - t[0]) <= tol && Math.abs(d[i + 1] - t[1]) <= tol && Math.abs(d[i + 2] - t[2]) <= tol && Math.abs(d[i + 3] - t[3]) <= tol;
    const st = [sx, sy], lim = sel || { x: 0, y: 0, w: W, h: H };
    while (st.length) {
      let y = st.pop(), px = st.pop();
      while (px >= lim.x && ok((y * W + px) * 4) && !seen[y * W + px]) px--;
      px++;
      let up = false, dn = false;
      while (px < lim.x + lim.w && px < W && ok((y * W + px) * 4) && !seen[y * W + px]) {
        const k = y * W + px; seen[k] = 1; d[k * 4] = r; d[k * 4 + 1] = g; d[k * 4 + 2] = b; d[k * 4 + 3] = Math.round(255 * alpha) + (1 - alpha) * d[k * 4 + 3] | 0;
        if (y > lim.y) { const o = ok(((y - 1) * W + px) * 4) && !seen[(y - 1) * W + px]; if (o && !up) { st.push(px, y - 1); up = true; } else if (!o) up = false; }
        if (y < lim.y + lim.h - 1 && y < H - 1) { const o = ok(((y + 1) * W + px) * 4) && !seen[(y + 1) * W + px]; if (o && !dn) { st.push(px, y + 1); dn = true; } else if (!o) dn = false; }
        px++;
      }
    }
    x.putImageData(id, 0, 0);
  }
  function textAt(p) {
    const inp = UI.mk('input', { className: 'ptext', placeholder: '글자 입력 후 Enter' });
    inp.style.left = p.x + 'px'; inp.style.top = p.y + 'px'; inp.style.font = `${size * 2 + 8}px "Pretendard Variable", sans-serif`; inp.style.color = fg;
    wrap.append(inp); setTimeout(() => inp.focus(), 0);
    const done = (ok) => {
      if (!inp.parentNode) return;
      const v = inp.value; inp.remove();
      if (ok && v) { push(); const x = ctxOf(cur().c); x.fillStyle = fg; x.globalAlpha = alpha; x.font = `${size * 2 + 8}px "Pretendard Variable", sans-serif`; x.textBaseline = 'top'; x.fillText(v, p.x, p.y); refresh(); }
    };
    inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') done(true); else if (e.key === 'Escape') done(false); };
    inp.onblur = () => done(true);
  }

  function down(e) {
    if (e.button !== 0) return;
    const p = pos(e); let a = p, last = p, tmp = null, moved = false;
    try { view.setPointerCapture(e.pointerId); } catch { /* 합성 이벤트 등 */ }
    if (tool === 'picker') { const d = vx.getImageData(p.x, p.y, 1, 1).data; fg = '#' + [d[0], d[1], d[2]].map((n) => n.toString(16).padStart(2, '0')).join(''); syncColors(); return; }
    if (tool === 'fill') { if (p.x >= 0 && p.y >= 0 && p.x < W && p.y < H) { push(); flood(p.x, p.y); refresh(); } return; }
    if (tool === 'text') return textAt(p);
    if (tool === 'brush' || tool === 'eraser') {
      push(); const er = tool === 'eraser';
      if (!er && alpha < 1) tmp = mkc();
      const x = tmp ? ctxOf(tmp) : ctxOf(cur().c);
      seg(x, p, p, er); refresh(tmp && ((v) => { v.globalAlpha = alpha; v.drawImage(tmp, 0, 0); }));
    } else if (tool === 'move') { push(); tmp = mkc(); ctxOf(tmp).drawImage(cur().c, 0, 0); }
    else if (tool === 'marquee') sel = null;
    const mv = (m) => {
      const q = pos(m); moved = true;
      if (tool === 'brush' || tool === 'eraser') { const er = tool === 'eraser', x = tmp ? ctxOf(tmp) : ctxOf(cur().c); seg(x, last, q, er); refresh(tmp && ((v) => { v.globalAlpha = alpha; v.drawImage(tmp, 0, 0); })); }
      else if (tool === 'move') { const x = ctxOf(cur().c); x.clearRect(0, 0, W, H); x.drawImage(tmp, q.x - a.x, q.y - a.y); refresh(); }
      else if (tool === 'marquee') { sel = { x: Math.min(a.x, q.x), y: Math.min(a.y, q.y), w: Math.abs(q.x - a.x), h: Math.abs(q.y - a.y) }; refresh(); }
      else refresh((v) => shape(v, tool, a, q));
      last = q;
    };
    const up = (u) => {
      view.removeEventListener('pointermove', mv); view.removeEventListener('pointerup', up);
      if (tool === 'brush' && tmp) { const x = ctxOf(cur().c); x.save(); x.globalAlpha = alpha; x.drawImage(tmp, 0, 0); x.restore(); }
      else if (['line', 'rect', 'ellipse'].includes(tool) && moved) { push(); shape(ctxOf(cur().c), tool, a, pos(u)); }
      if (tool === 'marquee' && sel && (sel.w < 2 || sel.h < 2)) sel = null;
      refresh(); layersUI();
    };
    view.addEventListener('pointermove', mv); view.addEventListener('pointerup', up);
  }

  // ---------- 보정·변형 ----------
  function filter(f) {
    if (!f) return; push();
    const l = cur(), x = ctxOf(l.c), t = mkc(); ctxOf(t).drawImage(l.c, 0, 0);
    const r = sel || { x: 0, y: 0, w: W, h: H };
    x.save(); x.beginPath(); x.rect(r.x, r.y, r.w, r.h); x.clip(); x.clearRect(0, 0, W, H); x.filter = f; x.drawImage(t, 0, 0); x.restore();
    refresh();
  }
  function remake(nw, nh, draw) { // 모든 레이어를 새 크기로 다시 그린다
    push();
    L.forEach((l) => { const c = mkc(nw, nh), x = ctxOf(c); draw(x, l.c); l.c = c; });
    W = nw; H = nh; sel = null; fitView(); layersUI(); refresh();
  }
  const rotate = (dir) => remake(H, W, (x, c) => { x.translate(dir > 0 ? H : 0, dir > 0 ? 0 : W); x.rotate((dir * Math.PI) / 2); x.drawImage(c, 0, 0); });
  const flip = (h) => remake(W, H, (x, c) => { if (h) { x.translate(W, 0); x.scale(-1, 1); } else { x.translate(0, H); x.scale(1, -1); } x.drawImage(c, 0, 0); });
  const rescale = (nw, nh) => { if (nw > 0 && nh > 0 && nw <= 8000 && nh <= 8000) remake(nw, nh, (x, c) => x.drawImage(c, 0, 0, nw, nh)); };
  const crop = () => { if (!sel) return msgOut('먼저 사각형 선택으로 자를 영역을 고르세요'); const r = sel; remake(r.w, r.h, (x, c) => x.drawImage(c, -r.x, -r.y)); };
  const clearSel = () => { push(); const r = sel || { x: 0, y: 0, w: W, h: H }; ctxOf(cur().c).clearRect(r.x, r.y, r.w, r.h); refresh(); };
  const msgOut = (m) => { document.querySelector('#status').textContent = m; };

  // ---------- 레이어 ----------
  function addLayer(c, name) { push(); L.splice(act + 1, 0, { name: name || '레이어 ' + (L.length + 1), c: c || mkc(), vis: true, op: 1 }); act++; layersUI(); refresh(); }
  function dupLayer() { const c = mkc(); ctxOf(c).drawImage(cur().c, 0, 0); addLayer(c, cur().name + ' 복사'); L[act].op = L[act - 1].op; }
  function delLayer() { if (L.length < 2) return msgOut('레이어가 하나뿐이라 지울 수 없습니다'); push(); L.splice(act, 1); act = Math.min(act, L.length - 1); layersUI(); refresh(); }
  function moveLayer(d) { const j = act + d; if (j < 0 || j >= L.length) return; push(); [L[act], L[j]] = [L[j], L[act]]; act = j; layersUI(); refresh(); }
  function mergeDown() { if (act < 1) return; push(); const x = ctxOf(L[act - 1].c); x.globalAlpha = cur().op; x.drawImage(cur().c, 0, 0); x.globalAlpha = 1; L.splice(act, 1); act--; layersUI(); refresh(); }
  function layersUI() {
    layersBox.innerHTML = '';
    L.map((l, i) => i).reverse().forEach((i) => {
      const l = L[i];
      const eye = UI.mk('button', { className: 'leye', title: '보이기/숨기기', onclick: (e) => { e.stopPropagation(); l.vis = !l.vis; refresh(); layersUI(); dirty(); } }); eye.innerHTML = Icons.svg(l.vis ? 'teye' : 'teyeoff');
      const name = UI.mk('span', { className: 'lname', textContent: l.name, title: '두 번 눌러 이름 바꾸기' });
      name.ondblclick = () => { name.contentEditable = 'true'; name.focus(); getSelection().selectAllChildren(name); name.onblur = () => { name.contentEditable = 'false'; l.name = name.textContent.trim() || l.name; dirty(); }; name.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); name.blur(); } }; };
      const row = UI.mk('div', { className: 'layer' + (i === act ? ' on' : ''), onclick: () => { act = i; layersUI(); } }, eye, name);
      if (i === act) { const o = UI.mk('input', { type: 'range', min: 5, max: 100, value: Math.round(l.op * 100), title: '레이어 불투명도', oninput: () => { l.op = o.value / 100; refresh(); }, onchange: dirty, onclick: (e) => e.stopPropagation() }); row.append(o); }
      layersBox.append(row);
    });
  }

  // ---------- 도구 모음 / 화면 구성 ----------
  const syncColors = () => { if (!root) return; fgIn.value = fg; bgIn.value = bg; fgIn.parentNode.style.setProperty('--sw', fg); bgIn.parentNode.style.setProperty('--sw', bg); };
  let fgIn, bgIn;
  function setTool(t) { tool = t; toolBtns && toolBtns.forEach((b, k) => b.classList.toggle('on', TOOLS[k][0] === t)); if (view) view.style.cursor = t === 'move' ? 'move' : t === 'picker' ? 'copy' : t === 'text' ? 'text' : 'crosshair'; }
  const setSize = (n) => { size = Math.max(1, Math.min(300, n)); if (sizeSel) sizeSel.value = String(size); };

  function draw(data, stage, tools) {
    W = 1200; H = 800; tool = 'brush'; fg = '#000000'; bg = '#ffffff'; size = 8; alpha = 1; shapeFill = false; sel = null; U = []; R = []; act = 0;
    L = [layer('배경', '#ffffff')];
    stage.className = 'flush';
    stage.innerHTML = '<div id="paint"><div id="ptools"></div><div id="pscroll"><div id="pwrap"><canvas id="pview"></canvas></div></div><div id="pside"><h4>레이어</h4><div id="players"></div><div id="playbtns"></div><div id="psize"></div></div></div>';
    root = stage.querySelector('#paint'); wrap = root.querySelector('#pwrap'); view = root.querySelector('#pview'); vx = view.getContext('2d'); layersBox = root.querySelector('#players');
    view.addEventListener('pointerdown', down);
    const pt = root.querySelector('#ptools'); toolBtns = [];
    TOOLS.forEach(([id, ic, label, key]) => { const b = UI.ib(ic, () => setTool(id), `${label} (${key})`); toolBtns.push(b); pt.append(b); });
    const lb = root.querySelector('#playbtns'), I = UI.ib;
    lb.append(I('plus', () => addLayer(), '새 레이어 (Ctrl+Shift+N)'), I('copy', dupLayer, '레이어 복제 (Ctrl+J)'), I('trash', delLayer, '레이어 삭제'), I('up', () => moveLayer(1), '레이어 위로'), I('down', () => moveLayer(-1), '레이어 아래로'), I('tmerge', mergeDown, '아래 레이어와 합치기'));
    toolbar(tools); setTool('brush'); fitView(); layersUI(); refresh();
    if (typeof data === 'string' && data) loadImage(data);
  }
  function loadImage(url) {
    const tok = ++loadToken, im = new Image();
    im.onload = () => { if (tok !== loadToken) return; W = im.naturalWidth; H = im.naturalHeight; L = [layer('배경')]; ctxOf(L[0].c).drawImage(im, 0, 0); act = 0; U = []; R = []; fitView(); layersUI(); refresh(); };
    im.onerror = () => msgOut('이미지를 읽을 수 없습니다');
    im.src = url;
  }
  function toolbar(t) {
    const I = UI.ib, r1 = UI.row(), r2 = UI.row();
    const fgc = UI.color('fontcolor', '#000000', (v) => { fg = v; }, '전경색(그리기 색)'), bgc = UI.color('fill', '#ffffff', (v) => { bg = v; }, '배경색');
    fgIn = fgc.querySelector('input'); bgIn = bgc.querySelector('input');
    sizeSel = UI.sel([1, 2, 4, 8, 12, 16, 24, 32, 48, 64, 96, 128].map((n) => [String(n), n + 'px']), (v) => setSize(+v), '브러시·선 굵기', true); sizeSel.value = '8';
    opSel = UI.sel([100, 75, 50, 25, 10].map((n) => [String(n / 100), '불투명 ' + n + '%']), (v) => { alpha = +v; }, '그리기 불투명도', true);
    const fillSel = UI.sel([['0', '도형: 테두리'], ['1', '도형: 채우기']], (v) => { shapeFill = v === '1'; }, '도형 채우기', true);
    const adj = UI.sel([['', '보정'], ['grayscale(1)', '흑백'], ['sepia(1)', '세피아'], ['invert(1)', '색 반전'], ['brightness(1.2)', '밝게'], ['brightness(0.8)', '어둡게'], ['contrast(1.3)', '대비 높이기'], ['contrast(0.75)', '대비 낮추기'], ['saturate(1.6)', '채도 높이기'], ['saturate(0.4)', '채도 낮추기'], ['blur(2px)', '흐리게'], ['blur(6px)', '많이 흐리게'], ['hue-rotate(90deg)', '색조 돌리기']], filter, '선택 영역(없으면 레이어 전체) 보정');
    const sw = UI.mk('button', { className: 'ib', title: '전경/배경색 바꾸기 (X)', onclick: swap }); sw.innerHTML = Icons.svg('tswap'); sw.onmousedown = (e) => e.preventDefault();
    const nw = UI.num(1200, 1, 8000, '가로'), nh = UI.num(800, 1, 8000, '세로');
    r1.append(I('undo', undo, '되돌리기 (Ctrl+Z)'), I('redo', redo, '다시 실행 (Ctrl+Y)'), UI.sep(), fgc, bgc, sw, UI.sep(), sizeSel, opSel, fillSel, UI.sep(), adj);
    r2.append(I('trotl', () => rotate(-1), '왼쪽으로 90° 회전'), I('trotr', () => rotate(1), '오른쪽으로 90° 회전'), I('tflh', () => flip(true), '좌우 뒤집기'), I('tflv', () => flip(false), '상하 뒤집기'), UI.sep(),
      I('tcrop', crop, '선택 영역으로 자르기', '자르기'), I('trash', clearSel, '선택 영역 지우기 (Delete)', '지우기'), UI.sep(),
      nw, '×', nh, UI.btn('크기 바꾸기', () => rescale(+nw.value, +nh.value), '이미지 전체를 이 크기로'));
    t.append(r1, r2);
    setTimeout(() => { nw.value = W; nh.value = H; }, 0);
  }
  function swap() { [fg, bg] = [bg, fg]; syncColors(); }
  const select = () => { sel = { x: 0, y: 0, w: W, h: H }; refresh(); };

  const flat = () => { const c = mkc(), x = ctxOf(c); for (const l of L) if (l.vis) { x.globalAlpha = l.op; x.drawImage(l.c, 0, 0); } return c; };

  // ---------- 단축키 ----------
  const G = '이미지 편집', S = ['paint'];
  TOOLS.forEach(([id, , label, key]) => Keys.define('paint.' + id, label + ' 도구', G, key, () => setTool(id), S));
  Keys.define('paint.sizeUp', '브러시 크게', G, ']', () => setSize(size < 20 ? size + 2 : Math.round(size * 1.25)), S);
  Keys.define('paint.sizeDown', '브러시 작게', G, '[', () => setSize(size <= 20 ? size - 2 : Math.round(size / 1.25)), S);
  Keys.define('paint.swap', '전경/배경색 바꾸기', G, 'X', swap, S);
  Keys.define('paint.newLayer', '새 레이어', G, 'Ctrl+Shift+N', () => addLayer(), S);
  Keys.define('paint.dupLayer', '레이어 복제', G, 'Ctrl+J', dupLayer, S);
  Keys.define('paint.mergeDown', '아래 레이어와 합치기', G, 'Ctrl+E', mergeDown, S);
  Keys.define('paint.selectAll', '전체 선택', G, 'Ctrl+A', select, S);
  Keys.define('paint.deselect', '선택 해제', G, 'Ctrl+D', () => { sel = null; refresh(); }, S);
  Keys.define('paint.clear', '선택 영역 지우기', G, 'Delete', clearSel, S);

  return { draw, undo, redo, collect: () => flat().toDataURL('image/png'), size: () => ({ W, H }), _t: { setTool, layers: () => L.length, push, flood, refresh } };
})();
