window.__askAnswer = 1;
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), out = { errs: [] };
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const ptr = (el, type, x, y, o = {}) => el.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, pointerId: 1, bubbles: true, cancelable: true, ...o }));
  const key = (code, o = {}) => document.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true, cancelable: true, ...o }));
  const T = async (n, f) => { try { await f(); } catch (e) { out.errs.push(n + ': ' + e.message); } };
  await T('slide', async () => {
    show('slide', [{ title: '제목', body: ['a'], imgs: [{ d: PNG, x: 0.1, y: 0.1, w: 0.2, h: 0.2 }] }]); await sleep(100);
    const c = document.querySelector('#canvas'), r = c.getBoundingClientRect(), pim = () => c.querySelector('.pim'), m = () => Slides.collect()[0].imgs[0];
    ptr(pim(), 'pointerdown', r.left + r.width * 0.2, r.top + r.height * 0.2); ptr(window, 'pointermove', r.left + r.width * 0.2 + 80, r.top + r.height * 0.2 + 45); ptr(window, 'pointerup', 0, 0);
    out.moved = [m().x.toFixed(3), m().y.toFixed(3)].join(',');            // 0.2, 0.2 기대
    ptr(c.querySelector('.pim.sel .hd[data-h=se]'), 'pointerdown', r.left + r.width * 0.4, r.top + r.height * 0.4); ptr(window, 'pointermove', r.left + r.width * 0.4 + 80, r.top + r.height * 0.4 + 10); ptr(window, 'pointerup', 0, 0);
    out.resized = [m().w.toFixed(3), m().h.toFixed(3)].join(',');         // 비율 유지: 0.3, 0.3 기대(정사각형 화면 비율 아님 → w*800 = h*450 비율 유지)
    out.aspectKept = Math.abs((m().w * 800) / (m().h * 450) - 800 * 0.2 / (450 * 0.2)) < 0.01;
    Slides.undo(); out.afterUndo = m().w.toFixed(3);
    Slides.redo(); out.afterRedo = m().w.toFixed(3);
    key('ArrowRight'); out.nudged = m().x.toFixed(3);
    key('Delete'); out.deleted = Slides.collect()[0].imgs.length;
    key('KeyZ', { ctrlKey: true }); out.undoDelete = Slides.collect()[0].imgs.length;
  });
  await T('doc', async () => {
    const r = await api.open('/private/tmp/claude-501/s/484282850999/scratchpad/docs/w-abs.docx'); show(r.kind, r.data, r.file); await sleep(100);
    const img = document.querySelector('#page img'); out.docImg = !!img; const w0 = img.width;
    img.click(); await sleep(50); out.bar = !!document.querySelector('#imgbar');
    [...document.querySelectorAll('#imgbar button')].find((b) => b.textContent === '25%').click(); out.w = [w0, img.width].join('>');
    const run = Ed.collect().flatMap((b) => b.runs || []).find((x) => x.img); out.saved = run && run.w;
  });
  return JSON.stringify(out);
})()
