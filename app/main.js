const { app, BrowserWindow, ipcMain, screen, session, desktopCapturer, globalShortcut, dialog } = require('electron');
const path = require('path');
const { autoUpdater } = require('electron-updater');

let win, playerMode = false, allowQuit = false;
const report = kind => { if (playerMode && win && !win.isDestroyed()) win.webContents.send('guard', { kind, displays: screen.getAllDisplays().length }); };

function lockDown() {
  playerMode = true;
  win.setKiosk(true);
  win.setAlwaysOnTop(true, 'screen-saver');
  win.on('blur', () => report('blur'));
  win.on('focus', () => report('focus'));
  win.on('minimize', () => { report('blur'); win.restore(); });
  win.on('leave-full-screen', () => { report('blur'); win.setKiosk(true); });
  win.on('close', e => { if (!allowQuit) { e.preventDefault(); report('close'); } });
  screen.on('display-added', () => report('display'));
  screen.on('display-removed', () => report('display'));
  // Единственный «законный» выход для игрока
  globalShortcut.register('Control+Shift+Q', async () => {
    report('close');
    const r = await dialog.showMessageBox(win, { message: 'Выйти из игры? Ведущий это увидит.', buttons: ['Остаться', 'Выйти'], cancelId: 0 });
    if (r.response === 1) { allowQuit = true; app.quit(); }
  });
  setTimeout(() => report(win.isFocused() ? 'focus' : 'blur'), 500);
}

// Обновляемся только на стартовом экране, чтобы не перезапуститься посреди игры.
// Если обновление скачалось уже в комнате, оно поставится при выходе.
function checkUpdates() {
  const onStart = () => win.webContents.getURL().endsWith('/index.html');
  const tell = text => { if (onStart()) win.webContents.send('update', text); };
  autoUpdater.on('update-available', () => tell('Скачивается обновление…'));
  autoUpdater.on('update-downloaded', () => { if (onStart()) autoUpdater.quitAndInstall(true, true); });
  autoUpdater.on('error', () => tell('Не удалось проверить обновления'));
  win.webContents.once('did-finish-load', () => { tell('Версия ' + app.getVersion()); if (app.isPackaged) autoUpdater.checkForUpdates().catch(() => {}); });
}

app.whenReady().then(() => {
  session.defaultSession.setDisplayMediaRequestHandler(async (_req, callback) => {
    const [primary] = await desktopCapturer.getSources({ types: ['screen'] });
    callback({ video: primary });
  });
  win = new BrowserWindow({
    width: 1280, height: 800, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false }
  });
  win.removeMenu();
  win.webContents.setWindowOpenHandler(({ url }) => url.endsWith('/board.html')
    ? { action: 'allow', overrideBrowserWindowOptions: { width: 1280, height: 720, useContentSize: true, autoHideMenuBar: true, webPreferences: { backgroundThrottling: false } } }
    : { action: 'deny' });
  checkUpdates();
  win.loadFile('ui/index.html');
  ipcMain.once('player-mode', lockDown);
  ipcMain.on('flash', () => win.flashFrame(true));
});
app.on('window-all-closed', () => app.quit());
