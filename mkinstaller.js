// 설치 화면 그림(옆면·머리말 BMP)과 앱 아이콘(ico)을 만든다. 실행: npx electron mkinstaller.js  → build/ 에 저장
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path');
const OUT = path.join(__dirname, 'build'), FONT = 'file://' + path.join(__dirname, 'node_modules/pretendard/dist/web/static/woff2/Pretendard-Bold.woff2');
const GLYPH = (s) => `<svg width="${s}" height="${s}" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5b6bff"/><stop offset="1" stop-color="#a45cf6"/></linearGradient></defs><rect width="64" height="64" rx="16" fill="url(#g)"/><path d="M20 14h16l10 10v26a2 2 0 0 1-2 2H20a2 2 0 0 1-2-2V16a2 2 0 0 1 2-2z" fill="#fff"/><path d="M36 14v8a2 2 0 0 0 2 2h8z" fill="#c9cdff"/><path d="M24 32h18M24 38h18M24 44h11" stroke="#7a6cff" stroke-width="3" stroke-linecap="round"/></svg>`;
const PAGE = (w, h, body, css = '') => `<!doctype html><meta charset="utf-8"><style>@font-face{font-family:P;src:url("${FONT}")}*{margin:0;box-sizing:border-box}html,body{width:${w}px;height:${h}px;overflow:hidden;font-family:P,sans-serif}${css}</style>${body}`;
const SIDE = (w, h, dark) => PAGE(w, h, `<div class="s"><i class="c1"></i><i class="c2"></i><div class="logo">${GLYPH(64)}</div><b>미니오피스</b><p>문서 · 슬라이드 · 한글<br>표 계산 · 이미지<br>벡터 · 도면</p><em>${dark ? '제거 중…' : '곧 시작합니다'}</em></div>`, `.s{position:relative;width:100%;height:100%;color:#fff;padding:34px 18px;background:linear-gradient(165deg,${dark ? '#3a4157,#1f2433' : '#4f5cff,#8b5cf6 62%,#e0457b'})}.s i{position:absolute;border-radius:50%;background:rgba(255,255,255,.1)}.c1{width:170px;height:170px;right:-70px;bottom:-40px}.c2{width:90px;height:90px;left:-30px;bottom:70px;background:rgba(255,255,255,.08)!important}.logo{width:64px;height:64px;border-radius:16px;box-shadow:0 10px 24px rgba(0,0,0,.28);margin-bottom:18px}b{display:block;font-size:23px;letter-spacing:-.5px;margin-bottom:8px}p{font-size:11.5px;line-height:1.75;opacity:.88}em{position:absolute;left:18px;bottom:20px;font-style:normal;font-size:11px;opacity:.75}`);
const HEAD = PAGE(150, 57, `<div class="h"><span>미니오피스</span>${GLYPH(34)}</div>`, `.h{display:flex;align-items:center;justify-content:space-between;height:100%;padding:0 14px;background:#fff}span{font-size:13px;color:#3d4560}`);
const ICON = PAGE(256, 256, GLYPH(256));

function bmp(img) { // 24비트 BMP
  const { width: w, height: h } = img.getSize(), px = img.toBitmap(), row = Math.ceil((w * 3) / 4) * 4, buf = Buffer.alloc(54 + row * h);
  buf.write('BM'); buf.writeUInt32LE(buf.length, 2); buf.writeUInt32LE(54, 10); buf.writeUInt32LE(40, 14); buf.writeInt32LE(w, 18); buf.writeInt32LE(h, 22); buf.writeUInt16LE(1, 26); buf.writeUInt16LE(24, 28); buf.writeUInt32LE(row * h, 34);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = (y * w + x) * 4, d = 54 + (h - 1 - y) * row + x * 3; buf[d] = px[s]; buf[d + 1] = px[s + 1]; buf[d + 2] = px[s + 2]; } // 알파 없이 BGR
  return buf;
}
function ico(pngs) { // PNG 여러 장을 ico 하나로
  const head = Buffer.alloc(6 + 16 * pngs.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4); let off = head.length;
  pngs.forEach(([s, b], i) => { const o = 6 + 16 * i; head[o] = s === 256 ? 0 : s; head[o + 1] = s === 256 ? 0 : s; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(b.length, o + 8); head.writeUInt32LE(off, o + 12); off += b.length; });
  return Buffer.concat([head, ...pngs.map((p) => p[1])]);
}
app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  let n = 0;
  const win = new BrowserWindow({ show: false, width: 300, height: 400, useContentSize: true, webPreferences: { offscreen: false } });
  const shot = async (html, w, h) => { win.setContentSize(w, h); const tmp = path.join(OUT, `_t${n++}.html`); fs.writeFileSync(tmp, html); await win.loadFile(tmp); fs.rmSync(tmp, { force: true }); await new Promise((r) => setTimeout(r, 400)); const img = await win.webContents.capturePage({ x: 0, y: 0, width: w, height: h }); return img.resize({ width: w, height: h, quality: 'best' }); };
  fs.writeFileSync(path.join(OUT, 'installerSidebar.bmp'), bmp(await shot(SIDE(164, 314, false), 164, 314)));
  fs.writeFileSync(path.join(OUT, 'uninstallerSidebar.bmp'), bmp(await shot(SIDE(164, 314, true), 164, 314)));
  fs.writeFileSync(path.join(OUT, 'installerHeader.bmp'), bmp(await shot(HEAD, 150, 57)));
  const big = await shot(ICON, 256, 256);
  fs.writeFileSync(path.join(OUT, 'icon.png'), big.toPNG());
  fs.writeFileSync(path.join(OUT, 'icon.ico'), ico([16, 24, 32, 48, 64, 128, 256].map((s) => [s, big.resize({ width: s, height: s, quality: 'best' }).toPNG()])));
  app.quit();
});
