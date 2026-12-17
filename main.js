const { app, BrowserWindow, ipcMain, dialog, shell, nativeImage, Menu } = require('electron');
const fs = require('fs');
const path = require('path');

const { FILTERS, KIND, readFile, toBuffer } = require('./io');

ipcMain.handle('open', async (e, file) => {
  try {
    if (!file) {
      const r = await dialog.showOpenDialog({ filters: [{ name: '모든 문서', extensions: Object.keys(KIND) }, ...Object.values(FILTERS).flat()] });
      if (r.canceled) return null;
      file = r.filePaths[0];
    }
    return await readFile(file);
  } catch (err) { return { error: String(err.message || err) }; }
});

// ---- 저장: 직접 저장 / 자동 저장(auto) / 이름 없는 문서의 복구용 사본 ----
const userDir = (n) => path.join(app.getPath('userData'), n);
const recoveryFile = (kind) => path.join(userDir('recovery'), `untitled-${kind}.${FILTERS[kind][0].extensions[0]}`);
const backedUp = new Set(); // 자동 저장이 처음 덮어쓰는 원본은 한 번만 따로 보관한다
async function bytes(kind, data, file) {
  if (kind === 'hwp' && /\.docx$/i.test(file)) return toBuffer('doc', data.map((t) => ({ t: 'p', runs: [typeof t === 'string' ? { t } : { img: t.img, w: t.w, h: t.h }] }))); // 한글 문서를 Word 형식으로
  if (kind !== 'paint') return toBuffer(kind, data);
  const png = nativeImage.createFromDataURL(data);
  return /\.jpe?g$/i.test(file) ? png.toJPEG(92) : png.toPNG();
}
ipcMain.handle('save', async (e, { kind, file, data, saveAs, auto }) => {
  try {
    if (auto && !file) { const f = recoveryFile(kind); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, await bytes(kind, data, f)); return { recovery: true }; }
    if (!file || saveAs) {
      const names = { doc: '문서', slide: '프레젠테이션', hwp: '한글 문서', sheet: '통합 문서', paint: '이미지', vector: '벡터 그래픽', cad: '도면' };
      if (process.env.OFFICE_SAVEDIR) file = path.join(process.env.OFFICE_SAVEDIR, 'saved.' + FILTERS[kind][0].extensions[0]); // 자동 시험용(대화상자 없이)
      else {
        const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), { filters: FILTERS[kind], defaultPath: file || `${names[kind]}.${FILTERS[kind][0].extensions[0]}` });
        if (r.canceled) return null;
        file = r.filePath;
      }
      // 확장자 없이 이름만 적었거나 엉뚱한 확장자면 첫 번째 형식의 확장자를 붙인다(안 그러면 파일이 열리지 않는다)
      const okExt = FILTERS[kind].flatMap((f) => f.extensions), ext = path.extname(file).slice(1).toLowerCase();
      if (!okExt.includes(ext)) file += '.' + okExt[0];
    }
    if (kind === 'paint' && !/\.(png|jpe?g)$/i.test(file)) file = file.replace(/\.[^.\\/]*$/, '') + '.png'; // gif/webp/bmp는 png로 저장
    if (auto && fs.existsSync(file) && !backedUp.has(file)) {
      const d = userDir('backups'); fs.mkdirSync(d, { recursive: true });
      fs.copyFileSync(file, path.join(d, `${Date.now()}-${path.basename(file)}`)); backedUp.add(file);
      fs.readdirSync(d).sort().slice(0, -30).forEach((x) => fs.rmSync(path.join(d, x), { force: true })); // 최근 30개만
    }
    fs.writeFileSync(file, await bytes(kind, data, file));
    if (!auto) fs.rmSync(recoveryFile(kind), { force: true });
    return { file };
  } catch (err) { return { error: String(err.message || err), code: err.code }; }
});
ipcMain.handle('ask', async (e, { message, detail }) => process.env.OFFICE_ASK ? +process.env.OFFICE_ASK : (await dialog.showMessageBox(BrowserWindow.fromWebContents(e.sender), { type: 'warning', buttons: ['저장', '저장 안 함', '취소'], defaultId: 0, cancelId: 2, noLink: true, message, detail })).response);
ipcMain.handle('recovery:list', () => Object.keys(FILTERS).filter((k) => fs.existsSync(recoveryFile(k))).map((k) => ({ kind: k, t: fs.statSync(recoveryFile(k)).mtimeMs })));
ipcMain.handle('recovery:open', async (e, k) => { try { const r = await readFile(recoveryFile(k)); return { kind: r.kind, data: r.data }; } catch (err) { return { error: String(err.message || err) }; } });
ipcMain.handle('recovery:discard', (e, k) => { if (FILTERS[k]) fs.rmSync(recoveryFile(k), { force: true }); });

// 링크는 http(s)/mailto 만 기본 브라우저로 연다
ipcMain.handle('external', (e, u) => { if (/^(https?:|mailto:)/i.test(String(u))) return shell.openExternal(String(u)); });

ipcMain.handle('pdf', async (e) => {
  try {
    const r = await dialog.showSaveDialog({ filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (r.canceled) return null;
    fs.writeFileSync(r.filePath, await e.sender.printToPDF({ pageSize: 'A4', printBackground: true }));
    return { file: r.filePath };
  } catch (err) { return { error: String(err.message || err) }; }
});

// ---- 파일 열기: 더블클릭/명령줄/이미 실행 중인 창으로 열기 ----
// 문서 파일 경로만 통과시킨다(확장자 확인 + 실제 파일 존재)
const fileArg = (argv) => argv.slice(1).find((x) => !x.startsWith('-') && KIND[path.extname(x).slice(1).toLowerCase()] && fs.existsSync(x));
let win = null, pending = fileArg(process.argv);
const openInWin = (file) => {
  if (!file) return;
  if (win && !win.webContents.isLoading()) {
    if (process.env.OFFICE_SHOT) console.log('SEND open-path', file);
    win.webContents.send('open-path', file);
    if (win.isMinimized()) win.restore();
    win.focus();
  } else pending = file;
};
if (!app.requestSingleInstanceLock()) app.quit(); // 이미 실행 중이면 그쪽 창으로 파일을 넘기고 종료
app.on('second-instance', (e, argv) => { console.log('SECOND-INSTANCE', JSON.stringify(argv), '->', fileArg(argv)); openInWin(fileArg(argv)); });
app.on('open-file', (e, f) => { e.preventDefault(); openInWin(f); }); // macOS

// GitHub 릴리스에 새 버전이 올라오면 백그라운드로 내려받고, 끝나면 다시 시작을 묻는다(설치된 앱에서만 동작)
function setupUpdate() {
  if (!app.isPackaged) return;
  const { autoUpdater } = require('electron-updater');
  autoUpdater.on('error', () => {}); // 오프라인 등은 조용히 넘어간다
  autoUpdater.autoInstallOnAppQuit = true; // '나중에'를 골라도 앱을 끌 때 자동 설치
  const tell = (d) => { if (win && !win.isDestroyed()) win.webContents.send('update', d); };
  autoUpdater.on('update-available', (i) => tell({ state: 'downloading', version: i.version }));
  autoUpdater.on('update-downloaded', (i) => tell({ state: 'ready', version: i.version }));
  ipcMain.handle('update:install', () => autoUpdater.quitAndInstall(true, true));
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  check(); setInterval(check, 6 * 3600 * 1000);
}

app.whenReady().then(() => {
  win = new BrowserWindow({ width: 1200, height: 800, minWidth: 900, minHeight: 600, title: '미니오피스', backgroundColor: '#eceff5', webPreferences: { preload: path.join(__dirname, 'preload.js') } });
  win.setMenuBarVisibility(false);
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null); // 기본 메뉴의 확대·새로고침 단축키가 앱 단축키와 겹치지 않게
  // 저장 안 한 내용이 있으면 닫기 전에 묻는다
  let closing = !!process.env.OFFICE_SHOT;
  app.on('before-quit', () => { closing = true; }); // 업데이트 설치·앱 종료 때는 절대 막지 않는다(설치 프로그램이 앱을 못 끄는 문제)
  win.on('close', async (e) => {
    if (closing) return;
    e.preventDefault();
    // 저장 확인창은 앱 안 화면에서 띄운다(renderer의 __closeFlow). 취소하면 false
    const ok = await Promise.race([win.webContents.executeJavaScript('window.__closeFlow()').catch(() => true), new Promise((r) => setTimeout(() => r(null), 60000))]).then((v) => v !== false); // 화면이 멈춰 있어도 닫히게
    if (ok) { closing = true; win.close(); }
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, u) => { if (!u.startsWith('file:')) e.preventDefault(); });
  setupUpdate();
  if (process.env.OFFICE_SHOT) win.webContents.on('console-message', (e, ...a) => console.log('RENDERER:', JSON.stringify(a).slice(0, 300)));
  win.loadFile('index.html');
  win.webContents.on('did-finish-load', () => { if (pending) { const f = pending; pending = null; win.webContents.send('open-path', f); } });
  // 테스트용: OFFICE_OPEN=파일 OFFICE_SHOT=png 경로로 열고 캡처 후 종료 (OFFICE_WAIT=대기 ms)
  if (process.env.OFFICE_SHOT) {
    win.webContents.once('did-finish-load', async () => {
      if (process.env.OFFICE_OPEN) await win.webContents.executeJavaScript(`window.__open(${JSON.stringify(process.env.OFFICE_OPEN)})`);
      if (process.env.OFFICE_EVAL) { const r = await win.webContents.executeJavaScript(fs.readFileSync(process.env.OFFICE_EVAL, 'utf8')); if (r !== undefined) console.log('EVAL:', JSON.stringify(r)); }
      setTimeout(async () => { if (process.env.OFFICE_WAIT) console.log('TITLE', await win.webContents.executeJavaScript('document.title + " | " + document.body.dataset.app'));
        fs.writeFileSync(process.env.OFFICE_SHOT, (await win.webContents.capturePage()).toPNG()); app.quit(); }, +process.env.OFFICE_WAIT || 800);
    });
  }
});
app.on('window-all-closed', () => app.quit());
