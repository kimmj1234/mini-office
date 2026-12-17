// Word에서 만든 것처럼 생긴 docx 변형(절대 경로 그림, AlternateContent 안의 그림, 떠 있는 그림, VML, webp)을 만든다
const fs = require('fs'), JSZip = require('jszip'), path = require('path');
const { toBuffer } = require('../io');
(async () => {
  const out = process.argv[2], png = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, '../build/icon.png')).toString('base64');
  const base = await toBuffer('doc', [{ t: 'p', runs: [{ t: '앞 글' }] }, { t: 'p', runs: [{ img: png, w: 120, h: 120 }] }, { t: 'p', runs: [{ t: '뒤 글' }] }]);
  const mk = async (name, f) => { const z = await JSZip.loadAsync(base); await f(z); fs.writeFileSync(path.join(out, name), await z.generateAsync({ type: 'nodebuffer' })); };
  const rels = 'word/_rels/document.xml.rels', docx = 'word/document.xml';
  await mk('w-inline.docx', async () => {});
  await mk('w-abs.docx', async (z) => z.file(rels, (await z.file(rels).async('string')).replace(/Target="media\//, 'Target="/word/media/')));
  await mk('w-alt.docx', async (z) => z.file(docx, (await z.file(docx).async('string')).replace(/(<w:drawing>[\s\S]*?<\/w:drawing>)/, '<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice Requires="wps">$1</mc:Choice></mc:AlternateContent>')));
  await mk('w-anchor.docx', async (z) => z.file(docx, (await z.file(docx).async('string')).replace(/<wp:inline[^>]*>/, '<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="1" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="column"><wp:posOffset>0</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV>').replace('</wp:inline>', '<wp:wrapSquare wrapText="bothSides"/></wp:anchor>').replace(/<wp:effectExtent[^>]*\/>/, '').replace(/(<\/wp:extent>|<wp:extent[^>]*\/>)/, '$1<wp:effectExtent l="0" t="0" r="0" b="0"/>')));
  await mk('w-vml.docx', async (z) => { const r = (await z.file(docx).async('string')).match(/r:embed="([^"]+)"/)[1]; z.file(docx, (await z.file(docx).async('string')).replace(/<w:drawing>[\s\S]*?<\/w:drawing>/, `<w:pict><v:shape xmlns:v="urn:schemas-microsoft-com:vml" style="width:90pt;height:90pt"><v:imagedata r:id="${r}"/></v:shape></w:pict>`)); });
})();
