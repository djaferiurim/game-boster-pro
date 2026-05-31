'use strict';

const { dialog } = require('electron');

/**
 * Wraps electron-updater. Safe to call even in dev / unpackaged builds:
 * if electron-updater isn't installed or the app isn't packaged, it no-ops
 * and reports a clear status instead of crashing.
 *
 * Emits status objects to the renderer via the provided `send` callback:
 *   { state: 'checking'|'available'|'not-available'|'downloading'|
 *            'downloaded'|'error'|'disabled', ... }
 */
let autoUpdater = null;
let sendStatus = () => {};
let currentState = { state: 'idle' };

function emit(status) {
  currentState = status;
  try {
    sendStatus(status);
  } catch {
    /* renderer may not be ready */
  }
}

/**
 * Initialize the updater. `opts.send` is a function that forwards status to the
 * renderer. `opts.isPackaged` indicates whether the app is a real build.
 */
function init({ send, isPackaged }) {
  sendStatus = typeof send === 'function' ? send : () => {};

  if (!isPackaged) {
    emit({ state: 'disabled', reason: 'Updates run only in the installed app.' });
    return;
  }

  try {
    // Lazy-require so dev environments without the dep don't crash.
    autoUpdater = require('electron-updater').autoUpdater;
  } catch {
    emit({ state: 'disabled', reason: 'electron-updater not installed.' });
    return;
  }

  autoUpdater.autoDownload = false; // ask the user before downloading
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => emit({ state: 'checking' }));
  autoUpdater.on('update-available', (info) =>
    emit({ state: 'available', version: info.version })
  );
  autoUpdater.on('update-not-available', () => emit({ state: 'not-available' }));
  autoUpdater.on('download-progress', (p) =>
    emit({ state: 'downloading', percent: Math.round(p.percent || 0) })
  );
  autoUpdater.on('update-downloaded', (info) =>
    emit({ state: 'downloaded', version: info.version })
  );
  autoUpdater.on('error', (err) =>
    emit({ state: 'error', message: err == null ? 'unknown' : (err.message || String(err)) })
  );
}

/** Check for updates (does not download). */
async function check() {
  if (!autoUpdater) {
    emit(currentState.state === 'disabled' ? currentState : { state: 'disabled' });
    return currentState;
  }
  try {
    await autoUpdater.checkForUpdates();
  } catch (err) {
    emit({ state: 'error', message: err.message || String(err) });
  }
  return currentState;
}

/** Download the available update. */
async function download() {
  if (!autoUpdater) return currentState;
  try {
    await autoUpdater.downloadUpdate();
  } catch (err) {
    emit({ state: 'error', message: err.message || String(err) });
  }
  return currentState;
}

/** Quit and install a downloaded update. */
function install() {
  if (!autoUpdater) return;
  autoUpdater.quitAndInstall();
}

/** Silent background check shortly after startup (no UI prompts). */
function checkOnStartup() {
  if (!autoUpdater) return;
  setTimeout(() => {
    check().then(() => {
      if (currentState.state === 'available') {
        dialog
          .showMessageBox({
            type: 'info',
            buttons: ['Download', 'Later'],
            defaultId: 0,
            title: 'Update available',
            message: `Game Booster ${currentState.version} is available.`,
            detail: 'Would you like to download it now?',
          })
          .then((res) => {
            if (res.response === 0) download();
          });
      }
    });
  }, 4000);
}

function getState() {
  return currentState;
}

module.exports = { init, check, download, install, checkOnStartup, getState };
