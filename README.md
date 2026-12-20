# Browser Path Manager for LearnHarness (Beta — v0.3.1)

> **Status: Beta (`v0.3.1`)** — Built and verified for [`amosblomqvist/learnharness`](https://github.com/amosblomqvist/learnharness) **v0.9.3** (commit [`721c1c04`](https://github.com/amosblomqvist/learnharness/commit/721c1c04)). If you report an issue on a newer LearnHarness release, please include your LearnHarness version/commit.

Auto-detects installed Chromium-based browsers (**Brave**, **Vivaldi**, **Microsoft Edge**, **Opera**, **Chromium**, **Google Chrome**) on Linux, macOS, and Windows — or uses a custom executable path — and automatically sets `CHROME_PATH` for [LearnHarness](https://learnharness.ai)'s headless interactive demo verifier.

Keeps your LearnHarness checkout **100% vanilla** with zero startup-script or environment-variable edits required.

## Why This Exists

When running LearnHarness via Node/Next.js (outside the Electron desktop bundle), LearnHarness uses a local Chromium browser via `CHROME_PATH` to verify interactive HTML demos before showing them to you. If you use **Brave** (or Vivaldi, Edge, Snap/Flatpak Chromium, etc.) instead of Google Chrome, LearnHarness's default lookup paths won't find it unless you manually export `CHROME_PATH` every time you launch.

**Browser Path Manager** handles that automatically inside LearnHarness:
- **Zero-config auto-detection:** Enable the plugin once and it immediately finds Brave or another installed Chromium browser and sets `process.env.CHROME_PATH` in the running server.
- **Native Settings UI (`Settings → Browser Path Manager`):**
  - Live **Active / Not found** status badge and active executable path.
  - **Browser** selector (`Auto-detect`, every detected Chromium browser on your machine, or `Custom executable path…`).
  - **Test** button that safely probes the executable without a shell (`--version` on Linux/macOS, headless `--dump-dom about:blank` on Windows so no visible browser window pops up).
  - **Rescan** button if you install a browser while LearnHarness is running.
- **Clean deactivation:** Restores your original `CHROME_PATH` environment variable if you disable the plugin.

## Requirements & Tested Baseline

- LearnHarness **0.9.0** or newer (uses native `ctx.ui` settings controls).
- Built and verified against [`amosblomqvist/learnharness`](https://github.com/amosblomqvist/learnharness) **v0.9.3** (commit [`721c1c04`](https://github.com/amosblomqvist/learnharness/commit/721c1c04)).
- Any installed Chromium-based browser (Brave, Vivaldi, Edge, Opera, Chromium, or Google Chrome).
- For Option 1 (Prebuilt ZIP): `curl` and `unzip` (Linux/macOS) or PowerShell (Windows).
- For Option 2 (Build from source): `git`, Node.js 22+, and `npm`.

## Installation

Find your LearnHarness **Plugins directory** in LearnHarness under **Settings → Community plugins** (for a standard git clone in your home folder, it is `$HOME/learnharness/data/plugins`).

### Option 1: Install from a Prebuilt Release ZIP (Recommended — no build tools needed)

#### Linux / macOS

Set `PLUGINS_DIR` on the first line if your LearnHarness folder is in a different location, then copy and paste the entire block:

```bash
PLUGINS_DIR="$HOME/learnharness/data/plugins"
mkdir -p "$PLUGINS_DIR"
curl -fsSL "https://github.com/Tyler-Jay-Stevahn/learnharness-browser-path-manager/releases/download/v0.3.1/browser-path-manager-0.3.1.zip" -o /tmp/browser-path-manager.zip
rm -rf "$PLUGINS_DIR/browser-path-manager/dist"
unzip -qo /tmp/browser-path-manager.zip -d "$PLUGINS_DIR"
rm -f /tmp/browser-path-manager.zip
```

#### Windows (PowerShell)

```powershell
$PluginsDir = "$HOME\learnharness\data\plugins"
New-Item -ItemType Directory -Force -Path $PluginsDir | Out-Null
$ZipPath = Join-Path $env:TEMP "browser-path-manager.zip"
Invoke-WebRequest -Uri "https://github.com/Tyler-Jay-Stevahn/learnharness-browser-path-manager/releases/download/v0.3.1/browser-path-manager-0.3.1.zip" -OutFile $ZipPath
Remove-Item -Recurse -Force -ErrorAction SilentlyContinue (Join-Path $PluginsDir "browser-path-manager\dist")
Expand-Archive -Path $ZipPath -DestinationPath $PluginsDir -Force
Remove-Item -Force $ZipPath
```

### Option 2: Build and Install from Source

#### Linux / macOS

Set `PLUGINS_DIR` on the first line if your LearnHarness folder is in a different location, then copy and paste the entire block:

```bash
PLUGINS_DIR="$HOME/learnharness/data/plugins"
mkdir -p "$PLUGINS_DIR"
rm -rf /tmp/learnharness-browser-path-manager
git clone --branch v0.3.1 --depth 1 https://github.com/Tyler-Jay-Stevahn/learnharness-browser-path-manager.git /tmp/learnharness-browser-path-manager
cd /tmp/learnharness-browser-path-manager
npm ci
npm run install:local -- "$PLUGINS_DIR"
cd "$HOME"
rm -rf /tmp/learnharness-browser-path-manager
```

#### Windows (PowerShell)

```powershell
$PluginsDir = "$HOME\learnharness\data\plugins"
New-Item -ItemType Directory -Force -Path $PluginsDir | Out-Null
$BuildDir = Join-Path $env:TEMP "learnharness-browser-path-manager"
Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $BuildDir
git clone --branch v0.3.1 --depth 1 https://github.com/Tyler-Jay-Stevahn/learnharness-browser-path-manager.git $BuildDir
Push-Location $BuildDir
npm ci
npm run install:local -- "$PluginsDir"
Pop-Location
Remove-Item -Recurse -Force $BuildDir
```

### Enable and Verify

1. Open LearnHarness and go to **Settings → Community plugins**.
2. Enable **Community plugins** if it is off, click **Refresh**, and toggle **Browser Path Manager** on. *(If you are updating an already-loaded version, restart LearnHarness first.)*
3. Open **Settings → Browser Path Manager** — you should immediately see your detected browser (e.g. **Brave · `/usr/bin/brave-browser`**) marked **Active**.
4. Click **Test** to confirm LearnHarness can invoke the browser binary.

> **Note:** Upgrading the plugin replaces only `browser-path-manager/dist/` — your saved settings in `browser-path-manager/data/` are preserved.

## Packaging a Release ZIP (Maintainers)

```bash
npm run pack
```

This creates `release/browser-path-manager-<version>.zip` (structured as `browser-path-manager/dist/...` for LearnHarness's community plugin verifier) and prints its SHA-256 checksum.

## Credits & License

- **Created by:** Designed and implemented 100% by **Antigravity** (Google DeepMind).
- **Plugin license:** **MIT License** (see [LICENSE](LICENSE)).
- **Built for:** [LearnHarness](https://github.com/amosblomqvist/learnharness) (`v0.9.3`, commit `721c1c04`).
