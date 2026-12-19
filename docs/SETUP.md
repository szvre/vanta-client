# Vanta Client — Setup

How to build Vanta Client, the one-time setup it needs, and what the people who install it will see.

## 1. Building

### Launcher (Electron + TypeScript + React)

Needs Node.js 22 or newer. The dev PC uses a portable Node in `%USERPROFILE%\tools\node`, so no admin rights are needed.

```powershell
npm install
node node_modules/electron/install.js   # npm 11 skips Electron's download script; run it once
npm run dev                              # launcher with hot reload
npm run typecheck
npm test                                 # unit + integration tests (vitest)
npm run dist                             # Windows installer -> release\VantaClient-Setup-<version>.exe
```

### In-game client (Fabric mod, `mod/`)

Loom 1.19 has to run on **Java 25** to work. The mod itself is compiled by a **JDK 21** toolchain. Point Gradle at both:

```powershell
cd mod
$env:JAVA_HOME = "<a Java 25 JRE or JDK>"
$env:JDK21_HOME = "<a JDK 21>"
.\gradlew build dist        # -> mod/dist/vanta-<version>+<mc>.jar
```

For 26.3 (`mod-26.3/`, Java 25 JDK, sources generated from `mod/`): `$env:JAVA_HOME = "<a JDK 25>"; cd mod-26.3; .\gradlew dist`.

`npm run dist` packages everything in `mod/dist/*.jar`. The launcher installs the jar whose Minecraft version matches the instance (1.21.11 and 26.3 so far).

### Developer self-tests (real downloads, a scratch folder, never the user's data)

```powershell
npx electron . --selftest=install:fabric:1.21.11 --selftest-data=$env:TEMP\vanta-selftest
npx electron . --selftest=boot:neoforge:1.21.1   --selftest-data=$env:TEMP\vanta-selftest
npx electron . --selftest=ingame:fabric:1.21.11  --selftest-data=$env:TEMP\vanta-selftest   # menu/editor screenshots
npx electron . --selftest=modrinth               --selftest-data=$env:TEMP\vanta-selftest
npx electron . --selftest=mrpack:fabulously-optimized --selftest-data=$env:TEMP\vanta-selftest
powershell -ExecutionPolicy Bypass -File tests\helper-selftest.ps1 -Java <path to java.exe>
```

The boot and in-game tests start the game with a made-up offline name. This only happens in these tests; the app itself never offers offline accounts.

## 2. Microsoft sign-in (required once, by the publisher)

Microsoft sign-in will not work until this is done. Like the Modrinth app, Vanta opens **Microsoft's own sign-in page in a small window** (OAuth 2.0 authorization code + PKCE). Microsoft remembers accounts used before and shows them under "Choose an account". The password only goes to Microsoft. A *Use a code instead* option (device code in the user's own browser) is the fallback. Modrinth works out of the box because Modrinth registered its own app; Vanta needs its own too, because using another launcher's app ID would impersonate it. Microsoft needs an app registration:

1. Go to <https://portal.azure.com> → **Microsoft Entra ID → App registrations → New registration**.
   - Name: `Vanta Client`.
   - Supported account types: **Personal Microsoft accounts only** (or "any … and personal").
   - Redirect URI: platform **Public client/native (mobile & desktop)**, value `https://login.microsoftonline.com/common/oauth2/nativeclient`.
2. In **Authentication**, set **Allow public client flows** to **Yes**. The code fallback needs this.
3. Copy the **Application (client) ID**. It is a GUID and is public, not a secret.
   - If Microsoft says **"Password sign-in isn't available"**, the Microsoft account is passwordless: choose *Other ways to sign in* (Authenticator app, Windows Hello / passkey, or an email/SMS code). 
   - If it says **AADSTS90072 … does not exist in tenant 'Microsoft Services'**, the personal account has no Azure directory yet. In a private window, sign up at <https://azure.microsoft.com/free> (it creates your own directory, "Default Directory"), then sign in to the portal again and use that directory (top-right → *Switch directory* if needed).
4. Ask Mojang to allow the app to use the Minecraft API with the form at <https://aka.ms/mce-reviewappid>. Until they approve it, sign-in fails at the last step (`login_with_xbox` returns 403). Vanta shows the message "This app is not approved by Mojang yet".
5. Give Vanta the ID in one of these ways:
   - At build time: `MAIN_VITE_MSA_CLIENT_ID=<guid>` in `.env` before `npm run dist`. Every user gets it, so this is the normal choice.
   - At run time: Settings → Accounts → *Microsoft app client ID*.
   - For development: the `VANTA_MSA_CLIENT_ID` environment variable.

No secret, key or token is stored in the source or the installer. Account refresh tokens are kept per Windows user in `%APPDATA%\VantaClient\accounts.dat`, encrypted with Windows DPAPI (Electron `safeStorage`).

## 3. Wi-Fi mode (the Minecraft Wi-Fi fix, built in)

The fix comes from `wifi-fix`. While Minecraft runs, it stops Windows' background Wi-Fi scans (`netsh wlan set autoconfig enabled=no interface=<Wi-Fi>`), which cause the ping spikes on USB Wi-Fi adapters. Scans come back on when the game closes, or straight away if Wi-Fi drops so that Windows can reconnect. Changing that setting needs admin rights, so Vanta splits the work:

- **Vanta Network Helper.** A small PowerShell script that runs as a SYSTEM scheduled task ("Vanta Network Helper"). It is installed **once** from Settings → Network → *Set up Wi-Fi mode*, which asks for **one** UAC prompt. The script is copied to `C:\Program Files\VantaClient\NetworkHelper`, which only admins can change, and its SHA-256 is checked before the task is registered.
- **The launcher stays a normal user app.** When a game starts it drops `session-<pid>.json` into `C:\ProgramData\VantaClient\network\inbox`. The helper only accepts a PID that really is a running Minecraft Java client, then turns scans off. When the game exits, scans come back on.
- **Restoring is guaranteed.** Scans are turned back on when the game exits, when the helper stops, when the PC starts, and from *Restore Wi-Fi now*. Turning Wi-Fi mode off in Settings applies at once.
- **Scope:** *Games started by Vanta* (the default) or *Any Minecraft Java client* (the same as the old standalone task).
- **Moving from the old standalone task.** If "Minecraft Wi-Fi auto mode" is installed, setup offers to replace it. Two watchers fighting over the same setting would be a bug.
- **Removing it:** Settings → Network → *Remove helper*. This also turns scans back on.

The Realtek driver power tweaks in `wifi-fix` are a separate one-off and are not part of Wi-Fi mode.

## 4. What end users need

- Windows 10 or 11, 64-bit. The installer is per-user and needs no admin rights.
- A Microsoft account that owns Minecraft: Java Edition.
- Optional: a UAC prompt once, for Wi-Fi mode.
- Optional, for Bedrock: Minecraft for Windows from the Microsoft Store or the Xbox app.

Java does not need to be installed. Vanta downloads the official Mojang Java runtime each version needs.

## Built-in client ID

The Azure app "Vanta Client" (`723c6901-bf1c-479d-b3bd-58a5a2196c49`, personal Microsoft accounts) is built into the launcher through `.env` (`MAIN_VITE_MSA_CLIENT_ID`). A client ID typed into Settings overrides it. The Mojang approval request was submitted on 2026-12-17; sign-in reaches the Minecraft step only after approval.
