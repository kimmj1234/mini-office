window.__askAnswer = 1;
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const key = (code, o = {}) => document.dispatchEvent(new KeyboardEvent('keydown', { code, key: o.key || code, bubbles: true, cancelable: true, ...o }));
  const ptr = (el, type, x, y) => el.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, pointerId: 1, bubbles: true, cancelable: true }));
  const out = { errs: [] }; const T = async (n, f) => { try { await f(); } catch (e) { out.errs.push(n + ': ' + e.message); } };
  out.homeCards = document.querySelectorAll('#home .card').length;

  await T('paint', async () => {
    await create('paint'); await sleep(100);
    out.paintApp = document.body.dataset.app;
    const v = document.querySelector('#pview'), r = v.getBoundingClientRect();
    const px = () => { const d = v.getContext('2d').getImageData(200, 200, 1, 1).data; return [d[0], d[1], d[2]].join(','); };
    out.p0 = px();
    ptr(v, 'pointerdown', r.left + 150, r.top + 200); ptr(v, 'pointermove', r.left + 250, r.top + 200); ptr(v, 'pointerup', r.left + 250, r.top + 200);
    out.p1 = px(); out.dirty = window.__isDirty();
    key('KeyZ', { ctrlKey: true }); out.pUndo = px();
    key('KeyY', { ctrlKey: true }); out.pRedo = px();
    key('KeyZ', { ctrlKey: true }); key('KeyZ', { ctrlKey: true, shiftKey: true }); out.pRedoShift = px();
    key('KeyE'); out.eraserOn = document.querySelector('#ptools .ib.on').title;
    key('KeyN', { ctrlKey: true, shiftKey: true }); out.layers = document.querySelectorAll('#players .layer').length;
    key('KeyZ', { ctrlKey: true }); out.layersAfterUndo = document.querySelectorAll('#players .layer').length;
    out.png = Paint.collect().slice(0, 22);
  });

  await T('vector', async () => {
    await create('vector'); await sleep(100);
    const s = document.querySelector('#vsvg'), r = s.getBoundingClientRect();
    key('KeyR'); ptr(s, 'pointerdown', r.left + 50, r.top + 50); ptr(s, 'pointermove', r.left + 200, r.top + 150); ptr(s, 'pointerup', r.left + 200, r.top + 150);
    out.vShapes = Vector._t.shapes().length;
    key('KeyZ', { ctrlKey: true }); out.vUndo = Vector._t.shapes().length;
    key('KeyY', { ctrlKey: true }); out.vRedo = Vector._t.shapes().length;
    const svg = Vector.collect(); out.vSvg = /<rect x="50"/.test(svg);
    key('KeyL'); ptr(s, 'pointerdown', r.left + 300, r.top + 300); ptr(s, 'pointermove', r.left + 400, r.top + 350); ptr(s, 'pointerup', r.left + 400, r.top + 350);
    out.vShapes2 = Vector._t.shapes().length;
    Vector.draw(svg, document.querySelector('#stage'), document.querySelector('#tools')); out.vReload = Vector._t.shapes().length;
    out.vCircle = (() => { Vector.draw('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><circle cx="50" cy="60" r="20" fill="red"/><path d="M10 10 L50 50" stroke="blue"/></svg>', document.querySelector('#stage'), document.querySelector('#tools')); return Vector._t.shapes().map((x) => x.t).join(','); })();
  });

  await T('cad', async () => {
    await create('cad'); await sleep(150);
    Cad._t.setTool('line'); Cad._t.click(0, 0); Cad._t.click(100, 0); Cad._t.typed('@0,50'); Cad._t.typed('');
    out.cadEnts = Cad._t.ents().length;
    Cad._t.setTool('circle'); Cad._t.click(50, 25); Cad._t.typed('10');
    Cad._t.setTool('rect'); Cad._t.click(0, 0); Cad._t.typed('30,20');
    out.cadEnts2 = Cad._t.ents().length;
    key('KeyZ', { ctrlKey: true }); out.cadUndo = Cad._t.ents().length;
    key('KeyY', { ctrlKey: true }); out.cadRedo = Cad._t.ents().length;
    const dxf = Cad.collect(); out.dxfHas = ['SECTION', 'LINE', 'CIRCLE', 'POLYLINE', 'VERTEX', 'EOF'].every((w) => dxf.includes(w));
    const p = Cad._t.parseDXF(dxf); out.dxfParsed = p.ents.map((e) => e.t).join(',');
    const lw = Cad._t.parseDXF('0\nSECTION\n2\nENTITIES\n0\nLWPOLYLINE\n8\nA\n70\n1\n90\n3\n10\n0\n20\n0\n10\n5\n20\n0\n10\n5\n20\n5\n0\nARC\n8\nA\n10\n0\n20\n0\n40\n3\n50\n0\n51\n90\n0\nTEXT\n8\nA\n10\n1\n20\n1\n40\n2\n1\nhello\n0\nENDSEC\n0\nEOF\n'); out.dxfLw = lw.ents.map((e) => e.t + (e.pts ? e.pts.length : '')).join(',');
  });

  await T('recovery', async () => {
    out.autosaveDirty = window.__isDirty();
    await window.__autosave(); out.recov = (await api.recoveryList()).map((x) => x.kind).join(',');
    for (const x of await api.recoveryList()) await api.recoveryDiscard(x.kind);
    out.recovAfter = (await api.recoveryList()).length;
  });

  await T('keys', async () => {
    document.querySelector('#setbtn').click(); await sleep(50);
    out.rows = document.querySelectorAll('.krow').length;
    const row = [...document.querySelectorAll('.krow')].find((r) => r.textContent.includes('되돌리기 (전으로)'));
    row.querySelector('.kchip').click(); await sleep(30);
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyU', key: 'u', ctrlKey: true, bubbles: true, cancelable: true })); await sleep(30);
    out.chip = [...document.querySelectorAll('.krow')].find((r) => r.textContent.includes('되돌리기 (전으로)')).querySelector('.kchip').textContent;
    document.querySelector('.kclose').click(); await sleep(30);
    await create('vector'); await sleep(50);
    const s = document.querySelector('#vsvg'), r = s.getBoundingClientRect();
    key('KeyR'); ptr(s, 'pointerdown', r.left + 50, r.top + 50); ptr(s, 'pointermove', r.left + 90, r.top + 90); ptr(s, 'pointerup', r.left + 90, r.top + 90);
    key('KeyZ', { ctrlKey: true }); out.oldKeyDisabled = Vector._t.shapes().length;
    key('KeyU', { ctrlKey: true }); out.newKeyWorks = Vector._t.shapes().length;
    document.querySelector('#setbtn').click(); await sleep(30);
    [...document.querySelectorAll('.krow')].find((r) => r.textContent.includes('되돌리기 (전으로)')).querySelectorAll('.kx')[1].click(); await sleep(30);
    out.chipReset = [...document.querySelectorAll('.krow')].find((r) => r.textContent.includes('되돌리기 (전으로)')).querySelector('.kchip').textContent;
    document.querySelector('.kclose').click();
  });
  return JSON.stringify(out);
})()
