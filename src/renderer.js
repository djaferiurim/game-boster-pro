'use strict';

const api = window.booster;

/* ---------- helpers ---------- */
function $(sel, root = document) {
  return root.querySelector(sel);
}
function el(tag, className, html) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (html != null) node.innerHTML = html;
  return node;
}
function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}
async function call(fn, statusEl, busyText) {
  if (statusEl) statusEl.textContent = busyText || 'Working…';
  const res = await fn();
  if (!res || res.ok === false) {
    const msg = res ? res.error : 'Unknown error';
    if (statusEl) statusEl.textContent = '⚠ ' + msg;
    throw new Error(msg);
  }
  return res.data;
}

/* ---------- tab navigation ---------- */
document.querySelectorAll('.nav-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
    btn.classList.add('active');
    $('#' + btn.dataset.tab).classList.add('active');
  });
});

/* ---------- dashboard ---------- */
async function loadSystem() {
  try {
    const info = await call(api.getSystemInfo);
    const gpu = (info.gpus && info.gpus[0]) || { name: 'No GPU detected' };
    const cards = $('#sysCards');
    cards.innerHTML = '';
    cards.append(
      makeCard('Processor', escapeHtml(info.cpu.model), `${info.cpu.cores} logical cores`),
      makeCard('Memory', `${info.memory.totalGb} GB`, `${info.memory.usedPct}% in use • ${info.memory.freeGb} GB free`),
      makeCard('Graphics', escapeHtml(gpu.name), gpu.vramGb ? `${gpu.vramGb} GB VRAM • driver ${escapeHtml(gpu.driverVersion || '?')}` : `driver ${escapeHtml(gpu.driverVersion || '?')}`),
      makeCard('Display', gpu.resolution || 'Unknown', gpu.refreshRate ? `${gpu.refreshRate} Hz` : ''),
      makeCard('Operating System', escapeHtml(info.os), escapeHtml(info.hostname))
    );
  } catch (e) {
    $('#sysCards').innerHTML = `<div class="card placeholder">⚠ ${escapeHtml(e.message)}</div>`;
  }
}
function makeCard(title, big, sub) {
  return el('div', 'card', `<h3>${title}</h3><div class="big">${big}</div><div class="sub">${sub || ''}</div>`);
}

/* ---------- BOOST NOW ---------- */
$('#bigBoost').addEventListener('click', async () => {
  const result = $('#boostResult');
  const btn = $('#bigBoost');
  btn.disabled = true;
  btn.textContent = 'Boosting…';
  result.hidden = false;
  result.innerHTML = '<h3>Running optimization…</h3>';
  try {
    const data = await call(api.runBoost);
    const s = data.summary;
    result.innerHTML =
      `<h3>✅ Boost complete</h3>
       <ul>
         <li>Power plan: <b>${escapeHtml(data.power.plan || (data.power.applied ? 'High performance' : 'unchanged'))}</b></li>
         <li>Background apps closed: <b>${s.processesClosed}</b> (~${s.ramFreedMb} MB RAM)</li>
         <li>Temp files removed: <b>${s.tempDeleted}</b> (~${s.tempFreedMb} MB)</li>
       </ul>`;
    loadSystem();
  } catch (e) {
    result.innerHTML = `<h3>⚠ Boost failed</h3><p>${escapeHtml(e.message)}</p>`;
  } finally {
    btn.disabled = false;
    btn.textContent = '🚀 BOOST NOW';
  }
});

/* ---------- optimize tab ---------- */
$('#btnPower').addEventListener('click', async () => {
  const data = await call(api.setPower, $('#optimizeStatus'), 'Applying power plan…');
  $('#optimizeStatus').textContent = data.applied
    ? `✅ Power plan set to ${data.plan}.`
    : `⚠ Could not change power plan: ${data.error || ''}`;
});
$('#btnRestorePower').addEventListener('click', async () => {
  const data = await call(api.restorePower, $('#optimizeStatus'), 'Restoring default power plan…');
  $('#optimizeStatus').textContent = data.applied
    ? `✅ Power plan restored to ${data.plan}.`
    : `⚠ Could not restore power plan: ${data.error || ''}`;
});
$('#btnTemp').addEventListener('click', async () => {
  const data = await call(api.clearTemp, $('#optimizeStatus'), 'Clearing temp files…');
  $('#optimizeStatus').textContent = `✅ Removed ${data.deleted} items (~${data.freedMb} MB).`;
});
$('#btnCloseAll').addEventListener('click', async () => {
  const data = await call(api.closeAll, $('#optimizeStatus'), 'Closing background apps…');
  const closed = data.filter((d) => d.stopped).length;
  $('#optimizeStatus').textContent = `✅ Closed ${closed} background app(s).`;
  loadProcesses();
});
$('#btnRefreshProcs').addEventListener('click', loadProcesses);

async function loadProcesses() {
  const tbody = $('#procTable tbody');
  tbody.innerHTML = '<tr><td colspan="4" class="muted">Scanning…</td></tr>';
  try {
    const procs = await call(api.listProcesses);
    if (!procs.length) {
      tbody.innerHTML = '<tr><td colspan="4" class="muted">No known background bloat running. 👍</td></tr>';
      return;
    }
    tbody.innerHTML = '';
    procs.forEach((p) => {
      const tr = el('tr');
      tr.innerHTML =
        `<td>${escapeHtml(p.name)}</td><td>${p.count}</td><td>${p.memMb}</td>` +
        `<td><button class="kill-btn" data-name="${escapeHtml(p.name)}">Close</button></td>`;
      tbody.append(tr);
    });
    tbody.querySelectorAll('.kill-btn').forEach((b) => {
      b.addEventListener('click', async () => {
        await call(() => api.closeOne(b.dataset.name), $('#optimizeStatus'), 'Closing…');
        $('#optimizeStatus').textContent = `✅ Closed ${b.dataset.name}.`;
        loadProcesses();
      });
    });
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="4" class="muted">⚠ ${escapeHtml(e.message)}</td></tr>`;
  }
}

/* ---------- drivers tab ---------- */
$('#btnAnalyzeDrivers').addEventListener('click', async () => {
  const list = await call(api.analyzeDrivers, $('#driverStatus'), 'Analyzing drivers…');
  $('#driverStatus').textContent = `Found ${list.length} display adapter(s).`;
  const container = $('#driverList');
  container.innerHTML = '';
  list.forEach((d) => {
    const tag = d.outdated ? '<span class="tag warn">Update recommended</span>'
      : d.ageDays == null ? '<span class="tag unknown">Unknown age</span>'
      : '<span class="tag ok">Up to date</span>';
    const card = el('div', 'glass',
      `<div class="title">${escapeHtml(d.name)} ${tag}</div>
       <div class="sub muted">Vendor: ${escapeHtml(d.vendor)} • Version: ${escapeHtml(d.driverVersion)} • Date: ${escapeHtml(d.driverDate)}${d.ageDays != null ? ` • ${d.ageDays} days old` : ''}</div>
       <div class="row-actions" style="margin-top:12px;">
         <button class="action link" data-url="${escapeHtml(d.officialUrl)}">Open official ${escapeHtml(d.vendor)} downloads</button>
       </div>`
    );
    card.querySelector('.link').addEventListener('click', (e) => {
      api.openOfficial(e.target.dataset.url);
    });
    container.append(card);
  });
});

$('#btnSearchDrivers').addEventListener('click', async () => {
  const updates = await call(api.searchDriverUpdates, $('#driverStatus'), 'Searching Windows Update…');
  const box = $('#driverUpdates');
  box.innerHTML = '';
  if (!updates.length) {
    $('#driverStatus').textContent = '✅ No driver updates pending in Windows Update.';
    return;
  }
  $('#driverStatus').textContent = `Found ${updates.length} driver update(s) in Windows Update.`;
  updates.forEach((u) => {
    box.append(el('div', 'glass',
      `<div class="title">${escapeHtml(u.title)}</div>
       <div class="sub muted">${escapeHtml(u.manufacturer)} ${u.driverClass ? '• ' + escapeHtml(u.driverClass) : ''}</div>`));
  });
});

$('#btnInstallDrivers').addEventListener('click', async () => {
  const data = await call(api.installDriverUpdates, $('#driverStatus'), 'Downloading & installing via Windows Update…');
  if (data.error) {
    $('#driverStatus').textContent = `⚠ ${data.error} (try running the app as Administrator)`;
  } else if (data.installed === 0) {
    $('#driverStatus').textContent = data.message || '✅ No driver updates to install.';
  } else {
    $('#driverStatus').textContent =
      `✅ Installed ${data.installed} driver update(s).` +
      (data.rebootRequired ? ' A restart is required.' : '');
  }
});

/* ---------- games tab ---------- */
$('#btnDetectGames').addEventListener('click', async () => {
  const data = await call(api.detectGames, $('#gameStatus'), 'Scanning for installed games…');
  const list = $('#gameList');
  list.innerHTML = '';
  $('#gameStatus').textContent =
    `System tier: ${data.tier.toUpperCase()} • ${data.games.length} known game(s) detected.`;
  if (!data.games.length) {
    list.innerHTML = '<div class="glass muted">No recognized games found in common locations. Add games to Steam or Program Files.</div>';
    return;
  }
  data.games.forEach((g) => {
    const r = g.recommended;
    const settings = [
      ['Preset', r.preset], ['Resolution', r.resolution], ['Textures', r.textures],
      ['Shadows', r.shadows], ['Anti-Aliasing', r.antiAliasing], ['V-Sync', r.vsync],
      ['FPS Cap', r.fpsCap], ['Render Scale', r.renderScale],
    ].map(([k, v]) => `<div class="setting"><div class="k">${k}</div><div class="v">${escapeHtml(v)}</div></div>`).join('');
    list.append(el('div', 'glass',
      `<div class="title">${escapeHtml(g.name)} <span class="tag ok">${escapeHtml(g.source)}</span></div>
       <div class="settings-grid">${settings}</div>
       <div class="sub muted" style="margin-top:10px;">💡 ${escapeHtml(r.notes)}</div>`));
  });
});

/* ---------- live monitor ---------- */
let monTimer = null;

function setRing(ringId, valId, pct, label, color) {
  const ring = $('#' + ringId);
  const val = $('#' + valId);
  if (pct == null) {
    ring.style.setProperty('--pct', 0);
    val.textContent = 'N/A';
    val.style.fontSize = '18px';
    return;
  }
  ring.style.setProperty('--pct', pct);
  ring.style.setProperty('--color', color);
  val.style.fontSize = '30px';
  val.textContent = label != null ? label : pct + '%';
}

// Color shifts green -> orange -> red as load rises.
function loadColor(pct) {
  if (pct == null) return 'var(--muted)';
  if (pct < 60) return 'var(--accent-2)';
  if (pct < 85) return 'var(--warn)';
  return 'var(--danger)';
}

async function tickMonitor() {
  try {
    const m = await call(api.sampleMetrics);
    setRing('ringCpu', 'cpuVal', m.cpuPct, m.cpuPct + '%', loadColor(m.cpuPct));
    setRing('ringGpu', 'gpuVal', m.gpuPct, m.gpuPct == null ? null : m.gpuPct + '%', loadColor(m.gpuPct));
    setRing('ringRam', 'ramVal', m.ram.pct, m.ram.pct + '%', loadColor(m.ram.pct));
    $('#monStatus').textContent =
      `RAM ${m.ram.usedGb} / ${m.ram.totalGb} GB` +
      (m.gpuPct == null ? ' • GPU counters unavailable on this system' : '');
  } catch (e) {
    $('#monStatus').textContent = '⚠ ' + e.message;
    stopMonitor();
  }
}

function startMonitor() {
  if (monTimer) return;
  $('#monStatus').textContent = 'Monitoring…';
  tickMonitor();
  monTimer = setInterval(tickMonitor, 1500);
}
function stopMonitor() {
  if (monTimer) {
    clearInterval(monTimer);
    monTimer = null;
  }
  $('#monStatus').textContent = 'Stopped.';
}

$('#btnMonStart').addEventListener('click', startMonitor);
$('#btnMonStop').addEventListener('click', stopMonitor);

// Auto-stop polling when leaving the Monitor tab to save resources.
document.querySelectorAll('.nav-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (btn.dataset.tab !== 'monitor') stopMonitor();
  });
});

/* ---------- settings ---------- */
async function loadStartupState() {
  try {
    const data = await call(api.getStartup);
    $('#startupToggle').checked = !!data.enabled;
  } catch {
    /* leave default unchecked */
  }
}
$('#startupToggle').addEventListener('change', async (e) => {
  const enabled = e.target.checked;
  try {
    await call(() => api.setStartup(enabled), $('#settingsStatus'), 'Updating…');
    $('#settingsStatus').textContent = enabled
      ? '✅ Game Booster will launch on Windows startup (minimized to tray).'
      : '✅ Startup launch disabled.';
  } catch (err) {
    e.target.checked = !enabled;
    $('#settingsStatus').textContent = '⚠ ' + err.message;
  }
});

/* ---------- updates ---------- */
async function loadVersion() {
  try {
    const data = await call(api.appVersion);
    $('#updateInfo').textContent = 'Version ' + data.version;
  } catch {
    /* ignore */
  }
}

function renderUpdateStatus(s) {
  const dl = $('#btnDownloadUpdate');
  const inst = $('#btnInstallUpdate');
  const status = $('#updateStatus');
  dl.hidden = true;
  inst.hidden = true;
  switch (s.state) {
    case 'checking':
      status.textContent = 'Checking for updates…';
      break;
    case 'available':
      status.textContent = `Update ${s.version} available.`;
      dl.hidden = false;
      break;
    case 'downloading':
      status.textContent = `Downloading… ${s.percent != null ? s.percent + '%' : ''}`;
      break;
    case 'downloaded':
      status.textContent = `Update ${s.version} ready to install.`;
      inst.hidden = false;
      break;
    case 'not-available':
      status.textContent = '✅ You are on the latest version.';
      break;
    case 'disabled':
      status.textContent = 'ℹ ' + (s.reason || 'Updates run only in the installed app.');
      break;
    case 'error':
      status.textContent = '⚠ ' + (s.message || 'Update error.');
      break;
    default:
      status.textContent = '';
  }
}

$('#btnCheckUpdate').addEventListener('click', async () => {
  const s = await call(api.checkUpdate);
  renderUpdateStatus(s);
});
$('#btnDownloadUpdate').addEventListener('click', () => api.downloadUpdate());
$('#btnInstallUpdate').addEventListener('click', () => api.installUpdate());

// Live status pushed from the main process.
api.onUpdateStatus(renderUpdateStatus);

/* ---------- init ---------- */
loadSystem();
loadStartupState();
loadVersion();