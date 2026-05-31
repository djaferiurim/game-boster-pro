# Releasing & Auto-Updates

Game Booster uses **electron-updater** with **GitHub Releases**. When you publish
a new release, installed copies detect it (Settings → Updates, or automatically a
few seconds after launch) and can download + install it.

---

## 1. One-time setup

### 1.1 Point the app at your GitHub repo

In [package.json](../package.json), under `build.publish`, replace the
placeholder:

```jsonc
"publish": [
  {
    "provider": "github",
    "owner": "YOUR_GITHUB_USERNAME",   // <- your GitHub user/org
    "repo": "game-booster"             // <- your repo name
  }
]
```

Create that repository on GitHub and push this project to it.

### 1.2 Create a GitHub token (for publishing)

electron-builder needs a token to upload release assets:

1. GitHub → **Settings → Developer settings → Personal access tokens →
   Tokens (classic)**.
2. Generate a token with the **`repo`** scope.
3. In your terminal, set it before publishing (do **not** commit it):

```powershell
$env:GH_TOKEN = "ghp_xxxxxxxxxxxxxxxxxxxx"
```

---

## 2. Cut a release

1. Bump the version in [package.json](../package.json) (e.g. `1.0.0` → `1.0.1`).
   electron-updater compares this against the latest GitHub release.
2. Publish:

```powershell
$env:GH_TOKEN = "ghp_xxxxxxxxxxxxxxxxxxxx"
& "C:\Program Files\nodejs\npm.cmd" run publish
```

This builds the installer **and** uploads these assets to a GitHub release
(created as a draft):

- `Game Booster Setup <version>.exe` — the installer
- `latest.yml` — the manifest electron-updater reads to detect updates
- `*.blockmap` — enables efficient differential downloads

3. On GitHub, open the draft release and click **Publish release**.

That's it — existing installs will now see the update.

> **Note:** The `winCodeSign` extraction issue documented in the README applies
> here too. If `npm run publish` fails extracting `winCodeSign-2.6.0.7z`,
> pre-extract it once into
> `%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\winCodeSign-2.6.0`
> (see README), then re-run.

---

## 3. Code signing (recommended for distribution)

Unsigned installers trigger a **Windows SmartScreen** "unknown publisher"
warning. Signing removes it and is strongly recommended if you share the app.

### 3.1 Get a certificate

Options, cheapest first:

| Type | Cost | SmartScreen | Notes |
|------|------|-------------|-------|
| Self-signed | Free | ❌ Still warns | Only good for testing on your own PC |
| **OV** (Organization Validation) | ~$200–400/yr | ⚠️ Warns until reputation builds | Standard `.pfx` file |
| **EV** (Extended Validation) | ~$300–600/yr | ✅ Instant trust | Ships on a hardware token / HSM |

Buy from a CA such as DigiCert, Sectigo, SSL.com, or Certum (Certum offers
budget options for individual open-source developers).

### 3.2 Sign automatically with electron-builder

For a standard `.pfx` (OV) certificate, set these **environment variables**
before building — electron-builder picks them up automatically:

```powershell
$env:CSC_LINK = "C:\path\to\certificate.pfx"   # path or base64 of the .pfx
$env:CSC_KEY_PASSWORD = "your-pfx-password"
& "C:\Program Files\nodejs\npm.cmd" run publish
```

You can also add Windows-specific options to `build.win` in package.json:

```jsonc
"win": {
  "icon": "assets/icon.png",
  "signtoolOptions": {
    "publisherName": "Your Name or Company",
    "rfc3161TimeStampServer": "http://timestamp.digicert.com"
  },
  "target": [{ "target": "nsis", "arch": ["x64"] }]
}
```

> ⚠️ **Never commit** your `.pfx`, its password, or `GH_TOKEN`. Keep them in
> environment variables or a secrets manager. They're already covered by the
> `node_modules`/build ignores, but double-check before pushing.

### 3.3 EV certificates (hardware token)

EV certs live on a USB token / cloud HSM and can't be exported as a `.pfx`.
You'll typically use the vendor's signing tool or a cloud signing service
(e.g. SSL.com eSigner, DigiCert KeyLocker). Configure electron-builder's
`sign` hook to call that tool. See:
https://www.electron.build/code-signing

---

## 4. How updates behave for users

- A few seconds after launch the app **quietly checks** GitHub. If an update
  exists, it offers to download (a small dialog).
- Users can also go to **Settings → Updates → Check for Updates**.
- After download, **Restart & Install** applies it. If they don't, it installs
  automatically on next quit (`autoInstallOnAppQuit`).
- In dev (`npm start`) updates are **disabled** by design — they only run in the
  installed/packaged app.

---

## 5. Quick reference

```powershell
# Build a local installer (no upload)
& "C:\Program Files\nodejs\npm.cmd" run dist

# Build + upload to GitHub Releases (draft)
$env:GH_TOKEN = "ghp_..."
& "C:\Program Files\nodejs\npm.cmd" run publish

# With signing
$env:CSC_LINK = "C:\path\cert.pfx"; $env:CSC_KEY_PASSWORD = "pw"
& "C:\Program Files\nodejs\npm.cmd" run publish
```
