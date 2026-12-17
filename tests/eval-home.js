(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { app: document.body.dataset.app, cards: document.querySelectorAll('#home .card').length, hasOpen: !!document.querySelector('#hopen') };
  localStorage.removeItem('recent');
  await __open(decodeURIComponent(location.pathname).replace(/index\.html$/, '') + 'samples/sample.xlsx');
  out.afterOpen = document.body.dataset.app;
  window.confirm = () => true; document.querySelector('#homebtn').click(); await sleep(100);
  out.recent = [...document.querySelectorAll('#home .rec b')].map((b) => b.textContent);
  document.querySelector('#home .card[data-k="hwp"]').click(); await sleep(100);
  out.newHwp = document.body.dataset.app;
  document.querySelector('#homebtn').click(); await sleep(100);
  document.querySelector('#home .rec').click(); await sleep(800);
  out.recentOpen = document.body.dataset.app;
  document.querySelector('#homebtn').click(); await sleep(100);
  return JSON.stringify(out);
})()
