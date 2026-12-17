// 글꼴 패키지(devDependencies)에서 필요한 woff2만 fonts/ 로 복사하고 fonts/fonts.css 를 만든다. 실행: node mkfonts.js
const fs = require('fs'), path = require('path');
const IDS = 'noto-sans-kr nanum-gothic ibm-plex-sans-kr gowun-dodum noto-serif-kr nanum-myeongjo gowun-batang song-myung black-han-sans do-hyeon jua gaegu hi-melody nanum-pen-script nanum-brush-script sunflower yeon-sung cute-font east-sea-dokdo stylish poor-story gamja-flower single-day dokdo kirang-haerang gugi hahmlet'.split(' ');
fs.rmSync('fonts', { recursive: true, force: true }); fs.mkdirSync('fonts');
let css = '', n = 0;
const BOLD = new Set(['noto-sans-kr', 'nanum-gothic', 'ibm-plex-sans-kr', 'noto-serif-kr', 'nanum-myeongjo']); // 나머지는 굵은체를 브라우저가 흉내냄(용량 절약)
for (const id of IDS) for (const w of BOLD.has(id) ? [400, 700] : [400]) {
  const dir = `node_modules/@fontsource/${id}`, f = `${dir}/${w}.css`;
  if (!fs.existsSync(f)) continue;
  css += fs.readFileSync(f, 'utf8').replace(/url\(\.\/files\/([^)]+\.woff2)\) format\('woff2'\), url\([^)]+\) format\('woff'\)/g, (m, name) => {
    fs.copyFileSync(`${dir}/files/${name}`, `fonts/${name}`); n++;
    return `url(${name}) format('woff2')`;
  });
}
fs.copyFileSync('node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2', 'fonts/PretendardVariable.woff2');
css += `@font-face{font-family:'Pretendard Variable';font-weight:45 920;font-style:normal;font-display:swap;src:url(PretendardVariable.woff2) format('woff2-variations')}\n`;
fs.writeFileSync('fonts/fonts.css', css);
console.log(n + '개 woff2 +Pretendard,', (fs.readdirSync('fonts').reduce((s, x) => s + fs.statSync('fonts/' + x).size, 0) / 1048576).toFixed(1) + 'MB');
