(async () => {
  const errs = []; window.addEventListener('error', (e) => errs.push(e.message));
  const grid = document.querySelector('#shgrid');
  const td = (r, c) => document.querySelector(`#gt td[data-r="${r}"][data-c="${c}"]`);
  const click = (r, c, shift) => td(r, c).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, shiftKey: !!shift }));
  click(0, 0); click(0, 1, true);
  grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, bubbles: true }));
  const btn = [...document.querySelectorAll('#tools button')].find((b) => b.textContent === 'B');
  btn.click();
  return { errs, fw: td(0, 0).style.fontWeight, fw1: td(0, 1).style.fontWeight, active: document.activeElement.id, nb: document.querySelector('#nb').value };
})()
