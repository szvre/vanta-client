import { BrowserWindow, app, screen } from 'electron'
import { spawn, execFile, type ChildProcessWithoutNullStreams } from 'child_process'
import { createSocket } from 'dgram'
import { lookup } from 'dns/promises'
import { randomBytes } from 'crypto'
import { constants, setPriority } from 'os'
import { join } from 'path'
import { writeFileSync } from 'fs'
import { paths } from '../core/paths'
import type { BedrockHudStats } from '@shared/types'
import { emit } from '../core/events'
import { logger } from '../core/log'
import { getSettings } from '../settings'
import { systemStats } from '../performance/recommend'
import { bedrockRunning } from './index'
import { fpsStatus, startFps, stopFps } from './fps'
import { helperScript } from './helper'

/**
 * The Bedrock HUD: a see-through, click-through window that Vanta keeps exactly over Bedrock's
 * window. It shows while you play and stays away on the home screen, in menus and while the window is
 * being moved. Nothing is injected into the game; a small helper (helper.ts) only watches.
 */
const log = logger('bedrock-hud')

let helper: ChildProcessWithoutNullStreams | undefined
let overlay: BrowserWindow | undefined
let editing = false
let mcInFront = false
/** you are in control of the player (the game hides the pointer), and the window is standing still */
let playing = false
let moving = false
let lastRect = { x: 0, y: 0, w: 0, h: 0 }
let bedrockPid = 0
let bedrockMemMb = 0
let gpuPercent: number | undefined
let keys = 0
let startedAt = 0
const boosted = new Set<number>()

function hudEnabled(): boolean {
  return process.platform === 'win32' && (getSettings().bedrockHud?.enabled ?? true)
}

/** Starts or stops the helper to match the setting. */
export function syncBedrockHud(): void {
  // development preview: VANTA_HUD_PREVIEW=edit|show draws the HUD over a fixed area without Bedrock
  const preview = !app.isPackaged ? process.env['VANTA_HUD_PREVIEW'] : undefined
  if (preview) {
    lastRect = { x: 120, y: 80, w: 1280, h: 720 }
    showOverlay()
    if (preview === 'edit') overlay?.webContents.once('did-finish-load', () => setTimeout(() => setEditing(true, false), 500))
    if (getSettings().bedrockHud?.modules?.['fps']?.on) startFps()
    return
  }
  if (!hudEnabled() && !(getSettings().bedrockBoost ?? true)) {
    if (watch) clearInterval(watch)
    watch = undefined
    stopHelper()
    return
  }
  if (helper) sync() // a changed setting shows at once
  // the helper only runs while Bedrock is open
  if (!watch) {
    const tick = async (): Promise<void> => {
      const open = (await bedrockRunning().catch(() => undefined))?.running
      if (open) startHelper()
      // Bedrock closed: the HUD (and its menu, if open) goes with it
      else if (open === false) stopHelper()
      // the FPS counter only runs while Bedrock is open and the FPS module is on
      if (open && hudEnabled() && getSettings().bedrockHud?.modules?.['fps']?.on) startFps()
      else stopFps()
    }
    void tick()
    watch = setInterval(() => void tick(), 5000)
    app.on('before-quit', () => {
      if (watch) clearInterval(watch)
      stopHelper()
    })
  }
}
let watch: ReturnType<typeof setInterval> | undefined

function startHelper(): void {
  if (helper) return
  // the script runs from a file so its stdin stays free for "focus" commands
  const file = join(paths.temp(), 'bedrock-hud.ps1')
  writeFileSync(file, helperScript(process.pid))
  const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file], { windowsHide: true })
  helper = ps
  seenLeft = seenRight = 0 // a new helper counts from the start
  ps.on('error', (e) => log.warn(`HUD helper: ${e.message}`))
  ps.stdin.on('error', () => {}) // it ended just as something was sent to it
  let partial = ''
  ps.stdout.on('data', (b: Buffer) => {
    const lines = (partial + b.toString('utf8')).split(/\r?\n/)
    partial = lines.pop() ?? ''
    for (const l of lines) if (l) onHelperLine(l.trim())
  })
  ps.stderr.on('data', (b: Buffer) => log.warn(b.toString('utf8').slice(0, 300)))
  ps.on('exit', () => {
    if (helper === ps) helper = undefined
    mcInFront = playing = false
    setKeys(0)
    hideOverlay()
  })
}

function stopHelper(): void {
  stopFps()
  helper?.kill()
  helper = undefined
  overlay?.destroy()
  overlay = undefined
  editing = false
  mcInFront = playing = moving = false
  bedrockPid = 0
  startedAt = 0
  bedrockMemMb = 0
  gpuPercent = undefined
}

/** One place decides whether the HUD is on screen. */
function sync(): void {
  const always = getSettings().bedrockHud?.show === 'always'
  if (!hudEnabled()) hideOverlay()
  else if (editing) showOverlay()
  else if (mcInFront && !moving && (playing || always)) showOverlay()
  else hideOverlay()
}

function onHelperLine(l: string): void {
  const [cmd, ...a] = l.split(' ')
  if (cmd === 'mc') {
    const pid = Number(a[0])
    if (pid !== bedrockPid) {
      bedrockPid = pid
      bedrockMemMb = 0
      gpuPercent = undefined
      boost(pid)
    }
    mcInFront = true
    lastRect = { x: Number(a[1]), y: Number(a[2]), w: Number(a[3]), h: Number(a[4]) }
    playing = a[5] === '1'
    moving = a[6] === '1'
    sync()
  } else if (cmd === 'rect') {
    lastRect = { x: Number(a[0]), y: Number(a[1]), w: Number(a[2]), h: Number(a[3]) }
    sync()
  } else if (cmd === 'own') {
    // the overlay itself (while editing) or the launcher is in front
    mcInFront = playing = false
    sync()
  } else if (cmd === 'other') {
    mcInFront = playing = false
    if (editing) setEditing(false, false)
    sync()
  } else if (cmd === 'rshift') {
    if (hudEnabled() && (mcInFront || editing)) setEditing(!editing, true)
  } else if (cmd === 'k') {
    // the helper counts the clicks, so none are lost if a line arrives late
    const now = Date.now()
    const left = Number(a[1])
    const right = Number(a[2])
    for (let i = seenLeft; i < left; i++) leftClicks.push(now)
    for (let i = seenRight; i < right; i++) rightClicks.push(now)
    seenLeft = left
    seenRight = right
    setKeys(Number(a[0]))
  } else if (cmd === 'start') {
    startedAt = Number(a[0])
  } else if (cmd === 'mem') {
    bedrockMemMb = Number(a[0])
  } else if (cmd === 'gpu') {
    gpuPercent = Number(a[0])
  } else if (cmd === 'path') {
    gpuPreference(a.slice(1).join(' '))
  }
}

let seenLeft = 0
let seenRight = 0
let clickTimer: ReturnType<typeof setInterval> | undefined
let sentKeys = ''
/** Keys and CPS go to the HUD the moment they change, instead of being asked for. */
function setKeys(k: number): void {
  keys = k
  const msg = { keys, left: cps(leftClicks), right: cps(rightClicks) }
  const s = JSON.stringify(msg)
  if (s !== sentKeys && overlay && !overlay.isDestroyed()) {
    sentKeys = s
    overlay.webContents.send('vanta:event', 'bedrockKeys', msg)
  }
  // clicks drop out of the last second one by one
  if (msg.left + msg.right > 0) clickTimer ??= setInterval(() => setKeys(keys), 50)
  else if (clickTimer) {
    clearInterval(clickTimer)
    clickTimer = undefined
  }
}

const leftClicks: number[] = []
const rightClicks: number[] = []
function cps(list: number[]): number {
  const cut = Date.now() - 1000
  while (list.length && list[0] <= cut) list.shift()
  return list.length
}

// ---------------------------------------------------------------- performance boost

function boost(pid: number): void {
  if (!(getSettings().bedrockBoost ?? true) || boosted.has(pid)) return
  boosted.add(pid)
  try {
    setPriority(pid, constants.priority.PRIORITY_ABOVE_NORMAL)
    log.info(`Bedrock ${pid} set to above-normal priority`)
  } catch (e) {
    log.warn(`priority: ${String(e)}`)
  }
}

/** Asks Windows to run Bedrock on the high-performance GPU (Settings > Display > Graphics does the same). */
function gpuPreference(exe: string): void {
  if (!(getSettings().bedrockBoost ?? true) || !/^[A-Za-z]:\\[^"]+\.exe$/i.test(exe)) return
  execFile('reg', ['add', 'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences', '/v', exe, '/t', 'REG_SZ', '/d', 'GpuPreference=2;', '/f'], { windowsHide: true }, (err) => {
    if (err) log.warn(`gpu preference: ${err.message}`)
  })
}

// ---------------------------------------------------------------- the overlay window

function ensureOverlay(): BrowserWindow {
  if (overlay && !overlay.isDestroyed()) return overlay
  overlay = new BrowserWindow({
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    alwaysOnTop: true,
    title: 'Vanta HUD',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: false
    }
  })
  overlay.setAlwaysOnTop(true, 'screen-saver')
  overlay.setIgnoreMouseEvents(true)
  if (process.env['ELECTRON_RENDERER_URL']) void overlay.loadURL(process.env['ELECTRON_RENDERER_URL'] + '#overlay')
  else void overlay.loadFile(join(__dirname, '../renderer/index.html'), { hash: 'overlay' })
  overlay.on('page-title-updated', (e) => e.preventDefault())
  overlay.on('closed', () => (overlay = undefined))
  return overlay
}

function showOverlay(): void {
  if (lastRect.w < 50 || lastRect.h < 50) return
  const w = ensureOverlay()
  const dip = screen.screenToDipRect(null, { x: lastRect.x, y: lastRect.y, width: lastRect.w, height: lastRect.h })
  const b = w.getBounds()
  if (b.x !== dip.x || b.y !== dip.y || b.width !== dip.width || b.height !== dip.height) w.setBounds(dip)
  if (!w.isVisible()) {
    w.showInactive()
    w.moveTop()
  }
}

function hideOverlay(): void {
  if (overlay && !overlay.isDestroyed() && overlay.isVisible()) overlay.hide()
}

function setEditing(on: boolean, refocusGame: boolean): void {
  editing = on
  const w = on ? ensureOverlay() : overlay
  if (w && !w.isDestroyed()) {
    w.setIgnoreMouseEvents(!on)
    w.setFocusable(on)
    w.setSkipTaskbar(true) // making a window focusable puts it back in the taskbar
    if (on) {
      showOverlay()
      w.focus()
      // Windows only lets the window in front give the foreground away; the helper does it, which
      // also makes Bedrock let go of the mouse
      const hwnd = w.getNativeWindowHandle()
      const n = hwnd.length >= 8 ? hwnd.readBigUInt64LE(0) : BigInt(hwnd.readUInt32LE(0))
      helper?.stdin.write(`fg ${n}\n`)
    }
  }
  emit('bedrockHud', { editing: on })
  if (!on && refocusGame) helper?.stdin.write('focus\n')
  if (!on) sync()
}

/** The editor's X button. */
export function closeBedrockHudEditor(): void {
  setEditing(false, true)
}

// ---------------------------------------------------------------- live values

let pingMs: number | undefined
let pingAt = 0
let pingFor = ''
let pingTimer: ReturnType<typeof setInterval> | undefined

let resolved: { name: string; ip: string; at: number } | undefined
/** Bedrock servers answer RakNet's "unconnected ping" (UDP), which is how the game's server list measures ping. */
async function rakPing(address: string): Promise<number | undefined> {
  const m = /^\[?([^\]]+?)\]?(?::(\d+))?$/.exec(address.trim())
  if (!m) return undefined
  const port = Number(m[2] ?? 19132)
  // look the name up first: that time is not part of the ping
  if (resolved?.name !== m[1] || Date.now() - resolved.at > 300_000) {
    const ip = await lookup(m[1], { family: 4 }).catch(() => undefined)
    if (!ip) return undefined
    resolved = { name: m[1], ip: ip.address, at: Date.now() }
  }
  const host = resolved.ip
  return new Promise((resolve) => {
    const sock = createSocket('udp4')
    const magic = Buffer.from('00ffff00fefefefefdfdfdfd12345678', 'hex')
    const pkt = Buffer.concat([Buffer.from([0x01]), Buffer.alloc(8), magic, randomBytes(8)])
    pkt.writeBigInt64BE(BigInt(Date.now()), 1)
    let start = process.hrtime.bigint()
    const done = (v: number | undefined): void => {
      clearTimeout(timer)
      try {
        sock.close()
      } catch {
        /* closed */
      }
      resolve(v)
    }
    const timer = setTimeout(() => done(undefined), 2500)
    sock.on('message', (msg) => {
      if (msg[0] === 0x1c) done(Math.round(Number(process.hrtime.bigint() - start) / 1e6))
    })
    sock.on('error', () => done(undefined))
    sock.bind(0, () => {
      start = process.hrtime.bigint()
      sock.send(pkt, port, host, (err) => err && done(undefined))
    })
  })
}

function ensurePinging(): void {
  const addr = getSettings().bedrockHud?.pingAddress?.trim() ?? ''
  if (addr === pingFor && pingTimer) return
  pingFor = addr
  pingMs = undefined
  if (pingTimer) clearInterval(pingTimer)
  pingTimer = undefined
  if (!addr) return
  const tick = async (): Promise<void> => {
    if (!overlay || !overlay.isVisible()) return
    const ms = await rakPing(addr)
    if (addr !== pingFor) return
    // one lost answer is normal: keep the last ping for up to 10 seconds
    if (ms !== undefined) {
      pingMs = ms
      pingAt = Date.now()
    } else if (Date.now() - pingAt > 10_000) pingMs = undefined
  }
  void tick()
  pingTimer = setInterval(() => void tick(), 2000)
}

export function bedrockHudStats(): BedrockHudStats {
  ensurePinging()
  const sys = systemStats()
  return {
    editing,
    cpuPercent: sys.cpuPercent,
    memUsedMb: sys.memUsedMb,
    memTotalMb: sys.memTotalMb,
    bedrockMemMb,
    pingMs,
    pingAddress: pingFor || undefined,
    keys,
    leftCps: cps(leftClicks),
    rightCps: cps(rightClicks),
    sessionStart: startedAt || undefined,
    gpuPercent,
    fps: fpsStatus()
  }
}
