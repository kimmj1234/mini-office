(async () => {
  const names = ['Pretendard Variable','Noto Sans KR','Nanum Gothic','Jua','Gaegu','Nanum Pen Script','Black Han Sans','Hahmlet','Noto Serif KR','Song Myung'];
  const out = {};
  for (const n of names) { try { await document.fonts.load(`16px "${n}"`, '가나다 ABC'); out[n] = document.fonts.check(`16px "${n}"`, '가나다'); } catch (e) { out[n] = 'ERR ' + e.message; } }
  const p = document.querySelector('#page'); if (p) p.innerHTML = names.map((n) => `<p style="font-family:'${n}';font-size:22px">${n} — 안녕하세요 가나다라 Hello 123</p>`).join('');
  const sel = [...document.querySelectorAll('select')].find((s) => s.title === '글꼴');
  return JSON.stringify({ out, options: sel ? sel.options.length : null, loaded: document.fonts.size });
})()
