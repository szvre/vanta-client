import { BrowserWindow, app, screen } from 'electron'
import { spawn, execFile, type ChildProcessWithoutNullStreams } from 'child_process'
import { createSocket } from 'dgram'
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

/**
 * The Bedrock HUD: a see-through, click-through window that Vanta keeps exactly over Bedrock's
 * window while Bedrock is in front. Nothing is injected into the game; a small helper only
 * watches which window is in front, Right Shift, and the movement/click keys for keystrokes/CPS.
 */
const log = logger('bedrock-hud')

let helper: ChildProcessWithoutNullStreams | undefined
let overlay: BrowserWindow | undefined
let editing = false
let mcInFront = false
let lastRect = { x: 0, y: 0, w: 0, h: 0 }
let bedrockPid = 0
let bedrockMemMb = 0
let gpuPercent: number | undefined
let keys = 0
let seenSince = 0
const boosted = new Set<number>()

const HELPER = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System; using System.Diagnostics; using System.Threading; using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class VantaHud {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr h, ref POINT p);
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int k);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] static extern bool ClipCursor(IntPtr r);
  static PerformanceCounter[] gpu = new PerformanceCounter[0];
  static uint gpuPid = 0;
  /** GPU use of one process: the sum of its 3D engine counters (what Task Manager shows). */
  static int GpuPercent(uint pid) {
    try {
      if (pid != gpuPid || gpu.Length == 0) {
        gpuPid = pid;
        var cat = new PerformanceCounterCategory("GPU Engine");
        var list = new List<PerformanceCounter>();
        foreach (var n in cat.GetInstanceNames())
          if (n.StartsWith("pid_" + pid + "_") && n.EndsWith("engtype_3D")) list.Add(new PerformanceCounter("GPU Engine", "Utilization Percentage", n, true));
        gpu = list.ToArray();
        foreach (var c in gpu) c.NextValue();
        return -1;
      }
      float t = 0; foreach (var c in gpu) t += c.NextValue();
      return (int)Math.Min(100, Math.Round(t));
    } catch { gpu = new PerformanceCounter[0]; return -1; }
  }
  struct RECT { public int L, T, R, B; }
  struct POINT { public int X, Y; }
  static IntPtr last = IntPtr.Zero;
  static readonly int[] KEYS = { 0x57, 0x41, 0x53, 0x44, 0x20, 0x01, 0x02 }; // W A S D Space LMB RMB
  public static void Run(int ownPid) {
    var names = new Dictionary<uint, string>();
    var t = new Thread(() => {
      string line;
      while ((line = Console.ReadLine()) != null) {
        if (line == "focus" && last != IntPtr.Zero) {
          keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero);
          SetForegroundWindow(last);
        } else if (line.StartsWith("fg ")) {
          // hand the foreground (and so the mouse) to the HUD editor window
          long hw; if (long.TryParse(line.Substring(3), out hw)) {
            ClipCursor(IntPtr.Zero);
            keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero);
            SetForegroundWindow(new IntPtr(hw));
          }
        }
      }
      Environment.Exit(0);
    });
    t.IsBackground = true; t.Start();
    string prev = ""; bool rs = false; int prevKeys = -1; int tick = 0; uint lastMcPid = 0;
    while (true) {
      IntPtr h = GetForegroundWindow(); uint pid; GetWindowThreadProcessId(h, out pid);
      string name;
      if (!names.TryGetValue(pid, out name)) {
        try { name = Process.GetProcessById((int)pid).ProcessName; } catch { name = ""; }
        if (names.Count > 200) names.Clear();
        names[pid] = name;
      }
      bool mc = name.StartsWith("Minecraft.Windows", StringComparison.OrdinalIgnoreCase);
      bool own = pid == (uint)ownPid;
      string s;
      if (mc) {
        last = h; RECT r; GetClientRect(h, out r); POINT p = new POINT(); ClientToScreen(h, ref p);
        s = "mc " + pid + " " + p.X + " " + p.Y + " " + (r.R - r.L) + " " + (r.B - r.T);
        if (pid != lastMcPid) {
          lastMcPid = pid;
          try { Console.WriteLine("path " + pid + " " + Process.GetProcessById((int)pid).MainModule.FileName); } catch { }
        }
      } else s = own ? "own" : "other";
      if (s != prev) { Console.WriteLine(s); prev = s; }
      bool d = (GetAsyncKeyState(0xA1) & 0x8000) != 0;
      if (d && !rs && (mc || own)) Console.WriteLine("rshift");
      rs = d;
      if (mc) {
        int k = 0;
        for (int i = 0; i < KEYS.Length; i++) if ((GetAsyncKeyState(KEYS[i]) & 0x8000) != 0) k |= 1 << i;
        if (k != prevKeys) { Console.WriteLine("k " + k); prevKeys = k; }
      }
      if (++tick % 80 == 0 && lastMcPid != 0) {
        try { Console.WriteLine("mem " + (Process.GetProcessById((int)lastMcPid).WorkingSet64 / 1048576)); } catch { lastMcPid = 0; }
        int g = GpuPercent(lastMcPid); if (g >= 0) Console.WriteLine("gpu " + g);
      }
      Thread.Sleep(mc ? 12 : 60);
    }
  }
}
'@
[VantaHud]::Run(${process.pid})
`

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
  writeFileSync(file, HELPER)
  const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file], { windowsHide: true })
  helper = ps
  let partial = ''
  ps.stdout.on('data', (b: Buffer) => {
    const lines = (partial + b.toString('utf8')).split(/\r?\n/)
    partial = lines.pop() ?? ''
    for (const l of lines) if (l) onHelperLine(l.trim())
  })
  ps.stderr.on('data', (b: Buffer) => log.warn(b.toString('utf8').slice(0, 300)))
  ps.on('exit', () => {
    if (helper === ps) helper = undefined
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
}

function onHelperLine(l: string): void {
  const [cmd, ...a] = l.split(' ')
  if (cmd === 'mc') {
    const pid = Number(a[0])
    if (pid !== bedrockPid) {
      bedrockPid = pid
      seenSince = Date.now()
    }
    mcInFront = true
    lastRect = { x: Number(a[1]), y: Number(a[2]), w: Number(a[3]), h: Number(a[4]) }
    boost(pid)
    if (hudEnabled()) showOverlay()
  } else if (cmd === 'own') {
    // the overlay itself (while editing) or the launcher is in front
    mcInFront = false
    if (!editing) hideOverlay()
  } else if (cmd === 'other') {
    mcInFront = false
    if (editing) setEditing(false, false)
    hideOverlay()
  } else if (cmd === 'rshift') {
    if (hudEnabled() && (mcInFront || editing)) setEditing(!editing, true)
  } else if (cmd === 'k') {
    const k = Number(a[0])
    // count presses of the mouse buttons for CPS
    const now = Date.now()
    if (k & 32 && !(keys & 32)) leftClicks.push(now)
    if (k & 64 && !(keys & 64)) rightClicks.push(now)
    keys = k
  } else if (cmd === 'mem') {
    bedrockMemMb = Number(a[0])
  } else if (cmd === 'gpu') {
    gpuPercent = Number(a[0])
  } else if (cmd === 'path') {
    gpuPreference(a.slice(1).join(' '))
  }
}

const leftClicks: number[] = []
const rightClicks: number[] = []
function cps(list: number[]): number {
  const cut = Date.now() - 1000
  while (list.length && list[0] < cut) list.shift()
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
  overlay.on('closed', () => (overlay = undefined))
  return overlay
}

function showOverlay(): void {
  if (lastRect.w < 50 || lastRect.h < 50) return
  const w = ensureOverlay()
  const dip = screen.screenToDipRect(null, { x: lastRect.x, y: lastRect.y, width: lastRect.w, height: lastRect.h })
  const b = w.getBounds()
  if (b.x !== dip.x || b.y !== dip.y || b.width !== dip.width || b.height !== dip.height) w.setBounds(dip)
  if (!w.isVisible()) w.showInactive()
}

function hideOverlay(): void {
  if (overlay && !overlay.isDestroyed() && overlay.isVisible()) overlay.hide()
}

function setEditing(on: boolean, refocusGame: boolean): void {
  editing = on
  const w = overlay
  if (w && !w.isDestroyed()) {
    w.setIgnoreMouseEvents(!on)
    w.setFocusable(on)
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
}

/** The editor's X button. */
export function closeBedrockHudEditor(): void {
  setEditing(false, true)
}

// ---------------------------------------------------------------- live values

let pingMs: number | undefined
let pingFor = ''
let pingTimer: ReturnType<typeof setInterval> | undefined

/** Bedrock servers answer RakNet's "unconnected ping" (UDP), which is how the game's server list measures ping. */
function rakPing(address: string): Promise<number | undefined> {
  const m = /^\[?([^\]]+?)\]?(?::(\d+))?$/.exec(address.trim())
  if (!m) return Promise.resolve(undefined)
  const host = m[1]
  const port = Number(m[2] ?? 19132)
  return new Promise((resolve) => {
    const sock = createSocket('udp4')
    const magic = Buffer.from('00ffff00fefefefefdfdfdfd12345678', 'hex')
    const pkt = Buffer.concat([Buffer.from([0x01]), Buffer.alloc(8), magic, randomBytes(8)])
    pkt.writeBigInt64BE(BigInt(Date.now()), 1)
    const start = process.hrtime.bigint()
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
    sock.send(pkt, port, host, (err) => err && done(undefined))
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
    pingMs = await rakPing(addr)
  }
  void tick()
  pingTimer = setInterval(() => void tick(), 3000)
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
    sessionStart: seenSince || undefined,
    gpuPercent,
    fps: fpsStatus()
  }
}
