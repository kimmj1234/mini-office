// 공용 UI 도우미: 툴바 버튼/선택상자/색 선택
const UI = (() => {
  const mk = (tag, props = {}, ...kids) => { const e = document.createElement(tag); Object.assign(e, props); e.append(...kids); return e; };
  return {
    mk,
    sep: () => mk('span', { className: 'vsep' }),
    // 편집 영역의 선택이 풀리지 않도록 mousedown 기본 동작을 막는다
    btn: (label, fn, title) => { const b = mk('button', { textContent: label, title: title || label }); b.onmousedown = (e) => e.preventDefault(); b.onclick = fn; return b; },
    // 아이콘 버튼: name=아이콘 이름, label이 있으면 아이콘 옆에 글자도 표시
    ib: (name, fn, title, label) => {
      const b = mk('button', { title: title || label || '', className: label ? 'ib lbl' : 'ib' });
      b.innerHTML = Icons.svg(name) + (label ? '<span></span>' : '');
      if (label) b.lastChild.textContent = label;
      b.setAttribute('aria-label', title || label || name);
      b.onmousedown = (e) => e.preventDefault(); b.onclick = fn;
      return b;
    },
    // 첫 항목은 "제목" 역할: 고르면 동작 후 다시 첫 항목으로 되돌린다(keep=true면 유지)
    sel: (opts, fn, title, keep) => {
      const s = mk('select', { title });
      for (const o of opts) { const [v, l] = Array.isArray(o) ? o : [o, o]; s.append(mk('option', { value: v, textContent: l })); }
      s.onchange = () => { if (s.value !== '') fn(s.value); if (!keep) s.selectedIndex = 0; };
      return s;
    },
    color: (icon, def, fn, title) => {
      const i = mk('input', { type: 'color', value: def }); i.oninput = () => { fn(i.value); w.style.setProperty('--sw', i.value); };
      const w = mk('label', { className: 'clr', title: title || icon }); w.style.setProperty('--sw', def);
      const ic = mk('span', { className: 'cic' }); ic.innerHTML = Icons.has(icon) ? Icons.svg(icon) : ''; if (!Icons.has(icon)) ic.textContent = icon;
      w.append(ic, i); return w;
    },
    num: (def, min, max, title) => mk('input', { type: 'number', value: def, min, max, title, className: 'num' }),
    text: (ph, w) => mk('input', { type: 'text', placeholder: ph, className: 'txt', style: `width:${w || 110}px` }),
    row: () => mk('div', { className: 'trow' }),
    pickVideo: (cb) => {
      const f = mk('input', { type: 'file', accept: 'video/mp4,video/webm' });
      f.onchange = () => {
        const file = f.files[0];
        if (!file) return;
        if (!/^video\/(mp4|webm)$/.test(file.type)) return cb(null, 'mp4/webm 영상만 넣을 수 있습니다');
        if (file.size > 25 * 1024 * 1024) return cb(null, '영상은 25MB 이하만 넣을 수 있습니다');
        const r = new FileReader(); r.onload = () => cb(r.result, null, file.name); r.readAsDataURL(file);
      };
      f.click();
    },
    pickImage: (cb) => {
      const f = mk('input', { type: 'file', accept: 'image/png,image/jpeg,image/gif' });
      f.onchange = () => {
        const file = f.files[0];
        if (!file) return;
        if (!/^image\/(png|jpeg|gif)$/.test(file.type)) return cb(null, 'png/jpg/gif 그림만 넣을 수 있습니다');
        if (file.size > 8 * 1024 * 1024) return cb(null, '그림은 8MB 이하만 넣을 수 있습니다');
        const r = new FileReader(); r.onload = () => cb(r.result); r.readAsDataURL(file);
      };
      f.click();
    },
  };
})();
