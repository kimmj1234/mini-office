// 7종 모두: 새 문서 → 내용 입력 → Ctrl+S(저장 대화상자는 OFFICE_SAVEDIR로 대신) → 디스크 확인 → 고쳐서 Ctrl+S(덮어쓰기) → 다시 열어 내용 확인
window.__askAnswer = 1;
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), out = {};
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const ctrlS = () => document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyS', key: 's', ctrlKey: true, bubbles: true, cancelable: true }));
  const ptr = (el, type, x, y) => el.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, pointerId: 1, bubbles: true, cancelable: true }));
  const key = (code, o = {}) => document.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true, cancelable: true, ...o }));
  const wait = async (f) => { for (let i = 0; i < 60; i++) { if (await f()) return true; await sleep(100); } return false; };
  const cases = {
    doc: { make: () => show('doc', '<h1>제목</h1><p>안녕 <b>굵게</b></p><p><img src="' + PNG + '" width="60" height="60"></p><table><tbody><tr><td>칸<table><tbody><tr><td>속</td></tr></tbody></table></td></tr></tbody></table>'), edit: () => { document.querySelector('#page').insertAdjacentHTML('beforeend', '<p>추가됨</p>'); window.markDirty(); }, check: (r) => r.data.html.includes('추가됨') && r.data.html.includes('<img') },
    slide: { make: () => show('slide', [{ title: '슬라이드', body: ['a'], imgs: [{ d: PNG, x: 0.2, y: 0.2, w: 0.2, h: 0.2 }] }]), edit: () => { document.querySelector('#canvas .t').textContent = '고친 제목'; document.querySelector('#canvas .t').dispatchEvent(new Event('input', { bubbles: true })); window.markDirty(); }, check: (r) => r.data[0].title === '고친 제목' && r.data[0].imgs.length === 1 },
    hwp: { make: () => show('hwp', ['한글 글', { img: PNG, w: 50, h: 50 }]), edit: () => { document.querySelector('#page').insertAdjacentHTML('beforeend', '<div>추가됨</div>'); window.markDirty(); }, check: (r) => r.data.includes('추가됨') && r.data.some((x) => x && x.img) },
    sheet: { make: () => show('sheet', { sheets: [{ name: '시트', rows: [['a', '1'], ['b', '=B1*2']], st: {}, cw: {} }] }), edit: () => { Sheet.collect(); window.markDirty(); }, check: (r) => r.data.sheets[0].rows[1][1] === '=B1*2' },
    paint: { make: async () => { await create('paint'); await sleep(100); const v = document.querySelector('#pview'), b = v.getBoundingClientRect(); ptr(v, 'pointerdown', b.left + 50, b.top + 50); ptr(v, 'pointermove', b.left + 200, b.top + 120); ptr(v, 'pointerup', b.left + 200, b.top + 120); }, edit: () => { window.markDirty(); }, check: (r) => r.data.startsWith('data:image/png') && r.data.length > 3000 },
    vector: { make: async () => { await create('vector'); await sleep(100); const s = document.querySelector('#vsvg'), b = s.getBoundingClientRect(); key('KeyR'); ptr(s, 'pointerdown', b.left + 50, b.top + 50); ptr(s, 'pointermove', b.left + 150, b.top + 120); ptr(s, 'pointerup', b.left + 150, b.top + 120); }, edit: () => { window.markDirty(); }, check: (r) => /<rect[^>]*x="50"/.test(r.data) },
    cad: { make: async () => { await create('cad'); await sleep(150); Cad._t.setTool('line'); Cad._t.click(0, 0); Cad._t.click(100, 50); Cad._t.typed(''); }, edit: () => { window.markDirty(); }, check: (r) => /LINE/.test(r.data) },
  };
  for (const [k, c] of Object.entries(cases)) {
    const o = {};
    try {
      await c.make(); await sleep(150); window.markDirty();
      o.dirty0 = window.__isDirty(); ctrlS();
      o.saved1 = await wait(() => cur.file && !window.__isDirty()); o.file = (cur.file || '').split('/').pop();
      const s1 = await api.open(cur.file); o.kind = s1.kind === k; o.reopen1 = !!c.check(s1) || 'edit-not-yet';
      const before = await api.open(cur.file);
      c.edit(); await sleep(100); o.dirty2 = window.__isDirty(); ctrlS();
      o.saved2 = await wait(() => !window.__isDirty());
      const r = await api.open(cur.file); o.reopen2 = !!c.check(r);
    } catch (e) { o.err = String(e.message || e); }
    out[k] = o;
  }
  return JSON.stringify(out);
})()
