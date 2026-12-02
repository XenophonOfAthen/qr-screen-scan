const {
  app, BrowserWindow, ipcMain, desktopCapturer, screen, dialog, shell,
  clipboard, globalShortcut, Tray, Menu,
} = require('electron');
const path = require('path');
const { decodeAll } = require('./decode');
const { makeIcon } = require('./icon');

const HOTKEY = 'CommandOrControl+Shift+Q';
const HOTKEY_LABEL = 'Ctrl+Shift+Q';
let win, tray;
let quitting = false;
let scanning = false;

// Only one copy runs; launching again just shows the existing window.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());
}

function createWindow() {
  win = new BrowserWindow({
    width: 520,
    height: 600,
    show: false, // starts tucked away in the tray
    title: 'Screen QR Scanner',
    icon: makeIcon(64),
    autoHideMenuBar: true,
    skipTaskbar: false,
    backgroundColor: '#16181d',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.loadFile(path.join(__dirname, 'index.html'));

  // Close and minimize both send the app to the tray instead of quitting.
  win.on('close', (e) => {
    if (!quitting) { e.preventDefault(); win.hide(); }
  });
  win.on('minimize', (e) => { e.preventDefault(); win.hide(); });
}

function showWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function createTray() {
  tray = new Tray(makeIcon(32));
  tray.setToolTip(`Screen QR Scanner — click to scan (${HOTKEY_LABEL})`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: `Scan screen\t${HOTKEY_LABEL}`, click: () => scanAndReport() },
    { label: 'Show window', click: () => showWindow() },
    { type: 'separator' },
    {
      label: 'Start with Windows',
      type: 'checkbox',
      checked: app.getLoginItemSettings().openAtLogin,
      click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked }),
    },
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } },
  ]));
  tray.on('click', () => scanAndReport());
  tray.on('double-click', () => showWindow());
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Capture every monitor at full resolution and decode all QR codes found.
async function scanScreen() {
  const wasVisible = win && win.isVisible();
  // Hide our own window so it doesn't cover anything on screen.
  if (wasVisible) { win.hide(); await sleep(250); }

  try {
    const displays = screen.getAllDisplays();
    let maxW = 0, maxH = 0;
    for (const d of displays) {
      maxW = Math.max(maxW, Math.round(d.size.width * d.scaleFactor));
      maxH = Math.max(maxH, Math.round(d.size.height * d.scaleFactor));
    }
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: maxW, height: maxH },
    });

    const results = [];
    const seen = new Set();
    sources.forEach((src, i) => {
      const img = src.thumbnail;
      const { width, height } = img.getSize();
      if (!width || !height) return;
      const found = decodeAll(img.toBitmap(), width, height); // BGRA on Windows
      for (const text of found) {
        if (seen.has(text)) continue;
        seen.add(text);
        results.push({ text, screen: sources.length > 1 ? `Screen ${i + 1}` : null });
      }
    });
    return { ok: true, results };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  } finally {
    if (wasVisible) showWindow();
  }
}

// Used by the tray and hotkey: scan, then only pop up if something was found.
async function scanAndReport() {
  if (scanning) return;
  scanning = true;
  try {
    const res = await scanScreen();
    if (res.ok && res.results.length === 0) {
      tray.displayBalloon({
        iconType: 'info',
        title: 'No QR code found',
        content: 'Nothing scannable is on screen. Try making the code bigger.',
      });
      return;
    }
    win.webContents.send('scan-result', res);
    showWindow();
  } finally {
    scanning = false;
  }
}

function isWebUrl(text) {
  try {
    const u = new URL(text.trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch { return false; }
}

ipcMain.handle('scan', () => scanScreen());

ipcMain.handle('copy', (_e, text) => { clipboard.writeText(String(text)); return true; });

// Always ask before opening a link, and show the exact address first.
ipcMain.handle('open', async (_e, text) => {
  text = String(text).trim();
  if (!isWebUrl(text)) {
    await dialog.showMessageBox(win, {
      type: 'info',
      title: 'Not a web link',
      message: 'This QR code is not a regular web link, so it will not be opened.',
      detail: text,
      buttons: ['OK'],
    });
    return false;
  }
  const u = new URL(text);
  const warnings = [];
  if (u.protocol === 'http:') warnings.push('This link is not secure (http, not https).');
  if (u.hostname.split('.').some((p) => p.startsWith('xn--')))
    warnings.push('The site name uses special characters that can imitate another site.');
  if (u.username || u.password)
    warnings.push('The link contains a hidden username/password part, a common trick.');

  const { response } = await dialog.showMessageBox(win, {
    type: warnings.length ? 'warning' : 'question',
    title: 'Open this link?',
    message: `Open this site in your browser?\n\n${u.hostname}`,
    detail: `Full address:\n${text}` + (warnings.length ? `\n\n⚠ ${warnings.join('\n⚠ ')}` : ''),
    buttons: ['Open', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  });
  if (response === 0) { await shell.openExternal(u.href); return true; }
  return false;
});

ipcMain.handle('hide', () => win.hide());

app.whenReady().then(() => {
  app.setAppUserModelId('ScreenQRScanner');
  createWindow();
  createTray();
  const ok = globalShortcut.register(HOTKEY, () => scanAndReport());
  tray.displayBalloon({
    iconType: 'info',
    title: 'Screen QR Scanner is running',
    content: ok
      ? `Click the tray icon or press ${HOTKEY_LABEL} to scan your screen.`
      : 'Click the tray icon to scan your screen. (Hotkey is in use by another app.)',
  });
});

app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => globalShortcut.unregisterAll());
// Stay alive in the tray when the window is closed.
app.on('window-all-closed', () => {});
