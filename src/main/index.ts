import { app, BrowserWindow, Menu, nativeImage, session, Tray } from 'electron'
import { join } from 'path'
import { emit } from './core/events'
import { initLog, logger } from './core/log'
import { paths } from './core/paths'
import { registerIpc } from './ipc'
import { startSocial } from './social'
import { startBridge } from './bridge'
import { initWifiMode } from './network/wifimode'
import { gameSessions } from './minecraft/launch'
import { writeMenuDesign } from './settings'
import * as hosting from './hosting'
import { closeIdleWorker } from './p2p'
import { setBackgroundQuiet, setHeavyQuiet } from './performance/quiet'
import { devServer, guardWindows, setMainWindow } from './core/windows'
import { syncBedrockHud } from './bedrock/overlay'
import { syncProfiles } from './auth/accounts'
import { makeClassArchives } from './java/runtime'
import { watchPresets } from './skins'

const log = logger('app')
let win: BrowserWindow | undefined
let tray: Tray | undefined
let quitting = false

// A bug must never pop up Electron's raw error box (or take the launcher down): log it instead.
process.on('uncaughtException', (e) => log.error('uncaught exception', e))
process.on('unhandledRejection', (e) => log.error('unhandled rejection', e))

// Development runs (npm run dev / electron .) use their own Electron profile, so they never
// collide with an installed Vanta that is open at the same time (single-instance lock, cookies).
if (!app.isPackaged) app.setPath('userData', join(app.getPath('appData'), `Vanta Client (dev${process.env['VANTA_PROFILE'] ? ` ${process.env['VANTA_PROFILE'].replace(/[^a-z0-9]/gi, '')}` : ''})`))

// the self-test and the picture aid are for development only: an installed Vanta ignores them
const selftest = app.isPackaged ? undefined : process.argv.find((a) => a.startsWith('--selftest='))?.split('=')[1]
if (selftest) {
  const data = process.argv.find((a) => a.startsWith('--selftest-data='))?.split('=')[1] ?? join(app.getPath('temp'), 'vanta-selftest')
  const outFile = process.argv.find((a) => a.startsWith('--selftest-out='))?.split('=')[1]
  app.whenReady().then(async () => (await import('./selftest')).runSelftest(selftest, data, outFile))
} else if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    showWindow()
  })
  app.whenReady().then(start)
}

function appIcon(): Electron.NativeImage {
  const p = app.isPackaged ? join(process.resourcesPath, 'icon.png') : join(app.getAppPath(), 'resources', 'icon.png')
  return nativeImage.createFromPath(p)
}

/** The main window, if it still exists (a closed window must never be touched). */
function liveWindow(): BrowserWindow | undefined {
  return win && !win.isDestroyed() ? win : undefined
}

/** Shows the launcher (opening a new window if the old one was closed). */
function showWindow(): void {
  if (quitting) return
  const w = liveWindow()
  if (!w) {
    if (app.isReady()) createWindow()
    return
  }
  if (!w.isVisible()) w.show()
  if (w.isMinimized()) w.restore()
  w.focus()
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1320,
    height: 820,
    minWidth: 1040,
    minHeight: 640,
    show: false,
    frame: false,
    backgroundColor: '#0b0b0d',
    title: 'Vanta Client',
    icon: appIcon(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false
    }
  })
  setMainWindow(win)
  syncBedrockHud()
  win.once('ready-to-show', () => liveWindow()?.show())
  win.on('closed', () => {
    win = undefined
    closeIdleWorker()
  })
  // coming back from minecraft.net or the Xbox app: pick up a new username, skin or cape
  win.on('focus', () => void syncProfiles(3 * 60 * 1000))

  win.on('close', (e) => {
    // keep running in the tray while a game is open (so the console and Wi-Fi mode keep working)
    const playing = gameSessions().some((s) => ['preparing', 'launching', 'running'].includes(s.status))
    if (!quitting && playing) {
      e.preventDefault()
      liveWindow()?.hide()
      emit('closed', null)
    }
  })

  const hash = process.env['VANTA_PAGE'] ? `page=${process.env['VANTA_PAGE']}` : undefined
  const dev = devServer()
  if (dev) void win.loadURL(dev + (hash ? `#${hash}` : ''))
  else void win.loadFile(join(__dirname, '../renderer/index.html'), { hash })

  // dev aid: VANTA_CAPTURE=<file.png> saves a screenshot of the window a few seconds after load
  const capture = app.isPackaged ? undefined : process.env['VANTA_CAPTURE']
  if (capture) {
    win.webContents.once('did-finish-load', () =>
      setTimeout(async () => {
        const w = liveWindow()
        if (!w) return
        const img = await w.webContents.capturePage()
        const { writeFileSync } = await import('fs')
        writeFileSync(capture, img.toPNG())
        if (process.env['VANTA_CAPTURE_EXIT']) app.exit(0)
      }, Number(process.env['VANTA_CAPTURE_DELAY'] ?? 3500))
    )
  }
}

function createTray(): void {
  tray = new Tray(appIcon().resize({ width: 16, height: 16 }))
  tray.setToolTip('Vanta Client')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open Vanta Client', click: () => showWindow() },
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => {
          quitting = true
          app.quit()
        }
      }
    ])
  )
  tray.on('click', () => showWindow())
}

function start(): void {
  initLog(paths.logs())
  log.info(`Vanta Client ${app.getVersion()} starting, data in ${paths.root()}`)
  Menu.setApplicationMenu(null)
  guardWindows()

  // Strict Content-Security-Policy for the UI (images from Modrinth/Mojang CDNs only)
  session.defaultSession.webRequest.onHeadersReceived((details, cb) => {
    const dev = !!devServer()
    cb({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          [
            "default-src 'self'",
            `script-src 'self'${dev ? " 'unsafe-inline'" : ''}`,
            "style-src 'self' 'unsafe-inline'",
            "img-src 'self' data: blob: https://cdn.modrinth.com https://*.modrinth.com https://textures.minecraft.net https://crafatar.com https://mc-heads.net https://avatars.githubusercontent.com https://*.githubusercontent.com https://i.imgur.com",
            "font-src 'self' data:",
            `connect-src 'self'${dev ? ' ws://localhost:* http://localhost:*' : ''}`,
            "object-src 'none'",
            "frame-src 'none'",
            "base-uri 'none'"
          ].join('; ')
        ]
      }
    })
  })
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'clipboard-sanitized-write' || permission === 'pointerLock' || permission === 'fullscreen')) // the last two: aim trainer

  session.defaultSession.setPermissionCheckHandler((_wc, permission) => ['clipboard-sanitized-write', 'pointerLock', 'fullscreen'].includes(permission))

  registerIpc()
  writeMenuDesign()
  initWifiMode()
  startSocial()
  void startBridge()
  watchPresets()
  void syncProfiles()
  setTimeout(() => void makeClassArchives(), 8000)
  createWindow()
  createTray()
}

app.on('before-quit', (e) => {
  quitting = true
  void setHeavyQuiet(false, true)
  void setBackgroundQuiet(false, true) // Vanta can't put the other programs' priority back later
  // hosted servers save their worlds before Vanta quits
  if (hosting.anyRunning()) {
    e.preventDefault()
    hosting.stopAll()
    const t = setInterval(() => {
      if (!hosting.anyRunning()) {
        clearInterval(t)
        app.quit()
      }
    }, 500)
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
