(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const page = document.querySelector('#page');
  page.focus(); getSelection().collapse(page, page.childNodes.length);
  document.execCommand('insertHTML', false, '<video controls src="data:video/mp4;base64,AAAA" data-name="데모 &quot;영상&quot;.mp4"></video><p><br></p>');
  const vid = page.querySelectorAll('video').length;
  const links = [...page.querySelectorAll('a')].map((a) => a.href);
  let opened = null; const orig = api.external; window.api = Object.assign({}, window.api);
  const col = window.__collect ? window.__collect() : null;
  const txt = JSON.stringify(col).includes('▶ 영상: 데모');
  const imgs = page.querySelectorAll('img').length;
  // 확대/축소
  document.querySelector('#zi').click(); await sleep(50); const z1 = document.querySelector('#zv').textContent;
  document.querySelector('#zi').click(); await sleep(50); const z2 = document.querySelector('#zv').textContent;
  document.querySelector('#zo').click(); document.querySelector('#zo').click(); document.querySelector('#zo').click(); await sleep(50); const z3 = document.querySelector('#zv').textContent;
  document.dispatchEvent(new KeyboardEvent('keydown', { key: '0', ctrlKey: true })); await sleep(50); const z4 = document.querySelector('#zv').textContent;
  document.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, ctrlKey: true, cancelable: true })); await sleep(50); const z5 = document.querySelector('#zv').textContent;
  document.querySelector('#zv').click();
  return JSON.stringify({ vid, txt, links, imgs, zooms: [z1, z2, z3, z4, z5], zoomFactor: api.getZoom() });
})()
