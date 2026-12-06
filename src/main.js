const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  globalShortcut,
  ipcMain,
  screen,
  clipboard,
  nativeImage,
  shell,
  dialog,
  Notification,
  session
} = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const https = require('https');
const http = require('http');
const { spawn, execFileSync } = require('child_process');
const { createStorage } = require('./storage');
const { isStorageFile, isShelfFile, fetchUrlText } = require('./guards');

// Cek versi saja: tidak mengunduh atau menimpa kode apa pun
const RELEASES_PAGE = 'https://github.com/sikoteng1/Kina-Pet/releases';
ipcMain.handle('app:check-update', async () => {
  const current = require('./version.json').version;
  try {
    const body = await fetchUrlText('https://api.github.com/repos/sikoteng1/Kina-Pet/releases/latest');
    const latest = String(JSON.parse(body).tag_name || '').replace(/^v/i, '');
    if (!/^\d+\.\d+\.\d+$/.test(latest)) return { ok: false, current };
    const newer = latest.localeCompare(current, undefined, { numeric: true }) > 0;
    return { ok: true, current, latest, newer };
  } catch {
    return { ok: false, current };
  }
});
ipcMain.handle('app:open-releases', () => shell.openExternal(RELEASES_PAGE));

// Halaman lokal tidak boleh berpindah alamat atau membuka window baru
app.on('web-contents-created', (_e, contents) => {
  contents.on('will-navigate', (event) => event.preventDefault());
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
});

// ------------------------------------------------------------
//  Optimasi RAM & Performa Chromium
// ------------------------------------------------------------
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=48 --expose-gc');
app.commandLine.appendSwitch('renderer-process-limit', '2');
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-gpu-program-cache');
app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
app.commandLine.appendSwitch('disable-features', 'SpareRendererForSitePerProcess,TranslateUI,CalculateNativeWinOcclusion,BackForwardCache,MediaRouter');

// ------------------------------------------------------------
//  Path Shortcut YouTube Music Desktop App Lokal (NovusTheory)
// ------------------------------------------------------------
const YTM_SHORTCUT_PATH = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'NovusTheory', 'YouTube Music Desktop App.lnk');

// ------------------------------------------------------------
//  Direktori Penyimpanan Lokal (Di dalam folder project/app KinaData)
// ------------------------------------------------------------
const APP_ROOT = path.resolve(__dirname, '..');
const ICON_PATH = path.join(__dirname, 'kina_neko.ico');

function findInstallRoot() {
  if (process.env.KINA_HOME && fs.existsSync(process.env.KINA_HOME)) {
    return process.env.KINA_HOME;
  }
  let cur = APP_ROOT;
  let found = null;
  for (let i = 0; i < 6; i++) {
    if (fs.existsSync(path.join(cur, 'Kina.exe'))) {
      found = cur;
    }
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return found || APP_ROOT;
}

const INSTALL_ROOT = findInstallRoot();
// Data user ada di %APPDATA%\KinaData agar tidak ikut terhapus saat uninstall
const DATA_DIR = process.env.KINA_DATA || path.join(app.getPath('appData'), 'KinaData');
const LEGACY_DATA_DIR = path.join(INSTALL_ROOT, 'KinaData');
const SHELF_DIR = path.join(DATA_DIR, 'Shelf');
const MASCOT_DIR = path.join(DATA_DIR, 'CustomMascot');

const { loadJSON, saveJSON, migrateFrom, log } = createStorage(DATA_DIR);
const migrated = migrateFrom(LEGACY_DATA_DIR);
for (const d of [SHELF_DIR, MASCOT_DIR]) {
  try {
    fs.mkdirSync(d, { recursive: true });
  } catch (err) {
    log(`Gagal membuat folder ${d}: ${err.message}`);
  }
}

process.on('uncaughtExceptionMonitor', (err) => log(`Crash: ${err.stack || err}`));
process.on('unhandledRejection', (err) => log(`Promise gagal: ${(err && err.stack) || err}`));
app.on('render-process-gone', (_e, contents, details) => {
  log(`Renderer mati: ${details.reason} (${contents.getURL()})`);
});

// ------------------------------------------------------------
//  Preferences & State Utama (Tab pertama = 'control', karakter = 'kina')
// ------------------------------------------------------------
const defaultPrefs = {
  'hub.page': 'control',
  'hub.pinned': false,
  'hub.quickSliders': true,
  'anim.genie': true,
  'genie.idleSec': 60,
  'mascot.visible': true,
  'mascot.scale': 1.0,
  'mascot.animSpeed': 0.85,
  'mascot.mode': 'kina', // 'kina' | 'robot' | 'custom'
  'mascot.customPath': '',
  'mascot.customType': 'image',
  'mascot.x': null,
  'mascot.y': null,
  'theme.widget': 0x0A84FF,
  'theme.robot': 0x22D3EE,
  'theme.body': 0x2B3548,
  'pomo.focus': 25,
  'pomo.short': 5,
  'pomo.long': 15,
  'pomo.auto': false,
  'pomo.day': '',
  'pomo.count': 0,
  'amb.volume': 0.5,
  'wx.city': 'Jakarta',
  'calc.mode': 'plain',
  'fx.rate': 0,
  'fx.time': 0,
  'fx.fetched': 0,
  'fx.source': '',
  'fx.live': false,
  'login.autoRegistered': false,
  'agy.react': true
};

let prefs = Object.assign({}, defaultPrefs, loadJSON('prefs.json', {}));
if (migrated && String(prefs['mascot.customPath']).startsWith(LEGACY_DATA_DIR)) {
  prefs['mascot.customPath'] = DATA_DIR + prefs['mascot.customPath'].slice(LEGACY_DATA_DIR.length);
  saveJSON('prefs.json', prefs);
}
function setPref(key, value) {
  prefs[key] = value;
  saveJSON('prefs.json', prefs);
}

// ------------------------------------------------------------
//  HubMetrics (10 Halaman — Menu paling awal: 'control')
// ------------------------------------------------------------
const HubMetrics = {
  width: 372,
  chrome: 116,
  contentHeight(tab, expanded) {
    switch (tab) {
      case 'control': return 236;
      case 'music': return 196;
      case 'focus': return 226;
      case 'tasks': return expanded ? 520 : 390;
      case 'notes': return expanded ? 430 : 250;
      case 'calc': return 458;
      case 'calendar': return 410;
      case 'shelf': return expanded ? 390 : 220;
      case 'system': return 330;
      case 'settings': return 420;
      default: return 390;
    }
  },
  cardHeight(tab, expanded) {
    return this.contentHeight(tab, expanded) + this.chrome;
  }
};

// ------------------------------------------------------------
//  State Runtime & Sleep Mode (Pakai Topi Tidur, Stay di Layar & Hemat RAM <100MB)
// ------------------------------------------------------------
let mascotWindow = null;
let hubWindow = null;
let genieWindow = null;
let tray = null;
let isQuitting = false;
let isDeepSleeping = false;
let isEnteringSleep = false;
let topmostTimer = null;
let mousePollTimer = null;
let mascotScaleSettleTimer = null;
let closeTimeout = null;
let mascotMouseActive = false;
let hubMouseActive = false;
let hubHitPrev = null;
let isDraggingCapsule = false;

const CAPSULE_WIDTH = 96;
const CAPSULE_HEIGHT = 160;
const CAPSULE_GAP_Y = 8;
let hubWinBounds = { x: 0, y: 0, width: HubMetrics.width, height: 900 };
let capsuleRect = { x: 0, y: 0, width: CAPSULE_WIDTH, height: CAPSULE_HEIGHT, enabled: false, growsUp: false };

let genieSeq = 0;
let activeGenieReqId = 0;
let genieFallbackTimer = null;
let onGenieStartedCb = null;
let onGenieFinishedCb = null;
const pendingHubPrepareResolvers = new Map();

let hubState = {
  isOpen: false,
  isOpening: false,
  isClosing: false,
  tab: prefs['hub.page'] || 'control',
  expanded: [],
  opensToRight: true,
  growsUp: false,
  pomoRunning: false,
  pomoTimeStr: '25:00',
  mediaHasSession: false,
  mediaPlaying: false,
  ambientLabel: null
};

let hubAnchor = { x: 0, top: 0, bottom: 0 };
let hubView = { y: 0, height: 900 };

// Ukuran dasar +26px headroom & +6px sisi; window maskot tetap (1.25x), scaling murni via CSS
const MASCOT_BASE = { width: 124, height: 158 };
const MASCOT_MAX_SCALE = 1.25;

const windowSizeCache = new WeakMap();
const windowTweens = new Map();

function cancelWindowTween(win) {
  const t = windowTweens.get(win);
  if (t) {
    clearInterval(t);
    windowTweens.delete(win);
  }
}

function getMascotSize() {
  const s = Number(prefs['mascot.scale']) || 1.0;
  return {
    width: Math.round(MASCOT_BASE.width * MASCOT_MAX_SCALE),
    height: Math.round(MASCOT_BASE.height * MASCOT_MAX_SCALE),
    scale: s
  };
}

function mascotVisualBox(b, s = Number(prefs['mascot.scale']) || 1.0) {
  const bounds = b || (mascotWindow && !mascotWindow.isDestroyed() ? mascotWindow.getBounds() : { x: 0, y: 0, width: 155, height: 198 });
  return {
    x: bounds.x + (bounds.width - MASCOT_BASE.width * s) / 2,
    y: bounds.y + bounds.height - MASCOT_BASE.height * s,
    width: MASCOT_BASE.width * s,
    height: MASCOT_BASE.height * s
  };
}

function mascotHitRect(b, s = Number(prefs['mascot.scale']) || 1.0) {
  const box = mascotVisualBox(b, s);
  return {
    x: box.x + 12 * s,
    y: box.y + 30 * s,
    width: 100 * s,
    height: 104 * s
  };
}

function pointInRect(p, r) {
  return Boolean(p && r && p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height);
}

function clampMascotWindow(wx, wy, s = Number(prefs['mascot.scale']) || 1.0) {
  const size = getMascotSize();
  const hr = mascotHitRect({ x: wx, y: wy, width: size.width, height: size.height }, s);
  const center = { x: Math.round(hr.x + hr.width / 2), y: Math.round(hr.y + hr.height / 2) };
  const display = screen.getDisplayNearestPoint(center) || screen.getPrimaryDisplay();
  const sb = display.bounds;

  let dx = 0;
  let dy = 0;
  if (hr.x < sb.x) dx = sb.x - hr.x;
  else if (hr.x + hr.width > sb.x + sb.width) dx = (sb.x + sb.width) - (hr.x + hr.width);

  if (hr.y < sb.y) dy = sb.y - hr.y;
  else if (hr.y + hr.height > sb.y + sb.height) dy = (sb.y + sb.height) - (hr.y + hr.height);

  return { x: Math.round(wx + dx), y: Math.round(wy + dy) };
}

function getSavedMascotOrigin(size) {
  const primary = screen.getPrimaryDisplay();
  const vf = primary.workArea;
  const sx = prefs['mascot.x'];
  const sy = prefs['mascot.y'];
  if (typeof sx === 'number' && typeof sy === 'number') {
    return clampMascotWindow(sx, sy);
  }
  return clampMascotWindow(
    vf.x + vf.width - size.width - 28,
    vf.y + vf.height - size.height - 36
  );
}

function setWindowBoundsLocked(win, x, y, w, h) {
  if (!win || win.isDestroyed()) return;
  const ix = Math.round(x);
  const iy = Math.round(y);
  const iw = Math.round(w);
  const ih = Math.round(h);
  const prev = windowSizeCache.get(win);
  if (!prev || prev.w !== iw || prev.h !== ih) {
    const growing = !prev || iw > prev.w || ih > prev.h;
    if (growing) {
      win.setMaximumSize(iw, ih);
      win.setMinimumSize(iw, ih);
    } else {
      win.setMinimumSize(iw, ih);
      win.setMaximumSize(iw, ih);
    }
    windowSizeCache.set(win, { w: iw, h: ih });
  }
  win.setBounds({ x: ix, y: iy, width: iw, height: ih }, false);
}

function tweenWindowPosition(win, tx, ty, ms = 240) {
  if (!win || win.isDestroyed()) return;
  cancelWindowTween(win);
  const b = win.getBounds();
  const sx = b.x;
  const sy = b.y;
  const rx = Math.round(tx);
  const ry = Math.round(ty);
  if (sx === rx && sy === ry) return;

  const start = Date.now();
  const timer = setInterval(() => {
    if (!win || win.isDestroyed()) {
      clearInterval(timer);
      windowTweens.delete(win);
      return;
    }
    const u = Math.min(1, (Date.now() - start) / Math.max(16, ms));
    const e = 1 - Math.pow(1 - u, 3);
    const nx = Math.round(sx + (rx - sx) * e);
    const ny = Math.round(sy + (ry - sy) * e);
    setWindowBoundsLocked(win, nx, ny, b.width, b.height);
    if (u >= 1) {
      clearInterval(timer);
      windowTweens.delete(win);
    }
  }, 16);
  windowTweens.set(win, timer);
}

function enforceMascotTopmost() {
  if (!mascotWindow || mascotWindow.isDestroyed() || !mascotWindow.isVisible()) return;
  try {
    mascotWindow.setAlwaysOnTop(true, 'screen-saver', 2);
    mascotWindow.moveTop();
  } catch {}
}

function enforceHubTopmost() {
  if (!hubWindow || hubWindow.isDestroyed() || !hubWindow.isVisible()) return;
  try {
    hubWindow.setAlwaysOnTop(true, 'pop-up-menu', 1);
  } catch {}
}

const RUN_REG_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';

function getAutoStartCommand() {
  const outerExe = path.join(INSTALL_ROOT, 'Kina.exe');
  if (fs.existsSync(outerExe)) {
    return `"${outerExe}"`;
  }
  if (app.isPackaged || path.basename(process.execPath).toLowerCase() === 'kina.exe') {
    return `"${process.execPath}"`;
  }
  return `"${process.execPath}" "${APP_ROOT}"`;
}

function getAutoStartStatus() {
  try {
    const out = execFileSync('reg.exe', ['query', RUN_REG_KEY, '/v', 'Kina'], {
      windowsHide: true,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    });
    return /\bKina\b/i.test(out);
  } catch {
    return false;
  }
}

function configureAutoStart(enable) {
  try {
    // Hapus entri duplikat lama dari Electron agar konsisten dengan installer (value "Kina")
    try {
      execFileSync('reg.exe', ['delete', RUN_REG_KEY, '/v', 'electron.app.Electron', '/f'], {
        windowsHide: true,
        stdio: 'ignore'
      });
    } catch {}

    if (enable) {
      execFileSync('reg.exe', ['add', RUN_REG_KEY, '/v', 'Kina', '/t', 'REG_SZ', '/d', getAutoStartCommand(), '/f'], {
        windowsHide: true,
        stdio: 'ignore'
      });
    } else {
      try {
        execFileSync('reg.exe', ['delete', RUN_REG_KEY, '/v', 'Kina', '/f'], {
          windowsHide: true,
          stdio: 'ignore'
        });
      } catch {}
    }
    return getAutoStartStatus();
  } catch {
    return false;
  }
}

// ------------------------------------------------------------
//  Pembuatan Jendela (MascotWindow & HubPanel)
// ------------------------------------------------------------
function createMascotWindow() {
  if (mascotWindow && !mascotWindow.isDestroyed()) return;
  const size = getMascotSize();
  const origin = getSavedMascotOrigin(size);

  mascotWindow = new BrowserWindow({
    x: origin.x,
    y: origin.y,
    width: size.width,
    height: size.height,
    minWidth: size.width,
    maxWidth: size.width,
    minHeight: size.height,
    maxHeight: size.height,
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    frame: false,
    transparent: true,
    thickFrame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    closable: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    focusable: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });

  mascotWindow.setIgnoreMouseEvents(true);
  mascotMouseActive = false;
  mascotWindow.setAlwaysOnTop(true, 'screen-saver', 2);
  mascotWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  mascotWindow.loadFile(path.join(__dirname, 'mascot.html'));

  mascotWindow.once('ready-to-show', () => {
    setWindowBoundsLocked(mascotWindow, origin.x, origin.y, size.width, size.height);
    if (prefs['mascot.visible']) {
      mascotWindow.showInactive();
      enforceMascotTopmost();
      setTimeout(enforceMascotTopmost, 60);
      setTimeout(enforceMascotTopmost, 220);

      setTimeout(() => {
        sendToMascot('mascot:celebrate');
        sendToMascot('mascot:flash-badge', {
          text: 'Mrrreowh~ 😸',
          seconds: 3.5
        });
      }, 350);
    }
  });
}

function createHubWindow(onReadyCallback) {
  if (hubWindow && !hubWindow.isDestroyed()) {
    if (onReadyCallback) onReadyCallback();
    return;
  }
  const vf = screen.getPrimaryDisplay().workArea;
  const w = HubMetrics.width;
  hubView = { y: vf.y, height: vf.height };

  hubWindow = new BrowserWindow({
    x: 100,
    y: vf.y,
    width: w,
    height: vf.height,
    minWidth: w,
    maxWidth: w,
    minHeight: vf.height,
    maxHeight: vf.height,
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    frame: false,
    transparent: true,
    thickFrame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    closable: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });

  hubWindow.setIgnoreMouseEvents(true);
  hubMouseActive = false;
  hubWindow.setAlwaysOnTop(true, 'pop-up-menu', 1);
  hubWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  hubWindow.loadFile(path.join(__dirname, 'hub.html'));

  if (onReadyCallback) {
    hubWindow.webContents.once('did-finish-load', () => {
      onReadyCallback();
    });
  }

  hubWindow.on('focus', () => {
    enforceHubTopmost();
    enforceMascotTopmost();
  });

  hubWindow.on('blur', () => {
    enforceMascotTopmost();
    setTimeout(() => {
      if (!hubState.isOpen || hubState.isOpening || hubState.isClosing || prefs['hub.pinned']) return;
      if (hubWindow && !hubWindow.isDestroyed() && hubWindow.isFocused()) return;
      if (isDraggingMascot || isDraggingCapsule) return;
      const cursor = screen.getCursorScreenPoint();
      if (mascotWindow && !mascotWindow.isDestroyed() && mascotWindow.isVisible()) {
        if (pointInRect(cursor, mascotHitRect())) {
          return;
        }
      }
      closeHub();
    }, 80);
  });
}

function createGenieWindow() {
  if (genieWindow && !genieWindow.isDestroyed()) return;
  genieWindow = new BrowserWindow({
    x: 0,
    y: 0,
    width: 480,
    height: 480,
    frame: false,
    transparent: true,
    thickFrame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    closable: true,
    focusable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });
  genieWindow.setIgnoreMouseEvents(true);
  genieWindow.setAlwaysOnTop(true, 'pop-up-menu', 1);
  genieWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  genieReady = genieWindow.loadFile(path.join(__dirname, 'genie.html')).catch((err) => log(`Genie gagal dimuat: ${err.message}`));
  scheduleGenieRelease();
}

// Jendela genie hanya hidup saat dipakai: dilepas setelah menganggur (5/30/60 detik) untuk hemat RAM
let genieReady = null;
let genieIdleTimer = null;

function scheduleGenieRelease() {
  clearTimeout(genieIdleTimer);
  genieIdleTimer = setTimeout(() => {
    if (hubState.isOpening || hubState.isClosing) return scheduleGenieRelease();
    if (genieWindow && !genieWindow.isDestroyed()) genieWindow.destroy();
    genieWindow = null;
  }, ([5, 30, 60].includes(prefs['genie.idleSec']) ? prefs['genie.idleSec'] : 60) * 1000);
}

async function ensureGenieWindow() {
  if (!genieWindow || genieWindow.isDestroyed()) {
    createGenieWindow();
    await genieReady;
    return;
  }
  scheduleGenieRelease();
  await genieReady;
}

function sendToMascot(channel, payload) {
  if (mascotWindow && !mascotWindow.isDestroyed()) {
    mascotWindow.webContents.send(channel, payload);
  }
}

function sendToHub(channel, payload) {
  if (hubWindow && !hubWindow.isDestroyed()) {
    hubWindow.webContents.send(channel, payload);
  }
}

function sendToGenie(channel, payload) {
  if (genieWindow && !genieWindow.isDestroyed()) {
    genieWindow.webContents.send(channel, payload);
  }
}

// ------------------------------------------------------------
//  Mode Tidur / Hemat Daya (Topi Tidur Stay + WorkingSet Trim <100MB)
// ------------------------------------------------------------
function trimElectronWorkingSets() {
  try {
    const pidSet = new Set([process.pid]);
    for (const m of app.getAppMetrics()) {
      if (m && m.pid) pidSet.add(m.pid);
    }
    const pidsCsv = Array.from(pidSet).join(',');
    const ps = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class KinaMemTrim {
  [DllImport("kernel32.dll")] public static extern IntPtr OpenProcess(int access, bool inherit, int pid);
  [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll")] public static extern bool SetProcessWorkingSetSize(IntPtr h, IntPtr min, IntPtr max);
  [DllImport("psapi.dll")] public static extern bool EmptyWorkingSet(IntPtr h);
  public static void Trim(int pid) {
    IntPtr h = OpenProcess(0x0100 | 0x0400, false, pid);
    if (h != IntPtr.Zero) {
      SetProcessWorkingSetSize(h, (IntPtr)(-1), (IntPtr)(-1));
      EmptyWorkingSet(h);
      CloseHandle(h);
    }
  }
}
"@
foreach ($p in @(${pidsCsv})) { try { [KinaMemTrim]::Trim($p) } catch {} }
`;
    const child = spawn('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy', 'Bypass',
      '-Command', ps
    ], { stdio: 'ignore', windowsHide: true });
    child.unref();
  } catch {}
}

function enterDeepSleepMode() {
  if (isDeepSleeping || isEnteringSleep) return;
  isEnteringSleep = true;
  clearAgyTimers();
  agyMode = 'idle';
  sendToMascot('mascot:agy-state', { mode: 'idle' });

  // 1. Tutup panel Hub jika terbuka
  if (hubState.isOpen || hubState.isOpening) {
    cancelGenieAnimation();
    hubState.isOpen = false;
    hubState.isOpening = false;
    hubState.isClosing = false;
    if (hubWindow && !hubWindow.isDestroyed()) {
      try { hubWindow.hide(); } catch {}
    }
    sendToMascot('mascot:set-open', { open: false, toRight: hubState.opensToRight });
  }

  // 2. Pastikan Kina terlihat di layar, lalu suruh ambil topi tidur dari balik badan & tidur di tempat
  if (!mascotWindow || mascotWindow.isDestroyed()) {
    createMascotWindow();
  } else if (!mascotWindow.isVisible()) {
    setPref('mascot.visible', true);
    mascotWindow.showInactive();
  }
  enforceMascotTopmost();
  sendToMascot('mascot:sleep-start');

  // 3. Setelah topi tidur terpasang (1.45s), hancurkan HubWindow & GenieWindow + pangkas RAM ke <100MB
  setTimeout(async () => {
    isDeepSleeping = true;
    isEnteringSleep = false;

    stopSmtcBridge();

    if (hubWindow && !hubWindow.isDestroyed()) {
      try { hubWindow.destroy(); } catch {}
    }
    hubWindow = null;

    if (genieWindow && !genieWindow.isDestroyed()) {
      try { genieWindow.destroy(); } catch {}
    }
    genieWindow = null;

    if (mascotWindow && !mascotWindow.isDestroyed()) {
      try { mascotWindow.webContents.setBackgroundThrottling(true); } catch {}
    }

    try { await session.defaultSession.clearCache(); } catch {}
    try { await session.defaultSession.clearStorageData({ storages: ['shadercache', 'cachestorage'] }); } catch {}

    if (typeof global.gc === 'function') {
      try { global.gc(); } catch {}
    }

    trimElectronWorkingSets();
    setTimeout(() => { if (isDeepSleeping) trimElectronWorkingSets(); }, 2200);
  }, 1450);
}

function wakeFromDeepSleepAndOpenHub(targetTab) {
  if (isEnteringSleep) return;
  isDeepSleeping = false;
  if (targetTab) {
    hubState.tab = targetTab;
    setPref('hub.page', targetTab);
  }
  startSmtcBridge();

  if (!mascotWindow || mascotWindow.isDestroyed()) {
    createMascotWindow();
  } else {
    try { mascotWindow.webContents.setBackgroundThrottling(false); } catch {}
    if (!mascotWindow.isVisible()) {
      setPref('mascot.visible', true);
      mascotWindow.showInactive();
    }
    enforceMascotTopmost();
    // Suruh Kina lepas topi tidur & sapa "Mrrreowh~ 😸"
    sendToMascot('mascot:sleep-wake');
  }

  createGenieWindow();
  createHubWindow(() => {
    setTimeout(() => {
      openHub(targetTab);
    }, 320);
  });
}

// ------------------------------------------------------------
//  Sistem Drag Maskot 1:1 di Main Process
// ------------------------------------------------------------
let isDraggingMascot = false;
let didMoveMascot = false;
let dragStartCursor = { x: 0, y: 0 };
let dragStartOrigin = { x: 0, y: 0 };
let dragLoopTimer = null;

function startMascotDrag() {
  if (!mascotWindow || mascotWindow.isDestroyed() || isEnteringSleep) return;
  if (dragLoopTimer) clearInterval(dragLoopTimer);
  cancelWindowTween(mascotWindow);
  const b = mascotWindow.getBounds();
  dragStartCursor = screen.getCursorScreenPoint();
  dragStartOrigin = { x: b.x, y: b.y };
  isDraggingMascot = true;
  didMoveMascot = false;
  enforceMascotTopmost();

  dragLoopTimer = setInterval(() => {
    if (!isDraggingMascot || !mascotWindow || mascotWindow.isDestroyed()) return;
    const cur = screen.getCursorScreenPoint();
    const dx = cur.x - dragStartCursor.x;
    const dy = cur.y - dragStartCursor.y;
    if (!didMoveMascot && Math.hypot(dx, dy) < 3) return;
    didMoveMascot = true;

    const size = getMascotSize();
    const clamped = clampMascotWindow(dragStartOrigin.x + dx, dragStartOrigin.y + dy);
    const curB = mascotWindow.getBounds();
    if (curB.x !== clamped.x || curB.y !== clamped.y || curB.width !== size.width || curB.height !== size.height) {
      setWindowBoundsLocked(mascotWindow, clamped.x, clamped.y, size.width, size.height);
      if (hubState.isOpen) {
        positionHub({ duringDrag: true });
      }
    }
  }, 8);
}

function stopMascotDrag() {
  if (dragLoopTimer) {
    clearInterval(dragLoopTimer);
    dragLoopTimer = null;
  }
  const moved = didMoveMascot;
  isDraggingMascot = false;
  didMoveMascot = false;

  if (!mascotWindow || mascotWindow.isDestroyed() || isEnteringSleep) return;
  enforceMascotTopmost();

  if (moved) {
    const size = getMascotSize();
    const b = mascotWindow.getBounds();
    const clamped = clampMascotWindow(b.x, b.y);
    setWindowBoundsLocked(mascotWindow, clamped.x, clamped.y, size.width, size.height);
    setPref('mascot.x', clamped.x);
    setPref('mascot.y', clamped.y);
    if (hubState.isOpen) {
      positionHub();
      sendToMascot('mascot:set-open', { open: true, toRight: hubState.opensToRight });
    }
    updateMouseThrough();
  } else {
    // Jika sedang tidur dan diklik -> bangunkan Kina (lepas topi tidur) & buka panel!
    if (isDeepSleeping) {
      wakeFromDeepSleepAndOpenHub();
    } else {
      sendToMascot('mascot:squish');
      toggleHub();
    }
  }
}

// ------------------------------------------------------------
//  Penempatan & Strip Tetap HubPanel (Animasi Kartu Murni CSS)
// ------------------------------------------------------------
function currentCardHeight() {
  return HubMetrics.cardHeight(hubState.tab, hubState.expanded.includes(hubState.tab));
}

function positionHub(opts = {}) {
  if (!hubWindow || hubWindow.isDestroyed()) return;
  const w = HubMetrics.width;

  const mascotVis = mascotWindow && !mascotWindow.isDestroyed() && mascotWindow.isVisible();
  const s = Number(prefs['mascot.scale']) || 1.0;
  const mb = mascotVis ? mascotWindow.getBounds() : null;
  const hr = mascotVis ? mascotHitRect(mb, s) : null;
  const box = mascotVis ? mascotVisualBox(mb, s) : null;

  const display = hr
    ? (screen.getDisplayNearestPoint({ x: Math.round(hr.x + hr.width / 2), y: Math.round(hr.y + hr.height / 2) }) || screen.getPrimaryDisplay())
    : screen.getPrimaryDisplay();
  const vf = display.workArea;

  let cardX = 0;
  let toRight = true;
  let up = false;

  if (mascotVis && hr && box) {
    cardX = hr.x + hr.width + 6;
    if (cardX + w > vf.x + vf.width - 6) {
      toRight = false;
      cardX = hr.x - w - 6;
    }
    const mfMidY = hr.y + hr.height / 2;
    const vfMidY = vf.y + vf.height / 2;
    up = mfMidY > vfMidY;
    hubAnchor.top = Math.max(box.y + 26 * s, vf.y + 6);
    hubAnchor.bottom = Math.min(box.y + box.height, vf.y + vf.height - 6);
  } else {
    cardX = vf.x + vf.width - w - 12;
    toRight = false;
    up = false;
    hubAnchor.top = vf.y + 12;
    hubAnchor.bottom = Math.min(vf.y + vf.height - 6, vf.y + 12 + currentCardHeight());
  }

  cardX = Math.round(Math.max(vf.x + 6, Math.min(cardX, vf.x + vf.width - w - 6)));
  hubAnchor.x = cardX;

  const capsuleEnabled = Boolean(mascotVis && hr && box && prefs['hub.quickSliders'] !== false);
  let winX = cardX;
  let winW = w;

  if (capsuleEnabled) {
    let capX = Math.round(box.x + (box.width - CAPSULE_WIDTH) / 2);
    if (toRight) {
      capX = Math.min(capX, cardX - CAPSULE_WIDTH - 6);
    } else {
      capX = Math.max(capX, cardX + w + 6);
    }
    capX = Math.round(Math.max(vf.x + 6, Math.min(capX, vf.x + vf.width - CAPSULE_WIDTH - 6)));

    let capY = up
      ? Math.round(box.y + 18 * s - CAPSULE_GAP_Y - CAPSULE_HEIGHT)
      : Math.round(box.y + 142 * s + CAPSULE_GAP_Y);
    capY = Math.round(Math.max(vf.y + 6, Math.min(capY, vf.y + vf.height - CAPSULE_HEIGHT - 6)));

    winX = Math.min(cardX, capX);
    const winRight = Math.max(cardX + w, capX + CAPSULE_WIDTH);
    winW = winRight - winX;

    capsuleRect = {
      x: capX,
      y: capY,
      width: CAPSULE_WIDTH,
      height: CAPSULE_HEIGHT,
      enabled: true,
      growsUp: up
    };
  } else {
    capsuleRect = {
      x: 0,
      y: 0,
      width: CAPSULE_WIDTH,
      height: CAPSULE_HEIGHT,
      enabled: false,
      growsUp: up
    };
  }

  const prevGrowsUp = hubState.growsUp;
  hubState.opensToRight = toRight;
  hubState.growsUp = up;
  hubView = { y: vf.y, height: vf.height };
  hubWinBounds = { x: Math.round(winX), y: vf.y, width: Math.round(winW), height: vf.height };

  const curB = hubWindow.getBounds();
  if (opts.animateX && hubWindow.isVisible() && curB.height === vf.height && curB.y === vf.y && curB.width === hubWinBounds.width) {
    tweenWindowPosition(hubWindow, hubWinBounds.x, vf.y, 260);
  } else {
    cancelWindowTween(hubWindow);
    setWindowBoundsLocked(hubWindow, hubWinBounds.x, vf.y, hubWinBounds.width, vf.height);
  }

  const flipped = prevGrowsUp !== up;
  sendToHub('hub:layout-meta', {
    opensToRight: hubState.opensToRight,
    growsUp: hubState.growsUp,
    anchorTopLocal: hubAnchor.top - vf.y,
    anchorBottomLocal: hubAnchor.bottom - vf.y,
    viewH: vf.height,
    cardLeftLocal: hubAnchor.x - hubWinBounds.x,
    capsule: {
      enabled: capsuleRect.enabled,
      xLocal: capsuleRect.enabled ? (capsuleRect.x - hubWinBounds.x) : 0,
      yLocal: capsuleRect.enabled ? (capsuleRect.y - vf.y) : 0,
      width: CAPSULE_WIDTH,
      height: CAPSULE_HEIGHT,
      growsUp: up
    },
    instant: Boolean(opts.instant) || (Boolean(opts.duringDrag) && !flipped)
  });
}

function cardScreenRect() {
  const h = currentCardHeight();
  const anchorTopLocal = hubAnchor.top - hubView.y;
  const anchorBottomLocal = hubAnchor.bottom - hubView.y;
  const base = hubState.growsUp ? (anchorBottomLocal - h) : anchorTopLocal;
  const yLocal = Math.round(Math.max(6, Math.min(base, hubView.height - h - 6)));
  return {
    x: hubAnchor.x,
    y: hubView.y + yLocal,
    width: HubMetrics.width,
    height: h
  };
}

function capsuleScreenRect() {
  if (!capsuleRect.enabled) return null;
  return {
    x: capsuleRect.x,
    y: capsuleRect.y,
    width: capsuleRect.width,
    height: capsuleRect.height
  };
}

function updateMouseThrough() {
  try {
    const cur = screen.getCursorScreenPoint();
    if (mascotWindow && !mascotWindow.isDestroyed()) {
      const insideMascot = mascotWindow.isVisible() && (isDraggingMascot || pointInRect(cur, mascotHitRect()));
      if (insideMascot !== mascotMouseActive) {
        mascotMouseActive = insideMascot;
        mascotWindow.setIgnoreMouseEvents(!insideMascot);
      }
    }
    if (hubWindow && !hubWindow.isDestroyed()) {
      const canHitHub = hubWindow.isVisible() && hubState.isOpen && !hubState.isOpening && !hubState.isClosing;
      let insideHub = false;
      if (canHitHub) {
        const capR = capsuleScreenRect();
        insideHub = isDraggingCapsule ||
          pointInRect(cur, cardScreenRect()) ||
          (capR && pointInRect(cur, capR)) ||
          Boolean(hubHitPrev && Date.now() < hubHitPrev.until && pointInRect(cur, hubHitPrev.rect));
      }
      if (insideHub !== hubMouseActive) {
        hubMouseActive = insideHub;
        hubWindow.setIgnoreMouseEvents(!insideHub);
      }
    }
  } catch {}
}

// ------------------------------------------------------------
//  Buka & Tutup Hub (True Swift GenieAnimator Liquid Funnel Overlay)
// ------------------------------------------------------------
function genieTargetScreenRect() {
  if (!mascotWindow || mascotWindow.isDestroyed() || !mascotWindow.isVisible()) {
    return null;
  }
  const s = Number(prefs['mascot.scale']) || 1.0;
  const box = mascotVisualBox();
  const cx = box.x + 62 * s;
  const cy = box.y + 92 * s;
  return {
    x: cx - 1,
    y: cy - 14 * s,
    width: 2,
    height: 28 * s
  };
}

function genieCapsuleTargetScreenRect(capR) {
  if (!capR || !mascotWindow || mascotWindow.isDestroyed() || !mascotWindow.isVisible()) {
    return null;
  }
  const s = Number(prefs['mascot.scale']) || 1.0;
  const box = mascotVisualBox();
  const cx = box.x + 62 * s;
  // Ujung corong di tengah badan agar muncul dari belakang Kina, bukan dari telinga
  const cy = box.y + 90 * s;
  return {
    x: cx - 14 * s,
    y: cy - 1,
    width: 28 * s,
    height: 2
  };
}

function computeGenieOverlayBounds(rects) {
  const valid = rects.filter(Boolean);
  const pad = 24;
  const minX = Math.floor(Math.min(...valid.map(r => r.x)) - pad);
  const minY = Math.floor(Math.min(...valid.map(r => r.y)) - pad);
  const maxX = Math.ceil(Math.max(...valid.map(r => r.x + r.width)) + pad);
  const maxY = Math.ceil(Math.max(...valid.map(r => r.y + r.height)) + pad);
  return {
    x: minX,
    y: minY,
    width: Math.max(10, maxX - minX),
    height: Math.max(10, maxY - minY)
  };
}

async function captureGenieSnapshots() {
  const cr = cardScreenRect();
  let hubDataUrl = '';
  try {
    const snap = await hubWindow.webContents.capturePage({
      x: Math.max(0, cr.x - hubWinBounds.x),
      y: Math.max(0, cr.y - hubView.y),
      width: cr.width,
      height: cr.height
    });
    if (snap && !snap.isEmpty()) {
      hubDataUrl = snap.toDataURL();
    }
  } catch {}

  const capR = capsuleScreenRect();
  let capDataUrl = '';
  if (capR) {
    try {
      const capSnap = await hubWindow.webContents.capturePage({
        x: Math.max(0, capR.x - hubWinBounds.x),
        y: Math.max(0, capR.y - hubView.y),
        width: capR.width,
        height: capR.height
      });
      if (capSnap && !capSnap.isEmpty()) {
        capDataUrl = capSnap.toDataURL();
      }
    } catch {}
  }

  return { cr, hubDataUrl, capR, capDataUrl };
}

function buildGenieCapsulePayload(capR, capDataUrl, capTarget, ovBounds) {
  if (!capR || !capDataUrl || !capTarget) return null;
  return {
    dataUrl: capDataUrl,
    rect: {
      x: capR.x - ovBounds.x,
      y: capR.y - ovBounds.y,
      width: capR.width,
      height: capR.height
    },
    target: {
      x: capTarget.x - ovBounds.x,
      y: capTarget.y - ovBounds.y,
      width: capTarget.width,
      height: capTarget.height
    },
    expandsDown: !capsuleRect.growsUp
  };
}

function cancelGenieAnimation() {
  activeGenieReqId = ++genieSeq;
  onGenieStartedCb = null;
  onGenieFinishedCb = null;
  if (genieFallbackTimer) {
    clearTimeout(genieFallbackTimer);
    genieFallbackTimer = null;
  }
  sendToGenie('genie:cancel');
  if (genieWindow && !genieWindow.isDestroyed() && genieWindow.isVisible()) {
    try { genieWindow.hide(); } catch {}
  }
}

function waitForHubPrepared(tab, expanded, growsUp, useGenie) {
  return new Promise((resolve) => {
    const reqId = ++genieSeq;
    const timer = setTimeout(() => {
      if (pendingHubPrepareResolvers.has(reqId)) {
        pendingHubPrepareResolvers.delete(reqId);
        resolve();
      }
    }, 180);
    pendingHubPrepareResolvers.set(reqId, () => {
      clearTimeout(timer);
      resolve();
    });
    sendToHub('hub:prepare-open', { tab, expanded, growsUp, useGenie: Boolean(useGenie), reqId });
  });
}

function toggleHub() {
  if (isEnteringSleep) return;
  if (isDeepSleeping) {
    wakeFromDeepSleepAndOpenHub();
    return;
  }
  if (hubState.isClosing || hubState.isOpening) return;
  hubState.isOpen ? closeHub() : openHub();
}

async function openHub(targetTab) {
  if (isDeepSleeping) {
    wakeFromDeepSleepAndOpenHub(targetTab);
    return;
  }
  if (!hubWindow || hubWindow.isDestroyed()) {
    createHubWindow(() => openHub(targetTab));
    return;
  }
  if (closeTimeout) {
    clearTimeout(closeTimeout);
    closeTimeout = null;
  }
  cancelGenieAnimation();

  if (targetTab && targetTab !== hubState.tab) {
    hubState.tab = targetTab;
    setPref('hub.page', targetTab);
  }
  hubState.isClosing = false;
  hubState.isOpening = true;
  hubState.isOpen = true;
  positionHub({ instant: true });

  const mascotVis = mascotWindow && !mascotWindow.isDestroyed() && mascotWindow.isVisible();
  const useGenie = Boolean(prefs['anim.genie']) && mascotVis;
  if (mascotVis) {
    enforceMascotTopmost();
    sendToMascot('mascot:set-open', { open: true, toRight: hubState.opensToRight });
  }

  if (!useGenie) {
    sendToHub('hub:prepare-open', {
      tab: hubState.tab,
      expanded: hubState.expanded,
      growsUp: hubState.growsUp,
      useGenie: false,
      reqId: 0
    });
    hubWindow.setOpacity(1);
    if (!hubWindow.isVisible()) hubWindow.show();
    hubWindow.focus();
    sendToHub('hub:open', { tab: hubState.tab, expanded: hubState.expanded });
    enforceHubTopmost();
    enforceMascotTopmost();
    hubState.isOpening = false;
    updateMouseThrough();
    return;
  }

  await ensureGenieWindow();
  if (!hubState.isOpening) return;

  // Siapkan konten di opacity 0 dulu agar compositor menggambar frame bersih 100%
  hubWindow.setOpacity(0);
  if (!hubWindow.isVisible()) {
    hubWindow.showInactive();
  }
  await waitForHubPrepared(hubState.tab, hubState.expanded, hubState.growsUp, true);
  if (!hubWindow || hubWindow.isDestroyed() || !hubState.isOpening) return;

  const { cr, hubDataUrl, capR, capDataUrl } = await captureGenieSnapshots();
  const targetRect = genieTargetScreenRect();
  if (!hubDataUrl || !targetRect || !genieWindow || genieWindow.isDestroyed()) {
    hubWindow.setOpacity(1);
    hubWindow.focus();
    sendToHub('hub:open', { tab: hubState.tab, expanded: hubState.expanded });
    enforceHubTopmost();
    enforceMascotTopmost();
    hubState.isOpening = false;
    updateMouseThrough();
    return;
  }

  const capTarget = genieCapsuleTargetScreenRect(capR);
  const ovBounds = computeGenieOverlayBounds([cr, targetRect, capR, capTarget]);
  setWindowBoundsLocked(genieWindow, ovBounds.x, ovBounds.y, ovBounds.width, ovBounds.height);

  const reqId = ++genieSeq;
  activeGenieReqId = reqId;
  const finishOpen = () => {
    if (genieFallbackTimer) {
      clearTimeout(genieFallbackTimer);
      genieFallbackTimer = null;
    }
    if (!hubWindow || hubWindow.isDestroyed()) return;
    hubWindow.setOpacity(1);
    hubWindow.show();
    hubWindow.focus();
    sendToHub('hub:open', { tab: hubState.tab, expanded: hubState.expanded });
    enforceHubTopmost();
    enforceMascotTopmost();
    hubState.isOpening = false;
    updateMouseThrough();
    setTimeout(() => {
      if (genieWindow && !genieWindow.isDestroyed()) {
        try { genieWindow.hide(); } catch {}
      }
    }, 28);
  };

  onGenieStartedCb = (startedId) => {
    if (startedId !== reqId) return;
    if (genieWindow && !genieWindow.isDestroyed()) {
      genieWindow.showInactive();
      genieWindow.setAlwaysOnTop(true, 'pop-up-menu', 2);
    }
    enforceMascotTopmost();
  };
  onGenieFinishedCb = (finishedId) => {
    if (finishedId !== reqId) return;
    finishOpen();
  };

  genieFallbackTimer = setTimeout(() => {
    if (activeGenieReqId === reqId && hubState.isOpening) {
      finishOpen();
    }
  }, 680);

  sendToGenie('genie:play', {
    reqId,
    dataUrl: hubDataUrl,
    overlayWidth: ovBounds.width,
    overlayHeight: ovBounds.height,
    rect: {
      x: cr.x - ovBounds.x,
      y: cr.y - ovBounds.y,
      width: cr.width,
      height: cr.height
    },
    target: {
      x: targetRect.x - ovBounds.x,
      y: targetRect.y - ovBounds.y,
      width: targetRect.width,
      height: targetRect.height
    },
    capsule: buildGenieCapsulePayload(capR, capDataUrl, capTarget, ovBounds),
    panelOnRight: hubState.opensToRight,
    direction: 'open',
    duration: 410
  });
}

async function closeHub() {
  if (!hubState.isOpen || hubState.isClosing) return;
  if (closeTimeout) {
    clearTimeout(closeTimeout);
    closeTimeout = null;
  }
  cancelGenieAnimation();
  isDraggingCapsule = false;
  hubState.isOpening = false;
  hubState.isClosing = true;
  sendToMascot('mascot:set-open', { open: false, toRight: hubState.opensToRight });

  const mascotVis = mascotWindow && !mascotWindow.isDestroyed() && mascotWindow.isVisible();
  const useGenie = Boolean(prefs['anim.genie']) && mascotVis && hubWindow && !hubWindow.isDestroyed() && hubWindow.isVisible();

  if (!useGenie) {
    sendToHub('hub:close', { useGenie: false });
    hubState.isOpen = false;
    hubState.isClosing = false;
    if (hubWindow && !hubWindow.isDestroyed()) {
      hubWindow.setOpacity(1);
      hubWindow.hide();
    }
    updateMouseThrough();
    enforceMascotTopmost();
    return;
  }

  await ensureGenieWindow();
  if (!hubState.isClosing) return;

  const { cr, hubDataUrl, capR, capDataUrl } = await captureGenieSnapshots();
  const targetRect = genieTargetScreenRect();
  if (!hubDataUrl || !targetRect || !genieWindow || genieWindow.isDestroyed()) {
    hubState.isOpen = false;
    hubState.isClosing = false;
    hubWindow.hide();
    updateMouseThrough();
    enforceMascotTopmost();
    return;
  }

  const capTarget = genieCapsuleTargetScreenRect(capR);
  const ovBounds = computeGenieOverlayBounds([cr, targetRect, capR, capTarget]);
  setWindowBoundsLocked(genieWindow, ovBounds.x, ovBounds.y, ovBounds.width, ovBounds.height);

  const reqId = ++genieSeq;
  activeGenieReqId = reqId;
  const finishClose = () => {
    if (genieFallbackTimer) {
      clearTimeout(genieFallbackTimer);
      genieFallbackTimer = null;
    }
    hubState.isOpen = false;
    hubState.isClosing = false;
    if (hubWindow && !hubWindow.isDestroyed() && hubWindow.isVisible()) {
      try { hubWindow.hide(); } catch {}
    }
    if (genieWindow && !genieWindow.isDestroyed()) {
      try { genieWindow.hide(); } catch {}
    }
    updateMouseThrough();
    enforceMascotTopmost();
  };

  onGenieStartedCb = (startedId) => {
    if (startedId !== reqId) return;
    if (genieWindow && !genieWindow.isDestroyed()) {
      genieWindow.showInactive();
      genieWindow.setAlwaysOnTop(true, 'pop-up-menu', 2);
    }
    enforceMascotTopmost();
    setTimeout(() => {
      if (hubWindow && !hubWindow.isDestroyed() && activeGenieReqId === reqId) {
        try { hubWindow.hide(); } catch {}
      }
    }, 18);
    setTimeout(() => {
      if (mascotWindow && !mascotWindow.isDestroyed() && mascotWindow.isVisible()) {
        sendToMascot('mascot:squish');
      }
    }, 240);
  };

  onGenieFinishedCb = (finishedId) => {
    if (finishedId !== reqId) return;
    finishClose();
  };

  genieFallbackTimer = setTimeout(() => {
    if (activeGenieReqId === reqId && hubState.isClosing) {
      finishClose();
    }
  }, 560);

  sendToGenie('genie:play', {
    reqId,
    dataUrl: hubDataUrl,
    overlayWidth: ovBounds.width,
    overlayHeight: ovBounds.height,
    rect: {
      x: cr.x - ovBounds.x,
      y: cr.y - ovBounds.y,
      width: cr.width,
      height: cr.height
    },
    target: {
      x: targetRect.x - ovBounds.x,
      y: targetRect.y - ovBounds.y,
      width: targetRect.width,
      height: targetRect.height
    },
    capsule: buildGenieCapsulePayload(capR, capDataUrl, capTarget, ovBounds),
    panelOnRight: hubState.opensToRight,
    direction: 'close',
    duration: 350
  });
}

// ------------------------------------------------------------
//  Windows SMTC Media + Pusat Kontrol Hardware (Volume, Brightness, Wi-Fi, Bluetooth)
// ------------------------------------------------------------
let smtcProc = null;
let smtcPollTimer = null;
let smtcState = {
  hasSession: false,
  playing: false,
  app: '',
  title: '',
  artist: '',
  position: 0,
  duration: 0,
  thumbnail: ''
};
let controlState = {
  volume: 70,
  muted: false,
  brightness: 80,
  wifiOn: true,
  wifiSsid: 'Wi-Fi',
  btOn: true
};

const SMTC_PS_SCRIPT = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime

# C# CoreAudio + Gamma Ramp Brightness Wrapper
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
    int RegisterControlChangeNotify(IntPtr pNotify);
    int UnregisterControlChangeNotify(IntPtr pNotify);
    int GetChannelCount(out int pnChannelCount);
    int SetMasterVolumeLevel(float fLevelDB, Guid pguidEventContext);
    int SetMasterVolumeLevelScalar(float fLevel, Guid pguidEventContext);
    int GetMasterVolumeLevel(out float pfLevelDB);
    int GetMasterVolumeLevelScalar(out float pfLevel);
    int SetChannelVolumeLevel(uint nChannel, float fLevelDB, Guid pguidEventContext);
    int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, Guid pguidEventContext);
    int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
    int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid pguidEventContext);
    int GetMute(out bool pbMute);
}

[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
    int Activate(ref Guid id, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object interfacePointer);
}

[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
    int NotImpl1();
    int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppDevice);
}

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
class MMDeviceEnumeratorComObject { }

public class WinAudioBright {
    private static IAudioEndpointVolume GetVolObj() {
        try {
            var enumerator = new MMDeviceEnumeratorComObject() as IMMDeviceEnumerator;
            IMMDevice dev = null;
            enumerator.GetDefaultAudioEndpoint(0, 1, out dev);
            if (dev == null) return null;
            Guid iid = typeof(IAudioEndpointVolume).GUID;
            object o = null;
            dev.Activate(ref iid, 23, IntPtr.Zero, out o);
            return o as IAudioEndpointVolume;
        } catch { return null; }
    }
    public static int GetVolume() {
        try {
            var v = GetVolObj();
            if (v == null) return 70;
            float lvl = 0.7f;
            v.GetMasterVolumeLevelScalar(out lvl);
            return (int)Math.Round(lvl * 100);
        } catch { return 70; }
    }
    public static bool GetMute() {
        try {
            var v = GetVolObj();
            if (v == null) return false;
            bool m = false;
            v.GetMute(out m);
            return m;
        } catch { return false; }
    }
    public static void SetVolume(int pct) {
        try {
            var v = GetVolObj();
            if (v == null) return;
            float f = Math.Max(0f, Math.Min(1f, pct / 100f));
            v.SetMasterVolumeLevelScalar(f, Guid.Empty);
            if (pct > 0) v.SetMute(false, Guid.Empty);
        } catch {}
    }
    public static void SetMute(bool m) {
        try {
            var v = GetVolObj();
            if (v != null) v.SetMute(m, Guid.Empty);
        } catch {}
    }

    [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr hWnd);
    [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr hWnd, IntPtr hDC);
    [DllImport("gdi32.dll")] static extern bool SetDeviceGammaRamp(IntPtr hDC, ref RAMP lpRamp);
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
    public struct RAMP {
        [MarshalAs(UnmanagedType.ByValArray, SizeConst = 256)] public UInt16[] Red;
        [MarshalAs(UnmanagedType.ByValArray, SizeConst = 256)] public UInt16[] Green;
        [MarshalAs(UnmanagedType.ByValArray, SizeConst = 256)] public UInt16[] Blue;
    }
    public static void SetGammaBrightness(int pct) {
        try {
            IntPtr hdc = GetDC(IntPtr.Zero);
            RAMP ramp = new RAMP();
            ramp.Red = new UInt16[256];
            ramp.Green = new UInt16[256];
            ramp.Blue = new UInt16[256];
            double factor = 0.35 + (Math.Max(5, Math.Min(100, pct)) / 100.0) * 0.65;
            for (int i = 0; i < 256; i++) {
                int val = (int)Math.Min(65535, Math.Max(0, (i * 256) * factor));
                ramp.Red[i] = ramp.Green[i] = ramp.Blue[i] = (UInt16)val;
            }
            SetDeviceGammaRamp(hdc, ref ramp);
            ReleaseDC(IntPtr.Zero, hdc);
        } catch {}
    }
}
"@ -ErrorAction SilentlyContinue

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
$asStreamMethod = ([System.IO.WindowsRuntimeStreamExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsStreamForRead' -and $_.GetParameters().Count -eq 1 })[0]
Function Await($WinRtTask, $ResultType) {
    $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
    $netTask = $asTask.Invoke($null, @($WinRtTask))
    $netTask.Wait(1500) | Out-Null
    $netTask.Result
}
[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime] | Out-Null
[Windows.Storage.Streams.IRandomAccessStreamWithContentType,Windows.Storage.Streams,ContentType=WindowsRuntime] | Out-Null
[Windows.Devices.Radios.Radio,Windows.Devices.Radios,ContentType=WindowsRuntime] | Out-Null
[Windows.Devices.Radios.RadioState,Windows.Devices.Radios,ContentType=WindowsRuntime] | Out-Null
[Windows.Devices.Radios.RadioKind,Windows.Devices.Radios,ContentType=WindowsRuntime] | Out-Null

$mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
$lastTrackKey = ""
$cachedThumb = ""
$curBri = 80
try {
    $bObj = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction Stop | Select-Object -First 1
    if ($null -ne $bObj) { $curBri = [int]$bObj.CurrentBrightness }
} catch {}

$wifiOn = $true
$wifiSsid = "Wi-Fi"
$btOn = $true
$tickCount = 0

Function RefreshRadios() {
    try {
        $radios = Await ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])
        foreach ($r in $radios) {
            if ($r.Kind -eq [Windows.Devices.Radios.RadioKind]::WiFi) {
                $script:wifiOn = ($r.State -eq [Windows.Devices.Radios.RadioState]::On)
            } elseif ($r.Kind -eq [Windows.Devices.Radios.RadioKind]::Bluetooth) {
                $script:btOn = ($r.State -eq [Windows.Devices.Radios.RadioState]::On)
            }
        }
    } catch {}
    if ($script:wifiOn) {
        try {
            $wlan = (netsh wlan show interfaces) -join "\`n"
            if ($wlan -match 'SSID\s*:\s*([^\r\n]+)') {
                $script:wifiSsid = $Matches[1].Trim()
            } else {
                $script:wifiSsid = "Terhubung"
            }
        } catch { $script:wifiSsid = "Aktif" }
    } else {
        $script:wifiSsid = "Mati"
    }
}

Function ToggleRadio($kindStr) {
    try {
        $radios = Await ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])
        foreach ($r in $radios) {
            if ($kindStr -eq 'WIFI' -and $r.Kind -eq [Windows.Devices.Radios.RadioKind]::WiFi) {
                $target = if ($r.State -eq [Windows.Devices.Radios.RadioState]::On) { [Windows.Devices.Radios.RadioState]::Off } else { [Windows.Devices.Radios.RadioState]::On }
                $null = Await ($r.SetStateAsync($target)) ([Windows.Devices.Radios.RadioAccessStatus])
                $script:wifiOn = ($r.State -eq [Windows.Devices.Radios.RadioState]::On)
            } elseif ($kindStr -eq 'BT' -and $r.Kind -eq [Windows.Devices.Radios.RadioKind]::Bluetooth) {
                $target = if ($r.State -eq [Windows.Devices.Radios.RadioState]::On) { [Windows.Devices.Radios.RadioState]::Off } else { [Windows.Devices.Radios.RadioState]::On }
                $null = Await ($r.SetStateAsync($target)) ([Windows.Devices.Radios.RadioAccessStatus])
                $script:btOn = ($r.State -eq [Windows.Devices.Radios.RadioState]::On)
            }
        }
        RefreshRadios
    } catch {}
}

RefreshRadios

while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { break }
    $cmd = $line.Trim()
    try {
        if ($cmd.StartsWith('VOL:')) {
            $v = [int]($cmd.Substring(4))
            [WinAudioBright]::SetVolume($v)
        } elseif ($cmd -eq 'MUTE:TOGGLE') {
            $m = [WinAudioBright]::GetMute()
            [WinAudioBright]::SetMute(-not $m)
        } elseif ($cmd.StartsWith('BRI:')) {
            $b = [int]($cmd.Substring(4))
            $curBri = [math]::Max(5, [math]::Min(100, $b))
            try {
                $mObj = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop | Select-Object -First 1
                if ($null -ne $mObj) {
                    Invoke-CimMethod -InputObject $mObj -MethodName WmiSetBrightness -Arguments @{Timeout=1; Brightness=[byte]$curBri} -ErrorAction Stop | Out-Null
                } else {
                    [WinAudioBright]::SetGammaBrightness($curBri)
                }
            } catch {
                [WinAudioBright]::SetGammaBrightness($curBri)
            }
        } elseif ($cmd -eq 'WIFI:TOGGLE') {
            ToggleRadio 'WIFI'
        } elseif ($cmd -eq 'BT:TOGGLE') {
            ToggleRadio 'BT'
        } elseif ($cmd -eq 'STATUSX') {
            RefreshRadios
        }

        $vol = [WinAudioBright]::GetVolume()
        $muted = [WinAudioBright]::GetMute()

        $session = $mgr.GetCurrentSession()
        if ($null -eq $session) {
            $out = @{
                hasSession = $false
                volume = $vol
                muted = $muted
                brightness = $curBri
                wifiOn = $wifiOn
                wifiSsid = $wifiSsid
                btOn = $btOn
            } | ConvertTo-Json -Compress
            Write-Output $out
            continue
        }
        $info = $session.GetPlaybackInfo()
        $tl = $session.GetTimelineProperties()
        if ($cmd -eq 'TOGGLE') {
            $null = Await ($session.TryTogglePlayPauseAsync()) ([bool])
        } elseif ($cmd -eq 'PLAY') {
            $null = Await ($session.TryPlayAsync()) ([bool])
        } elseif ($cmd -eq 'PAUSE') {
            $null = Await ($session.TryPauseAsync()) ([bool])
        } elseif ($cmd -eq 'NEXT') {
            $canNext = $false
            try { $canNext = [bool]$info.Controls.IsNextEnabled } catch {}
            $ok = $false
            if ($canNext) {
                try { $ok = Await ($session.TrySkipNextAsync()) ([bool]) } catch {}
            } else {
                try { $ok = Await ($session.TrySkipNextAsync()) ([bool]) } catch {}
            }
            if ((-not $canNext -or -not $ok) -and $tl.EndTime.TotalSeconds -gt 3) {
                $endSec = [math]::Max(0, $tl.EndTime.TotalSeconds - 0.5)
                $endTicks = [int64]($endSec * 10000000)
                try { $null = Await ($session.TryChangePlaybackPositionAsync($endTicks)) ([bool]) } catch {}
            }
        } elseif ($cmd -eq 'PREV') {
            $canPrev = $false
            try { $canPrev = [bool]$info.Controls.IsPreviousEnabled } catch {}
            $ok = $false
            try { $ok = Await ($session.TrySkipPreviousAsync()) ([bool]) } catch {}
            if (-not $canPrev -or -not $ok) {
                try { $null = Await ($session.TryChangePlaybackPositionAsync([int64]0)) ([bool]) } catch {}
            }
        } elseif ($cmd.StartsWith('SEEK:')) {
            $sec = [double]($cmd.Substring(5))
            $ticks = [int64]($sec * 10000000)
            $null = Await ($session.TryChangePlaybackPositionAsync($ticks)) ([bool])
        } elseif ($cmd.StartsWith('REPEAT:')) {
            $rm = $cmd.Substring(7).ToUpper()
            try {
                if ($rm -eq 'LIST') {
                    $null = Await ($session.TryChangeAutoRepeatModeAsync([Windows.Media.MediaPlaybackAutoRepeatMode]::List)) ([bool])
                } elseif ($rm -eq 'TRACK') {
                    $null = Await ($session.TryChangeAutoRepeatModeAsync([Windows.Media.MediaPlaybackAutoRepeatMode]::Track)) ([bool])
                } else {
                    $null = Await ($session.TryChangeAutoRepeatModeAsync([Windows.Media.MediaPlaybackAutoRepeatMode]::None)) ([bool])
                }
            } catch {}
        }

        $isSkipCmd = ($cmd -eq 'NEXT' -or $cmd -eq 'PREV')
        $info = $session.GetPlaybackInfo()
        $tl = $session.GetTimelineProperties()
        $props = Await ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
        $title = if ($props.Title) { $props.Title } else { "" }
        $artist = if ($props.Artist) { $props.Artist } else { "" }
        $appId = if ($session.SourceAppUserModelId) { $session.SourceAppUserModelId } else { "" }
        $trackKey = "$appId|$title|$artist"

        if (-not $isSkipCmd -and $trackKey -ne $lastTrackKey) {
            $lastTrackKey = $trackKey
            $cachedThumb = ""
            if ($null -ne $props.Thumbnail) {
                try {
                    $winStream = Await ($props.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
                    if ($null -ne $winStream) {
                        $netStream = $asStreamMethod.Invoke($null, @($winStream))
                        $ms = New-Object System.IO.MemoryStream
                        $netStream.CopyTo($ms)
                        $cachedThumb = "data:image/jpeg;base64," + [Convert]::ToBase64String($ms.ToArray())
                        $ms.Dispose()
                        $netStream.Dispose()
                    }
                } catch {}
            }
        }

        $isPlaying = ($info.PlaybackStatus.ToString() -eq 'Playing')
        $calcPos = [math]::Max(0, $tl.Position.TotalSeconds)
        $calcDur = [math]::Max(0, $tl.EndTime.TotalSeconds)
        try {
            if ($isPlaying -and $null -ne $tl.LastUpdatedTime -and $tl.LastUpdatedTime.Year -gt 2000) {
                $elapsed = ([DateTimeOffset]::UtcNow - $tl.LastUpdatedTime).TotalSeconds
                if ($elapsed -gt 0 -and $elapsed -lt 86400) {
                    $calcPos = $calcPos + $elapsed
                }
            }
        } catch {}
        if ($calcDur -gt 0 -and $calcPos -gt $calcDur) {
            $calcPos = $calcDur
        }

        $out = @{
            hasSession = $true
            playing = $isPlaying
            app = $appId
            title = $title
            artist = $artist
            position = [math]::Round($calcPos, 2)
            duration = [math]::Round($calcDur, 2)
            thumbnail = $cachedThumb
            volume = $vol
            muted = $muted
            brightness = $curBri
            wifiOn = $wifiOn
            wifiSsid = $wifiSsid
            btOn = $btOn
        } | ConvertTo-Json -Compress
        Write-Output $out
    } catch {
        Write-Output '{"hasSession":false}'
    }
}
`;

let statusInFlight = false;
let statusSentAt = 0;
let pollCount = 0;
const mediaFollowUpTimers = [];

function clearMediaFollowUps() {
  while (mediaFollowUpTimers.length) {
    clearTimeout(mediaFollowUpTimers.pop());
  }
}

function sendStatusIfIdle(force = false) {
  if (!smtcProc || !smtcProc.stdin.writable || isDeepSleeping) return;
  if (!force && statusInFlight && (Date.now() - statusSentAt < 3500)) return;
  const cmd = (!force && hubState.isOpen && hubState.tab === 'control' && (++pollCount % 12 === 0)) ? 'STATUSX' : 'STATUS';
  statusInFlight = true;
  statusSentAt = Date.now();
  smtcProc.stdin.write(cmd + '\n');
}

let smtcRestarts = 0;
function startSmtcBridge() {
  if (smtcProc) return;
  statusInFlight = false;
  try {
    smtcProc = spawn('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy', 'Bypass',
      '-Command', SMTC_PS_SCRIPT
    ], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });

    let buf = '';
    smtcProc.stdout.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      let nl;
      while ((nl = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (line.startsWith('{')) {
          try {
            const data = JSON.parse(line);
            statusInFlight = false;
            const mediaChanged =
              data.hasSession !== smtcState.hasSession ||
              data.playing !== smtcState.playing ||
              data.title !== smtcState.title ||
              data.artist !== smtcState.artist ||
              Math.abs((data.position || 0) - (smtcState.position || 0)) > 0.5;
            smtcState = Object.assign({
              hasSession: false, playing: false, app: '', title: '', artist: '', position: 0, duration: 0, thumbnail: ''
            }, data);
            hubState.mediaHasSession = Boolean(smtcState.hasSession);
            hubState.mediaPlaying = Boolean(smtcState.playing);
            if (mediaChanged) {
              sendToHub('media:updated', smtcState);
            }

            if (typeof data.volume === 'number') {
              const ctrlChanged =
                data.volume !== controlState.volume ||
                data.muted !== controlState.muted ||
                data.brightness !== controlState.brightness ||
                data.wifiOn !== controlState.wifiOn ||
                data.wifiSsid !== controlState.wifiSsid ||
                data.btOn !== controlState.btOn;
              controlState = {
                volume: data.volume,
                muted: Boolean(data.muted),
                brightness: data.brightness ?? controlState.brightness,
                wifiOn: Boolean(data.wifiOn),
                wifiSsid: data.wifiSsid || 'Wi-Fi',
                btOn: Boolean(data.btOn)
              };
              if (ctrlChanged) {
                sendToHub('control:updated', controlState);
              }
            }
          } catch {}
        }
      }
    });

    const proc = smtcProc;
    const startedAt = Date.now();
    const onBridgeDown = (reason) => {
      if (smtcProc !== proc) return; // dihentikan dengan sengaja
      stopSmtcBridge();
      if (Date.now() - startedAt > 60000) smtcRestarts = 0;
      log(`Bridge PowerShell berhenti: ${reason}`);
      if (isQuitting || isDeepSleeping || smtcRestarts >= 5) return;
      smtcRestarts++;
      setTimeout(() => { if (!isQuitting && !isDeepSleeping) startSmtcBridge(); }, 2000 * smtcRestarts);
    };
    proc.on('error', (err) => onBridgeDown(err.message));
    proc.on('exit', (code) => onBridgeDown(`kode ${code}`));
    proc.stdin.on('error', (err) => log(`Bridge stdin: ${err.message}`));

    if (smtcPollTimer) clearInterval(smtcPollTimer);
    let tick = 0;
    smtcPollTimer = setInterval(() => {
      // Saat panel tertutup dan tidak ada musik, cukup cek tiap 4,5 detik
      if (!hubState.isOpen && !smtcState.playing && ++tick % 3 !== 0) return;
      sendStatusIfIdle();
    }, 1500);
  } catch (err) {
    log(`Bridge gagal dibuka: ${err.message}`);
  }
}

function stopSmtcBridge() {
  clearMediaFollowUps();
  statusInFlight = false;
  if (smtcPollTimer) {
    clearInterval(smtcPollTimer);
    smtcPollTimer = null;
  }
  if (smtcProc) {
    try { smtcProc.kill(); } catch {}
    smtcProc = null;
  }
}

function sendSmtcCommand(cmd) {
  if (smtcProc && smtcProc.stdin.writable) {
    statusInFlight = true;
    statusSentAt = Date.now();
    smtcProc.stdin.write(cmd + '\n');
    const isMediaCmd = cmd === 'TOGGLE' || cmd === 'PLAY' || cmd === 'PAUSE' || cmd === 'NEXT' || cmd === 'PREV' || cmd.startsWith('SEEK:') || cmd.startsWith('REPEAT:');
    if (isMediaCmd) {
      clearMediaFollowUps();
      for (const delay of [160, 420, 850, 1500, 2400]) {
        mediaFollowUpTimers.push(setTimeout(() => {
          sendStatusIfIdle(delay <= 500);
        }, delay));
      }
    }
  }
}

// ------------------------------------------------------------
//  Deteksi Pintar Aplikasi Desktop PC vs Web Default (Tanpa Input Path!)
// ------------------------------------------------------------
function findShortcutInStartMenu(matchTerms, excludeTerms = []) {
  const roots = [
    path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(process.env.PROGRAMDATA || 'C:\\ProgramData', 'Microsoft', 'Windows', 'Start Menu', 'Programs')
  ];
  for (const r of roots) {
    if (!r || !fs.existsSync(r)) continue;
    let stack = [r];
    let depth = 0;
    while (stack.length && depth < 3) {
      const nextStack = [];
      for (const dir of stack) {
        try {
          const entries = fs.readdirSync(dir, { withFileTypes: true });
          for (const ent of entries) {
            const full = path.join(dir, ent.name);
            if (ent.isDirectory()) {
              nextStack.push(full);
            } else if (ent.isFile() && ent.name.toLowerCase().endsWith('.lnk')) {
              const lower = ent.name.toLowerCase();
              const hasMatch = matchTerms.some(t => lower.includes(t));
              const hasExclude = excludeTerms.some(t => lower.includes(t));
              if (hasMatch && !hasExclude) {
                return full;
              }
            }
          }
        } catch {}
      }
      stack = nextStack;
      depth++;
    }
  }
  return null;
}

function launchMediaPlatform(platform = 'ytm') {
  try {
    const p = String(platform || 'ytm').toLowerCase();

    if (p === 'ytm') {
      if (fs.existsSync(YTM_SHORTCUT_PATH)) {
        shell.openPath(YTM_SHORTCUT_PATH);
        return true;
      }
      const lnk = findShortcutInStartMenu(['youtube music', 'yt music', 'ytmd']);
      if (lnk) {
        shell.openPath(lnk);
        return true;
      }
      shell.openExternal('https://music.youtube.com');
      return true;
    }

    if (p === 'spotify') {
      const lnk = findShortcutInStartMenu(['spotify']);
      if (lnk) {
        shell.openPath(lnk);
        return true;
      }
      const appDataSpotify = path.join(process.env.APPDATA || '', 'Spotify', 'Spotify.exe');
      const localAppsSpotify = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WindowsApps', 'Spotify.exe');
      if (fs.existsSync(appDataSpotify)) {
        shell.openPath(appDataSpotify);
        return true;
      }
      if (fs.existsSync(localAppsSpotify)) {
        shell.openPath(localAppsSpotify);
        return true;
      }
      shell.openExternal('https://open.spotify.com');
      return true;
    }

    if (p === 'youtube') {
      const lnk = findShortcutInStartMenu(['youtube'], ['music']);
      if (lnk) {
        shell.openPath(lnk);
        return true;
      }
      shell.openExternal('https://www.youtube.com');
      return true;
    }
  } catch {}
  return false;
}

function launchLocalYouTubeMusic() {
  return launchMediaPlatform('ytm');
}

// ------------------------------------------------------------
//  Animasi Banting Granat & Ledakan Asap Kartun Saat Tutup Kina + Uninstall
// ------------------------------------------------------------
let isPlayingExitGrenade = false;
function quitKinaWithGrenade() {
  if (isPlayingExitGrenade) return;
  isPlayingExitGrenade = true;
  isQuitting = true;
  clearAgyTimers();

  // 1. Tutup panel Hub segera agar fokus ke animasi Kina banting granat
  if (hubState.isOpen || hubState.isOpening) {
    cancelGenieAnimation();
    hubState.isOpen = false;
    hubState.isOpening = false;
    hubState.isClosing = false;
    if (hubWindow && !hubWindow.isDestroyed()) {
      try { hubWindow.hide(); } catch {}
    }
  }

  // 2. Pastikan Kina tampil di layar untuk membanting granat asap
  if (!mascotWindow || mascotWindow.isDestroyed()) {
    stopSmtcBridge();
    app.exit(0);
    return;
  }
  try { mascotWindow.webContents.setBackgroundThrottling(false); } catch {}
  if (!mascotWindow.isVisible()) {
    mascotWindow.showInactive();
  }
  enforceMascotTopmost();
  sendToMascot('mascot:grenade-exit');

  // 3. Tunggu sampai granat dibanting, meledak, Kina menghilang, dan asap memudar perlahan (2.15 detik)
  setTimeout(() => {
    stopSmtcBridge();
    app.exit(0);
  }, 2150);
}

function triggerUninstallKina() {
  try {
    const candidates = [
      path.join(INSTALL_ROOT, 'Uninstall.exe'),
      path.join(INSTALL_ROOT, 'unins000.exe'),
      path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Kina', 'Uninstall.exe'),
      path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Kina', 'unins000.exe')
    ];
    for (const exe of candidates) {
      if (exe && fs.existsSync(exe)) {
        const child = spawn(exe, [], {
          cwd: os.tmpdir(),
          detached: true,
          stdio: 'ignore'
        });
        child.on('error', (err) => log(`Uninstall gagal: ${err.message}`));
        child.unref();
        setTimeout(() => {
          isQuitting = true;
          stopSmtcBridge();
          app.exit(0);
        }, 250);
        return true;
      }
    }
  } catch {}
  return false;
}

// ------------------------------------------------------------
//  Server Event Antigravity Lokal (127.0.0.1:47321 / POST /agy)
// ------------------------------------------------------------
const AGY_PORT = 47321;
let agyServer = null;
let agyMode = 'idle';
let agyHoldUntil = 0;
let agyHoldTimer = null;
let agyQueuedMode = null;
let agyLongTimer = null;
let agyAttentionTimer = null;
let agyResetTimer = null;
let agyDoneIdleTimer = null;

function clearAgyTimers() {
  if (agyHoldTimer) { clearTimeout(agyHoldTimer); agyHoldTimer = null; }
  if (agyLongTimer) { clearTimeout(agyLongTimer); agyLongTimer = null; }
  if (agyAttentionTimer) { clearTimeout(agyAttentionTimer); agyAttentionTimer = null; }
  if (agyResetTimer) { clearTimeout(agyResetTimer); agyResetTimer = null; }
  if (agyDoneIdleTimer) { clearTimeout(agyDoneIdleTimer); agyDoneIdleTimer = null; }
  agyHoldUntil = 0;
  agyQueuedMode = null;
}

function applyAgyModeNow(mode) {
  agyMode = mode;
  sendToMascot('mascot:agy-state', { mode });

  if (agyLongTimer) { clearTimeout(agyLongTimer); agyLongTimer = null; }
  if (agyAttentionTimer) { clearTimeout(agyAttentionTimer); agyAttentionTimer = null; }
  if (agyResetTimer) { clearTimeout(agyResetTimer); agyResetTimer = null; }
  if (agyDoneIdleTimer) { clearTimeout(agyDoneIdleTimer); agyDoneIdleTimer = null; }

  const isActive = mode === 'thinking' || mode === 'typing' || mode === 'detective' || mode === 'busy';
  if (isActive) {
    agyLongTimer = setTimeout(() => {
      agyLongTimer = null;
      if (agyMode === 'thinking' || agyMode === 'typing' || agyMode === 'detective' || agyMode === 'busy') {
        agyMode = 'coffee';
        sendToMascot('mascot:agy-state', { mode: 'coffee' });
      }
    }, 8000);

    agyAttentionTimer = setTimeout(() => {
      agyAttentionTimer = null;
      if (agyMode === 'thinking' || agyMode === 'typing' || agyMode === 'detective' || agyMode === 'busy' || agyMode === 'coffee') {
        agyMode = 'attention';
        sendToMascot('mascot:agy-state', { mode: 'attention' });
      }
    }, 45000);

    agyResetTimer = setTimeout(() => {
      agyResetTimer = null;
      clearAgyTimers();
      agyMode = 'idle';
      sendToMascot('mascot:agy-state', { mode: 'idle' });
    }, 600000);
  } else if (mode === 'done' || mode === 'error' || mode === 'cancel') {
    agyDoneIdleTimer = setTimeout(() => {
      agyDoneIdleTimer = null;
      if (agyMode === mode) {
        agyMode = 'idle';
        sendToMascot('mascot:agy-state', { mode: 'idle' });
      }
    }, 4000);
  }
}

function setAgyMode(mode, opts = {}) {
  if (opts.immediate) {
    if (agyHoldTimer) { clearTimeout(agyHoldTimer); agyHoldTimer = null; }
    agyHoldUntil = 0;
    agyQueuedMode = null;
    applyAgyModeNow(mode);
    return;
  }

  const now = Date.now();
  if (now < agyHoldUntil) {
    agyQueuedMode = mode;
    if (agyHoldTimer) clearTimeout(agyHoldTimer);
    agyHoldTimer = setTimeout(() => {
      agyHoldTimer = null;
      const next = agyQueuedMode;
      agyQueuedMode = null;
      agyHoldUntil = 0;
      if (next) applyAgyModeNow(next);
    }, Math.max(10, agyHoldUntil - now));
    return;
  }

  if (opts.minHoldMs && opts.minHoldMs > 0) {
    agyHoldUntil = now + opts.minHoldMs;
    if (agyHoldTimer) { clearTimeout(agyHoldTimer); agyHoldTimer = null; }
    agyQueuedMode = null;
  } else {
    agyHoldUntil = 0;
  }
  applyAgyModeNow(mode);
}

function handleAgyEvent(ev) {
  if (!ev || typeof ev !== 'object') return;
  if (prefs['agy.react'] === false) return;
  if (isDeepSleeping || isEnteringSleep) return;
  if (!mascotWindow || mascotWindow.isDestroyed() || !mascotWindow.isVisible()) return;

  const evt = ev.hookEventName;
  if (evt === 'PreInvocation') {
    setAgyMode('thinking');
  } else if (evt === 'PostToolUse') {
    const name = String((ev.toolCall && ev.toolCall.name) || '').toLowerCase();
    let mode = 'typing';
    if (/read|view|list|search|grep|find|fetch|get_|query|lookup/.test(name)) {
      mode = 'detective';
    } else if (/write|edit|replace|create|patch|apply/.test(name)) {
      mode = 'typing';
    } else if (/run_command|command|terminal|shell|workflow/.test(name)) {
      mode = 'busy';
    }
    setAgyMode(mode, { minHoldMs: 1200 });
  } else if (evt === 'Stop') {
    const reason = String(ev.terminationReason || '');
    if (reason === 'ERROR') {
      setAgyMode('error', { immediate: true });
    } else if (reason === 'USER_CANCELED') {
      setAgyMode('cancel', { immediate: true });
    } else {
      setAgyMode('done', { immediate: true });
    }
  }
}

function startAgyServer() {
  if (agyServer) return;
  try {
    agyServer = http.createServer((req, res) => {
      if (req.method !== 'POST' || !req.url || !req.url.startsWith('/agy')) {
        res.statusCode = 404;
        res.end();
        return;
      }
      let size = 0;
      const chunks = [];
      let aborted = false;
      req.on('data', (chunk) => {
        if (aborted) return;
        size += chunk.length;
        if (size > 65536) {
          aborted = true;
          chunks.length = 0;
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        res.statusCode = 204;
        res.end();
        if (aborted || !chunks.length) return;
        const body = Buffer.concat(chunks).toString('utf8');
        try {
          handleAgyEvent(JSON.parse(body));
        } catch {}
      });
      req.on('error', () => {
        try { res.end(); } catch {}
      });
    });
    agyServer.on('error', () => {});
    agyServer.listen(AGY_PORT, '127.0.0.1');
  } catch {}
}

// ------------------------------------------------------------
//  System Tray & Context Menu (Kina)
// ------------------------------------------------------------
function createEyeglassesTrayIcon() {
  const size = 32;
  const buf = Buffer.alloc(size * size * 4, 0);

  function setPx(x, y, r, g, b, a) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= size || iy < 0 || iy >= size) return;
    const idx = (iy * size + ix) * 4;
    buf[idx] = b;
    buf[idx + 1] = g;
    buf[idx + 2] = r;
    buf[idx + 3] = Math.max(buf[idx + 3], a);
  }

  function drawCircleRing(cx, cy, radius, thickness) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const d = Math.hypot(x - cx, y - cy);
        const diff = Math.abs(d - radius);
        if (diff <= thickness) {
          const alpha = Math.round(Math.max(0, Math.min(1, (thickness - diff + 0.5))) * 255);
          setPx(x, y, 255, 255, 255, alpha);
        }
      }
    }
  }

  drawCircleRing(9, 17, 5.8, 1.5);
  drawCircleRing(23, 17, 5.8, 1.5);
  for (let x = 14; x <= 18; x++) {
    setPx(x, 15, 255, 255, 255, 255);
    setPx(x, 16, 255, 255, 255, 255);
  }
  for (let i = 0; i < 6; i++) {
    setPx(3 + i * 0.4, 14 - i * 0.8, 255, 255, 255, 230);
    setPx(29 - i * 0.4, 14 - i * 0.8, 255, 255, 255, 230);
  }

  const bmp = nativeImage.createFromBitmap(buf, { width: size, height: size, scaleFactor: 1.0 });
  return nativeImage.createFromBuffer(bmp.toPNG());
}

function buildContextMenu() {
  const tabs = [
    { id: 'control', title: 'Pusat Kontrol' },
    { id: 'tasks', title: 'Tugas' },
    { id: 'focus', title: 'Fokus' },
    { id: 'notes', title: 'Catatan' },
    { id: 'calc', title: 'Kalkulator' },
    { id: 'music', title: 'Musik' },
    { id: 'shelf', title: 'Rak gambar' }
  ];

  const template = [
    {
      label: isDeepSleeping ? 'Bangunkan Kina (Ctrl+Alt+K)' : (hubState.isOpen ? 'Tutup panel' : 'Buka panel'),
      accelerator: 'Control+Alt+K',
      click: () => toggleHub()
    },
    { type: 'separator' }
  ];

  if (!isDeepSleeping) {
    template.push({
      label: hubState.pomoRunning
        ? 'Jeda Pomodoro'
        : `Mulai Pomodoro (${hubState.pomoTimeStr})`,
      click: () => sendToHub('menu:toggle-pomo')
    });

    if (hubState.mediaHasSession) {
      template.push({
        label: hubState.mediaPlaying ? 'Jeda Musik' : 'Putar Musik',
        click: () => sendSmtcCommand('TOGGLE')
      });
    }

    if (hubState.ambientLabel) {
      template.push({
        label: `Hentikan suara ${hubState.ambientLabel.toLowerCase()}`,
        click: () => sendToHub('menu:stop-ambient')
      });
    }

    template.push({ type: 'separator' });

    for (const t of tabs) {
      template.push({
        label: `Buka ${t.title}`,
        click: () => {
          if (hubState.isOpen) {
            sendToHub('hub:switch-tab', t.id);
          } else {
            openHub(t.id);
          }
        }
      });
    }

    template.push(
      { type: 'separator' },
      {
        label: prefs['mascot.visible'] ? 'Sembunyikan karakter' : 'Tampilkan karakter',
        click: () => setMascotVisible(!prefs['mascot.visible'])
      },
      {
        label: '🌙 Tidurkan Kina (Pakai Topi Tidur & Hemat Daya)',
        click: () => enterDeepSleepMode()
      }
    );
  }

  template.push(
    {
      label: '⏻ Tutup Proses Kina Sepenuhnya (Granat Asap 💥)',
      click: () => quitKinaWithGrenade()
    }
  );

  return Menu.buildFromTemplate(template);
}

function setupTray() {
  let trayImg = null;
  if (fs.existsSync(ICON_PATH)) {
    try {
      const loaded = nativeImage.createFromPath(ICON_PATH);
      if (loaded && !loaded.isEmpty()) {
        trayImg = loaded;
      }
    } catch {}
  }
  if (!trayImg) {
    trayImg = createEyeglassesTrayIcon();
  }
  tray = new Tray(trayImg);
  tray.setToolTip('Kina — klik untuk buka, klik kanan untuk menu');
  tray.on('click', () => toggleHub());
  tray.on('right-click', () => {
    tray.popUpContextMenu(buildContextMenu());
  });
}

function setMascotVisible(visible) {
  setPref('mascot.visible', Boolean(visible));
  if (!mascotWindow || mascotWindow.isDestroyed()) return;
  if (visible) {
    if (hubState.isOpen) positionHub({ instant: true });
    const size = getMascotSize();
    const b = mascotWindow.getBounds();
    const clamped = clampMascotWindow(b.x, b.y);
    setWindowBoundsLocked(mascotWindow, clamped.x, clamped.y, size.width, size.height);
    mascotMouseActive = null; // Paksa re-sync WS_EX_TRANSPARENT setelah showInactive
    mascotWindow.showInactive();
    mascotWindow.setIgnoreMouseEvents(false);
    mascotMouseActive = true;
    enforceMascotTopmost();
    setTimeout(enforceMascotTopmost, 60);
    setTimeout(enforceMascotTopmost, 200);
    sendToMascot('mascot:set-open', { open: hubState.isOpen, toRight: hubState.opensToRight });
    sendToMascot('mascot:celebrate');
  } else {
    isDraggingMascot = false;
    didMoveMascot = false;
    mascotMouseActive = false;
    mascotWindow.setIgnoreMouseEvents(true);
    mascotWindow.hide();
    if (hubState.isOpen) positionHub({ instant: true });
  }
  updateMouseThrough();
  sendToHub('prefs:updated', prefs);
}

function setMascotScale(scale) {
  const s = Number(scale) || 1.0;
  setPref('mascot.scale', s);

  if (mascotScaleSettleTimer) {
    clearTimeout(mascotScaleSettleTimer);
    mascotScaleSettleTimer = null;
  }

  if (mascotWindow && !mascotWindow.isDestroyed()) {
    sendToMascot('mascot:set-scale', { scale: s, animate: true });
    if (hubState.isOpen) {
      positionHub({ animateX: true });
    }
    mascotScaleSettleTimer = setTimeout(() => {
      mascotScaleSettleTimer = null;
      if (!mascotWindow || mascotWindow.isDestroyed()) return;
      const b = mascotWindow.getBounds();
      const clamped = clampMascotWindow(b.x, b.y);
      if (clamped.x !== b.x || clamped.y !== b.y) {
        tweenWindowPosition(mascotWindow, clamped.x, clamped.y, 220);
        setPref('mascot.x', clamped.x);
        setPref('mascot.y', clamped.y);
      }
    }, 460);
  }

  sendToHub('prefs:updated', prefs);
}

// ------------------------------------------------------------
//  Pembacaan Sistem Windows (CPU, RAM, Disk, Uptime)
// ------------------------------------------------------------
let lastCpuTicks = null;

function sampleCpuTicks() {
  const cpus = os.cpus();
  let used = 0;
  let total = 0;
  for (const cpu of cpus) {
    const t = cpu.times;
    const u = t.user + t.sys + t.irq + t.nice;
    used += u;
    total += u + t.idle;
  }
  return { used, total };
}

function getSystemSample() {
  let cpuLoad = 0;
  const cur = sampleCpuTicks();
  if (lastCpuTicks && cur.total > lastCpuTicks.total) {
    const du = cur.used - lastCpuTicks.used;
    const dt = cur.total - lastCpuTicks.total;
    cpuLoad = Math.min(1, Math.max(0, du / Math.max(dt, 1)));
  }
  lastCpuTicks = cur;

  const memTotal = os.totalmem();
  const memFree = os.freemem();
  const memUsed = Math.max(0, memTotal - memFree);

  let diskFree = 0;
  let diskTotal = 1;
  try {
    const rootPath = path.parse(process.cwd()).root || 'C:\\';
    if (fs.statfsSync) {
      const st = fs.statfsSync(rootPath);
      diskFree = Number(st.bavail) * Number(st.bsize);
      diskTotal = Number(st.blocks) * Number(st.bsize);
    }
  } catch {}

  const uptime = os.uptime();
  const thermal = cpuLoad > 0.88 ? 'serious' : (cpuLoad > 0.65 ? 'fair' : 'nominal');

  return { cpu: cpuLoad, memUsed, memTotal, diskFree, diskTotal, uptime, thermal };
}

lastCpuTicks = sampleCpuTicks();

// ------------------------------------------------------------
//  Helper HTTP/HTTPS Fetch
// ------------------------------------------------------------
// ------------------------------------------------------------
//  IPC Handlers
// ------------------------------------------------------------
ipcMain.handle('storage:load', (_e, fileName, fallback) => (isStorageFile(fileName) ? loadJSON(fileName, fallback) : fallback));
ipcMain.handle('storage:save', (_e, fileName, data) => (isStorageFile(fileName) ? saveJSON(fileName, data) : false));
ipcMain.handle('prefs:get-all', () => prefs);
ipcMain.handle('prefs:set', (_e, key, value) => {
  setPref(key, value);
  if (key === 'genie.idleSec') scheduleGenieRelease();
  if (key === 'agy.react' && !value) {
    clearAgyTimers();
    agyMode = 'idle';
    sendToMascot('mascot:agy-state', { mode: 'idle' });
  }
  if (key === 'hub.quickSliders' && hubState.isOpen) {
    positionHub({ instant: true });
    updateMouseThrough();
  }
  sendToMascot('prefs:updated', prefs);
  sendToHub('prefs:updated', prefs);
  return prefs;
});

// Mascot interactions
ipcMain.on('mascot:drag-start', () => startMascotDrag());
ipcMain.on('mascot:drag-end', () => stopMascotDrag());
let lastContextMenuAt = 0;
ipcMain.on('mascot:context-menu', () => {
  const now = Date.now();
  if (now - lastContextMenuAt < 180) return;
  lastContextMenuAt = now;
  if (mascotWindow && !mascotWindow.isDestroyed()) {
    // Jangan ikat ke mascotWindow (focusable: false) agar TrackPopupMenu tidak langsung ter-cancel setelah showInactive
    buildContextMenu().popup();
  }
});

// Mascot live state & contextual menu reaction triggers
ipcMain.on('mascot:update-state', (_e, state) => {
  if (typeof state.pomoRunning === 'boolean') hubState.pomoRunning = state.pomoRunning;
  if (typeof state.pomoTimeStr === 'string') hubState.pomoTimeStr = state.pomoTimeStr;
  if (state.ambientLabel !== undefined) hubState.ambientLabel = state.ambientLabel;
  sendToMascot('mascot:state', state);
});
ipcMain.on('mascot:trigger-celebrate', (_e, badge) => {
  sendToMascot('mascot:celebrate');
  if (badge && badge.text) {
    sendToMascot('mascot:flash-badge', badge);
  }
});
ipcMain.on('mascot:trigger-action', (_e, payload) => {
  sendToMascot('mascot:action', payload);
});

// Media (SMTC), Multi-Platform Launcher, & Hardware Pusat Kontrol
ipcMain.handle('media:get-state', () => smtcState);
ipcMain.on('media:cmd', (_e, cmd) => sendSmtcCommand(cmd));
ipcMain.on('media:launch-ytm', () => launchMediaPlatform('ytm'));
ipcMain.on('media:launch-platform', (_e, platform) => launchMediaPlatform(platform));

ipcMain.handle('control:get-state', () => controlState);
ipcMain.on('control:cmd', (_e, cmd) => sendSmtcCommand(cmd));

// Hub navigation, Genie handshake, sleep & smooth sizing
ipcMain.on('hub:prepared', (_e, reqId) => {
  const fn = pendingHubPrepareResolvers.get(reqId);
  if (fn) {
    pendingHubPrepareResolvers.delete(reqId);
    fn();
  }
});
ipcMain.on('genie:started', (_e, reqId) => {
  if (typeof onGenieStartedCb === 'function') {
    const fn = onGenieStartedCb;
    onGenieStartedCb = null;
    fn(reqId);
  }
});
ipcMain.on('genie:finished', (_e, reqId) => {
  if (typeof onGenieFinishedCb === 'function') {
    const fn = onGenieFinishedCb;
    onGenieFinishedCb = null;
    fn(reqId);
  }
});
ipcMain.on('hub:close-req', () => closeHub());
ipcMain.on('hub:sleep-req', () => enterDeepSleepMode());
ipcMain.on('hub:quit-req', () => quitKinaWithGrenade());
ipcMain.on('hub:uninstall-req', () => triggerUninstallKina());
ipcMain.on('hub:set-tab', (_e, { tab, expanded }) => {
  hubHitPrev = { rect: cardScreenRect(), until: Date.now() + 420 };
  hubState.tab = tab;
  if (Array.isArray(expanded)) hubState.expanded = expanded;
  setPref('hub.page', tab);
});
ipcMain.on('hub:capsule-drag', (_e, dragging) => {
  isDraggingCapsule = Boolean(dragging);
  updateMouseThrough();
});



// Settings actions
ipcMain.handle('settings:set-mascot-visible', (_e, v) => {
  setMascotVisible(v);
  return prefs['mascot.visible'];
});
ipcMain.handle('settings:set-mascot-scale', (_e, s) => {
  setMascotScale(s);
  return prefs['mascot.scale'];
});
ipcMain.handle('settings:get-login-item', () => {
  return getAutoStartStatus();
});
ipcMain.handle('settings:set-login-item', (_e, openAtLogin) => {
  return configureAutoStart(openAtLogin);
});
ipcMain.handle('settings:pick-custom-mascot', async () => {
  const res = await dialog.showOpenDialog(hubWindow, {
    title: 'Pilih Gambar / GIF / Sprite / Video Karakter Kina',
    filters: [
      { name: 'Media Karakter (PNG, GIF, WebP, APNG, WebM)', extensions: ['png', 'gif', 'webp', 'apng', 'jpg', 'jpeg', 'svg', 'webm', 'mp4'] }
    ],
    properties: ['openFile']
  });
  if (res.canceled || !res.filePaths.length) return null;
  const src = res.filePaths[0];
  const ext = path.extname(src).toLowerCase();
  const destName = 'custom_avatar' + ext;
  const dest = path.join(MASCOT_DIR, destName);
  fs.copyFileSync(src, dest);
  const isVideo = ['.webm', '.mp4'].includes(ext);
  setPref('mascot.mode', 'custom');
  setPref('mascot.customPath', dest);
  setPref('mascot.customType', isVideo ? 'video' : 'image');
  sendToMascot('prefs:updated', prefs);
  sendToHub('prefs:updated', prefs);
  return { mode: 'custom', customPath: dest, customType: isVideo ? 'video' : 'image' };
});

// Notes export .txt
ipcMain.handle('notes:export-txt', (_e, { title, text, dayKey }) => {
  try {
    const safeTitle = (title || 'Catatan').replace(/[/:\\?%*|"<>\r\n]/g, '-').trim() || 'Catatan';
    const safeDay = String(dayKey || '').replace(/[^0-9-]/g, '').slice(0, 10);
    const filePath = path.join(DATA_DIR, `${safeTitle.slice(0, 80)} ${safeDay}.txt`);
    fs.writeFileSync(filePath, `${title}\n\n${text}`, 'utf8');
    return filePath;
  } catch {
    return null;
  }
});

// Shelf (Rak Gambar)
ipcMain.handle('shelf:list', () => {
  const saved = loadJSON('shelf.json', []);
  const valid = saved.filter(it => fs.existsSync(path.join(SHELF_DIR, it.fileName)));
  return valid.map(it => ({
    ...it,
    filePath: path.join(SHELF_DIR, it.fileName)
  }));
});
ipcMain.handle('shelf:add-data-url', (_e, { dataUrl, ext }) => {
  try {
    const match = /^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/.exec(dataUrl);
    if (!match) return null;
    const safeExt = (ext || match[1] || 'png').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'png';
    const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${safeExt}`;
    const filePath = path.join(SHELF_DIR, fileName);
    fs.writeFileSync(filePath, Buffer.from(match[2], 'base64'));
    const saved = loadJSON('shelf.json', []);
    const item = { id: fileName, fileName, added: new Date().toISOString() };
    saved.unshift(item);
    saveJSON('shelf.json', saved);
    return { ...item, filePath };
  } catch {
    return null;
  }
});
ipcMain.handle('shelf:add-file-path', (_e, srcPath) => {
  try {
    if (!srcPath || !fs.existsSync(srcPath)) return null;
    const ext = path.extname(srcPath).slice(1).toLowerCase();
    const allowed = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg']);
    if (!allowed.has(ext)) return null;
    const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const filePath = path.join(SHELF_DIR, fileName);
    fs.copyFileSync(srcPath, filePath);
    const saved = loadJSON('shelf.json', []);
    const item = { id: fileName, fileName, added: new Date().toISOString() };
    saved.unshift(item);
    saveJSON('shelf.json', saved);
    return { ...item, filePath };
  } catch {
    return null;
  }
});
ipcMain.handle('shelf:paste-clipboard', () => {
  try {
    const img = clipboard.readImage();
    if (img && !img.isEmpty()) {
      const png = img.toPNG();
      const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.png`;
      const filePath = path.join(SHELF_DIR, fileName);
      fs.writeFileSync(filePath, png);
      const saved = loadJSON('shelf.json', []);
      const item = { id: fileName, fileName, added: new Date().toISOString() };
      saved.unshift(item);
      saveJSON('shelf.json', saved);
      return { ...item, filePath };
    }
    return null;
  } catch {
    return null;
  }
});
ipcMain.handle('shelf:copy-item', (_e, fileName) => {
  if (!isShelfFile(fileName)) return false;
  try {
    const p = path.join(SHELF_DIR, fileName);
    if (!fs.existsSync(p)) return false;
    const img = nativeImage.createFromPath(p);
    if (img.isEmpty()) return false;
    clipboard.writeImage(img);
    return true;
  } catch {
    return false;
  }
});
ipcMain.handle('shelf:remove-item', (_e, fileName) => {
  if (!isShelfFile(fileName)) return false;
  try {
    const p = path.join(SHELF_DIR, fileName);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  } catch {}
  const saved = loadJSON('shelf.json', []).filter(it => it.fileName !== fileName);
  saveJSON('shelf.json', saved);
  return true;
});
ipcMain.handle('shelf:clear', () => {
  const saved = loadJSON('shelf.json', []);
  for (const it of saved) {
    try {
      const p = path.join(SHELF_DIR, it.fileName);
      if (fs.existsSync(p)) fs.unlinkSync(p);
    } catch {}
  }
  saveJSON('shelf.json', []);
  return true;
});
ipcMain.on('shelf:drag-start', (event, fileName) => {
  if (!isShelfFile(fileName)) return;
  const p = path.join(SHELF_DIR, fileName);
  if (!fs.existsSync(p)) return;
  const icon = nativeImage.createFromPath(p).resize({ width: 64 });
  event.sender.startDrag({ file: p, icon });
});

// System & network helpers
ipcMain.handle('system:sample', () => getSystemSample());
ipcMain.handle('net:fetch-text', (_e, urlStr) => fetchUrlText(urlStr));
ipcMain.handle('calendar:pick-ics', async () => {
  const res = await dialog.showOpenDialog(hubWindow, {
    title: 'Impor File Kalender (.ics)',
    filters: [{ name: 'iCalendar (.ics)', extensions: ['ics'] }],
    properties: ['openFile']
  });
  if (res.canceled || !res.filePaths.length) return null;
  try {
    const content = fs.readFileSync(res.filePaths[0], 'utf8');
    return { name: path.basename(res.filePaths[0]), content };
  } catch {
    return null;
  }
});
ipcMain.on('notify:show', (_e, { title, body }) => {
  try {
    if (Notification.isSupported()) {
      new Notification({ title, body }).show();
    }
  } catch {}
});

// ------------------------------------------------------------
//  Siklus Hidup Aplikasi
// ------------------------------------------------------------
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.exit(0);
} else {
  app.on('second-instance', () => {
    if (isDeepSleeping) {
      wakeFromDeepSleepAndOpenHub();
    } else {
      openHub();
    }
  });

  app.whenReady().then(() => {
    // Hanya versi terpasang yang mendaftar startup; npm start tidak menyentuh Registry
    if (!prefs['login.autoRegistered'] && fs.existsSync(path.join(INSTALL_ROOT, 'Kina.exe'))) {
      configureAutoStart(true);
      setPref('login.autoRegistered', true);
    }

    createMascotWindow();
    createGenieWindow();
    createHubWindow();
    setupTray();
    startSmtcBridge();
    startAgyServer();

    topmostTimer = setInterval(() => {
      if (!isDraggingMascot) {
        enforceMascotTopmost();
      }
    }, 2500);

    // 40 ms hanya saat panel terbuka atau drag; selain itu 80 ms
    const pollMouse = () => {
      updateMouseThrough();
      const busy = hubState.isOpen || isDraggingMascot || isDraggingCapsule;
      mousePollTimer = setTimeout(pollMouse, busy ? 40 : 80);
    };
    pollMouse();

    globalShortcut.register('CommandOrControl+Alt+K', () => {
      toggleHub();
    });
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    if (topmostTimer) clearInterval(topmostTimer);
    if (mousePollTimer) clearTimeout(mousePollTimer);
    if (mascotScaleSettleTimer) clearTimeout(mascotScaleSettleTimer);
    clearAgyTimers();
    if (agyServer) {
      try { agyServer.close(); } catch {}
      agyServer = null;
    }
    cancelWindowTween(mascotWindow);
    cancelWindowTween(hubWindow);
    stopSmtcBridge();
  });

  app.on('window-all-closed', (e) => {
    if (!isQuitting && e && typeof e.preventDefault === 'function') {
      e.preventDefault();
    }
  });
}
