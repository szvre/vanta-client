<p align="center">
  <img src="images/logo.png" width="96" alt="Vanta Client logo">
</p>

<h1 align="center">Vanta Client</h1>

<p align="center">
  A clean, free launcher for Minecraft: Java Edition on Windows, with a built-in HUD editor.<br>
  Non-commercial · official Microsoft sign-in only · no offline mode
</p>

<p align="center">
  <b><a href="https://vanta-client.pages.dev">Website</a></b> · <a href="https://github.com/szvre/vanta-client/releases/latest">Download</a> · <a href="https://vanta-client.pages.dev/privacy">Privacy and legal</a>
</p>

<p align="center">
  NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.
</p>

<p align="center">
  <img src="images/launcher-home.png" width="820" alt="Vanta Client home screen">
</p>

## READ BEFORE INSTALL

**[⬇ Download Vanta Client for Windows](https://github.com/szvre/vanta-client/releases/latest)** (Windows 10/11, 64-bit)

1. **Download** the `VantaClient-Setup` zip from the latest release. If your browser says the file *isn't commonly downloaded*, choose **Keep** (see below).
2. **Unzip it** (right-click → *Extract All*) and run the `VantaClient-Setup` installer inside.
3. If Windows shows **"Windows protected your PC"**, click **More info**, then **Run anyway** (see below).
4. Open Vanta, click **Add account** and sign in with your Microsoft account on Microsoft's own page. You need to own Minecraft: Java Edition. Vanta never sees your password.
5. Create an instance or import a Modrinth modpack, then press **Play**.

Only download Vanta from this page or from [vanta-client.pages.dev](https://vanta-client.pages.dev), never from a re-upload somewhere else.

### Windows warnings: why they appear and what to do

| What you see | Why it appears | What to do |
|---|---|---|
| Browser: *"…isn't commonly downloaded"* or *"may be harmful"* | New files that few people have downloaded yet get flagged until they build up a download history. | Open the browser's downloads list, click **⋯** next to the file and choose **Keep** (Edge/Chrome: *Keep anyway*). |
| **"Windows protected your PC"** (blue box, Microsoft Defender SmartScreen) | The installer isn't code-signed. Signing certificates cost money and Vanta is a free project, so Windows can't show a verified publisher. It doesn't mean a virus was found. | Click **More info → Run anyway**. You only see it once per version. |
| **"Do you want to allow this app to make changes to your device?"** at the end of installing | One-time setup: Wi-Fi mode (pauses Windows' background Wi-Fi scans while you play to stop ping spikes; Wi-Fi PCs only) and permission for the Bedrock FPS counter. Both need administrator rights once. | Click **Yes**. Click **No** to skip; Vanta can set them up later (*Settings → Network*, and the Bedrock FPS card). The FPS counter works after you next sign in to Windows. |
| *"Windows Defender Firewall has blocked some features of this app"* | Shows when you host a server or use a join code, because other players need to connect to your PC. | Tick **Private networks** and click **Allow access**. |
| An administrator prompt when turning on the Bedrock FPS counter | Windows only lets programs read another game's frame times with permission. | Click **Yes**, then sign out of Windows and back in once. |

If your antivirus quarantines the installer, restore it from the antivirus's quarantine list and add an exception for it. Only do that for a file downloaded from this page.

**Updating:** run the newer installer over the old one. Your accounts, instances and settings are kept.

## What it is

Vanta Client is a desktop launcher for **Minecraft: Java Edition** (Windows 10/11), plus a small Fabric mod that adds an in-game menu and HUD editor. It is a personal, non-commercial project used by its developer and a few friends.

It is not affiliated with or endorsed by Mojang Studios or Microsoft.

## Features

- **Instances**: vanilla, Fabric, Forge and NeoForge, for any version. Game files come from Mojang's official servers, loaders from their official metadata, and downloads are checked against their SHA-1 hashes.
- **Modrinth browser**: search the whole Modrinth catalogue, install mods with their dependencies, drag in files from Windows, update mods with one click, and import `.mrpack` modpacks. Mods for other loaders or versions are refused.
- **In-game client** (Fabric, Minecraft 1.21.6 to 1.21.11 and 26.1 to 26.4.1): Right Shift opens the Vanta menu and a drag-and-drop HUD editor with modules like FPS, a frame-time graph, ping, coordinates, keystrokes and armour (as a list, or in hotbar boxes next to your hotbar), each with its own options (in a row or a column, labels, colours by value, units), plus a Performance page with one-click setups that never change how the game looks (Lowest latency, Steady FPS, Restore visuals) and a 30-second in-game benchmark.
- **Main menu**: eight designs plus Minecraft's original one, picked from pictures in the launcher (*Settings → Main menu*); a running game changes at once. Or hide every Vanta button so all menus look like plain Minecraft. The Windows title bar can be dark grey (default), black, white or your own colour.
- **Crosshair editor**: shape, size, gap, colour (white by default, black, inverted, your own or rainbow) and an optional outline, or draw one on a big board with pixels as big as Minecraft's own, or quarters of them. Crosshairs can be shared as a code.
- **Speed mods by default**: new Fabric, NeoForge and Forge instances get Sodium (Embeddium on Forge) and the other optimisation mods that exist for their version. Remove or switch one off and Vanta leaves it that way. If a mod you add needs another version of one of them (Voxy and Nvidium need an older Sodium), Vanta swaps it; if they can't run together (VulkanMod and Sodium), Vanta's one is switched off until yours is gone.
- **Screenshots**: a gallery for every instance.
- **Skins**: a 3D preview, saved skin presets, and applying a skin to your own account through Mojang's skin API. The launcher and the open game show the same skins.
- **Accounts**: switch, add or remove Microsoft accounts in the launcher, or from the account button in the game's main menu.
- **Friends**: add friends by Minecraft username or from the server you are on, in the launcher or in game, chat, and see who is online and what they're playing.
- **Servers**: host a Paper or Fabric server on your PC with a dashboard, console and files, and drag plugins or mods onto it. Friends join on your Wi-Fi, from anywhere with a Vanta join code, or through playit.gg like a normal server.
- **Fix and upgrade instances**: when Minecraft doesn't start, Vanta checks all mods at once and fixes what it finds, with undo. An instance can move to another Minecraft version; Vanta makes a new one and shows which mods are ready.
- **Aim trainer** (in Settings): a 3D trainer in the launcher with seven orb movements, using your own Minecraft sensitivity and field of view.
- **Bedrock Edition**: launches the official Minecraft for Windows, with a Right Shift HUD overlay (FPS, CPS, keystrokes, ping and more) that shows only while you are playing, and an optional performance boost. Bedrock itself is never modified.
- **Customisable**: themes, accent and card colours, interface size, Home card backgrounds (including your own picture), English and German.
- **Vanta Boost** (on by itself): takes repeated waiting for the graphics card out of every frame, and lets NVIDIA's driver use a second processor core. Nothing looks different. On our test PC (i5-12400F, RTX 4060, 1280x720, a server with 80 mobs around, one run each) a plain Vanta instance went from 900 to 1767 FPS. Yours will differ, and big mod packs gain less. On 26.2 and newer the game runs with Minecraft's own Vulkan when all mods allow it (26.3 in the same kind of test: 951 to 1526 FPS).
- **Smooth picture**: Windows goes first on the graphics card, so what the game draws really reaches your screen, and heavy programs beside it share the card. It uses a part of Windows, not one graphics card maker's driver (tested on NVIDIA so far), and costs a few percent FPS; you can switch it off.
- **Performance modes** (Competitive, High FPS, Balanced), chosen by measured benchmarks, a list of the mods that cost you the most FPS, and an optional Wi-Fi helper that pauses Windows background Wi-Fi scans while the game runs.

| Mod browser | HUD editor |
|---|---|
| <img src="images/mod-browser.png" alt="Mod browser"> | <img src="images/hud-editor.png" alt="HUD editor"> |
| **Skins** | **In-game wardrobe** |
| <img src="images/skins.png" alt="Skins page"> | <img src="images/wardrobe.png" alt="Wardrobe"> |
| **Servers** | **Bedrock** |
| <img src="images/servers.png" alt="Servers page"> | <img src="images/bedrock.png" alt="Bedrock page"> |
| **Crosshair drawing board** | **Aim trainer** |
| <img src="images/crosshair.png" alt="Crosshair drawing board in Minecraft"> | <img src="images/aim-trainer.png" alt="Aim trainer"> |
| **Home card settings** | **Main menu in game** |
| <img src="images/home-card.png" alt="Home card settings"> | <img src="images/main-menu.webp" alt="Main menu in Minecraft"> |

## Sign-in and account security

<img src="images/sign-in.png" width="560" align="right" alt="Sign-in dialog">

Vanta signs in **only** with Microsoft's official OAuth 2.0 flow:

1. **Microsoft account**: the authorization-code flow with PKCE, in Microsoft's own sign-in page (`login.live.com`). The device-code flow is a fallback. Vanta never sees or stores a password.
2. **Xbox Live and XSTS**: the standard user and XSTS tokens.
3. **Minecraft**: `login_with_xbox`. Vanta then checks the **game licence** with `/entitlements/mcstore` and reads `/minecraft/profile`. Accounts that do not own Minecraft: Java Edition cannot play.

Security:

- Tokens are encrypted with Windows DPAPI (`safeStorage`) and kept on the user's PC only. Account tokens are never sent anywhere except Microsoft and Mojang. Vanta's online service, which the launcher connects to while you are signed in, only receives your Minecraft username and UUID (proven with a certificate signed by Mojang), your friend list, chat messages and online status, including what you play and on which server (the server can be hidden). It never receives an account token. Settings → Accounts → Advanced switches the service off and deletes what it has stored about you.
- There is no offline or "cracked" mode, and no way to skip the authentication, ownership or licence checks.
- Vanta has no telemetry, and crash logs stay on the user's PC.
- Modpack imports are checked for path traversal and only download from allowed hosts.

## Minecraft services APIs used

| API | Why |
|---|---|
| `api.minecraftservices.com/authentication/login_with_xbox` | Get the Minecraft access token used to launch the game |
| `api.minecraftservices.com/entitlements/mcstore` | Check that the account owns Minecraft: Java Edition |
| `api.minecraftservices.com/minecraft/profile` | Username, UUID, skins and capes |
| `api.minecraftservices.com/minecraft/profile/skins` and `/capes/active` | Let users change their own skin and pick an owned cape |

## Status

Version 0.3.7, in active development. Microsoft sign-in is approved for the Minecraft services APIs. The in-game client is tested on Fabric with an NVIDIA card; AMD and Intel cards are not tested yet. The other loaders were tested by booting them to the title screen: vanilla 1.21.11, NeoForge 1.21.1 and Forge 1.20.1.

## Legal

*Minecraft* is a trademark of Mojang Studios. Vanta Client is not an official Minecraft product and is not approved by or associated with Mojang or Microsoft. It follows the [Minecraft EULA and Usage Guidelines](https://aka.ms/mcusageguidelines).
## Source code and licence

Vanta Client is open source under the **[GNU General Public License v3.0](LICENSE)**. You can use, study, change and share it; if you share a changed version, you have to publish its source under the same licence.

| Folder | What it is |
|---|---|
| `src/` | The launcher (Electron, TypeScript, React) |
| `mod/` | The in-game client for Minecraft 1.21.11 (Fabric) |
| `mod-26.3/` | Build for Minecraft 26.3 (shares `mod/` sources) |
| `mod-bench/` | The benchmark mod used to measure performance |
| `service/` | The friends / online service (Node) |
| `website/` | The website (vanta-client.pages.dev) |
| `helper/` | The Wi-Fi mode helper (PowerShell) |
| `tests/` | Launcher tests (Vitest) |

### Building from source

Needs Node.js 22+, JDK 21 and (for the Gradle build of `mod/`) Java 25.

```
npm install
copy .env.example .env
npm run dev          # run the launcher
npm test             # run the tests
npm run dist         # build the Windows installer into release/
```

Build the in-game client with `./gradlew build dist` in `mod/` (and `./gradlew dist` in `mod-26.3/`); the jars go into `mod/dist/` and are bundled by `npm run dist`.

If you publish your own build, register your own Azure app for Microsoft sign-in (see `docs/SETUP.md`) instead of reusing Vanta's.

Vanta Client is not affiliated with Mojang or Microsoft. Minecraft is a trademark of Mojang Synergies AB.
