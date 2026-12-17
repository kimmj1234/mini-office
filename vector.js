// 벡터 그래픽(일러스트레이터형): 사각형·타원·직선·펜(꺾은선/다각형)·연필·글자, 선택/이동/크기 조절, 색·선 굵기·불투명도, 순서, 복제, 되돌리기. SVG 열기/저장.
// 한계: 회전과 곡선(베지어) 편집은 없다. 불러온 SVG의 곡선 경로는 그대로 보이고 이동/크기 조절만 된다.
const Vector = (() => {
  const TOOLS = [['select', 'tselect', '선택', 'V'], ['rect', 'trect', '사각형', 'R'], ['ellipse', 'tellipse', '타원', 'O'], ['line', 'tline', '직선', 'L'], ['pen', 'tpen', '펜(꺾은선·다각형)', 'P'], ['pencil', 'tbrush', '연필(자유 곡선)', 'B'], ['text', 'ttext', '글자', 'T']];
  const NS = 'http://www.w3.org/2000/svg';
  let W, H, S, sel, tool, st, U, R, svg, root, drawing, uid;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const dirty = () => window.markDirty && window.markDirty();
  const msgOut = (m) => { document.querySelector('#status').textContent = m; };
  const num = (v) => Math.round(v * 100) / 100;

  // ---------- 되돌리기 ----------
  const state = () => JSON.stringify({ W, H, S, sel });
  const push = () => { U.push(state()); if (U.length > 100) U.shift(); R = []; dirty(); };
  const restore = (j) => { const o = JSON.parse(j); W = o.W; H = o.H; S = o.S; sel = o.sel.filter((id) => S.some((s) => s.id === id)); render(); };
  const undo = () => { if (!U.length) return; R.push(state()); restore(U.pop()); dirty(); };
  const redo = () => { if (!R.length) return; U.push(state()); restore(R.pop()); dirty(); };

  // ---------- 모양 → SVG ----------
  const paint = (s) => `fill="${s.fill}" stroke="${s.stroke}" stroke-width="${s.sw}"${s.op < 1 ? ` opacity="${s.op}"` : ''}`;
  const pts = (s) => s.pts.map((p) => num(p[0]) + ',' + num(p[1])).join(' ');
  function mark(s, live) {
    const id = live ? ` data-id="${s.id}"` : '';
    switch (s.t) {
      case 'rect': return `<rect${id} x="${num(s.x)}" y="${num(s.y)}" width="${num(s.w)}" height="${num(s.h)}" ${paint(s)}/>`;
      case 'ellipse': return `<ellipse${id} cx="${num(s.x + s.w / 2)}" cy="${num(s.y + s.h / 2)}" rx="${num(s.w / 2)}" ry="${num(s.h / 2)}" ${paint(s)}/>`;
      case 'line': return `<line${id} x1="${num(s.x1)}" y1="${num(s.y1)}" x2="${num(s.x2)}" y2="${num(s.y2)}" ${paint(s)} stroke-linecap="round"/>`;
      case 'poly': return `<${s.closed ? 'polygon' : 'polyline'}${id} points="${pts(s)}" ${paint(s)} stroke-linejoin="round" stroke-linecap="round"/>`;
      case 'text': return `<text${id} x="${num(s.x)}" y="${num(s.y)}" font-size="${num(s.fs)}" font-family="Pretendard Variable, sans-serif" fill="${s.fill === 'none' ? s.stroke : s.fill}"${s.op < 1 ? ` opacity="${s.op}"` : ''}>${esc(s.text)}</text>`;
      case 'pd': return `<path${id} d="${esc(s.d)}" ${paint(s)} transform="matrix(${s.m.map(num).join(' ')})"/>`;
      default: return '';
    }
  }
  // 칠이 없는 모양은 가는 선을 누르기 어려우니, 화면에서만 투명하고 굵은 선을 덧그려 클릭 영역을 넓힌다
  const hit = (s) => (['line', 'poly', 'pd'].includes(s.t) && (s.fill === 'none' || s.t === 'line') ? mark({ ...s, stroke: 'transparent', sw: Math.max(10, s.sw), fill: 'none', op: 1 }, true).replace(/^<(\w+)/, '<$1 pointer-events="stroke"') : '');
  const toSVG = () => `<svg xmlns="${NS}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">\n<rect id="artboard-bg" width="${W}" height="${H}" fill="#ffffff"/>\n${S.map((s) => mark(s, false)).join('\n')}\n</svg>\n`;

  // ---------- 계산 ----------
  const byId = (id) => S.find((s) => s.id === id);
  const el = (id) => svg.querySelector(`[data-id="${id}"]:not([stroke="transparent"])`);
  function bboxOf(s) {
    const e = el(s.id); if (!e) return { x: 0, y: 0, w: 0, h: 0 };
    const b = e.getBBox(); return s.t === 'pd' ? { x: b.x * s.m[0] + s.m[4], y: b.y * s.m[3] + s.m[5], w: b.width * s.m[0], h: b.height * s.m[3] } : { x: b.x, y: b.y, w: b.width, h: b.height };
  }
  const selBox = () => {
    const bs = sel.map(byId).filter(Boolean).map(bboxOf); if (!bs.length) return null;
    const x0 = Math.min(...bs.map((b) => b.x)), y0 = Math.min(...bs.map((b) => b.y)), x1 = Math.max(...bs.map((b) => b.x + b.w)), y1 = Math.max(...bs.map((b) => b.y + b.h));
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  };
  function translate(s, dx, dy) {
    if (s.t === 'rect' || s.t === 'ellipse' || s.t === 'text') { s.x += dx; s.y += dy; } else if (s.t === 'line') { s.x1 += dx; s.x2 += dx; s.y1 += dy; s.y2 += dy; }
    else if (s.t === 'poly') s.pts = s.pts.map((p) => [p[0] + dx, p[1] + dy]); else if (s.t === 'pd') { s.m = [...s.m]; s.m[4] += dx; s.m[5] += dy; }
  }
  function scale(s, sx, sy, ax, ay) { // (ax, ay) 기준으로 확대/축소
    const X = (v) => ax + (v - ax) * sx, Y = (v) => ay + (v - ay) * sy;
    if (s.t === 'rect' || s.t === 'ellipse') { const x0 = X(s.x), x1 = X(s.x + s.w), y0 = Y(s.y), y1 = Y(s.y + s.h); s.x = Math.min(x0, x1); s.y = Math.min(y0, y1); s.w = Math.abs(x1 - x0); s.h = Math.abs(y1 - y0); }
    else if (s.t === 'line') { s.x1 = X(s.x1); s.x2 = X(s.x2); s.y1 = Y(s.y1); s.y2 = Y(s.y2); }
    else if (s.t === 'poly') s.pts = s.pts.map((p) => [X(p[0]), Y(p[1])]);
    else if (s.t === 'text') { s.x = X(s.x); s.y = Y(s.y); s.fs = Math.max(4, s.fs * Math.abs((sx + sy) / 2)); }
    else if (s.t === 'pd') { const m = [...s.m]; m[0] *= sx; m[3] *= sy; m[4] = X(m[4]); m[5] = Y(m[5]); s.m = m; }
  }

  // ---------- 화면 ----------
  function render() {
    svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = `<rect width="${W}" height="${H}" fill="#fff"/>` + S.map((s) => mark(s, true) + hit(s)).join('') + '<g id="vui"></g>';
    ui(); syncProps();
  }
  function ui(extra) {
    const g = svg.querySelector('#vui'); if (!g) return;
    let h = extra || '';
    const b = sel.length && selBox();
    if (b) {
      h += `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="none" stroke="#2f6bff" stroke-width="1" stroke-dasharray="5 4" pointer-events="none"/>`;
      for (const [k, x, y] of [['nw', b.x, b.y], ['ne', b.x + b.w, b.y], ['sw', b.x, b.y + b.h], ['se', b.x + b.w, b.y + b.h]]) h += `<rect data-h="${k}" x="${x - 5}" y="${y - 5}" width="10" height="10" fill="#fff" stroke="#2f6bff" stroke-width="1.5" style="cursor:${k === 'nw' || k === 'se' ? 'nwse' : 'nesw'}-resize"/>`;
    }
    g.innerHTML = h;
  }
  const pt = (e) => { const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; const q = p.matrixTransform(svg.getScreenCTM().inverse()); return { x: num(q.x), y: num(q.y) }; };

  function make(t, extra) { return { id: ++uid, t, fill: st.fill, stroke: st.stroke, sw: st.sw, op: st.op, ...extra }; }
  function down(e) {
    if (e.button !== 0) return;
    const p = pt(e), hd = e.target.dataset && e.target.dataset.h, id = e.target.closest && e.target.closest('[data-id]') && +e.target.closest('[data-id]').dataset.id;
    try { svg.setPointerCapture(e.pointerId); } catch { /* 합성 이벤트 등 */ }
    if (tool === 'pen') return penClick(p, e);
    if (tool === 'text') return textAt(p);
    if (tool === 'select') {
      if (hd) return resizeStart(hd, p);
      if (id) { if (e.shiftKey) sel = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]; else if (!sel.includes(id)) sel = [id]; ui(); syncProps(); return moveStart(p); }
      if (!e.shiftKey) sel = [];
      return marquee(p);
    }
    // 그리기 도구
    sel = []; let s; const a = p;
    if (tool === 'rect' || tool === 'ellipse') s = make(tool, { x: p.x, y: p.y, w: 0, h: 0 });
    else if (tool === 'line') s = make('line', { x1: p.x, y1: p.y, x2: p.x, y2: p.y, fill: 'none' });
    else s = make('poly', { pts: [[p.x, p.y]], closed: false, fill: 'none' });
    push(); S.push(s); render();
    const mv = (m) => {
      const q = pt(m);
      if (s.t === 'rect' || s.t === 'ellipse') { s.x = Math.min(a.x, q.x); s.y = Math.min(a.y, q.y); s.w = Math.abs(q.x - a.x); s.h = Math.abs(q.y - a.y); if (m.shiftKey) s.w = s.h = Math.max(s.w, s.h); }
      else if (s.t === 'line') { s.x2 = q.x; s.y2 = q.y; if (m.shiftKey) { if (Math.abs(q.x - a.x) > Math.abs(q.y - a.y)) s.y2 = a.y; else s.x2 = a.x; } }
      else { const l = s.pts.at(-1); if (Math.hypot(q.x - l[0], q.y - l[1]) > 2) s.pts.push([q.x, q.y]); }
      render();
    };
    const up = () => {
      svg.removeEventListener('pointermove', mv); svg.removeEventListener('pointerup', up);
      const tiny = (s.t === 'rect' || s.t === 'ellipse') ? s.w < 2 && s.h < 2 : s.t === 'line' ? Math.hypot(s.x2 - s.x1, s.y2 - s.y1) < 2 : s.pts.length < 2;
      if (tiny) { S.pop(); U.pop(); } else sel = [s.id];
      render();
    };
    svg.addEventListener('pointermove', mv); svg.addEventListener('pointerup', up);
  }
  function moveStart(p0) {
    let last = p0, moved = false;
    const mv = (m) => {
      const q = pt(m); if (!moved) { push(); moved = true; }
      sel.map(byId).forEach((s) => translate(s, q.x - last.x, q.y - last.y)); last = q; render();
    };
    const up = () => { svg.removeEventListener('pointermove', mv); svg.removeEventListener('pointerup', up); };
    svg.addEventListener('pointermove', mv); svg.addEventListener('pointerup', up);
  }
  function resizeStart(h, p0) {
    const b = selBox(), orig = sel.map(byId).map((s) => JSON.parse(JSON.stringify(s)));
    const ax = h.includes('w') ? b.x + b.w : b.x, ay = h.includes('n') ? b.y + b.h : b.y, hx = h.includes('w') ? b.x : b.x + b.w, hy = h.includes('n') ? b.y : b.y + b.h;
    let moved = false;
    const mv = (m) => {
      const q = pt(m); if (!moved) { push(); moved = true; }
      const sx = Math.abs(hx - ax) < 1 ? 1 : (q.x - ax) / (hx - ax), sy = Math.abs(hy - ay) < 1 ? 1 : (q.y - ay) / (hy - ay);
      const k = m.shiftKey ? Math.max(Math.abs(sx), Math.abs(sy)) : null;
      orig.forEach((o) => { const s = byId(o.id), c = JSON.parse(JSON.stringify(o)); scale(c, k ? Math.sign(sx) * k : sx, k ? Math.sign(sy) * k : sy, ax, ay); Object.assign(s, c); });
      render();
    };
    const up = () => { svg.removeEventListener('pointermove', mv); svg.removeEventListener('pointerup', up); };
    svg.addEventListener('pointermove', mv); svg.addEventListener('pointerup', up);
  }
  function marquee(a) {
    const mv = (m) => {
      const q = pt(m), x = Math.min(a.x, q.x), y = Math.min(a.y, q.y), w = Math.abs(q.x - a.x), h = Math.abs(q.y - a.y);
      sel = S.filter((s) => { const b = bboxOf(s); return b.x >= x && b.y >= y && b.x + b.w <= x + w && b.y + b.h <= y + h; }).map((s) => s.id);
      ui(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="rgba(47,107,255,.08)" stroke="#2f6bff" stroke-dasharray="4 3"/>`);
    };
    const up = () => { svg.removeEventListener('pointermove', mv); svg.removeEventListener('pointerup', up); ui(); syncProps(); };
    svg.addEventListener('pointermove', mv); svg.addEventListener('pointerup', up);
  }
  // 펜: 클릭마다 점 추가, 더블클릭·Enter로 끝내기(시작점 근처를 누르면 닫힌 다각형)
  function penClick(p, e) {
    if (!drawing) { push(); drawing = make('poly', { pts: [[p.x, p.y]], closed: false, fill: 'none' }); S.push(drawing); sel = []; }
    else {
      const f = drawing.pts[0];
      if (drawing.pts.length > 2 && Math.hypot(p.x - f[0], p.y - f[1]) < 8) { drawing.closed = true; drawing.fill = st.fill; return penEnd(); }
      if (e.detail >= 2) return penEnd();
      drawing.pts.push([p.x, p.y]);
    }
    penPreview(p); const mv = (m) => penPreview(pt(m)); svg.onpointermove = drawing ? mv : null;
  }
  function penPreview(q) { render(); if (drawing) { const l = drawing.pts.at(-1); ui(`<line x1="${l[0]}" y1="${l[1]}" x2="${q.x}" y2="${q.y}" stroke="#2f6bff" stroke-dasharray="4 3"/>`); } }
  function penEnd() {
    svg.onpointermove = null;
    if (drawing && drawing.pts.length < 2) { S.pop(); U.pop(); drawing = null; return render(); }
    if (drawing) { sel = [drawing.id]; drawing = null; }
    render();
  }
  function textAt(p) {
    const inp = UI.mk('input', { className: 'ptext', placeholder: '글자 입력 후 Enter' });
    const box = svg.parentNode; inp.style.left = p.x + 'px'; inp.style.top = (p.y - st.fs) + 'px'; inp.style.font = `${st.fs}px "Pretendard Variable", sans-serif`; inp.style.color = st.fill === 'none' ? st.stroke : st.fill;
    box.append(inp); setTimeout(() => inp.focus(), 0);
    const done = (ok) => {
      if (!inp.parentNode) return; const v = inp.value; inp.remove();
      if (ok && v) { push(); const s = make('text', { x: p.x, y: p.y, text: v, fs: st.fs, fill: st.fill === 'none' ? st.stroke : st.fill }); S.push(s); sel = [s.id]; render(); }
    };
    inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') done(true); else if (e.key === 'Escape') done(false); };
    inp.onblur = () => done(true);
  }

  // ---------- 편집 명령 ----------
  const chosen = () => sel.map(byId).filter(Boolean);
  function setProp(k, v) { st[k] = v; const c = chosen(); if (c.length) { push(); c.forEach((s) => { if (k === 'fs') { if (s.t === 'text') s.fs = v; } else if (!(s.t === 'text' && k === 'sw')) { s[k] = v; if (s.t === 'text' && k === 'stroke' && s.fill === 'none') s.fill = v; } }); render(); } }
  function del() { if (!sel.length) return; push(); S = S.filter((s) => !sel.includes(s.id)); sel = []; render(); }
  function dup() { const c = chosen(); if (!c.length) return; push(); const n = c.map((s) => { const k = JSON.parse(JSON.stringify(s)); k.id = ++uid; translate(k, 12, 12); return k; }); S.push(...n); sel = n.map((s) => s.id); render(); }
  function order(to) { const c = chosen(); if (!c.length) return; push(); const ids = c.map((s) => s.id), rest = S.filter((s) => !ids.includes(s.id)); S = to === 'front' ? [...rest, ...c] : to === 'back' ? [...c, ...rest] : S; if (to === 'up' || to === 'down') { const d = to === 'up' ? 1 : -1; for (const s of (d > 0 ? [...c].reverse() : c)) { const i = S.indexOf(s), j = i + d; if (j >= 0 && j < S.length && !ids.includes(S[j].id)) [S[i], S[j]] = [S[j], S[i]]; } } render(); }
  function nudge(dx, dy) { const c = chosen(); if (!c.length) return; push(); c.forEach((s) => translate(s, dx, dy)); render(); }
  const setTool = (t) => { if (drawing) penEnd(); tool = t; toolBtns.forEach((b, k) => b.classList.toggle('on', TOOLS[k][0] === t)); svg.style.cursor = t === 'select' ? 'default' : t === 'text' ? 'text' : 'crosshair'; };
  let toolBtns, propEls = {};
  function syncProps() { /* 선택한 모양의 값을 도구 모음에 반영 */
    const s = chosen()[0]; if (!s || !propEls.sw) return;
    const hx = (v) => (/^#[0-9a-f]{6}$/i.test(v) ? v : null);
    if (hx(s.fill)) propEls.fill.value = hx(s.fill); if (hx(s.stroke)) propEls.stroke.value = hx(s.stroke);
    propEls.sw.value = String(s.sw); propEls.op.value = String(s.op);
  }

  // ---------- 불러오기 / 저장 ----------
  const cv = document.createElement('canvas').getContext('2d');
  const color = (v, d) => { if (!v || v === 'none' || v === 'transparent') return 'none'; if (/^#[0-9a-f]{6}$/i.test(v)) return v; cv.fillStyle = '#010203'; cv.fillStyle = v; const c = cv.fillStyle; return c === '#010203' && v.toLowerCase() !== '#010203' ? d : c.startsWith('#') ? c : d; };
  function parse(text) {
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml'), r = doc.documentElement;
    if (!r || r.localName !== 'svg' || doc.querySelector('parsererror')) throw new Error('SVG를 읽을 수 없습니다');
    const vb = (r.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
    W = Math.min(4000, Math.round(parseFloat(r.getAttribute('width')) || vb[2] || 800)); H = Math.min(4000, Math.round(parseFloat(r.getAttribute('height')) || vb[3] || 600));
    S = []; uid = 0;
    const f = (n, a, d = 0) => parseFloat(n.getAttribute(a)) || d;
    const sty = (n) => { const o = {}; (n.getAttribute('style') || '').split(';').forEach((x) => { const [k, v] = x.split(':'); if (k && v) o[k.trim()] = v.trim(); }); return o; };
    (function walk(n, tx, ty) {
      for (const c of n.children) {
        const tf = /translate\(\s*([-\d.e]+)[\s,]*([-\d.e]*)\s*\)/.exec(c.getAttribute('transform') || ''), x0 = tx + (tf ? +tf[1] : 0), y0 = ty + (tf ? +(tf[2] || 0) : 0), sy = sty(c);
        const g = (k, d) => sy[k] ?? c.getAttribute(k) ?? d;
        const base = { id: ++uid, fill: color(g('fill', '#000000'), '#000000'), stroke: color(g('stroke', 'none'), 'none'), sw: parseFloat(g('stroke-width', 1)) || 1, op: Math.min(1, parseFloat(g('opacity', 1)) || 1) };
        const t = c.localName;
        if (t === 'g') { walk(c, x0, y0); uid--; continue; }
        if (t === 'rect' && c.id === 'artboard-bg') { uid--; continue; }
        if (t === 'rect') S.push({ ...base, t: 'rect', x: f(c, 'x') + x0, y: f(c, 'y') + y0, w: f(c, 'width'), h: f(c, 'height') });
        else if (t === 'circle') S.push({ ...base, t: 'ellipse', x: f(c, 'cx') - f(c, 'r') + x0, y: f(c, 'cy') - f(c, 'r') + y0, w: 2 * f(c, 'r'), h: 2 * f(c, 'r') });
        else if (t === 'ellipse') S.push({ ...base, t: 'ellipse', x: f(c, 'cx') - f(c, 'rx') + x0, y: f(c, 'cy') - f(c, 'ry') + y0, w: 2 * f(c, 'rx'), h: 2 * f(c, 'ry') });
        else if (t === 'line') S.push({ ...base, t: 'line', fill: 'none', x1: f(c, 'x1') + x0, y1: f(c, 'y1') + y0, x2: f(c, 'x2') + x0, y2: f(c, 'y2') + y0, stroke: base.stroke === 'none' ? '#000000' : base.stroke });
        else if (t === 'polyline' || t === 'polygon') { const n2 = (c.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number); const p = []; for (let i = 0; i + 1 < n2.length; i += 2) p.push([n2[i] + x0, n2[i + 1] + y0]); if (p.length > 1) S.push({ ...base, t: 'poly', pts: p, closed: t === 'polygon' }); }
        else if (t === 'path') S.push({ ...base, t: 'pd', d: c.getAttribute('d') || '', m: [1, 0, 0, 1, x0, y0] });
        else if (t === 'text') S.push({ ...base, t: 'text', x: f(c, 'x') + x0, y: f(c, 'y') + y0, fs: parseFloat(g('font-size', 16)) || 16, text: c.textContent.trim() });
        else uid--;
      }
    })(r, 0, 0);
  }

  // ---------- 화면 구성 ----------
  function draw(data, stage, tools) {
    W = 800; H = 600; S = []; sel = []; tool = 'select'; U = []; R = []; uid = 0; drawing = null; propEls = {};
    st = { fill: '#7aa2ff', stroke: '#1d2433', sw: 2, op: 1, fs: 28 };
    if (data) { try { parse(data); } catch (e) { setTimeout(() => msgOut(e.message), 0); } }
    stage.className = 'flush';
    stage.innerHTML = '<div id="paint"><div id="ptools"></div><div id="pscroll"><div id="pwrap" style="background:none;box-shadow:var(--shadow-l)"><svg id="vsvg" xmlns="http://www.w3.org/2000/svg"></svg></div></div></div>';
    root = stage.querySelector('#paint'); svg = root.querySelector('#vsvg');
    svg.addEventListener('pointerdown', down);
    svg.addEventListener('dblclick', () => { if (drawing) penEnd(); });
    const pt2 = root.querySelector('#ptools'); toolBtns = [];
    TOOLS.forEach(([id, ic, label, key]) => { const b = UI.ib(ic, () => setTool(id), `${label} (${key})`); toolBtns.push(b); pt2.append(b); });
    toolbar(tools); setTool('select'); render();
  }
  function toolbar(t) {
    const I = UI.ib, r1 = UI.row();
    const fc = UI.color('fill', st.fill, (v) => setProp('fill', v), '칠 색'), sc = UI.color('tpen', st.stroke, (v) => setProp('stroke', v), '선 색');
    propEls.fill = fc.querySelector('input'); propEls.stroke = sc.querySelector('input');
    propEls.sw = UI.sel([0, 1, 2, 3, 4, 6, 8, 12, 16, 24].map((n) => [String(n), '선 ' + n + 'px']), (v) => setProp('sw', +v), '선 굵기', true); propEls.sw.value = '2';
    propEls.op = UI.sel([1, 0.75, 0.5, 0.25].map((n) => [String(n), '불투명 ' + n * 100 + '%']), (v) => setProp('op', +v), '불투명도', true);
    const fs = UI.sel([12, 16, 20, 28, 36, 48, 72, 96].map((n) => [String(n), '글자 ' + n + 'px']), (v) => setProp('fs', +v), '글자 크기', true); fs.value = '28';
    const none = UI.btn('칠 없음', () => setProp('fill', 'none'), '칠을 없앱니다(선만)');
    const nw = UI.num(W, 50, 4000, '가로'), nh = UI.num(H, 50, 4000, '세로');
    r1.append(I('undo', undo, '되돌리기 (Ctrl+Z)'), I('redo', redo, '다시 실행 (Ctrl+Y)'), UI.sep(), fc, none, sc, propEls.sw, propEls.op, fs, UI.sep(),
      I('tfront', () => order('front'), '맨 앞으로'), I('up', () => order('up'), '앞으로'), I('down', () => order('down'), '뒤로'), I('tback', () => order('back'), '맨 뒤로'), UI.sep(),
      I('copy', dup, '복제 (Ctrl+D)'), I('trash', del, '삭제 (Delete)'), UI.sep(), nw, '×', nh, UI.btn('작업 영역 크기', () => { push(); W = Math.max(50, Math.min(4000, +nw.value || W)); H = Math.max(50, Math.min(4000, +nh.value || H)); render(); }, '작업 영역(캔버스) 크기 바꾸기'));
    t.append(r1);
  }

  // ---------- 단축키 ----------
  const G = '벡터 편집', K = ['vector'];
  TOOLS.forEach(([id, , label, key]) => Keys.define('vec.' + id, label + ' 도구', G, key, () => setTool(id), K));
  Keys.define('vec.delete', '삭제', G, 'Delete', del, K);
  Keys.define('vec.dup', '복제', G, 'Ctrl+D', dup, K);
  Keys.define('vec.all', '모두 선택', G, 'Ctrl+A', () => { sel = S.map((s) => s.id); ui(); syncProps(); }, K);
  Keys.define('vec.esc', '선택 해제 / 그리기 취소', G, 'Escape', () => { if (drawing) { S.pop(); U.pop(); drawing = null; svg.onpointermove = null; } sel = []; render(); }, K);
  Keys.define('vec.enter', '펜 그리기 끝내기', G, 'Enter', () => { if (drawing) penEnd(); }, K);
  Keys.define('vec.front', '맨 앞으로', G, 'Ctrl+Shift+]', () => order('front'), K);
  Keys.define('vec.back', '맨 뒤로', G, 'Ctrl+Shift+[', () => order('back'), K);
  Keys.define('vec.fwd', '한 단계 앞으로', G, 'Ctrl+]', () => order('up'), K);
  Keys.define('vec.bwd', '한 단계 뒤로', G, 'Ctrl+[', () => order('down'), K);
  [['Left', -1, 0], ['Right', 1, 0], ['Up', 0, -1], ['Down', 0, 1]].forEach(([n, dx, dy]) => {
    Keys.define('vec.n' + n, `선택 ${{ Left: '왼쪽', Right: '오른쪽', Up: '위', Down: '아래' }[n]}으로 1px`, G, 'Arrow' + n, () => nudge(dx, dy), K);
    Keys.define('vec.N' + n, `선택 ${{ Left: '왼쪽', Right: '오른쪽', Up: '위', Down: '아래' }[n]}으로 10px`, G, 'Shift+Arrow' + n, () => nudge(dx * 10, dy * 10), K);
  });

  return { draw, undo, redo, collect: () => (drawing && penEnd(), toSVG()), _t: { shapes: () => S, setTool } };
})();
