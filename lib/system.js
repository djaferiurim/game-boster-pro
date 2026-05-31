'use strict';

const os = require('os');
const { ps, parseJson, asArray } = require('./util');

/**
 * Collect a snapshot of the system: CPU, RAM, OS, and GPU(s).
 */
async function getSystemInfo() {
  const totalMemGb = +(os.totalmem() / 1024 ** 3).toFixed(1);
  const freeMemGb = +(os.freemem() / 1024 ** 3).toFixed(1);
  const cpus = os.cpus() || [];

  let gpus = [];
  let osCaption = `${os.type()} ${os.release()}`;

  try {
    const gpuRaw = await ps(
      'Get-CimInstance Win32_VideoController | ' +
        'Select-Object Name, DriverVersion, DriverDate, AdapterRAM, ' +
        'VideoProcessor, CurrentHorizontalResolution, CurrentVerticalResolution, ' +
        'CurrentRefreshRate | ConvertTo-Json -Compress'
    );
    gpus = asArray(parseJson(gpuRaw, [])).map((g) => ({
      name: g.Name || 'Unknown GPU',
      driverVersion: g.DriverVersion || 'Unknown',
      driverDate: parseWmiDate(g.DriverDate),
      vramGb: g.AdapterRAM ? +(g.AdapterRAM / 1024 ** 3).toFixed(1) : null,
      processor: g.VideoProcessor || '',
      resolution:
        g.CurrentHorizontalResolution && g.CurrentVerticalResolution
          ? `${g.CurrentHorizontalResolution}x${g.CurrentVerticalResolution}`
          : null,
      refreshRate: g.CurrentRefreshRate || null,
      vendor: detectVendor(g.Name || ''),
    }));
  } catch {
    gpus = [];
  }

  try {
    const osRaw = await ps(
      'Get-CimInstance Win32_OperatingSystem | Select-Object Caption | ConvertTo-Json -Compress'
    );
    const parsed = parseJson(osRaw, null);
    if (parsed && parsed.Caption) osCaption = parsed.Caption;
  } catch {
    /* keep fallback */
  }

  return {
    cpu: {
      model: cpus[0] ? cpus[0].model.trim() : 'Unknown',
      cores: cpus.length,
    },
    memory: {
      totalGb: totalMemGb,
      freeGb: freeMemGb,
      usedPct: totalMemGb ? Math.round(((totalMemGb - freeMemGb) / totalMemGb) * 100) : 0,
    },
    os: osCaption,
    hostname: os.hostname(),
    gpus,
  };
}

/** Identify GPU vendor from its name for driver routing. */
function detectVendor(name) {
  const n = name.toLowerCase();
  if (n.includes('nvidia') || n.includes('geforce') || n.includes('rtx') || n.includes('gtx'))
    return 'nvidia';
  if (n.includes('amd') || n.includes('radeon')) return 'amd';
  if (n.includes('intel')) return 'intel';
  return 'unknown';
}

/** Convert WMI CIM date (already ISO via CIM) to a readable date string. */
function parseWmiDate(value) {
  if (!value) return 'Unknown';
  const d = new Date(value);
  if (isNaN(d.getTime())) return String(value);
  return d.toISOString().slice(0, 10);
}

module.exports = { getSystemInfo, detectVendor };
