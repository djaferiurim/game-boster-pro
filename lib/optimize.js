'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { ps } = require('./util');

/**
 * Known non-essential background apps that commonly eat RAM/CPU during gaming.
 * We only ever suggest/close these — never critical Windows processes.
 * Matched case-insensitively against the process name (without .exe).
 */
const BLOATWARE = [
  'OneDrive',
  'Spotify',
  'Discord',
  'Slack',
  'Teams',
  'GoogleDriveFS',
  'Dropbox',
  'SkypeApp',
  'Skype',
  'EpicGamesLauncher',
  'Cortana',
  'YourPhone',
  'OfficeClickToRun',
  'AdobeUpdateService',
  'CCXProcess',
  'CCLibrary',
  'AdobeIPCBroker',
];

/** A small allow-list guard so we never kill core OS processes. */
const PROTECTED = new Set(
  [
    'system',
    'idle',
    'csrss',
    'wininit',
    'winlogon',
    'services',
    'lsass',
    'smss',
    'explorer',
    'dwm',
    'svchost',
    'fontdrvhost',
    'registry',
    'taskmgr',
  ].map((s) => s.toLowerCase())
);

/**
 * List candidate background processes that match our bloatware list,
 * with the RAM each is using. Read-only.
 */
async function listBoostableProcesses() {
  const out = await ps(
    'Get-Process | Group-Object ProcessName | ' +
      'ForEach-Object { [PSCustomObject]@{ Name=$_.Name; ' +
      'Count=$_.Count; MemMB=[math]::Round((($_.Group | Measure-Object WorkingSet64 -Sum).Sum)/1MB,1) } } | ' +
      'ConvertTo-Json -Compress'
  );

  let procs = [];
  try {
    const parsed = JSON.parse(out || '[]');
    procs = Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    procs = [];
  }

  return procs
    .filter((p) => p && p.Name)
    .filter((p) => !PROTECTED.has(p.Name.toLowerCase()))
    .filter((p) =>
      BLOATWARE.some((b) => p.Name.toLowerCase() === b.toLowerCase())
    )
    .map((p) => ({ name: p.Name, count: p.Count, memMb: p.MemMB }))
    .sort((a, b) => b.memMb - a.memMb);
}

/**
 * Close a specific background process by name. Refuses protected processes.
 * `name` is validated against [A-Za-z0-9 _.-] to prevent command injection.
 */
async function closeProcess(name) {
  if (typeof name !== 'string' || !/^[A-Za-z0-9 _.-]+$/.test(name)) {
    throw new Error('Invalid process name.');
  }
  if (PROTECTED.has(name.toLowerCase())) {
    throw new Error(`Refusing to stop protected process: ${name}`);
  }
  await ps(`Stop-Process -Name '${name}' -Force -ErrorAction SilentlyContinue`);
  return { name, stopped: true };
}

/** Close all matched bloatware processes; returns per-item results. */
async function closeAllBloatware() {
  const procs = await listBoostableProcesses();
  const results = [];
  for (const p of procs) {
    try {
      await closeProcess(p.name);
      results.push({ name: p.name, freedMb: p.memMb, stopped: true });
    } catch (e) {
      results.push({ name: p.name, stopped: false, error: e.message });
    }
  }
  return results;
}

/** Switch Windows to the High Performance power plan. */
async function setHighPerformancePower() {
  // Built-in High performance GUID. powercfg falls back gracefully if absent.
  const HIGH_PERF = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c';
  try {
    await ps(`powercfg /setactive ${HIGH_PERF}`);
    return { applied: true, plan: 'High performance' };
  } catch (e) {
    // Some OEM/laptops hide it; try to duplicate then activate.
    try {
      await ps(`powercfg -duplicatescheme ${HIGH_PERF}`);
      await ps(`powercfg /setactive ${HIGH_PERF}`);
      return { applied: true, plan: 'High performance (restored)' };
    } catch {
      return { applied: false, error: e.message };
    }
  }
}

/** Restore the default Balanced power plan (undo High Performance). */
async function setBalancedPower() {
  const BALANCED = '381b4222-f694-41f0-9685-ff5bb260df2e';
  try {
    await ps(`powercfg /setactive ${BALANCED}`);
    return { applied: true, plan: 'Balanced' };
  } catch (e) {
    try {
      await ps(`powercfg -duplicatescheme ${BALANCED}`);
      await ps(`powercfg /setactive ${BALANCED}`);
      return { applied: true, plan: 'Balanced (restored)' };
    } catch {
      return { applied: false, error: e.message };
    }
  }
}

/** Report the currently active Windows power plan name. */
async function getActivePowerPlan() {
  try {
    const out = await ps('powercfg /getactivescheme');
    // Output: "Power Scheme GUID: <guid>  (<Name>)"
    const m = out.match(/\(([^)]+)\)\s*$/);
    return { name: m ? m[1] : 'Unknown', raw: out };
  } catch (e) {
    return { name: 'Unknown', error: e.message };
  }
}

/**
 * Clear common temp/cache folders. Only deletes inside well-known temp dirs.
 * Returns count of deleted entries and approximate freed MB.
 */
async function clearTempFiles() {
  const targets = [os.tmpdir(), path.join(process.env.WINDIR || 'C:\\Windows', 'Temp')];
  let deleted = 0;
  let freedBytes = 0;

  for (const dir of targets) {
    if (!dir || !fs.existsSync(dir)) continue;
    let entries = [];
    try {
      entries = fs.readdirSync(dir);
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry);
      try {
        const stat = fs.statSync(full);
        const size = stat.isFile() ? stat.size : 0;
        fs.rmSync(full, { recursive: true, force: true });
        deleted += 1;
        freedBytes += size;
      } catch {
        // Skip files locked/in-use — expected during normal operation.
      }
    }
  }

  return { deleted, freedMb: +(freedBytes / 1024 ** 2).toFixed(1) };
}

module.exports = {
  listBoostableProcesses,
  closeProcess,
  closeAllBloatware,
  setHighPerformancePower,
  setBalancedPower,
  getActivePowerPlan,
  clearTempFiles,
  BLOATWARE,
};
