// 도면(CAD형 2D 제도): 선·폴리선·사각형·원·호·글자·치수, 이동/복사/지우기, 레이어, 격자·직교·객체 스냅, 좌표 입력(100,50 · @30,40 · 길이), 팬/줌. DXF(R12 텍스트) 열기/저장.
// 한계: 3D·블록·해치·선 종류·dwg는 없다. 치수는 저장할 때 선+글자로 풀어서 저장하고, 읽을 때는 LINE/CIRCLE/ARC/POLYLINE/LWPOLYLINE/TEXT만 가져온다.
const Cad = (() => {
  const TOOLS = [['select', 'tselect', '선택', 'V'], ['line', 'tline', '선', 'L'], ['poly', 'tpoly', '폴리선', 'P'], ['rect', 'trect', '사각형', 'R'], ['circle', 'tcircle', '원', 'C'], ['arc', 'tarc', '호(3점)', 'A'],
    ['text', 'ttext', '글자', 'T'], ['dim', 'tdim', '치수', 'D'], ['move', 'tmove', '이동', 'M'], ['copy', 'tcopy', '복사', 'O'], ['measure', 'tmeasure', '거리 재기', 'I']];
  const NEED = { line: 99, poly: 99, rect: 2, circle: 2, arc: 3, dim: 3, move: 2, copy: 2, measure: 2, text: 1 };
  const ACI = { 1: '#ff4d4d', 2: '#ffe14d', 3: '#4dff7a', 4: '#4de1ff', 5: '#4d7dff', 6: '#ff4dff', 7: '#ffffff' };
  const ACI_LIST = Object.entries(ACI);
  let E, Ly, cl, sel, tool, pts, mouse, view, U, R, cv, cx, root, cmd, readout, box, snapOn, ortho, osnap, gridOn, hover, pan, layersBox, toolBtns, uid, tmpMsg;
  const dirty = () => window.markDirty && window.markDirty();
  const msgOut = (m) => { document.querySelector('#status').textContent = m; };
  const num = (v) => Math.round(v * 1e6) / 1e6;
  const fmt = (v) => (Math.round(v * 100) / 100).toString();

  // ---------- 되돌리기 ----------
  const state = () => JSON.stringify({ E, Ly, cl, sel });
  const push = () => { U.push(state()); if (U.length > 100) U.shift(); R = []; dirty(); };
  const restore = (j) => { const o = JSON.parse(j); E = o.E; Ly = o.Ly; cl = o.cl; sel = o.sel; pts = []; layersUI(); redraw(); };
  const undo = () => { if (!U.length) return; R.push(state()); restore(U.pop()); dirty(); };
  const redo = () => { if (!R.length) return; U.push(state()); restore(R.pop()); dirty(); };

  // ---------- 좌표 변환 ----------
  const S = (p) => ({ x: cv.width / 2 + (p.x - view.x) * view.k, y: cv.height / 2 - (p.y - view.y) * view.k });
  const Wd = (x, y) => ({ x: view.x + (x - cv.width / 2) / view.k, y: view.y - (y - cv.height / 2) / view.k });
  const layerOf = (e) => Ly.find((l) => l.name === e.l) || Ly[0];

  // ---------- 모양 도우미 ----------
  function arc3(a, b, c) { // 세 점을 지나는 호
    const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y)); if (Math.abs(d) < 1e-9) return null;
    const ux = ((a.x ** 2 + a.y ** 2) * (b.y - c.y) + (b.x ** 2 + b.y ** 2) * (c.y - a.y) + (c.x ** 2 + c.y ** 2) * (a.y - b.y)) / d, uy = ((a.x ** 2 + a.y ** 2) * (c.x - b.x) + (b.x ** 2 + b.y ** 2) * (a.x - c.x) + (c.x ** 2 + c.y ** 2) * (b.x - a.x)) / d;
    const ang = (p) => Math.atan2(p.y - uy, p.x - ux), a0 = ang(a), a1 = ang(c), am = ang(b), mod = (v) => ((v % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const ccw = mod(am - a0) < mod(a1 - a0); // b가 a→c 반시계 방향 안에 있으면 그대로, 아니면 뒤집기
    return { cx: ux, cy: uy, r: Math.hypot(a.x - ux, a.y - uy), a0: (ccw ? a0 : a1) * 180 / Math.PI, a1: (ccw ? a1 : a0) * 180 / Math.PI };
  }
  const dimGeom = (e) => {
    const dx = e.x2 - e.x1, dy = e.y2 - e.y1, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len, o = e.off, sg = o >= 0 ? 1 : -1;
    const p1 = { x: e.x1 + nx * o, y: e.y1 + ny * o }, p2 = { x: e.x2 + nx * o, y: e.y2 + ny * o };
    return { p1, p2, ex1: [{ x: e.x1 + nx * sg * 2, y: e.y1 + ny * sg * 2 }, { x: p1.x + nx * sg * 2, y: p1.y + ny * sg * 2 }], ex2: [{ x: e.x2 + nx * sg * 2, y: e.y2 + ny * sg * 2 }, { x: p2.x + nx * sg * 2, y: p2.y + ny * sg * 2 }], mid: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }, len, ang: Math.atan2(dy, dx) };
  };
  const segs = (e) => { // 선택·스냅용 선분 목록
    if (e.t === 'line') return [[{ x: e.x1, y: e.y1 }, { x: e.x2, y: e.y2 }]];
    if (e.t === 'poly') { const p = e.pts.map((q) => ({ x: q[0], y: q[1] })), o = []; for (let i = 0; i + 1 < p.length; i++) o.push([p[i], p[i + 1]]); if (e.closed && p.length > 2) o.push([p.at(-1), p[0]]); return o; }
    if (e.t === 'dim') { const g = dimGeom(e); return [[g.p1, g.p2], g.ex1, g.ex2]; }
    return [];
  };
  const dseg = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0; return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)); };
  function dist(e, p) {
    if (e.t === 'circle') return Math.abs(Math.hypot(p.x - e.cx, p.y - e.cy) - e.r);
    if (e.t === 'arc') { const a = Math.atan2(p.y - e.cy, p.x - e.cx) * 180 / Math.PI, m = (v) => ((v % 360) + 360) % 360, inside = m(a - e.a0) <= m(e.a1 - e.a0); if (inside) return Math.abs(Math.hypot(p.x - e.cx, p.y - e.cy) - e.r); const q = (d) => ({ x: e.cx + e.r * Math.cos(d * Math.PI / 180), y: e.cy + e.r * Math.sin(d * Math.PI / 180) }); return Math.min(Math.hypot(p.x - q(e.a0).x, p.y - q(e.a0).y), Math.hypot(p.x - q(e.a1).x, p.y - q(e.a1).y)); }
    if (e.t === 'text') return Math.abs(p.x - (e.x + e.text.length * e.h * 0.3)) < e.text.length * e.h * 0.3 && p.y > e.y - e.h * 0.2 && p.y < e.y + e.h * 1.2 ? 0 : 1e9;
    return Math.min(1e9, ...segs(e).map(([a, b]) => dseg(p, a, b)));
  }
  function bbox(e) {
    let p = [];
    if (e.t === 'circle' || e.t === 'arc') p = [{ x: e.cx - e.r, y: e.cy - e.r }, { x: e.cx + e.r, y: e.cy + e.r }];
    else if (e.t === 'text') p = [{ x: e.x, y: e.y }, { x: e.x + e.text.length * e.h * 0.6, y: e.y + e.h }];
    else segs(e).forEach(([a, b]) => p.push(a, b));
    return p.length ? { x0: Math.min(...p.map((q) => q.x)), y0: Math.min(...p.map((q) => q.y)), x1: Math.max(...p.map((q) => q.x)), y1: Math.max(...p.map((q) => q.y)) } : null;
  }
  function move(e, dx, dy) {
    if ('x1' in e) { e.x1 += dx; e.x2 += dx; e.y1 += dy; e.y2 += dy; } else if (e.pts) e.pts = e.pts.map((q) => [q[0] + dx, q[1] + dy]);
    else if ('cx' in e) { e.cx += dx; e.cy += dy; } else if ('x' in e) { e.x += dx; e.y += dy; }
  }

  // ---------- 스냅 ----------
  function snapPoint(w) { // 반환: {x,y,kind}
    const tol = 11 / view.k;
    if (osnap) {
      let best = null, bd = tol;
      const test = (x, y, kind) => { const d = Math.hypot(x - w.x, y - w.y); if (d < bd) { bd = d; best = { x, y, kind }; } };
      for (const e of E) { if (!layerOf(e).vis) continue;
        for (const [a, b] of segs(e)) { test(a.x, a.y, '끝점'); test(b.x, b.y, '끝점'); test((a.x + b.x) / 2, (a.y + b.y) / 2, '중간점'); }
        if (e.t === 'circle' || e.t === 'arc') { test(e.cx, e.cy, '중심'); if (e.t === 'arc') for (const d of [e.a0, e.a1]) test(e.cx + e.r * Math.cos(d * Math.PI / 180), e.cy + e.r * Math.sin(d * Math.PI / 180), '끝점'); }
        if (e.t === 'text') test(e.x, e.y, '삽입점'); }
      if (best) return best;
    }
    if (snapOn) { const g = gridStep(); return { x: Math.round(w.x / g) * g, y: Math.round(w.y / g) * g, kind: '' }; }
    return { x: w.x, y: w.y, kind: '' };
  }
  const gridStep = () => { for (const s of [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 5000]) if (s * view.k >= 14) return s; return 10000; };
  function constrain(p) { // 직교: 마지막 점에서 가로/세로로 고정
    if (!ortho || !pts.length || ['select'].includes(tool)) return p;
    const l = pts.at(-1); return Math.abs(p.x - l.x) >= Math.abs(p.y - l.y) ? { ...p, y: l.y } : { ...p, x: l.x };
  }

  // ---------- 그리기 ----------
  function path(e, x) {
    x.beginPath();
    if (e.t === 'circle') { const c = S({ x: e.cx, y: e.cy }); x.arc(c.x, c.y, e.r * view.k, 0, Math.PI * 2); }
    else if (e.t === 'arc') { const c = S({ x: e.cx, y: e.cy }); x.arc(c.x, c.y, e.r * view.k, -e.a0 * Math.PI / 180, -e.a1 * Math.PI / 180, true); }
    else for (const [a, b] of segs(e)) { const p = S(a), q = S(b); x.moveTo(p.x, p.y); x.lineTo(q.x, q.y); }
  }
  function drawEntity(e, x, color, dash) {
    x.strokeStyle = color; x.fillStyle = color; x.lineWidth = dash ? 1.6 : 1.2; x.setLineDash(dash ? [6, 4] : []);
    if (e.t === 'text') { const p = S({ x: e.x, y: e.y }); x.font = `${Math.max(6, e.h * view.k)}px "Pretendard Variable", sans-serif`; x.textBaseline = 'alphabetic'; x.fillText(e.text, p.x, p.y); return; }
    path(e, x); x.stroke();
    if (e.t === 'dim') { const g = dimGeom(e), m = S(g.mid), v = S(g.p1), w = S(g.p2); x.setLineDash([]); for (const q of [v, w]) { x.beginPath(); x.arc(q.x, q.y, 2.4, 0, 7); x.fill(); } x.save(); x.translate(m.x, m.y); let a = -g.ang; if (Math.abs(a) > Math.PI / 2) a += Math.PI; x.rotate(a); x.font = `${Math.max(9, 2.5 * view.k)}px "Pretendard Variable", sans-serif`; x.textAlign = 'center'; x.fillText(fmt(g.len), 0, -3); x.restore(); }
  }
  function redraw() {
    if (!cv || !cv.isConnected) return; const x = cx, w = cv.width, h = cv.height;
    x.fillStyle = '#1b2029'; x.fillRect(0, 0, w, h);
    if (gridOn) { // 격자(보조선 + 굵은선)와 원점 축
      const g = gridStep(), a = Wd(0, h), b = Wd(w, 0);
      for (let gx = Math.floor(a.x / g) * g; gx <= b.x; gx += g) { const p = S({ x: gx, y: 0 }).x; x.strokeStyle = Math.round(gx / g) % 5 === 0 ? '#2e3544' : '#252b37'; x.lineWidth = 1; x.beginPath(); x.moveTo(p + .5, 0); x.lineTo(p + .5, h); x.stroke(); }
      for (let gy = Math.floor(a.y / g) * g; gy <= b.y; gy += g) { const p = S({ x: 0, y: gy }).y; x.strokeStyle = Math.round(gy / g) % 5 === 0 ? '#2e3544' : '#252b37'; x.beginPath(); x.moveTo(0, p + .5); x.lineTo(w, p + .5); x.stroke(); }
      const o = S({ x: 0, y: 0 }); x.lineWidth = 1.4; x.strokeStyle = '#d95a5a'; x.beginPath(); x.moveTo(0, o.y + .5); x.lineTo(w, o.y + .5); x.stroke(); x.strokeStyle = '#5ad98a'; x.beginPath(); x.moveTo(o.x + .5, 0); x.lineTo(o.x + .5, h); x.stroke();
    }
    for (const e of E) { const l = layerOf(e); if (!l.vis) continue; drawEntity(e, x, sel.includes(e.id) ? '#4da3ff' : l.color, sel.includes(e.id)); }
    drawPreview(x);
    if (hover && hover.kind) { const p = S(hover); x.strokeStyle = '#ffd24d'; x.lineWidth = 2; x.setLineDash([]); x.strokeRect(p.x - 6, p.y - 6, 12, 12); x.fillStyle = '#ffd24d'; x.font = '12px "Pretendard Variable", sans-serif'; x.fillText(hover.kind, p.x + 10, p.y - 10); }
    if (tmpMsg) { x.fillStyle = '#ffd24d'; x.font = '14px "Pretendard Variable", sans-serif'; x.fillText(tmpMsg, 14, h - 14); }
    $('#cadread').textContent = mouse ? `X ${fmt(mouse.x)}   Y ${fmt(mouse.y)}` : '';
  }
  function drawPreview(x) {
    if (!pts.length || !mouse) return; const m = constrain(mouse), p = pts, last = p.at(-1);
    x.strokeStyle = '#ffd24d'; x.setLineDash([5, 4]); x.lineWidth = 1.2;
    const L = (a, b) => { const s = S(a), t = S(b); x.beginPath(); x.moveTo(s.x, s.y); x.lineTo(t.x, t.y); x.stroke(); };
    if (tool === 'line' || tool === 'poly') { for (let i = 0; i + 1 < p.length; i++) L(p[i], p[i + 1]); L(last, m); info(`길이 ${fmt(Math.hypot(m.x - last.x, m.y - last.y))}  각도 ${fmt(Math.atan2(m.y - last.y, m.x - last.x) * 180 / Math.PI)}°`); }
    else if (tool === 'rect') { const a = p[0]; [[a, { x: m.x, y: a.y }], [{ x: m.x, y: a.y }, m], [m, { x: a.x, y: m.y }], [{ x: a.x, y: m.y }, a]].forEach(([u, v]) => L(u, v)); info(`${fmt(Math.abs(m.x - a.x))} × ${fmt(Math.abs(m.y - a.y))}`); }
    else if (tool === 'circle') { drawEntity({ t: 'circle', cx: p[0].x, cy: p[0].y, r: Math.hypot(m.x - p[0].x, m.y - p[0].y) }, x, '#ffd24d', true); info(`반지름 ${fmt(Math.hypot(m.x - p[0].x, m.y - p[0].y))}`); }
    else if (tool === 'arc') { if (p.length === 1) L(p[0], m); else { const a = arc3(p[0], p[1], m); if (a) drawEntity({ t: 'arc', ...a }, x, '#ffd24d', true); } }
    else if (tool === 'dim') { if (p.length === 1) L(p[0], m); else drawEntity(dimOf(p[0], p[1], m), x, '#ffd24d', true); }
    else if (tool === 'move' || tool === 'copy') { L(p[0], m); const dx = m.x - p[0].x, dy = m.y - p[0].y; for (const e of E) if (sel.includes(e.id)) { const c = JSON.parse(JSON.stringify(e)); move(c, dx, dy); drawEntity(c, x, '#ffd24d', true); } }
    else if (tool === 'measure') { L(p[0], m); info(`거리 ${fmt(Math.hypot(m.x - p[0].x, m.y - p[0].y))}  각도 ${fmt(Math.atan2(m.y - p[0].y, m.x - p[0].x) * 180 / Math.PI)}°`); }
    x.setLineDash([]);
  }
  const info = (t) => { $('#cadhint').textContent = t; };
  const dimOf = (a, b, o) => { const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1; return { t: 'dim', x1: a.x, y1: a.y, x2: b.x, y2: b.y, off: ((o.x - a.x) * -dy + (o.y - a.y) * dx) / len }; };

  // ---------- 입력 ----------
  const add = (e) => { e.id = ++uid; e.l = cl; E.push(e); };
  const HINT = { line: '시작점을 누르세요 · 계속 눌러 이어 그리기 · Enter/우클릭으로 끝', poly: '점을 차례로 누르세요 · Enter/우클릭 끝내기 · 닫으려면 c 입력', rect: '첫 모서리를 누르세요', circle: '중심을 누르세요', arc: '호의 시작점을 누르세요', dim: '첫 번째 점을 누르세요', text: '글자를 넣을 위치를 누르세요', move: '이동할 도형을 먼저 고른 뒤 기준점을 누르세요', copy: '복사할 도형을 먼저 고른 뒤 기준점을 누르세요', measure: '첫 번째 점을 누르세요', select: '도형을 누르거나 끌어서 선택 · Shift로 추가 · Delete로 지우기' };
  function finishChain() { if (tool === 'poly' && pts.length > 1) { push(); add({ t: 'poly', pts: pts.map((q) => [q.x, q.y]), closed: false }); } pts = []; tmpMsg = ''; info(HINT[tool]); redraw(); }
  function click(p) { // p: 스냅/직교 적용이 끝난 점
    if (tool === 'select') return;
    if (tool === 'text') return textAt(p);
    if ((tool === 'move' || tool === 'copy') && !sel.length) { msgOut('먼저 이동/복사할 도형을 선택하세요'); return setTool('select'); }
    pts.push(p); const n = NEED[tool];
    if (tool === 'line' && pts.length >= 2) { push(); add({ t: 'line', x1: pts.at(-2).x, y1: pts.at(-2).y, x2: p.x, y2: p.y }); }
    if (pts.length >= n && n < 99) {
      const [a, b, c] = pts;
      if (tool === 'rect') { push(); add({ t: 'poly', closed: true, pts: [[a.x, a.y], [b.x, a.y], [b.x, b.y], [a.x, b.y]] }); }
      else if (tool === 'circle') { push(); add({ t: 'circle', cx: a.x, cy: a.y, r: Math.hypot(b.x - a.x, b.y - a.y) }); }
      else if (tool === 'arc') { const g = arc3(a, b, c); if (g) { push(); add({ t: 'arc', ...g }); } else msgOut('세 점이 한 직선 위에 있어 호를 만들 수 없습니다'); }
      else if (tool === 'dim') { push(); add(dimOf(a, b, c)); }
      else if (tool === 'move' || tool === 'copy') { push(); const dx = b.x - a.x, dy = b.y - a.y; if (tool === 'move') E.filter((e) => sel.includes(e.id)).forEach((e) => move(e, dx, dy)); else { const cs = E.filter((e) => sel.includes(e.id)).map((e) => { const k = JSON.parse(JSON.stringify(e)); k.id = ++uid; move(k, dx, dy); return k; }); E.push(...cs); sel = cs.map((e) => e.id); } }
      else if (tool === 'measure') { tmpMsg = `거리 ${fmt(Math.hypot(b.x - a.x, b.y - a.y))}  ΔX ${fmt(b.x - a.x)}  ΔY ${fmt(b.y - a.y)}  각도 ${fmt(Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI)}°`; }
      pts = []; if (tool === 'move' || tool === 'copy') setTool('select');
    } else info(({ line: '다음 점 (Enter로 끝)', poly: '다음 점 (Enter로 끝)', rect: '반대쪽 모서리', circle: '원 위의 점(또는 반지름 입력)', arc: pts.length === 1 ? '호가 지나갈 중간 점' : '호의 끝점', dim: pts.length === 1 ? '두 번째 점' : '치수선이 놓일 위치', move: '이동할 위치', copy: '복사할 위치', measure: '두 번째 점' })[tool]);
    redraw();
  }
  function textAt(p) {
    const inp = UI.mk('input', { className: 'ptext', placeholder: '글자 입력 후 Enter' }), s = S(p);
    inp.style.left = s.x + 'px'; inp.style.top = s.y - 18 + 'px'; box.append(inp); setTimeout(() => inp.focus(), 0);
    const done = (ok) => { if (!inp.parentNode) return; const v = inp.value; inp.remove(); if (ok && v) { push(); add({ t: 'text', x: p.x, y: p.y, h: 5, text: v }); redraw(); } };
    inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') done(true); else if (e.key === 'Escape') done(false); };
    inp.onblur = () => done(true);
  }
  // 좌표 입력: "100,50"(절대) · "@30,40"(상대) · "50"(마지막 점에서 마우스 방향으로 길이 50)
  function typed(str) {
    str = str.trim(); if (!str) return tool === 'poly' || tool === 'line' ? finishChain() : null;
    if (/^c$/i.test(str) && tool === 'poly' && pts.length > 2) { push(); add({ t: 'poly', pts: pts.map((q) => [q.x, q.y]), closed: true }); pts = []; redraw(); return; }
    const last = pts.at(-1); let m;
    if ((m = /^(@?)\s*(-?[\d.]+)\s*[,;]\s*(-?[\d.]+)$/.exec(str))) { const a = +m[2], b = +m[3]; return click(m[1] && last ? { x: last.x + a, y: last.y + b } : { x: a, y: b }); }
    if (/^-?[\d.]+$/.test(str) && last) {
      const d = +str, mm = constrain(mouse || { x: last.x + 1, y: last.y }), ang = Math.atan2(mm.y - last.y, mm.x - last.x);
      return click({ x: num(last.x + d * Math.cos(ang)), y: num(last.y + d * Math.sin(ang)) });
    }
    msgOut('좌표 형식: 100,50 · @30,40 · 50(길이)');
  }
  function pointer(e) {
    const r = cv.getBoundingClientRect(), px = (e.clientX - r.left) * (cv.width / r.width), py = (e.clientY - r.top) * (cv.height / r.height), w = Wd(px, py);
    hover = snapPoint(w); mouse = constrain(hover); return { px, py, w };
  }
  function down(e) {
    cv.focus();
    if (e.button === 1 || e.button === 2 || (e.button === 0 && pan === 'space')) { // 화면 이동
      const r = cv.getBoundingClientRect(), k = cv.width / r.width; let lx = e.clientX, ly = e.clientY;
      try { cv.setPointerCapture(e.pointerId); } catch { /* 합성 이벤트 등 */ }
      const mv = (m) => { view.x -= (m.clientX - lx) * k / view.k; view.y += (m.clientY - ly) * k / view.k; lx = m.clientX; ly = m.clientY; redraw(); };
      const up = (u) => { cv.removeEventListener('pointermove', mv); cv.removeEventListener('pointerup', up); if (e.button === 2 && Math.abs(u.clientX - e.clientX) + Math.abs(u.clientY - e.clientY) < 4 && pts.length) finishChain(); };
      cv.addEventListener('pointermove', mv); cv.addEventListener('pointerup', up); e.preventDefault(); return;
    }
    if (e.button !== 0) return;
    const { px, py, w } = pointer(e);
    if (tool !== 'select' && !['move', 'copy'].includes(tool) || pts.length || ((tool === 'move' || tool === 'copy') && sel.length)) return click(mouse);
    // 선택: 점 누르기 또는 영역 끌기
    const tol = 8 / view.k, hit = [...E].reverse().find((o) => layerOf(o).vis && dist(o, w) < tol);
    if (hit) { sel = e.shiftKey ? (sel.includes(hit.id) ? sel.filter((i) => i !== hit.id) : [...sel, hit.id]) : [hit.id]; return redraw(); }
    if (!e.shiftKey) sel = [];
    const x0 = px, y0 = py; try { cv.setPointerCapture(e.pointerId); } catch { /* 합성 이벤트 등 */ }
    const mv = (m) => { const q = pointer(m); redraw(); const t = cx; t.strokeStyle = '#4da3ff'; t.fillStyle = 'rgba(77,163,255,.1)'; t.setLineDash([4, 3]); t.fillRect(x0, y0, q.px - x0, q.py - y0); t.strokeRect(x0, y0, q.px - x0, q.py - y0); t.setLineDash([]); };
    const up = (u) => {
      cv.removeEventListener('pointermove', mv); cv.removeEventListener('pointerup', up);
      const q = pointer(u), a = Wd(Math.min(x0, q.px), Math.max(y0, q.py)), b = Wd(Math.max(x0, q.px), Math.min(y0, q.py));
      if (Math.abs(q.px - x0) > 4) { const add2 = E.filter((o) => { const bb = bbox(o); return layerOf(o).vis && bb && bb.x0 >= a.x && bb.x1 <= b.x && bb.y0 >= a.y && bb.y1 <= b.y; }).map((o) => o.id); sel = [...new Set([...sel, ...add2])]; }
      redraw(); syncSel();
    };
    cv.addEventListener('pointermove', mv); cv.addEventListener('pointerup', up);
    redraw();
  }
  function wheel(e) { // 커서 위치를 기준으로 확대/축소 (Ctrl+휠은 앱 전체 확대/축소)
    if (e.ctrlKey || e.metaKey) return; e.preventDefault();
    const r = cv.getBoundingClientRect(), px = (e.clientX - r.left) * (cv.width / r.width), py = (e.clientY - r.top) * (cv.height / r.height), before = Wd(px, py);
    view.k = Math.max(0.02, Math.min(500, view.k * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
    const after = Wd(px, py); view.x += before.x - after.x; view.y += before.y - after.y; redraw();
  }
  function extents() {
    let b = null; for (const e of E) { const o = bbox(e); if (o) b = b ? { x0: Math.min(b.x0, o.x0), y0: Math.min(b.y0, o.y0), x1: Math.max(b.x1, o.x1), y1: Math.max(b.y1, o.y1) } : o; }
    if (!b) { view = { x: 100, y: 60, k: 4 }; } else { view = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, k: Math.min(cv.width / ((b.x1 - b.x0) * 1.2 || 1), cv.height / ((b.y1 - b.y0) * 1.2 || 1), 200) }; }
    redraw();
  }
  function erase() { if (!sel.length) return; push(); E = E.filter((e) => !sel.includes(e.id)); sel = []; redraw(); }
  function setTool(t) { tool = t; pts = []; tmpMsg = ''; toolBtns && toolBtns.forEach((b, i) => b.classList.toggle('on', TOOLS[i][0] === t)); info(HINT[t]); cv && (cv.style.cursor = t === 'select' ? 'default' : 'crosshair'); redraw(); }
  const setToggle = (name, on) => { box.parentNode.querySelectorAll(`[data-tg="${name}"]`).forEach((b) => b.classList.toggle('on', on)); };

  // ---------- 레이어 ----------
  function layersUI() {
    if (!layersBox) return; layersBox.innerHTML = '';
    Ly.forEach((l, i) => {
      const eye = UI.mk('button', { className: 'leye', title: '보이기/숨기기', onclick: (ev) => { ev.stopPropagation(); l.vis = !l.vis; layersUI(); redraw(); dirty(); } }); eye.innerHTML = Icons.svg(l.vis ? 'teye' : 'teyeoff');
      const sw = UI.mk('input', { type: 'color', value: l.color, className: 'lsw', title: '레이어 색', oninput: () => { l.color = sw.value; redraw(); }, onchange: dirty, onclick: (ev) => ev.stopPropagation() });
      const nm = UI.mk('span', { className: 'lname', textContent: l.name });
      layersBox.append(UI.mk('div', { className: 'layer' + (l.name === cl ? ' on' : ''), onclick: () => { cl = l.name; layersUI(); }, title: '누르면 현재 레이어(새 도형이 그려질 곳)' }, eye, sw, nm));
    });
  }
  const addLayer = () => { push(); let n = Ly.length, name; do name = '레이어' + n++; while (Ly.some((l) => l.name === name)); Ly.push({ name, color: ACI[[1, 2, 3, 4, 5, 6][Ly.length % 6]], vis: true }); cl = name; layersUI(); };
  const assign = () => { if (!sel.length) return msgOut('먼저 도형을 선택하세요'); push(); E.forEach((e) => { if (sel.includes(e.id)) e.l = cl; }); redraw(); msgOut(`선택한 도형을 "${cl}" 레이어로 옮겼습니다`); };
  const syncSel = () => { msgOut(sel.length ? `${sel.length}개 선택됨` : ''); };

  // ---------- DXF ----------
  const nearAci = (hex) => { const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); let best = 7, bd = 1e9; for (const [k, c] of ACI_LIST) { const w = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), d = v.reduce((s, x, i) => s + (x - w[i]) ** 2, 0); if (d < bd) { bd = d; best = +k; } } return best; };
  function toDXF() {
    const o = [], g = (c, v) => o.push(String(c), String(typeof v === 'number' ? num(v) : v));
    g(0, 'SECTION'); g(2, 'HEADER'); g(9, '$ACADVER'); g(1, 'AC1009'); g(0, 'ENDSEC');
    g(0, 'SECTION'); g(2, 'TABLES'); g(0, 'TABLE'); g(2, 'LAYER'); g(70, Ly.length);
    for (const l of Ly) { g(0, 'LAYER'); g(2, l.name); g(70, 0); g(62, l.vis ? nearAci(l.color) : -nearAci(l.color)); g(6, 'CONTINUOUS'); }
    g(0, 'ENDTAB'); g(0, 'ENDSEC'); g(0, 'SECTION'); g(2, 'ENTITIES');
    const line = (e, a, b) => { g(0, 'LINE'); g(8, e.l); g(10, a.x); g(20, a.y); g(30, 0); g(11, b.x); g(21, b.y); g(31, 0); };
    for (const e of E) {
      if (e.t === 'line') line(e, { x: e.x1, y: e.y1 }, { x: e.x2, y: e.y2 });
      else if (e.t === 'circle') { g(0, 'CIRCLE'); g(8, e.l); g(10, e.cx); g(20, e.cy); g(30, 0); g(40, e.r); }
      else if (e.t === 'arc') { g(0, 'ARC'); g(8, e.l); g(10, e.cx); g(20, e.cy); g(30, 0); g(40, e.r); g(50, e.a0); g(51, e.a1); }
      else if (e.t === 'poly') { g(0, 'POLYLINE'); g(8, e.l); g(66, 1); g(70, e.closed ? 1 : 0); for (const q of e.pts) { g(0, 'VERTEX'); g(8, e.l); g(10, q[0]); g(20, q[1]); g(30, 0); } g(0, 'SEQEND'); g(8, e.l); }
      else if (e.t === 'text') { g(0, 'TEXT'); g(8, e.l); g(10, e.x); g(20, e.y); g(30, 0); g(40, e.h); g(1, e.text); }
      else if (e.t === 'dim') { const d = dimGeom(e); line(e, d.p1, d.p2); line(e, d.ex1[0], d.ex1[1]); line(e, d.ex2[0], d.ex2[1]); g(0, 'TEXT'); g(8, e.l); g(10, d.mid.x); g(20, d.mid.y); g(30, 0); g(40, 2.5); g(1, fmt(d.len)); g(50, d.ang * 180 / Math.PI); }
    }
    g(0, 'ENDSEC'); g(0, 'EOF');
    return o.join('\n') + '\n';
  }
  function parseDXF(text) {
    const lines = text.split(/\r?\n/), tok = []; for (let i = 0; i + 1 < lines.length; i += 2) tok.push([parseInt(lines[i], 10), lines[i + 1].trim()]);
    const layers = new Map([['0', { name: '0', color: '#ffffff', vis: true }]]), ents = []; let skipped = 0, sec = '', i = 0;
    const colorOf = (n) => ACI[Math.abs(n)] || '#ffffff';
    while (i < tok.length) {
      const [c, v] = tok[i];
      if (c === 0 && v === 'SECTION') { sec = tok[i + 1] && tok[i + 1][1]; i += 2; continue; }
      if (c === 0 && v === 'ENDSEC') { sec = ''; i++; continue; }
      if (c === 0 && v === 'LAYER' && sec === 'TABLES') { const l = { name: '0', color: '#ffffff', vis: true }; i++; while (i < tok.length && tok[i][0] !== 0) { if (tok[i][0] === 2) l.name = tok[i][1]; if (tok[i][0] === 62) { l.color = colorOf(+tok[i][1]); l.vis = +tok[i][1] >= 0; } i++; } layers.set(l.name, l); continue; }
      if (c === 0 && sec === 'ENTITIES') {
        const type = v, d = {}, multi = []; i++;
        while (i < tok.length && tok[i][0] !== 0) { const [k, val] = tok[i]; (d[k] = d[k] ?? []).push(val); if (k === 10 || k === 20) multi.push([k, +val]); i++; }
        const f = (k, def = 0) => (d[k] ? +d[k][0] : def), L = d[8] ? d[8][0] : '0'; if (!layers.has(L)) layers.set(L, { name: L, color: '#ffffff', vis: true });
        if (type === 'LINE') ents.push({ t: 'line', l: L, x1: f(10), y1: f(20), x2: f(11), y2: f(21) });
        else if (type === 'CIRCLE') ents.push({ t: 'circle', l: L, cx: f(10), cy: f(20), r: f(40) });
        else if (type === 'ARC') ents.push({ t: 'arc', l: L, cx: f(10), cy: f(20), r: f(40), a0: f(50), a1: f(51, 360) });
        else if (type === 'TEXT' || type === 'MTEXT') ents.push({ t: 'text', l: L, x: f(10), y: f(20), h: f(40, 5) || 5, text: (d[1] || [''])[0] });
        else if (type === 'LWPOLYLINE') { const p = []; for (let j = 0; j + 1 < multi.length; j += 2) p.push([multi[j][1], multi[j + 1][1]]); if (p.length > 1) ents.push({ t: 'poly', l: L, pts: p, closed: (f(70) & 1) === 1 }); }
        else if (type === 'POLYLINE') { const p = []; while (i < tok.length && !(tok[i][0] === 0 && tok[i][1] === 'SEQEND')) { if (tok[i][0] === 0 && tok[i][1] === 'VERTEX') { let x = 0, y = 0; i++; while (i < tok.length && tok[i][0] !== 0) { if (tok[i][0] === 10) x = +tok[i][1]; if (tok[i][0] === 20) y = +tok[i][1]; i++; } p.push([x, y]); } else i++; } if (p.length > 1) ents.push({ t: 'poly', l: L, pts: p, closed: (f(70) & 1) === 1 }); }
        else if (!['VERTEX', 'SEQEND', 'EOF'].includes(type)) skipped++;
        continue;
      }
      i++;
    }
    return { layers: [...layers.values()], ents, skipped };
  }

  // ---------- 화면 구성 ----------
  function draw(data, stage, tools) {
    E = []; Ly = [{ name: '0', color: '#ffffff', vis: true }]; cl = '0'; sel = []; tool = 'select'; pts = []; U = []; R = []; uid = 0; snapOn = true; ortho = false; osnap = true; gridOn = true; pan = null; mouse = null; hover = null; tmpMsg = '';
    let skipped = 0;
    if (data) { try { const r = parseDXF(data); Ly = r.layers; E = r.ents.map((e) => ({ ...e, id: ++uid })); skipped = r.skipped; cl = Ly[0].name; } catch (e) { setTimeout(() => msgOut('DXF를 읽을 수 없습니다: ' + e.message), 0); } }
    stage.className = 'flush';
    stage.innerHTML = '<div id="paint"><div id="ptools"></div><div id="cadmain"><div id="cadbox"><canvas id="cadcv" tabindex="0"></canvas></div><div id="cadbar"><span id="cadread"></span><input id="cadcmd" class="txt" placeholder="좌표 입력: 100,50 · @30,40 · 50(길이) 후 Enter"><span id="cadhint"></span></div></div><div id="pside"><h4>레이어</h4><div id="players"></div><div id="playbtns"></div></div></div>';
    root = stage.querySelector('#paint'); box = root.querySelector('#cadbox'); cv = root.querySelector('#cadcv'); cx = cv.getContext('2d'); cmd = root.querySelector('#cadcmd'); layersBox = root.querySelector('#players');
    view = { x: 100, y: 60, k: 4 };
    const fit = () => { cv.width = Math.max(200, box.clientWidth); cv.height = Math.max(200, box.clientHeight); redraw(); };
    new ResizeObserver(fit).observe(box);
    cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', (e) => { pointer(e); redraw(); }); cv.addEventListener('wheel', wheel, { passive: false }); cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('pointerleave', () => { hover = null; mouse = null; redraw(); });
    cmd.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { typed(cmd.value); cmd.value = ''; } else if (e.key === 'Escape') { cmd.value = ''; cv.focus(); } });
    const pt2 = root.querySelector('#ptools'); toolBtns = [];
    TOOLS.forEach(([id, ic, label, key]) => { const b = UI.ib(ic, () => setTool(id), `${label} (${key})`); toolBtns.push(b); pt2.append(b); });
    const I = UI.ib; root.querySelector('#playbtns').append(I('plus', addLayer, '새 레이어'), I('tassign', assign, '선택한 도형을 현재 레이어로 옮기기'));
    toolbar(tools); layersUI(); setTool('select');
    requestAnimationFrame(() => { fit(); extents(); if (skipped) msgOut(`지원하지 않는 요소 ${skipped}개는 건너뛰었습니다`); });
  }
  function toolbar(t) {
    const I = UI.ib, r1 = UI.row(), tog = (name, ic, title, get, set) => { const b = I(ic, () => { set(!get()); b.classList.toggle('on', get()); redraw(); }, title); b.dataset.tg = name; b.classList.toggle('on', get()); return b; };
    r1.append(I('undo', undo, '되돌리기 (Ctrl+Z)'), I('redo', redo, '다시 실행 (Ctrl+Y)'), UI.sep(),
      tog('snap', 'tsnap', '격자 스냅 (F9)', () => snapOn, (v) => { snapOn = v; }), tog('ortho', 'tortho', '직교 (F8)', () => ortho, (v) => { ortho = v; }), tog('osnap', 'tosnap', '객체 스냅: 끝점·중간점·중심 (F3)', () => osnap, (v) => { osnap = v; }), tog('grid', 'tgrid', '격자 표시 (F7)', () => gridOn, (v) => { gridOn = v; }), UI.sep(),
      I('tfit', extents, '도면 전체 보기 (Z)', '전체 보기'), I('trash', erase, '선택 지우기 (Delete)', '지우기'), UI.sep(), UI.mk('span', { className: 'hint', textContent: '휠 확대/축소 · 가운데·우클릭 끌기로 이동 · 단위 mm' }));
    t.append(r1);
  }

  // ---------- 단축키 ----------
  const G = '도면(CAD)', K = ['cad'];
  TOOLS.forEach(([id, , label, key]) => Keys.define('cad.' + id, label + ' 도구', G, key, () => setTool(id), K));
  Keys.define('cad.delete', '선택 지우기', G, 'Delete', erase, K);
  Keys.define('cad.esc', '명령 취소 / 선택 해제', G, 'Escape', () => { pts = []; sel = []; tmpMsg = ''; setTool('select'); }, K);
  Keys.define('cad.enter', '명령 끝내기', G, 'Enter', () => { if (pts.length) finishChain(); else if (document.activeElement !== cmd) cmd.focus(); }, K);
  Keys.define('cad.all', '모두 선택', G, 'Ctrl+A', () => { sel = E.filter((e) => layerOf(e).vis).map((e) => e.id); redraw(); syncSel(); }, K);
  Keys.define('cad.extents', '전체 보기', G, 'Z', extents, K);
  Keys.define('cad.ortho', '직교 켜기/끄기', G, 'F8', () => { ortho = !ortho; setToggle('ortho', ortho); redraw(); }, K);
  Keys.define('cad.snap', '격자 스냅 켜기/끄기', G, 'F9', () => { snapOn = !snapOn; setToggle('snap', snapOn); redraw(); }, K);
  Keys.define('cad.osnap', '객체 스냅 켜기/끄기', G, 'F3', () => { osnap = !osnap; setToggle('osnap', osnap); redraw(); }, K);
  Keys.define('cad.grid', '격자 표시 켜기/끄기', G, 'F7', () => { gridOn = !gridOn; setToggle('grid', gridOn); redraw(); }, K);
  Keys.define('cad.cmd', '좌표 입력창으로 이동', G, 'Ctrl+L', () => cmd && cmd.focus(), K);

  return { draw, undo, redo, collect: () => toDXF(), _t: { parseDXF, toDXF, ents: () => E, click: (x, y) => click({ x, y }), setTool, typed } };
})();
