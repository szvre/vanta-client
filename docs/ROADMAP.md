# Vanta Client — Roadmap and status

_Last updated 2026-12-17._ Each status here is backed by a test or a run, never a guess. **Verified** means it was run end to end on the dev PC. **Built, untested live** means the code is complete but needs something only the user can provide, such as an account, a UAC click or a Mojang approval.

## Phases

| # | Phase | Status |
|---|---|---|
| 1 | Inspect + architecture | Done: `docs/ARCHITECTURE.md` |
| 2 | Launcher UI, branding, sidebars, instance manager | Done. Screens captured: Home, Mods, Settings |
| 3 | Vanilla install + instance creation | **Verified**: install 1.21.11 from scratch (149 s), boot to the title screen |
| 4 | Fabric / Forge / NeoForge | **Verified**: boot of Fabric 1.21.11 (0.20.1), NeoForge 1.21.1 (21.1.268, processors run), Forge 1.20.1 (47.4.28) |
| 5 | Microsoft auth + account switching | Built, untested live. Needs the Azure client ID and Mojang approval (SETUP.md §2) |
| 6 | Modrinth browser + mod install | **Verified**: search, dependency plan (Iris → Sodium already present), Forge-only mod refused on Fabric, .mrpack import (Fabulously Optimized, 49 mods) |
| 7 | Screenshot manager | Built. Discovery, thumbnails and actions done; no automated UI test |
| 8 | Skin & Cape | Built. Local presets and 3D preview done; uploading to the account is untested live (needs a signed-in account) |
| 9 | In-game Vanta client | **Verified** in game: menu (Right Shift), module cards, settings, vanilla HUD, performance, appearance, account pages. Main menu: eight designs (`MainMenu.java`, Side buttons is the default) and Minecraft's original, picked in the launcher (`menu.json` in the data folder, which the game re-reads), or hidden altogether, so the menus look like plain Minecraft; off when Essential is installed (it draws its own in the same places). Every button of every design is pressed by `VANTA_SELFTEST_MODE=menus`. Wardrobe: launcher skin presets, import PNG, apply to the account via Mojang's skin API |
| 10 | HUD editor, HUD modules, crosshair editor | **Verified** in game: live preview, drag, snapping guides, resize handle and scroll, settings panel, vanilla HUD boxes |
| 11 | Wi-Fi mode (existing optimiser) | **Verified in dry run**: helper self-test 13/13, plus the launcher↔helper vitest lifecycle test. The real install (one UAC prompt) is left to the user |
| 12 | Bedrock | Built. The HUD shows only while Bedrock hides the mouse pointer (playing) and the window is in front and still; checked with a stand-in window. Detection verified (UWP 1.26.7101.0 found); launch goes through the official `minecraft:` URI |
| 13 | Performance profiles, settings, monitoring | Built: profiles → JVM flags and process priority; recommended mods with conflict checks; in-game FPS/frame-time/RAM modules |
| 14 | Security / compat / perf testing | 57 vitest tests: path safety, version rules and merge, args, log4j, profiles, store, settings, mod compatibility, .mrpack checks, Wi-Fi lifecycle |
| 15 | Installer | NSIS per-user installer via `npm run dist` (see release/) |

## Known gaps (not done yet)

- **Auto-update.** No update feed exists yet. Plan: publish releases on GitHub and use `electron-updater` with the GitHub provider, so updates are signed and checked by the installer.
- **Code signing.** The installer is unsigned, so Windows SmartScreen will warn. A code-signing certificate is needed.
- **In-game client versions.** Built for 1.21.11 and 26.3 (Fabric). `mod-26.3/` generates its sources from `mod/` with a rename table (26.3 renamed render* to extract*, moved the HUD to `Hud`); only the HUD mixin has its own 26.3 copy. Other versions run without the in-game client, and the launcher says so. Next: more versions, then NeoForge.
- **Crash reporting** is local only (`logs/`, crash-reports, hs_err), on purpose. Nothing is uploaded.
- **Capes.** Only official capes the account owns can be equipped. Custom capes are local-only: just you see them, through the Vanta mod. The app says this.
- **Bedrock.** There are no internal engine tweaks, because none are supported. Graphics presets edit `options.txt` only while the game is closed.
- **GPU usage** monitoring is not available. CPU and RAM are.
