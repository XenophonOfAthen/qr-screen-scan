const {
  app, BrowserWindow, ipcMain, desktopCapturer, screen, shell,
  clipboard, globalShortcut, Tray, Menu, nativeTheme,
} = require('electron');
const path = require('path');
const fs = require('fs');
const { decodeAll } = require('./decode');
const { makeIcon } = require('./icon');

const HOTKEY = 'CommandOrControl+Shift+Q';
const HOTKEY_LABEL = 'Ctrl+Shift+Q';
const WIN_W = 380;
const WIN_H = 540;
let win, tray;
let quitting = false;
let scanning = false;

// ---- Theme: 'auto' follows Windows; 'day' / 'night' are fixed choices ----
const BG = { day: '#e7e1d4', night: '#1b1d22' };
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
let settings = { theme: 'auto' };
function loadSettings() {
  try { settings = { ...settings, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) }; } catch {}
}
function saveSettings() {
  try { fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2)); } catch {}
}
function effectiveTheme() {
  if (settings.theme === 'day' || settings.theme === 'night') return settings.theme;
  return nativeTheme.shouldUseDarkColors ? 'night' : 'day';
}
function setTheme(pref) {
  settings.theme = pref;
  saveSettings();
  applyTheme();
  buildTrayMenu();
}
function applyTheme() {
  const t = effectiveTheme();
  if (win) {
    win.setBackgroundColor(BG[t]);
    win.webContents.send('theme', t);
  }
}

// Only one copy runs; launching again just shows the existing window.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());
}

function createWindow() {
  win = new BrowserWindow({
    width: WIN_W,
    height: WIN_H,
    show: false, // starts tucked away in the tray
    frame: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    title: 'Screen QR Scanner',
    icon: makeIcon(64),
    backgroundColor: BG[effectiveTheme()],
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

// Place the panel in the corner next to the tray, like a flyout.
function positionWindow() {
  const anchor = tray ? tray.getBounds() : null;
  const display = anchor && anchor.width
    ? screen.getDisplayMatching(anchor)
    : screen.getPrimaryDisplay();
  const wa = display.workArea;
  const m = 12;
  win.setPosition(wa.x + wa.width - WIN_W - m, wa.y + wa.height - WIN_H - m);
}

function showWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  if (!win.isVisible()) positionWindow();
  win.show();
  win.focus();
}

// The portable exe runs from a temp copy; point autostart at the real file.
function loginItemOptions() {
  const portable = process.env.PORTABLE_EXECUTABLE_FILE;
  return portable ? { path: portable } : {};
}

function createTray() {
  tray = new Tray(makeIcon(32));
  tray.setToolTip(`Screen QR Scanner — click to scan (${HOTKEY_LABEL})`);
  buildTrayMenu();
  tray.on('click', () => scanAndReport());
  tray.on('double-click', () => showWindow());
}

function buildTrayMenu() {
  if (!tray) return;
  const themeItem = (label, value) => ({
    label, type: 'radio', checked: settings.theme === value, click: () => setTheme(value),
  });
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: `Scan screen\t${HOTKEY_LABEL}`, click: () => scanAndReport() },
    { label: 'Show window', click: () => showWindow() },
    { type: 'separator' },
    {
      label: 'Start with Windows',
      type: 'checkbox',
      checked: app.getLoginItemSettings(loginItemOptions()).openAtLogin,
      click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked, ...loginItemOptions() }),
    },
    {
      label: 'Theme',
      submenu: [
        themeItem('Auto (match Windows)', 'auto'),
        themeItem('Day', 'day'),
        themeItem('Night', 'night'),
      ],
    },
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } },
  ]));
}

function webUrl(text) {
  try {
    const u = new URL(text.trim());
    return u.protocol === 'http:' || u.protocol === 'https:' ? u : null;
  } catch { return null; }
}

function parseWifi(text) {
  if (!/^WIFI:/i.test(text)) return null;
  const field = (k) => {
    const m = text.match(new RegExp(`[:;]${k}:((?:\\\\.|[^;])*)`, 'i'));
    return m ? m[1].replace(/\\(.)/g, '$1') : '';
  };
  return { ssid: field('S'), password: field('P'), security: field('T') || 'Open' };
}

// Describe a decoded code so the UI can show it (and any warnings) inline.
function analyze(text) {
  const u = webUrl(text);
  if (u) {
    const warnings = [];
    if (u.protocol === 'http:') warnings.push('Not secure (http)');
    if (u.hostname.split('.').some((p) => p.startsWith('xn--')))
      warnings.push('Look-alike characters in site name');
    if (u.username || u.password) warnings.push('Hidden login in link');
    return { kind: 'link', text, host: u.hostname.replace(/^www\./, ''), warnings };
  }
  const wifi = parseWifi(text);
  if (wifi) return { kind: 'wifi', text, wifi };
  return { kind: 'text', text };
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
        results.push({ ...analyze(text), screen: sources.length > 1 ? `Screen ${i + 1}` : null });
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
    win.webContents.send('scan-result', res);
    showWindow();
  } finally {
    scanning = false;
  }
}

ipcMain.handle('scan', () => scanScreen());

ipcMain.handle('copy', (_e, text) => { clipboard.writeText(String(text)); return true; });

// Opening only happens from the explicit Open button on a result card, and only
// for web links (checked again here, never trusting the page).
ipcMain.handle('open', async (_e, text) => {
  const u = webUrl(String(text));
  if (!u) return false;
  await shell.openExternal(u.href);
  win.hide();
  return true;
});

ipcMain.handle('hide', () => win.hide());
ipcMain.handle('get-theme', () => effectiveTheme());
// The panel's sun/moon button: switch to the opposite of what's showing now.
ipcMain.handle('toggle-theme', () => {
  setTheme(effectiveTheme() === 'night' ? 'day' : 'night');
  return effectiveTheme();
});

app.whenReady().then(() => {
  app.setAppUserModelId('ScreenQRScanner');
  loadSettings();
  nativeTheme.on('updated', () => { if (settings.theme === 'auto') applyTheme(); });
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
