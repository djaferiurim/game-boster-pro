'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Known game profiles. `match` strings are matched (case-insensitive) against
 * detected folder/executable names. `vsync`/`settings` are tuned per tier later.
 */
const GAME_PROFILES = [
  { id: 'valorant', name: 'VALORANT', match: ['valorant'], gpuWeight: 'light' },
  { id: 'cs2', name: 'Counter-Strike 2', match: ['counter-strike', 'cs2', 'csgo'], gpuWeight: 'light' },
  { id: 'fortnite', name: 'Fortnite', match: ['fortnite'], gpuWeight: 'medium' },
  { id: 'apex', name: 'Apex Legends', match: ['apex'], gpuWeight: 'medium' },
  { id: 'lol', name: 'League of Legends', match: ['league of legends', 'riot games'], gpuWeight: 'light' },
  { id: 'gtav', name: 'Grand Theft Auto V', match: ['grand theft auto', 'gta'], gpuWeight: 'heavy' },
  { id: 'cyberpunk', name: 'Cyberpunk 2077', match: ['cyberpunk'], gpuWeight: 'heavy' },
  { id: 'witcher3', name: 'The Witcher 3', match: ['witcher 3', 'the witcher'], gpuWeight: 'heavy' },
  { id: 'eldenring', name: 'Elden Ring', match: ['elden ring'], gpuWeight: 'heavy' },
  { id: 'warzone', name: 'Call of Duty: Warzone', match: ['call of duty', 'warzone', 'modern warfare'], gpuWeight: 'heavy' },
  { id: 'minecraft', name: 'Minecraft', match: ['minecraft'], gpuWeight: 'light' },
  { id: 'rdr2', name: 'Red Dead Redemption 2', match: ['red dead'], gpuWeight: 'heavy' },
  { id: 'pubg', name: 'PUBG', match: ['pubg', 'playerunknown'], gpuWeight: 'medium' },
  { id: 'overwatch', name: 'Overwatch 2', match: ['overwatch'], gpuWeight: 'medium' },
  { id: 'dota2', name: 'Dota 2', match: ['dota 2'], gpuWeight: 'medium' },
];

/** Compute a rough performance tier from system specs. */
function computeTier(system) {
  let score = 0;
  const gpu = (system.gpus && system.gpus[0]) || {};
  const name = (gpu.name || '').toLowerCase();
  const vram = gpu.vramGb || 0;

  // GPU heuristic
  if (/rtx\s?40|rx\s?7\d00|rtx\s?4080|rtx\s?4090/.test(name)) score += 4;
  else if (/rtx\s?30|rtx\s?20|rx\s?6\d00|rx\s?5\d00/.test(name)) score += 3;
  else if (/gtx\s?16|gtx\s?10|rx\s?5\d0/.test(name)) score += 2;
  else if (/intel|uhd|iris|vega/.test(name)) score += 1;
  else score += 2;

  // VRAM
  if (vram >= 10) score += 2;
  else if (vram >= 6) score += 1;

  // RAM
  const ram = system.memory ? system.memory.totalGb : 0;
  if (ram >= 32) score += 2;
  else if (ram >= 16) score += 1;

  // CPU cores
  const cores = system.cpu ? system.cpu.cores : 0;
  if (cores >= 12) score += 2;
  else if (cores >= 6) score += 1;

  if (score >= 9) return 'ultra';
  if (score >= 6) return 'high';
  if (score >= 4) return 'medium';
  return 'low';
}

/** Map a tier + game weight to concrete recommended settings. */
function recommendSettings(tier, gpuWeight) {
  const base = {
    low: {
      preset: 'Low',
      resolution: '1080p (or native, lower if needed)',
      textures: 'Low',
      shadows: 'Low',
      antiAliasing: 'Off / FXAA',
      vsync: 'Off',
      fpsCap: '60',
      renderScale: '80–100%',
      notes: 'Prioritize frame rate. Disable motion blur and post-processing.',
    },
    medium: {
      preset: 'Medium',
      resolution: '1080p native',
      textures: 'Medium',
      shadows: 'Medium',
      antiAliasing: 'FXAA / low TAA',
      vsync: 'Off (use in-game frame cap)',
      fpsCap: '120',
      renderScale: '100%',
      notes: 'Balanced visuals and smoothness. Keep shadows medium for FPS.',
    },
    high: {
      preset: 'High',
      resolution: '1080p / 1440p native',
      textures: 'High',
      shadows: 'High',
      antiAliasing: 'TAA',
      vsync: 'Off (G-Sync/FreeSync if available)',
      fpsCap: '144',
      renderScale: '100%',
      notes: 'Enable DLSS/FSR Quality if the game supports it for free FPS.',
    },
    ultra: {
      preset: 'Ultra',
      resolution: '1440p / 4K native',
      textures: 'Ultra',
      shadows: 'Ultra',
      antiAliasing: 'TAA / DLAA',
      vsync: 'Off (G-Sync/FreeSync)',
      fpsCap: 'Unlimited / monitor Hz',
      renderScale: '100%',
      notes: 'Use DLSS/FSR Quality + Ray Tracing if you have an RTX/RX 6000+.',
    },
  };

  const profile = { ...base[tier] };

  // Heavy games: step shadows/AA down one notch to protect FPS on lower tiers.
  if (gpuWeight === 'heavy' && (tier === 'low' || tier === 'medium')) {
    profile.shadows = 'Low';
    profile.preset = tier === 'low' ? 'Lowest' : 'Low–Medium';
    profile.notes += ' This is a demanding title — lower volumetrics/foliage too.';
  }
  // Light/competitive games: push for max FPS regardless of tier.
  if (gpuWeight === 'light') {
    profile.notes += ' Competitive title: prioritize high, stable FPS over visuals.';
  }

  return profile;
}

/** Scan Steam libraries (libraryfolders.vdf) for installed app manifests. */
function scanSteam() {
  const found = [];
  const steamRoots = [
    'C:\\Program Files (x86)\\Steam',
    'C:\\Program Files\\Steam',
  ];

  for (const root of steamRoots) {
    const vdf = path.join(root, 'steamapps', 'libraryfolders.vdf');
    const libs = new Set([path.join(root, 'steamapps')]);
    try {
      if (fs.existsSync(vdf)) {
        const content = fs.readFileSync(vdf, 'utf8');
        const pathRegex = /"path"\s+"([^"]+)"/g;
        let m;
        while ((m = pathRegex.exec(content)) !== null) {
          libs.add(path.join(m[1].replace(/\\\\/g, '\\'), 'steamapps'));
        }
      }
    } catch {
      /* ignore unreadable library file */
    }

    for (const lib of libs) {
      try {
        if (!fs.existsSync(lib)) continue;
        for (const file of fs.readdirSync(lib)) {
          if (file.startsWith('appmanifest_') && file.endsWith('.acf')) {
            try {
              const acf = fs.readFileSync(path.join(lib, file), 'utf8');
              const nameMatch = acf.match(/"name"\s+"([^"]+)"/);
              if (nameMatch) found.push({ name: nameMatch[1], source: 'Steam' });
            } catch {
              /* skip */
            }
          }
        }
      } catch {
        /* skip */
      }
    }
  }
  return found;
}

/** Scan common install directories for known game folders. */
function scanFolders() {
  const found = [];
  const dirs = [
    'C:\\Program Files',
    'C:\\Program Files (x86)',
    'C:\\Riot Games',
    'C:\\Games',
    path.join(process.env.LOCALAPPDATA || '', 'Programs'),
  ];
  for (const dir of dirs) {
    try {
      if (!dir || !fs.existsSync(dir)) continue;
      for (const entry of fs.readdirSync(dir)) {
        found.push({ name: entry, source: 'Folder' });
      }
    } catch {
      /* skip */
    }
  }
  return found;
}

/**
 * Detect installed games and produce per-game recommended settings for the
 * given system. Returns a de-duplicated list of recognized games.
 */
function detectGames(system) {
  const tier = computeTier(system);
  const raw = [...scanSteam(), ...scanFolders()];
  const matched = new Map();

  for (const item of raw) {
    const lower = item.name.toLowerCase();
    for (const profile of GAME_PROFILES) {
      if (profile.match.some((m) => lower.includes(m))) {
        if (!matched.has(profile.id)) {
          matched.set(profile.id, {
            id: profile.id,
            name: profile.name,
            source: item.source,
            detectedAs: item.name,
            recommended: recommendSettings(tier, profile.gpuWeight),
          });
        }
      }
    }
  }

  return { tier, games: Array.from(matched.values()) };
}

module.exports = { detectGames, computeTier, recommendSettings, GAME_PROFILES };
