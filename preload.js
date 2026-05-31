'use strict';

const { contextBridge, ipcRenderer } = require('electron');

/**
 * Expose a minimal, explicit API to the renderer. No direct Node access.
 */
contextBridge.exposeInMainWorld('booster', {
  getSystemInfo: () => ipcRenderer.invoke('system:info'),

  listProcesses: () => ipcRenderer.invoke('optimize:listProcesses'),
  closeAll: () => ipcRenderer.invoke('optimize:closeAll'),
  closeOne: (name) => ipcRenderer.invoke('optimize:closeOne', name),
  setPower: () => ipcRenderer.invoke('optimize:power'),
  restorePower: () => ipcRenderer.invoke('optimize:restorePower'),
  activePlan: () => ipcRenderer.invoke('optimize:activePlan'),
  clearTemp: () => ipcRenderer.invoke('optimize:clearTemp'),

  sampleMetrics: () => ipcRenderer.invoke('monitor:sample'),
  analyzeDrivers: () => ipcRenderer.invoke('drivers:analyze'),
  searchDriverUpdates: () => ipcRenderer.invoke('drivers:searchUpdates'),
  installDriverUpdates: () => ipcRenderer.invoke('drivers:installUpdates'),
  openOfficial: (url) => ipcRenderer.invoke('drivers:openOfficial', url),

  detectGames: () => ipcRenderer.invoke('games:detect'),

  runBoost: () => ipcRenderer.invoke('boost:run'),

  getStartup: () => ipcRenderer.invoke('startup:get'),
  setStartup: (enabled) => ipcRenderer.invoke('startup:set', enabled),

  appVersion: () => ipcRenderer.invoke('app:version'),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  updateState: () => ipcRenderer.invoke('update:state'),
  onUpdateStatus: (cb) => {
    const handler = (_e, status) => cb(status);
    ipcRenderer.on('update:status', handler);
    return () => ipcRenderer.removeListener('update:status', handler);
  },
});
