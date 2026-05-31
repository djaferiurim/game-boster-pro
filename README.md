# ⚡ Game Booster (Windows)

A desktop game booster built with **Electron**. It optimizes your PC for gaming,
detects your GPU drivers, updates them safely, and recommends the best in-game
settings based on your hardware.

## Features

- **Dashboard** — live CPU, RAM, GPU, display and OS overview.
- **BOOST NOW** — one click to: apply the High Performance power plan, close
  known background bloat (Discord/Spotify/OneDrive/…), and clear temp files.
- **Optimize** — granular control: switch power plan, clear temp, list & close
  individual background apps and see the RAM each is using.
- **Drivers** — detect installed GPU drivers, flag outdated ones, search and
  install driver updates through **Windows Update**, and open the correct
  **official** NVIDIA / AMD / Intel download page.
- **Games** — scan Steam libraries + common folders for installed games and get
  per-game recommended graphics settings tuned to your detected hardware tier.

## Safety & design notes

- **Drivers are never pulled from random URLs.** Automated updates come from
  Microsoft's signed **Windows Update** servers. The app also links you to the
  official vendor page for manual installs. This avoids the malware/bricking
  risk of executing arbitrary downloaded driver `.exe` files.
- The process killer uses a **whitelist of known background apps** and a
  **protected-process guard**, so core Windows processes are never touched.
- All PowerShell commands are static (defined in code), and any value coming
  from the UI (e.g. a process name) is **validated** before use to prevent
  command injection.
- Renderer runs with `contextIsolation` on and `nodeIntegration` off; it talks
  to the system only through a small, explicit preload API.

## Requirements

- Windows 10 / 11
- [Node.js](https://nodejs.org/) 18+ (includes npm)

## Setup & run

```powershell
cd "c:\Users\udjaf\Desktop\game boster"
npm install
npm start
```

### Installing driver updates / changing power plan

Some actions need elevation. To enable **Install Updates** on the Drivers tab
and guarantee the power-plan change applies, launch your terminal **as
Administrator** before `npm start`.

## Project structure

```
game boster/
├─ main.js            # Electron main process + IPC handlers
├─ preload.js         # Secure bridge exposed to the UI
├─ package.json
├─ lib/
│  ├─ util.js         # PowerShell runner + JSON helpers
│  ├─ system.js       # CPU/RAM/GPU/OS detection
│  ├─ optimize.js     # Power plan, temp cleanup, process control
│  ├─ drivers.js      # Driver analysis + Windows Update integration
│  └─ games.js        # Game detection + settings recommendation engine
└─ src/
   ├─ index.html      # UI
   ├─ styles.css      # Styling
   └─ renderer.js     # UI logic
```

## Disclaimer

This tool changes system settings (power plan, temp files, running processes)
and can install drivers. Review actions before running. Clearing temp files and
closing apps is safe and reversible (apps can be reopened), but always save your
work first.
