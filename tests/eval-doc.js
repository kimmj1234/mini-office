(async () => { try {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const errs = []; window.addEventListener('error', (e) => errs.push(e.message));
  const page = document.querySelector('#page');
  page.innerHTML = '<p>hello world</p><p>second line</p><p>third line</p>';
  const select = async (p, a, b) => {
    const w = document.createTreeWalker(page.children[p], NodeFilter.SHOW_TEXT), r = document.createRange(); let pos = 0, started = false;
    for (let n; (n = w.nextNode());) { const len = n.nodeValue.length;
      if (!started && a <= pos + len) { r.setStart(n, a - pos); started = true; }
      if (started && b <= pos + len) { r.setEnd(n, b - pos); break; } pos += len; }
    const s = getSelection(); s.removeAllRanges(); s.addRange(r); await wait(30); };
  const btn = (t) => [...document.querySelectorAll('#tools button')].find((b) => (b.title || b.textContent).startsWith(t));
  const setSel = async (title, v) => { const s = [...document.querySelectorAll('#tools select')].find((x) => x.title === title); s.value = String(v); s.dispatchEvent(new Event('change')); await wait(20); };
  const setColor = (label, v) => { const l = [...document.querySelectorAll('#tools label.clr')].find((x) => x.title.startsWith(label)); const i = l.querySelector('input'); i.value = v; i.dispatchEvent(new Event('input')); };
  await select(0, 0, 5); btn('굵게').click();
  await select(0, 6, 11); await setSel('글자 크기(pt)', 24); setColor('글자색', '#ff0000');
  await select(1, 0, 6); btn('기울임').click(); btn('밑줄').click(); await setSel('글꼴', '굴림');
  await select(1, 0, 6); btn('가운데 맞춤').click();
  await select(2, 0, 5); btn('글머리').click();
  // 표 삽입 (3x2)
  await select(2, 0, 0); document.querySelectorAll('#tools input.num')[0].value = 2; document.querySelectorAll('#tools input.num')[1].value = 2; btn('표 삽입').click(); await wait(30);
  const html = page.innerHTML;
  const blocks = window.__collect();
  const f = '/tmp/claude-501/office-doc-test.docx';
  const sv = await window.__save(f);
  await window.__open(f); await wait(150);
  return { errs, html: html.slice(0, 900), blocks: JSON.stringify(blocks).slice(0, 1500), saved: sv, reopened: document.querySelector('#page').innerHTML.slice(0, 1200), count: document.querySelector('#cnt').textContent };
} catch (e) { return { fail: e.message, stack: String(e.stack).slice(0, 700) }; } })()
