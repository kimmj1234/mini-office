(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const grid = document.querySelector('#shgrid'), ed = document.querySelector('#ed');
  const td = (r, c) => document.querySelector(`#gt td[data-r="${r}"][data-c="${c}"]`);
  const click = (r, c, shift) => td(r, c).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, shiftKey: !!shift }));
  const key = (k, o = {}) => grid.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...o }));
  const type = (r, c, text) => { click(r, c); key(text[0]); ed.value = text; ed.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); };
  const out = {};
  type(0, 3, '=SUM(B2:B3)');           out.sum = td(0, 3).textContent;
  type(1, 3, '=IF(B2>80,"합격","불합격")'); out.if = td(1, 3).textContent;
  type(2, 3, '=B2*2+B3/5');             out.arith = td(2, 3).textContent;
  type(3, 3, '=D4');                     out.circ = td(3, 3).textContent;
  type(4, 3, '=1/0');                    out.div0 = td(4, 3).textContent;
  type(5, 3, '=AVERAGE(B2:B3)');        out.avg = td(5, 3).textContent;
  // 서식: A1:B1 범위 선택 후 굵게(Ctrl+B)
  click(0, 0); click(0, 1, true); key('b', { ctrlKey: true });
  out.bold = td(0, 0).style.fontWeight + '/' + td(0, 1).style.fontWeight;
  // 정렬: 점수 열 내림차순 (B열 선택)
  click(1, 1); [...document.querySelectorAll('#tools button')].find((b) => b.title.startsWith('내림차순')).click();
  out.sorted = [td(1, 0).textContent, td(1, 1).textContent, td(2, 0).textContent, td(2, 1).textContent].join(',');
  // 실행취소
  key('z', { ctrlKey: true });
  out.undone = [td(1, 0).textContent, td(2, 0).textContent].join(',');
  // 자동 합계: B4 선택 후 Σ
  click(3, 1); [...document.querySelectorAll('#tools button')].find((b) => b.title.startsWith('자동 합계')).click();
  out.autosum = td(3, 1).textContent;
  // 저장 → 재열기 왕복
  const f = '/tmp/claude-501/office-sheet-test.xlsx';
  const s = await window.__save(f); out.saved = JSON.stringify(s);
  await window.__open(f); await wait(100);
  out.reopen = [td(0, 3).textContent, td(3, 1).textContent, td(0, 0).style.fontWeight].join(',');
  click(0, 1);
  return out;
})()
