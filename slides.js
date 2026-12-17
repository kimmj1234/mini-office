// 슬라이드: 추가/복제/삭제/순서, 배경·글자색·크기·정렬, 그림, 발표자 노트, 발표 모드
const Slides = (() => {
  const blank = () => ({ title: '', body: [], notes: '', bg: '#FFFFFF', color: '#222222', align: 'left', tsz: 32, bsz: 20, imgs: [] });
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let L, sel, root, noteBox, selImg = -1, H = { u: [], r: [], t: 0 };
  // 그림: {d: 데이터주소, x, y, w, h} — 슬라이드 크기에 대한 비율(0~1). 옛 형식(문자열)은 아래 줄에 나란히 놓는다
  const normImg = (v, i) => (typeof v === 'string' ? { d: v, x: 0.06 + (i % 4) * 0.22, y: 0.69, w: 0.2, h: 0.25 } : { x: 0.3, y: 0.3, w: 0.3, h: 0.3, ...v });
  const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map((h) => `<b class="hd" data-h="${h}"></b>`).join('');
  const cur = () => L[sel];
  // 되돌리기 기록: 바꾸기 직전 상태를 저장한다. 글자 입력은 0.7초 안에 이어지면 한 단계로 묶는다.
  const state = () => JSON.stringify({ L, sel });
  const P = () => { window.markDirty && window.markDirty(); H.u.push(state()); if (H.u.length > 60) H.u.shift(); H.r = []; H.t = 0; };
  const typed = () => { if (Date.now() - H.t > 700) P(); H.t = Date.now(); };
  const restore = (j) => { const o = JSON.parse(j); L = o.L; sel = Math.min(o.sel, L.length - 1); selImg = -1; render(); };
  const undo = () => { if (!H.u.length) return; H.r.push(state()); restore(H.u.pop()); };
  const redo = () => { if (!H.r.length) return; H.u.push(state()); restore(H.r.pop()); };
  const add = () => { P(); L.splice(sel + 1, 0, { ...blank(), bg: cur().bg, color: cur().color }); sel++; render(); };
  const dup = () => { P(); L.splice(sel + 1, 0, JSON.parse(JSON.stringify(cur()))); sel++; render(); };

  // 슬라이드 한 장의 HTML (편집 화면·썸네일·발표 공용)
  function slideHTML(s, editable) {
    const ce = editable ? ' contenteditable="true"' : '';
    const lines = s.body.length ? s.body : [''];
    const imgs = s.imgs.map((m, i) => { const on = editable && i === selImg; return `<div class="pim${on ? ' sel' : ''}" data-i="${i}" style="left:${m.x * 100}%;top:${m.y * 100}%;width:${m.w * 100}%;height:${m.h * 100}%"><img src="${esc(m.d)}" draggable="false">${on ? HANDLES : ''}</div>`; }).join('');
    return `<div class="slide" style="background:${esc(s.bg)};color:${esc(s.color)};text-align:${esc(s.align)}">
      <div class="t"${ce} style="font-size:${+s.tsz}px">${esc(s.title)}</div>
      <ul class="b"${ce} style="font-size:${+s.bsz}px">${lines.map((x) => `<li>${esc(x) || (editable ? '<br>' : '')}</li>`).join('')}</ul>
      ${imgs}</div>`;
  }

  function draw(data, stage, tools) {
    L = (data && data.length ? data : [blank()]).map((s) => ({ ...blank(), ...s, body: [...(s.body || [])], imgs: (s.imgs || []).map(normImg) }));
    sel = 0; selImg = -1; H = { u: [], r: [], t: 0 };
    stage.className = '';
    stage.innerHTML = '<div id="slides"><div id="thumbs"></div><div id="center"><div id="canvas"></div><textarea id="notes" placeholder="발표자 노트"></textarea></div></div>';
    root = stage; noteBox = root.querySelector('#notes');
    noteBox.addEventListener('beforeinput', typed);
    noteBox.oninput = () => { cur().notes = noteBox.value; };
    toolbar(tools); render();
  }

  function toolbar(t) {
    const B = UI.btn, set = (k, v) => { P(); cur()[k] = v; renderMain(); renderThumbs(); };
    const sizes = (arr) => arr.map((n) => [n, n + 'pt']);
    const tsz = UI.sel([['', '제목 크기'], ...sizes([24, 28, 32, 40, 48, 60])], (v) => set('tsz', +v), '제목 글자 크기');
    const bsz = UI.sel([['', '본문 크기'], ...sizes([14, 16, 18, 20, 24, 28, 32])], (v) => set('bsz', +v), '본문 글자 크기');
    const I = UI.ib;
    t.append(
      I('undo', undo, '되돌리기 (Ctrl+Z)'), I('redo', redo, '다시 실행 (Ctrl+Y)'), UI.sep(),
      I('plus', add, '새 슬라이드', '새 슬라이드'),
      I('copy', dup, '슬라이드 복제'),
      I('trash', () => { if (L.length > 1) { P(); L.splice(sel, 1); sel = Math.max(0, sel - 1); render(); } }, '슬라이드 삭제'),
      I('up', () => { if (sel > 0) { P(); [L[sel - 1], L[sel]] = [L[sel], L[sel - 1]]; sel--; render(); } }, '위로 이동'),
      I('down', () => { if (sel < L.length - 1) { P(); [L[sel + 1], L[sel]] = [L[sel], L[sel + 1]]; sel++; render(); } }, '아래로 이동'), UI.sep(),
      UI.color('fill', '#ffffff', (v) => set('bg', v), '배경색'), UI.color('fontcolor', '#222222', (v) => set('color', v), '글자색'), tsz, bsz, UI.sep(),
      I('alignl', () => set('align', 'left'), '왼쪽 맞춤'), I('alignc', () => set('align', 'center'), '가운데 맞춤'), I('alignr', () => set('align', 'right'), '오른쪽 맞춤'), UI.sep(),
      I('image', () => UI.pickImage((d, err) => { if (err) return msgOut(err); addImage(d); }), '그림 넣기', '그림'),
      I('tfront', () => zImg(1), '선택한 그림을 맨 앞으로'), I('tback', () => zImg(-1), '선택한 그림을 맨 뒤로'), I('trash', delImg, '선택한 그림 지우기 (Delete)'),
      UI.mk('span', { className: 'hint', textContent: '그림: 끌어서 이동 · 모서리로 크기 조정' }), UI.sep(),
      I('play', () => present(sel), '발표 시작 (F5)', '발표'),
    );
  }
  const msgOut = (m) => { document.querySelector('#status').textContent = m; };

  function addImage(d) {
    const im = new Image();
    im.onload = () => {
      const ar = (im.naturalHeight || 1) / (im.naturalWidth || 1); // 높이/너비
      let wpx = Math.min(360, im.naturalWidth || 360), hpx = wpx * ar;
      if (hpx > 280) { hpx = 280; wpx = hpx / ar; }
      const w = wpx / 800, h = hpx / 450;
      P(); cur().imgs.push({ d, x: (1 - w) / 2, y: (1 - h) / 2, w, h }); selImg = cur().imgs.length - 1; renderMain(); renderThumbs();
    };
    im.onerror = () => msgOut('그림을 읽을 수 없습니다');
    im.src = d;
  }
  const delImg = () => { if (selImg < 0) return msgOut('먼저 그림을 누르세요'); P(); cur().imgs.splice(selImg, 1); selImg = -1; renderMain(); renderThumbs(); };
  const zImg = (d) => { if (selImg < 0) return msgOut('먼저 그림을 누르세요'); P(); const a = cur().imgs, [m] = a.splice(selImg, 1); if (d > 0) a.push(m); else a.unshift(m); selImg = d > 0 ? a.length - 1 : 0; renderMain(); renderThumbs(); };
  function startImg(e, i) { // 이동·크기 조정
    e.preventDefault(); e.stopPropagation();
    const c = root.querySelector('#canvas'), r = c.getBoundingClientRect(), m = cur().imgs[i], hd = e.target.dataset ? e.target.dataset.h : undefined;
    if (selImg !== i) { selImg = i; renderMain(); }
    const o = { x: e.clientX, y: e.clientY, m: { ...m } }; let moved = false;
    const mv = (ev) => {
      if (!moved && Math.abs(ev.clientX - o.x) + Math.abs(ev.clientY - o.y) < 3) return;
      if (!moved) { moved = true; P(); }
      const dx = (ev.clientX - o.x) / r.width, dy = (ev.clientY - o.y) / r.height;
      let { x, y, w, h } = o.m;
      if (!hd) { x += dx; y += dy; } else {
        let l = o.m.x, t = o.m.y, rr = o.m.x + o.m.w, b = o.m.y + o.m.h;
        if (hd.includes('w')) l += dx; if (hd.includes('e')) rr += dx; if (hd.includes('n')) t += dy; if (hd.includes('s')) b += dy;
        if (hd.length === 2 && !ev.shiftKey) { // 모서리: 가로세로 비율 유지
          const nw = Math.max(0.03, rr - l), nh = (nw * r.width * o.m.h * r.height) / (o.m.w * r.width) / r.height;
          if (hd.includes('w')) l = rr - nw; else rr = l + nw;
          if (hd.includes('n')) t = b - nh; else b = t + nh;
        }
        x = Math.min(l, rr - 0.03); y = Math.min(t, b - 0.03); w = Math.max(0.03, rr - l); h = Math.max(0.03, b - t);
      }
      Object.assign(m, { x, y, w, h });
      const el = c.querySelector('.pim.sel');
      if (el) Object.assign(el.style, { left: x * 100 + '%', top: y * 100 + '%', width: w * 100 + '%', height: h * 100 + '%' });
    };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); if (moved) renderThumbs(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  }
  function render() { renderThumbs(); renderMain(); noteBox.value = cur().notes; }
  function renderThumbs() {
    const box = root.querySelector('#thumbs');
    box.innerHTML = '';
    L.forEach((s, i) => {
      const t = UI.mk('div', { className: 'thumb' + (i === sel ? ' on' : '') });
      t.innerHTML = `<span class="no">${i + 1}</span><div class="mini">${slideHTML(s, false)}</div>`;
      t.onclick = () => { sel = i; render(); };
      box.append(t);
    });
  }
  function renderMain() {
    const c = root.querySelector('#canvas');
    c.innerHTML = slideHTML(cur(), true);
    const sync = () => {
      const s = cur();
      s.title = c.querySelector('.t').innerText.replace(/\n/g, ' ').trim();
      const ul = c.querySelector('.b');
      const li = [...ul.querySelectorAll('li')];
      s.body = (li.length ? li.map((x) => x.innerText) : ul.innerText.split('\n')).map((x) => x.trim()).filter(Boolean);
      renderThumbs();
    };
    c.querySelector('.t').addEventListener('beforeinput', typed); c.querySelector('.b').addEventListener('beforeinput', typed);
    c.querySelector('.t').oninput = sync; c.querySelector('.b').oninput = sync;
    c.querySelector('.t').onkeydown = (e) => { if (e.key === 'Enter') e.preventDefault(); };
    c.querySelectorAll('.pim').forEach((el) => el.addEventListener('pointerdown', (e) => startImg(e, +el.dataset.i)));
    c.onpointerdown = (e) => { if (selImg >= 0 && !e.target.closest('.pim')) { selImg = -1; renderMain(); } };
  }

  // ---------- 발표 모드 ----------
  function present(start) {
    let i = start;
    const ov = UI.mk('div', { className: 'pres', tabIndex: 0 });
    document.body.append(ov);
    const show = () => {
      const k = Math.min(innerWidth / 800, innerHeight / 450);
      ov.innerHTML = `<div class="pwrap" style="transform:translate(-50%,-50%) scale(${k})">${slideHTML(L[i], false)}</div><div class="pcnt">${i + 1} / ${L.length}</div>`;
    };
    const exit = () => { removeEventListener('resize', show); ov.remove(); if (document.fullscreenElement) document.exitFullscreen(); };
    ov.onkeydown = (e) => {
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) i = Math.min(L.length - 1, i + 1);
      else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) i = Math.max(0, i - 1);
      else if (e.key === 'Escape') return exit();
      else return;
      e.preventDefault(); show();
    };
    ov.onclick = () => { if (i < L.length - 1) { i++; show(); } else exit(); };
    addEventListener('resize', show);
    show(); ov.focus();
    ov.requestFullscreen?.().catch(() => {});
  }

  // 단축키: 선택한 그림 지우기·방향키로 옮기기 (글자를 고치는 중이면 처리하지 않는다)
  const imgKey = (fn) => (e) => { if (selImg < 0 || (e && e.target && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)))) return false; fn(); };
  const nudge = (dx, dy) => () => { const m = cur().imgs[selImg]; P(); m.x += dx; m.y += dy; renderMain(); renderThumbs(); };
  Keys.define('slide.imgDel', '선택한 그림 지우기', '프레젠테이션', ['Delete', 'Backspace'], imgKey(delImg), ['slide']);
  Keys.define('slide.imgL', '그림 왼쪽으로', '프레젠테이션', 'ArrowLeft', imgKey(nudge(-0.005, 0)), ['slide']); Keys.define('slide.imgR', '그림 오른쪽으로', '프레젠테이션', 'ArrowRight', imgKey(nudge(0.005, 0)), ['slide']);
  Keys.define('slide.imgU', '그림 위로', '프레젠테이션', 'ArrowUp', imgKey(nudge(0, -0.005)), ['slide']); Keys.define('slide.imgD', '그림 아래로', '프레젠테이션', 'ArrowDown', imgKey(nudge(0, 0.005)), ['slide']);

  return { draw, collect: () => L, undo, redo, add, dup, present: () => L && present(sel) };
})();
