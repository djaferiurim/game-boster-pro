'use strict';

const { ps } = require('./util');
const { detectVendor } = require('./system');

/** Official, vendor driver download pages (safe sources only). */
const VENDOR_LINKS = {
  nvidia: 'https://www.nvidia.com/Download/index.aspx',
  amd: 'https://www.amd.com/en/support',
  intel: 'https://www.intel.com/content/www/us/en/download-center/home.html',
  unknown: 'https://www.microsoft.com/en-us/software-download',
};

/** Consider a driver "outdated" if older than this many days. */
const OUTDATED_DAYS = 180;

/**
 * Analyze installed GPU drivers and flag outdated/unknown ones.
 * Returns per-GPU recommendations with official source links.
 */
function analyzeDrivers(gpus) {
  const now = Date.now();
  return (gpus || []).map((g) => {
    const vendor = g.vendor || detectVendor(g.name);
    let ageDays = null;
    if (g.driverDate && g.driverDate !== 'Unknown') {
      const d = new Date(g.driverDate);
      if (!isNaN(d.getTime())) ageDays = Math.round((now - d.getTime()) / 86400000);
    }
    const outdated = ageDays != null && ageDays > OUTDATED_DAYS;
    return {
      name: g.name,
      vendor,
      driverVersion: g.driverVersion,
      driverDate: g.driverDate,
      ageDays,
      outdated,
      status: outdated ? 'Update recommended' : ageDays == null ? 'Unknown age' : 'Up to date',
      officialUrl: VENDOR_LINKS[vendor] || VENDOR_LINKS.unknown,
    };
  });
}

/**
 * Search Windows Update for driver-category updates using the Windows Update
 * Agent (WUA) COM API. Read-only: it only searches, it does not install.
 */
async function searchDriverUpdates() {
  const script =
    "$ErrorActionPreference='Stop';" +
    "try {" +
    "  $session = New-Object -ComObject Microsoft.Update.Session;" +
    "  $searcher = $session.CreateUpdateSearcher();" +
    "  $result = $searcher.Search(\"IsInstalled=0 and Type='Driver'\");" +
    "  $items = @();" +
    "  foreach ($u in $result.Updates) {" +
    "    $items += [PSCustomObject]@{ Title=$u.Title; " +
    "      DriverClass=$u.DriverClass; DriverManufacturer=$u.DriverManufacturer }" +
    "  }" +
    "  $items | ConvertTo-Json -Compress" +
    "} catch { '[]' }";

  const out = await ps(script);
  let updates = [];
  try {
    const parsed = JSON.parse(out || '[]');
    updates = Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    updates = [];
  }
  return updates
    .filter((u) => u && u.Title)
    .map((u) => ({
      title: u.Title,
      driverClass: u.DriverClass || '',
      manufacturer: u.DriverManufacturer || '',
    }));
}

/**
 * Download AND install driver updates via Windows Update Agent.
 * This is the SAFE automated path: drivers come signed from Microsoft's
 * Windows Update servers (not arbitrary third-party executables).
 * Requires the app to run elevated (Administrator) to install.
 */
async function installDriverUpdates() {
  const script =
    "$ErrorActionPreference='Stop';" +
    "try {" +
    "  $session = New-Object -ComObject Microsoft.Update.Session;" +
    "  $searcher = $session.CreateUpdateSearcher();" +
    "  $result = $searcher.Search(\"IsInstalled=0 and Type='Driver'\");" +
    "  if ($result.Updates.Count -eq 0) { '{\"installed\":0,\"message\":\"No driver updates found.\"}'; return }" +
    "  $toInstall = New-Object -ComObject Microsoft.Update.UpdateColl;" +
    "  foreach ($u in $result.Updates) { $null = $toInstall.Add($u) }" +
    "  $downloader = $session.CreateUpdateDownloader();" +
    "  $downloader.Updates = $toInstall; $null = $downloader.Download();" +
    "  $installer = $session.CreateUpdateInstaller();" +
    "  $installer.Updates = $toInstall;" +
    "  $r = $installer.Install();" +
    "  $obj = [PSCustomObject]@{ installed=$toInstall.Count; resultCode=$r.ResultCode; rebootRequired=$r.RebootRequired };" +
    "  $obj | ConvertTo-Json -Compress" +
    "} catch { [PSCustomObject]@{ installed=0; error=$_.Exception.Message } | ConvertTo-Json -Compress }";

  const out = await ps(script);
  try {
    return JSON.parse(out || '{}');
  } catch {
    return { installed: 0, error: 'Could not parse Windows Update result.' };
  }
}

module.exports = {
  analyzeDrivers,
  searchDriverUpdates,
  installDriverUpdates,
  VENDOR_LINKS,
};
