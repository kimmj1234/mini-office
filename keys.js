// 단축키: define()으로 동작을 등록 → 사용자가 바꾼 키(localStorage 'keys')가 기본 키보다 우선 → keydown 한 곳에서 처리.
// openSettings()가 "단축키 직접 설정" 창을 띄운다. 같은 범위(scope)에서 키가 겹치면 먼저 쓰던 동작의 키를 비운다.
const Keys = (() => {
  const A = [], STORE = 'keys';
  let user = {}; try { user = JSON.parse(localStorage.getItem(STORE)) || {}; } catch { /* 깨진 값은 무시 */ }
  let kindOf = () => null, recording = null, modal = null;

  const NAMED = ['Delete', 'Backspace', 'Enter', 'Escape', 'Space', 'Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'];
  const SYM = { Minus: '-', Equal: '=', Comma: ',', Period: '.', BracketLeft: '[', BracketRight: ']', NumpadAdd: '+', NumpadSubtract: '-', Slash: '/', Backslash: '\\', Semicolon: ';', Quote: "'", Backquote: '`' };
  // 눌린 키 → "Ctrl+Shift+Z" 같은 문자열. 글자는 e.code 기준이라 Alt/한글 입력 상태에서도 같다.
  const norm = (e) => {
    const c = e.code; let k;
    if (/^Key[A-Z]$/.test(c)) k = c[3]; else if (/^Digit\d$/.test(c)) k = c[5]; else if (/^Numpad\d$/.test(c)) k = c[6];
    else if (SYM[c]) k = SYM[c]; else if (/^F\d+$/.test(c)) k = c; else if (NAMED.includes(c)) k = c; else return null;
    return [e.ctrlKey || e.metaKey ? 'Ctrl' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : '', k].filter(Boolean).join('+');
  };
  const pretty = (c) => c.replace('Escape', 'Esc').replace('ArrowLeft', '←').replace('ArrowRight', '→').replace('ArrowUp', '↑').replace('ArrowDown', '↓').replace(/\+/g, ' + ');
  const keysOf = (a) => user[a.id] ?? a.def;
  const inScope = (a, kind) => !a.scope || a.scope.includes(kind);
  const overlap = (a, b) => !a.scope || !b.scope || a.scope.some((k) => b.scope.includes(k));
  const typing = (t) => t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  const save = () => localStorage.setItem(STORE, JSON.stringify(user));

  function define(id, label, group, def, run, scope) { A.push({ id, label, group, def: [].concat(def), run, scope: scope || null }); }

  document.addEventListener('keydown', (e) => {
    if (recording) return record(e);
    if (modal) { if (e.key === 'Escape') close(); return; }
    const c = norm(e); if (!c) return;
    const plain = !/Ctrl|Alt/.test(c) && !/^F\d+$|Escape/.test(c); // 글자·Shift 조합은 입력 중에는 건드리지 않는다
    if (plain && typing(e.target)) return;
    const field = e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    const a = A.find((x) => inScope(x, kindOf()) && keysOf(x).includes(c) && !(field && x.scope)); // 입력칸 안에서는 앱 전체 동작만
    if (!a) return;
    if (a.run(e) !== false) { e.preventDefault(); e.stopPropagation(); } // false = 처리하지 않음(브라우저 기본 동작 유지)
  }, true);

  function record(e) {
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Control' || e.key === 'Shift' || e.key === 'Alt' || e.key === 'Meta') return; // 조합키만 눌린 상태는 기다린다
    const { id } = recording; recording = null;
    if (e.key === 'Escape') return render();
    const c = norm(e);
    if (!c) { note('지원하지 않는 키입니다'); return render(); }
    const me = A.find((x) => x.id === id);
    let taken = '';
    for (const o of A) if (o !== me && overlap(o, me) && keysOf(o).includes(c)) { user[o.id] = keysOf(o).filter((k) => k !== c); taken = o.label; }
    user[id] = [c]; save(); note(taken ? `"${taken}" 동작의 같은 키는 해제했습니다` : '');
    render();
  }

  let noteEl;
  const note = (t) => { if (noteEl) noteEl.textContent = t; };

  function render() {
    if (!modal) return;
    const q = modal.querySelector('.kq').value.trim().toLowerCase(), list = modal.querySelector('.klist');
    list.innerHTML = '';
    let g = '';
    for (const a of A) {
      if (q && !a.label.toLowerCase().includes(q) && !a.group.toLowerCase().includes(q)) continue;
      if (a.group !== g) { g = a.group; list.append(UI.mk('div', { className: 'kgroup', textContent: g })); }
      const keys = keysOf(a), rec = recording && recording.id === a.id;
      const chip = UI.mk('button', { className: 'kchip' + (rec ? ' rec' : ''), textContent: rec ? '키를 누르세요… (Esc 취소)' : keys.length ? keys.map(pretty).join('  ·  ') : '없음', title: '클릭한 뒤 원하는 키 조합을 누르세요' });
      chip.onclick = () => { recording = { id: a.id }; note(''); render(); };
      const clr = UI.mk('button', { className: 'kx', textContent: '지우기', title: '이 동작의 단축키를 없앱니다' });
      clr.onclick = () => { user[a.id] = []; save(); render(); };
      const rst = UI.mk('button', { className: 'kx', textContent: '기본값', title: '기본 키로 되돌립니다' });
      rst.onclick = () => { delete user[a.id]; save(); render(); };
      list.append(UI.mk('div', { className: 'krow' }, UI.mk('span', { className: 'kl', textContent: a.label }), chip, clr, rst));
    }
  }

  function close() { recording = null; if (modal) { modal.remove(); modal = null; } }

  // extra: 설정 창 위쪽에 넣을 다른 설정(예: 자동 저장 스위치)
  function openSettings(extra) {
    if (modal) return close();
    noteEl = UI.mk('span', { className: 'knote' });
    const all = UI.mk('button', { className: 'kx', textContent: '모두 기본값으로', onclick: () => { user = {}; save(); render(); note('모든 단축키를 기본값으로 되돌렸습니다'); } });
    const x = UI.mk('button', { className: 'kclose', textContent: '닫기', onclick: close });
    const q = UI.mk('input', { className: 'kq txt', placeholder: '동작 검색', oninput: render });
    const box = UI.mk('div', { className: 'kbox', role: 'dialog' },
      UI.mk('div', { className: 'khead' }, UI.mk('h3', { textContent: '설정' }), x),
      ...(extra ? [extra] : []),
      UI.mk('div', { className: 'ksub' }, UI.mk('h4', { textContent: '단축키' }), q, all, noteEl),
      UI.mk('div', { className: 'klist' }));
    modal = UI.mk('div', { className: 'kmodal', onmousedown: (e) => { if (e.target === modal) close(); } }, box);
    document.body.append(modal); render();
  }

  return { define, openSettings, setKindFn: (f) => { kindOf = f; }, norm, pretty, list: () => A.map((a) => ({ id: a.id, keys: keysOf(a), scope: a.scope })) };
})();
