'use strict';

const os = require('os');
const { ps } = require('./util');

/**
 * Snapshot of cumulative CPU times across all cores. Used to compute
 * usage as a delta between two samples (instantaneous % needs two reads).
 */
function cpuTimes() {
  const cpus = os.cpus() || [];
  let idle = 0;
  let total = 0;
  for (const c of cpus) {
    for (const t of Object.values(c.times)) total += t;
    idle += c.times.idle;
  }
  return { idle, total };
}

let prev = cpuTimes();

/** Instantaneous CPU usage % since the previous call. */
function cpuUsagePct() {
  const cur = cpuTimes();
  const idleDelta = cur.idle - prev.idle;
  const totalDelta = cur.total - prev.total;
  prev = cur;
  if (totalDelta <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((1 - idleDelta / totalDelta) * 100)));
}

/**
 * Query GPU engine utilization via Windows performance counters.
 * Sums all "GPU Engine" utilization instances and clamps to 100%.
 * Returns null if counters are unavailable (e.g. very old Windows).
 */
async function gpuUsagePct() {
  try {
    const out = await ps(
      "$ErrorActionPreference='Stop';" +
        "try {" +
        "  $s = (Get-Counter '\\GPU Engine(*engtype_3D)\\Utilization Percentage' -ErrorAction Stop).CounterSamples;" +
        "  $sum = ($s | Measure-Object -Property CookedValue -Sum).Sum;" +
        "  [math]::Round([math]::Min(100,[double]$sum),0)" +
        "} catch { -1 }"
    );
    const val = parseInt(out, 10);
    return Number.isFinite(val) && val >= 0 ? val : null;
  } catch {
    return null;
  }
}

/**
 * Build a full live metrics sample: CPU %, RAM usage, and GPU %.
 * Designed to be polled on an interval from the renderer.
 */
async function sample() {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;

  const cpu = cpuUsagePct();
  const gpu = await gpuUsagePct();

  return {
    cpuPct: cpu,
    ram: {
      usedGb: +(usedMem / 1024 ** 3).toFixed(1),
      totalGb: +(totalMem / 1024 ** 3).toFixed(1),
      pct: Math.round((usedMem / totalMem) * 100),
    },
    gpuPct: gpu, // null if unavailable
    timestamp: Date.now(),
  };
}

module.exports = { sample, cpuUsagePct, gpuUsagePct };
