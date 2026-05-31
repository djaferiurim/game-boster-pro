'use strict';

const { app, BrowserWindow, ipcMain, shell, Tray, Menu, nativeImage } = require('electron');
const path = require('path');

const system = require('./lib/system');
const optimize = require('./lib/optimize');
const drivers = require('./lib/drivers');
const games = require('./lib/games');
const monitor = require('./lib/monitor');
const updater = require('./lib/updater');

const ICON_PATH = path.join(__dirname, 'assets', 'icon.png');

let mainWindow = null;
let tray = null;
let isQuitting = false;
let trayBalloonShown = false;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0b0f1a',
    title: 'Game Booster',
    icon: ICON_PATH,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.removeMenu();
  mainWindow.loadFile(path.join(__dirname, 'src', 'index.html'));

  // Minimize to tray instead of quitting when the window is closed.
  mainWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      mainWindow.hide();
      // Inform the user once that the app keeps running in the tray.
      if (!trayBalloonShown && tray) {
        trayBalloonShown = true;
        tray.displayBalloon?.({
          icon: ICON_PATH,
          title: 'Game Booster is still running',
          content: 'The app minimized to the tray. Right-click the tray icon for quick actions or to quit.',
        });
      }
    }
  });

  if (process.argv.includes('--dev')) {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }
}

/** Show and focus the main window, recreating it if needed. */
function showWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) createWindow();
  mainWindow.show();
  mainWindow.focus();
}

/** Create the system tray icon with quick actions. */
function createTray() {
  let image = nativeImage.createFromPath(ICON_PATH);
  if (!image.isEmpty()) {
    image = image.resize({ width: 16, height: 16 });
  }
  tray = new Tray(image.isEmpty() ? ICON_PATH : image);
  tray.setToolTip('Game Booster');

  const menu = Menu.buildFromTemplate([
    { label: 'Open Game Booster', click: showWindow },
    { type: 'separator' },
    {
      label: '\uD83D\uDE80 Boost Now',
      click: async () => {
        try {
          await optimize.setHighPerformancePower();
          await optimize.closeAllBloatware();
          await optimize.clearTempFiles();
          if (tray) tray.displayBalloon?.({ title: 'Game Booster', content: 'Boost complete.' });
        } catch {
          /* ignore tray-triggered errors */
        }
      },
    },
    {
      label: 'High Performance Power',
      click: () => optimize.setHighPerformancePower().catch(() => {}),
    },
    {
      label: 'Restore Default Power',
      click: () => optimize.setBalancedPower().catch(() => {}),
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
  tray.on('double-click', showWindow);
}

/** Wrap a handler so renderer always receives { ok, data } or { ok:false, error }. */
function handle(channel, fn) {
  ipcMain.handle(channel, async (_event, ...args) => {
    try {
      const data = await fn(...args);
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });
}

handle('system:info', () => system.getSystemInfo());

handle('optimize:listProcesses', () => optimize.listBoostableProcesses());
handle('optimize:closeAll', () => optimize.closeAllBloatware());
handle('optimize:closeOne', (name) => optimize.closeProcess(name));
handle('optimize:power', () => optimize.setHighPerformancePower());
handle('optimize:restorePower', () => optimize.setBalancedPower());
handle('optimize:activePlan', () => optimize.getActivePowerPlan());
handle('optimize:clearTemp', () => optimize.clearTempFiles());

handle('monitor:sample', () => monitor.sample());

// Launch-on-Windows-startup toggle (uses the OS login-items registry).
handle('startup:get', () => {
  const settings = app.getLoginItemSettings();
  return { enabled: settings.openAtLogin };
});
handle('startup:set', (enabled) => {
  app.setLoginItemSettings({
    openAtLogin: !!enabled,
    args: ['--hidden'],
  });
  return { enabled: !!enabled };
});

// Auto-update (GitHub Releases via electron-updater).
handle('update:check', () => updater.check());
handle('update:download', () => updater.download());
handle('update:install', () => {
  isQuitting = true;
  updater.install();
  return { installing: true };
});
handle('update:state', () => updater.getState());
handle('app:version', () => ({ version: app.getVersion() }));

handle('drivers:analyze', async () => {
  const info = await system.getSystemInfo();
  return drivers.analyzeDrivers(info.gpus);
});
handle('drivers:searchUpdates', () => drivers.searchDriverUpdates());
handle('drivers:installUpdates', () => drivers.installDriverUpdates());
handle('drivers:openOfficial', async (url) => {
  // Only allow known vendor URLs to be opened externally.
  const allowed = Object.values(drivers.VENDOR_LINKS);
  if (!allowed.includes(url)) throw new Error('URL not allowed.');
  await shell.openExternal(url);
  return { opened: true };
});

handle('games:detect', async () => {
  const info = await system.getSystemInfo();
  return games.detectGames(info);
});

/** One-click "Boost": power plan + close bloat + clear temp. */
handle('boost:run', async () => {
  const power = await optimize.setHighPerformancePower();
  const closed = await optimize.closeAllBloatware();
  const temp = await optimize.clearTempFiles();
  const freedFromProcs = closed.reduce((s, c) => s + (c.freedMb || 0), 0);
  return {
    power,
    closed,
    temp,
    summary: {
      processesClosed: closed.filter((c) => c.stopped).length,
      ramFreedMb: +(freedFromProcs).toFixed(1),
      tempFreedMb: temp.freedMb,
      tempDeleted: temp.deleted,
    },
  };
});

// Ensure only one instance runs; focus the existing one on second launch.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());

  app.whenReady().then(() => {
    createWindow();
    createTray();

    // Wire the auto-updater: forward status to the renderer and do a
    // quiet check shortly after launch.
    updater.init({
      isPackaged: app.isPackaged,
      send: (status) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('update:status', status);
        }
      },
    });
    updater.checkOnStartup();

    // If launched at startup with --hidden, stay in the tray.
    if (process.argv.includes('--hidden')) {
      if (mainWindow) mainWindow.hide();
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on('before-quit', () => {
  isQuitting = true;
});

// Keep running in the tray after the window is closed.
app.on('window-all-closed', () => {
  // Intentionally do not quit; the tray keeps the app alive.
});
