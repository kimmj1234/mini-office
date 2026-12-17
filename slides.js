// 슬라이드: 추가/복제/삭제/순서, 배경·글자색·크기·정렬, 그림, 발표자 노트, 발표 모드
const Slides = (() => {
  const blank = () => ({ title: '', body: [], notes: '', bg: '#FFFFFF', color: '#222222', align: 'left', tsz: 32, bsz: 20, imgs: [] });
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let L, sel, root, noteBox, H = { u: [], r: [], t: 0 };
  const cur = () => L[sel];
  // 되돌리기 기록: 바꾸기 직전 상태를 저장한다. 글자 입력은 0.7초 안에 이어지면 한 단계로 묶는다.
  const state = () => JSON.stringify({ L, sel });
  const P = () => { window.markDirty && window.markDirty(); H.u.push(state()); if (H.u.length > 60) H.u.shift(); H.r = []; H.t = 0; };
  const typed = () => { if (Date.now() - H.t > 700) P(); H.t = Date.now(); };
  const restore = (j) => { const o = JSON.parse(j); L = o.L; sel = Math.min(o.sel, L.length - 1); render(); };
  const undo = () => { if (!H.u.length) return; H.r.push(state()); restore(H.u.pop()); };
  const redo = () => { if (!H.r.length) return; H.u.push(state()); restore(H.r.pop()); };
  const add = () => { P(); L.splice(sel + 1, 0, { ...blank(), bg: cur().bg, color: cur().color }); sel++; render(); };
  const dup = () => { P(); L.splice(sel + 1, 0, JSON.parse(JSON.stringify(cur()))); sel++; render(); };

  // 슬라이드 한 장의 HTML (편집 화면·썸네일·발표 공용)
  function slideHTML(s, editable) {
    const ce = editable ? ' contenteditable="true"' : '';
    const lines = s.body.length ? s.body : [''];
    const imgs = s.imgs.map((d, i) => `<span class="im"><img src="${esc(d)}">${editable ? `<i data-i="${i}" title="그림 삭제">×</i>` : ''}</span>`).join('');
    return `<div class="slide" style="background:${esc(s.bg)};color:${esc(s.color)};text-align:${esc(s.align)}">
      <div class="t"${ce} style="font-size:${+s.tsz}px">${esc(s.title)}</div>
      <ul class="b"${ce} style="font-size:${+s.bsz}px">${lines.map((x) => `<li>${esc(x) || (editable ? '<br>' : '')}</li>`).join('')}</ul>
      <div class="imgs">${imgs}</div></div>`;
  }

  function draw(data, stage, tools) {
    L = (data && data.length ? data : [blank()]).map((s) => ({ ...blank(), ...s, body: [...(s.body || [])], imgs: [...(s.imgs || [])] }));
    sel = 0; H = { u: [], r: [], t: 0 };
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
      I('image', () => {
        if (cur().imgs.length >= 4) return msgOut('슬라이드당 그림은 4개까지입니다');
        UI.pickImage((d, err) => { if (err) return msgOut(err); P(); cur().imgs.push(d); renderMain(); renderThumbs(); });
      }, '그림 넣기', '그림'), UI.sep(),
      I('play', () => present(sel), '발표 시작 (F5)', '발표'),
    );
  }
  const msgOut = (m) => { document.querySelector('#status').textContent = m; };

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
    c.querySelectorAll('.im i').forEach((x) => { x.onclick = () => { P(); cur().imgs.splice(+x.dataset.i, 1); renderMain(); renderThumbs(); }; });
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

  return { draw, collect: () => L, undo, redo, add, dup, present: () => L && present(sel) };
})();
