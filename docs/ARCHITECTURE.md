# Vanta Client — Architecture

_Started 2026-12-16._

Vanta Client is two programs that work together:

1. **Vanta Launcher**: a Windows desktop app (Electron + TypeScript + React). It handles instances, installing Minecraft and loaders, Microsoft accounts, Modrinth, screenshots, skins, Bedrock, settings and the Wi-Fi mode.
2. **Vanta in-game client**: a Fabric mod (`vanta`, Java). It provides the in-game menu, the Right Shift HUD editor, the HUD modules and changes to the vanilla HUD. The launcher installs it into the instances it supports.

## Why this stack

| Option | Verdict |
|---|---|
| Tauri (Rust + web UI) | Smallest runtime, but the PC has no Rust or MSVC Build Tools (~6 GB admin install). Rejected for now; the renderer code would port over unchanged. |
| **Electron + TS + React** | **Chosen.** Needs only Node (portable, no admin). It renders WebP and Markdown out of the box (Modrinth icons and descriptions), and has DPAPI-backed `safeStorage` for tokens. Feather and Lunar use the same base. The launcher hides to the tray while the game runs to keep its overhead low. |
| JavaFX | No WebP, weak HTML for mod pages, harder to make look premium. |

The in-game client has to be Java: it is a Minecraft mod.

## Repository layout

```
vanta-client/
  src/main/            Electron main process: every launcher service (Node)
    core/              paths, http, download queue (SHA-1 verified), safe paths, zip, logging, events
    minecraft/         Mojang version manifest, version JSON merge, rules, install, launch args
    java/              Java detection + Mojang java-runtime downloads
    loaders/           Fabric, Quilt-free; Forge + NeoForge via their official installers
    instances/         instance store (instance.json), create/duplicate/delete/rename/icon
    modrinth/          API client, compatible-version resolver, dependency resolver, .mrpack import
    auth/              Microsoft device-code OAuth -> XBL -> XSTS -> Minecraft; encrypted token store
    skins/             skin/cape presets, official skin upload, cape switch
    screenshots/       discovery across instances (+ Bedrock), thumbnails, actions
    network/           Wi-Fi mode: helper install, IPC with helper, status, log
    bedrock/           detection, launch via the official minecraft: URI, options.txt profiles
    performance/       profiles, recommended mods, lightweight launcher-side monitor
    settings/          settings store
    ipc.ts             typed IPC surface (single source of truth: src/shared/api.ts)
  src/preload/         contextBridge exposing window.vanta (typed)
  src/renderer/        React UI
  src/shared/          types shared by main + renderer
  helper/              Vanta Network Helper (PowerShell, runs as SYSTEM after one UAC prompt)
  mod/                 Fabric mod (Gradle, Java 21, Minecraft 1.21.11)
  docs/                this file, ROADMAP.md, SETUP.md
  tests/               vitest unit + integration tests
```

## Data on disk

Everything goes under `%APPDATA%\VantaClient` by default. The user can move it under Settings → Storage. Nothing about the developer's PC is hardcoded.

```
VantaClient/
  settings.json
  accounts.dat              Account refresh tokens, encrypted with Electron safeStorage (Windows DPAPI, per-user)
  meta/versions/<id>/       version JSON + client jar
  meta/libraries/           shared Maven-layout library store
  meta/assets/              objects + indexes (shared)
  meta/runtimes/<component> Mojang Java runtimes
  meta/installers/          Forge/NeoForge installer workspace
  instances/<id>/instance.json
  instances/<id>/minecraft/ game dir (mods, config, saves, screenshots, logs)
  cache/thumbs/             screenshot thumbnails
  skins/                    local skin + cape presets
  logs/launcher.log
```

## Key flows

**Install (vanilla):** version manifest v2 → version JSON (SHA-1 checked) → client jar → libraries, with rules evaluated for windows/x64 → asset index → objects (concurrent and SHA-1 verified, files already present are skipped) → natives, extracted for versions before 1.19 that ship classifier natives.

**Loaders:**
- Fabric: meta.fabricmc.net profile JSON (`inheritsFrom`), then its libraries from maven.fabricmc.net.
- Forge and NeoForge: the official installer jar is downloaded from their official maven, its SHA-1 checked against the maven `.sha1`, and run headless as `--installClient` into a sandbox directory with the right Java. The resulting version JSON is merged.

**Launch:** merge the `inheritsFrom` chain → pick Java (the instance override, else the Mojang runtime for `javaVersion.component`) → build the classpath, JVM and game args (both the modern `arguments` and the legacy `minecraftArguments`) → spawn detached from the shell with stdout piped to the console view → watch the process. Exit code, plus `crash-reports/` and `hs_err_pid*` scanning, decides crash vs clean exit.

**Auth:** OAuth 2.0 device code with Microsoft identity (consumers tenant, `XboxLive.signin offline_access`). The user signs in on microsoft.com in their own browser; Vanta never sees the password. Then Xbox Live user token → XSTS (`rp://api.minecraftservices.com/`) → `login_with_xbox` → entitlements check (`/entitlements/mcstore`) → profile. Refresh tokens are stored encrypted, and access tokens are refreshed before launch. **Needs an Azure app client ID approved for the Minecraft API** (see SETUP.md). The client ID is public, not a secret.

**Wi-Fi mode** (the existing optimiser, see below).

## Wi-Fi mode

What the existing optimiser does (checked 2026-12-16): Windows' WLAN AutoConfig runs background scans that cause 3-5 s bursts of 300-500 ms ping on many adapters. While a Minecraft client runs, it runs `netsh wlan set autoconfig enabled=no interface=<wifi>`. If Wi-Fi drops it turns autoconfig back on so Windows reconnects, then off again. When Minecraft closes it turns autoconfig back on. That needs admin. It is installed as a SYSTEM scheduled task ("Minecraft Wi-Fi auto mode") that polls every 3 s and matches Java clients by command line. It does not touch any other network setting. The Realtek driver power-save registry tweaks were a separate, one-off, adapter-specific fix. They are **not** part of Wi-Fi mode, and Vanta does not touch them.

Vanta integration:
- **Vanta Network Helper** (`helper/vanta-network-helper.ps1`): the same logic, installed once with a single UAC prompt to `C:\Program Files\VantaClient\NetworkHelper` (admin-only writable) as a SYSTEM task that starts at boot. The launcher never runs as admin.
- Launcher → helper: when Vanta launches the game it writes `%ProgramData%\VantaClient\network\sessions\<pid>.json`. That folder is created by the helper, and users may only create files there. The helper picks the file up with a FileSystemWatcher, plus a slow 5 s safety poll. It checks that the PID really is a java/javaw Minecraft client before acting, and turns scans off. It turns them back on when the last session process exits. Stale files are cleaned up.
- Modes: "Vanta games only" (default) or "Any Minecraft client" (the old behaviour: other launchers and Bedrock too).
- Safety: on helper start, scans are always restored unless a tracked game is running. There is a "Restore Wi-Fi now" button. Every action is logged to `%ProgramData%\VantaClient\network\helper.log` and shown in Settings → Network. A disabled helper does nothing. The legacy "Minecraft Wi-Fi auto mode" task is detected, and Vanta offers to replace it so two watchers don't fight.
- No ping figures are faked: the launcher status shows the helper state; in game the Ping HUD reads the real server latency.

## In-game client (Fabric mod)

- Target: Minecraft 1.21.11 + Fabric Loader ≥ 0.17. It does not need Fabric API: input and rendering use mixins, so it can drop into any Fabric 1.21.11 instance.
- Right Shift opens the Vanta menu (HUD editor, modules, settings, performance, screenshots folder, account info).
- HUD framework: `HudModule` (id, settings, `render(ctx, x, y, scale)`, `measure()`), `HudLayout` (anchor + offset as a fraction of the screen, scale, colours, background, border, shadow), JSON config at `<gamedir>/config/vanta/hud.json`, or a global path passed by the launcher with `-Dvanta.config=`.
- Vanilla HUD: boss bar, scoreboard sidebar, action bar, hotbar and title get offset, scale and opacity through a pose push in mixins around the vanilla render calls. Elements are only listed once that is implemented.

- Keys and mouse buttons: only through `util/Keys`. Minecraft 26.x (SDL) numbers them differently from 1.21.x (GLFW).
- Self-test: `VANTA_SELFTEST_MODE=menus npx electron . --selftest=ingame:fabric:<version>` presses every menu button, sends Right Shift and clicks through Minecraft's own input handlers, saves pictures, and fails on any `PROBLEM` line.
- Benchmarks (`mod-bench/`): `-Dvantabench.ab` switches Boost parts within one run, `-Dvantabench.slow=<ms>` records what the render thread did in every slow frame, `-Dvantabench.soak=<s>` runs a long session (new terrain, Nether, rejoin) and writes ping, FPS and memory every 10 s.

## Security rules

- Every download comes from an official host (Mojang `*.mojang.com` / `*.minecraft.net`, `maven.fabricmc.net`, `meta.fabricmc.net`, `maven.minecraftforge.net`, `maven.neoforged.net`, Modrinth `cdn.modrinth.com`) and is checked against its SHA-1 or SHA-512 where one exists.
- `safeJoin()` rejects absolute paths, `..`, drive letters, UNC paths and reserved names. .mrpack `files[].path` and `overrides/` entries go through it. Modpack downloads are limited to Modrinth's allowed domain list.
- The renderer runs with contextIsolation on, sandbox on and nodeIntegration off, under a strict CSP. Mod descriptions are sanitised with DOMPurify, and external links open in the system browser.
- Tokens: encrypted at rest, never logged, never sent anywhere but Microsoft, Xbox and Minecraft endpoints.
