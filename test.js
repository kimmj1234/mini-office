// 4종 형식 임시 파일을 만들고 다시 읽어 내용·서식이 보존되는지 확인 (samples/ 에 남김)
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const JSZip = require('jszip');
const { toBuffer, readFile } = require('./io');

const dir = path.join(__dirname, 'samples');
fs.mkdirSync(dir, { recursive: true });
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

const cases = {
  'sample.docx': ['doc', [
    { t: 'p', h: 1, align: 'center', runs: [{ t: '분기 보고서' }] },
    { t: 'p', runs: [{ t: '안녕하세요. ' }, { t: '굵게', b: 1 }, { t: ' ' }, { t: '기울임', i: 1 }, { t: ' ' }, { t: '빨강14pt', color: 'C00000', sz: 14 }, { t: ' ' }, { t: '링크', link: 'https://example.com' }] },
    { t: 'p', list: 'ul', lvl: 0, runs: [{ t: '목록 항목 1' }] },
    { t: 'p', list: 'ol', lvl: 0, runs: [{ t: '번호 항목 1' }] },
    { t: 'table', rows: [[[{ t: 'p', runs: [{ t: '이름' }] }], [{ t: 'p', runs: [{ t: '점수' }] }]], [[{ t: 'p', runs: [{ t: '철수' }] }], [{ t: 'p', runs: [{ t: '90' }] }]]] },
    { t: 'p', runs: [{ img: PNG, w: 40, h: 40 }] },
    { t: 'table', rows: [[[{ t: 'table', rows: [[[{ t: 'p', runs: [{ t: '겹친 표' }] }]]] }]]] },
    { t: 'p', runs: [{ t: '제어\u0001문자' }] },
  ], async (r, f) => {
    for (const s of ['분기 보고서', '<strong>굵게</strong>', '<em>기울임</em>', '<ul>', '<ol>', '<table>', '<img', '<a href="https://example.com">', '철수']) assert.ok(r.data.html.includes(s), 'docx 읽기: ' + s + '\n' + r.data.html);
    assert.ok(r.data.raw && r.data.raw.doc.includes('<w:body>') && Object.keys(r.data.raw.media).length === 1, 'raw 추출');
    const xml = await (await JSZip.loadAsync(fs.readFileSync(f))).file('word/document.xml').async('string');
    for (const s of ['w:jc w:val="center"', 'w:color w:val="C00000"', 'w:sz w:val="28"', '<w:drawing>']) assert.ok(xml.includes(s), 'docx XML: ' + s);
  }],
  'sample.pptx': ['slide', [
    { title: '발표 제목', body: ['첫째 항목', '둘째 항목'], notes: '발표자 노트입니다', bg: '#FFFF00', color: '#C00000', tsz: 40, bsz: 24, align: 'center', imgs: [{ d: PNG, x: 0.1, y: 0.25, w: 0.3, h: 0.4 }, PNG, PNG, PNG, PNG] },
    { title: '두 번째', body: ['내용 & <특수문자>'], notes: '', bg: '#FFFFFF', imgs: [] },
  ], (r) => {
    assert.strictEqual(r.data.length, 2);
    assert.strictEqual(r.data[0].title, '발표 제목');
    assert.deepStrictEqual(r.data[0].body, ['첫째 항목', '둘째 항목']);
    assert.strictEqual(r.data[0].notes, '발표자 노트입니다');
    assert.strictEqual(r.data[0].bg, '#FFFF00');
    assert.strictEqual(r.data[0].imgs.length, 5, '그림 5개(4개 제한 없음)');
    const g = r.data[0].imgs[0];
    for (const [k, v] of Object.entries({ x: 0.1, y: 0.25, w: 0.3, h: 0.4 })) assert.ok(Math.abs(g[k] - v) < 0.002, '그림 위치·크기 보존 ' + k + '=' + g[k]);
    assert.deepStrictEqual(r.data[1].body, ['내용 & <특수문자>']);
  }],
  'sample.hwpx': ['hwp', ['한글 문서 제목', '두 번째 문단입니다. & < > 포함', { img: PNG, w: 80, h: 60 }, '그림 뒤 글', ''], (r) => {
    assert.deepStrictEqual(r.data.slice(0, 2), ['한글 문서 제목', '두 번째 문단입니다. & < > 포함']);
    assert.ok(r.data[2] && r.data[2].img.startsWith('data:image/png;base64,') && Math.abs(r.data[2].w - 80) <= 1 && Math.abs(r.data[2].h - 60) <= 1, 'hwpx 그림 읽기');
    assert.strictEqual(r.data[3], '그림 뒤 글');
  }],
  'sample.xlsx': ['sheet', { sheets: [
    { name: '점수', vals: { '3,1': 175 }, rows: [['이름', '점수'], ['철수', '90'], ['영희', '85'], ['합계', '=SUM(B2:B3)']], st: { '0,0': { b: 1, f: 'FFFF00' }, '0,1': { b: 1, c: 'C00000', a: 'center' }, '3,1': { nf: '#,##0' } }, cw: { 0: 140 } },
    { name: '둘째', rows: [['x']], st: {}, cw: {} },
  ] }, (r) => {
    assert.strictEqual(r.data.sheets.length, 2);
    const s = r.data.sheets[0];
    assert.strictEqual(s.name, '점수');
    assert.deepStrictEqual(s.rows, [['이름', '점수'], ['철수', '90'], ['영희', '85'], ['합계', '=SUM(B2:B3)']]);
    assert.ok(s.st['0,0'].b && s.st['0,0'].f === 'FFFF00');
    assert.ok(s.st['0,1'].c === 'C00000' && s.st['0,1'].a === 'center');
    assert.strictEqual(s.st['3,1'].nf, '#,##0');
    assert.ok(Math.abs(s.cw[0] - 140) <= 7);
    assert.deepStrictEqual(r.data.sheets[1].rows, [['x']]);
    const xml = require('fs').readFileSync(path.join(__dirname, 'samples/sample.xlsx'));
    return JSZip.loadAsync(xml).then((z) => z.file('xl/worksheets/sheet1.xml').async('string')).then((x) => assert.ok(/<f>SUM\(B2:B3\)<\/f><v>175<\/v>/.test(x), '수식 계산 결과 저장'));
  }],
};

(async () => {
  for (const [name, [kind, data, check]] of Object.entries(cases)) {
    const f = path.join(dir, name);
    fs.writeFileSync(f, await toBuffer(kind, data));
    const r = await readFile(f);
    assert.strictEqual(r.kind, kind);
    await check(r, f);
    console.log('OK ', name, fs.statSync(f).size + ' bytes');
  }
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
