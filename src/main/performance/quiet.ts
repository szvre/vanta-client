import { app } from 'electron'
import { spawn } from 'child_process'
import { constants, getPriority, setPriority } from 'os'
import { createInterface } from 'readline'
import { logger } from '../core/log'

const log = logger('quiet')
let quiet = false
let wanted = false
let tunnel = false

/** While players are connected through a join code, their game traffic runs through Vanta. */
export function setTunnelActive(on: boolean): void {
  if (on === tunnel) return
  tunnel = on
  setLauncherQuiet(wanted)
}

/**
 * While Minecraft runs, Vanta's own processes (main, window, GPU, helpers) drop to below-normal
 * Windows priority, so the launcher never competes with the game for CPU time. They go back to
 * normal when the last game closes. Downloads and installs (before launching) keep full priority.
 */
export function setLauncherQuiet(want: boolean): void {
  wanted = want
  const on = want && !tunnel
  if (on === quiet) return
  quiet = on
  const level = on ? constants.priority.PRIORITY_BELOW_NORMAL : constants.priority.PRIORITY_NORMAL
  let n = 0
  for (const m of app.getAppMetrics()) {
    try {
      setPriority(m.pid, level)
      n++
    } catch {
      /* a helper that already exited */
    }
  }
  log.info(`${on ? 'game running: launcher processes set to below-normal priority' : 'no game running: launcher priority back to normal'} (${n} processes)`)
}

// ---------------------------------------------------------------- other programs

/**
 * Programs that keep their priority while you play: chat, voice, clipping/recording, music and
 * audio tools, overlays, Windows itself and the game.
 */
const KEEP = /^(discord.*|medal.*|obs\d*|obs64|streamlabs.*|nvcontainer|nvidia.*|nvsphelper64|shadowplay.*|amdrs.*|radeon.*|xboxgamebar.*|gamebar.*|teamspeak.*|ts3client.*|mumble.*|guilded.*|slack|teams|ms-teams|zoom|skype.*|spotify|voicemeeter.*|vb-audio.*|steelseries.*|lghub.*|razer.*|icue|wallpaper.*|explorer|dwm|ctfmon|textinputhost|searchhost|startmenuexperiencehost|shellexperiencehost|sihost|taskmgr|java|javaw|vanta client|electron|node|minecraft.*|playit.*|powershell|conhost|cmd|windowsterminal|openconsole|claude)$/i
/**
 * Windows' own helpers. Some of them bring the picture to the screen or record it: with a lower priority
 * the game was drawn hundreds of times a second while the picture stood still for 0.2-0.3 s at a time.
 */
const WINDOWS = /^(svchost|runtimebroker|dllhost|taskhostw|rundll32|conhost|csrss|winlogon|fontdrvhost|audiodg|wudfhost|shellhost|applicationframehost|backgroundtaskhost|systemsettings.*|snippingtool|screenclippinghost|screensketch|gameinput.*|gamebar.*|gamingservices.*|crossdevice.*|widget.*|lockapp|smartscreen|securityhealth.*|useroobebroker|dataexchangehost|unsecapp|nv.*)$/i

const lowered = new Map<number, number>() // pid -> priority before
let lower = false

/**
 * While a game runs, the user's other programs that are at normal priority drop to below-normal,
 * so they only get CPU time the game is not using. Nothing is closed, and everything is put back
 * when the last game closes. Programs of other users and Windows services are not touched (no admin).
 */
export async function setBackgroundQuiet(on: boolean, enabled: boolean): Promise<void> {
  if (process.platform !== 'win32') return
  lower = on && enabled
  if (!lower) {
    if (lowered.size === 0) return
    let n = 0
    for (const [pid, prio] of lowered) {
      try {
        setPriority(pid, prio)
        n++
      } catch {
        /* closed meanwhile */
      }
    }
    lowered.clear()
    log.info(`background programs back to their own priority (${n})`)
    return
  }
  if (lowered.size > 0) return
  const { execFile } = await import('child_process')
  const out: string = await new Promise((resolve) =>
    execFile('tasklist', ['/FO', 'CSV', '/NH'], { windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => resolve(err ? '' : stdout))
  )
  const own = new Set(app.getAppMetrics().map((m) => m.pid))
  const { getPriority } = await import('os')
  if (!lower) return // the game closed while Windows was listing the programs
  for (const line of out.split(/\r?\n/)) {
    const m = /^"([^"]+)","(\d+)"/.exec(line)
    if (!m) continue
    const name = m[1].replace(/\.exe$/i, '')
    const pid = Number(m[2])
    if (pid <= 4 || own.has(pid) || KEEP.test(name) || WINDOWS.test(name)) continue
    try {
      const prio = getPriority(pid)
      if (prio !== constants.priority.PRIORITY_NORMAL) continue // only programs at normal priority
      setPriority(pid, constants.priority.PRIORITY_BELOW_NORMAL)
      lowered.set(pid, prio)
    } catch {
      /* another user's process or a protected one: left alone */
    }
  }
  log.info(`game running: ${lowered.size} background programs set to below-normal priority`)
}

// ---------------------------------------------------------------- programs that keep the processor busy

/**
 * Measured 2026-12-31 with a program that keeps 10 of 12 processor threads busy next to the game: the game drew
 * 270 to 320 pictures a second, but only 31 reached the screen, because Windows had no time left to show them.
 * With that program at below-normal priority all of them did (100 on a 100 Hz screen). It keeps running and
 * gets everything the game leaves over.
 */
const BUSY_CORES = 0.5
/** never slowed down, however busy: talking, recording, sound, overlays, Java (the game and its servers), Vanta */
const NEVER = /^(discord.*|medal.*|obs\d*|streamlabs.*|nvidia.*|nvsphelper64|shadowplay.*|amdrs.*|radeon.*|teamspeak.*|ts3client.*|mumble.*|guilded.*|slack|teams|ms-teams|zoom|skype.*|spotify|voicemeeter.*|vb-audio.*|steelseries.*|lghub.*|razer.*|icue|explorer|dwm|ctfmon|textinputhost|searchhost|startmenuexperiencehost|shellexperiencehost|sihost|taskmgr|java|javaw|vanta client|minecraft.*|playit.*|system|idle|registry|memory compression)$/i

/** One line of the watcher: "pid,name,cores". Null when that program is to be left alone. */
export function busyProgram(line: string, own: ReadonlySet<number>): { pid: number; name: string; cores: number } | null {
  const m = /^(\d+),(.+),(\d+(?:\.\d+)?)$/.exec(line.trim())
  if (!m) return null
  const pid = Number(m[1])
  const cores = Number(m[3])
  if (pid <= 4 || own.has(pid) || cores < BUSY_CORES || NEVER.test(m[2]) || WINDOWS.test(m[2])) return null
  return { pid, name: m[2], cores }
}

/** Every 3 s: which programs used the processor. Ends by itself when Vanta is gone. */
const WATCH = (parent: number): string =>
  '$ErrorActionPreference="SilentlyContinue";$b=@{};$t=[Diagnostics.Stopwatch]::StartNew();' +
  `while(Get-Process -Id ${parent}){$s=$t.Elapsed.TotalSeconds;$t.Restart();$n=@{};` +
  'foreach($p in [Diagnostics.Process]::GetProcesses()){$c=$null;try{$c=$p.TotalProcessorTime.TotalSeconds}catch{};if($c -ne $null){$n[$p.Id]=$c;' +
  `if($b.ContainsKey($p.Id) -and $s -gt 1){$u=($c-$b[$p.Id])/$s;if($u -ge ${BUSY_CORES}){[Console]::Out.WriteLine(("{0},{1},{2}" -f $p.Id,$p.ProcessName,$u.ToString("0.0",[Globalization.CultureInfo]::InvariantCulture)))}}};$p.Dispose()};` +
  '$b=$n;Start-Sleep -Seconds 3}'

const calmed = new Map<number, string>()
let watcher: import('child_process').ChildProcess | null = null

/** While a game runs, programs that keep the processor busy make way for it. Everything goes back afterwards. */
export async function setHeavyQuiet(on: boolean, enabled: boolean): Promise<void> {
  if (process.platform !== 'win32') return
  if (!on || !enabled) {
    watcher?.kill()
    watcher = null
    for (const pid of calmed.keys()) {
      try {
        if (getPriority(pid) === constants.priority.PRIORITY_BELOW_NORMAL) setPriority(pid, constants.priority.PRIORITY_NORMAL)
      } catch {
        /* closed meanwhile */
      }
    }
    if (calmed.size > 0) log.info(`busy programs back to normal priority (${calmed.size})`)
    calmed.clear()
    return
  }
  if (watcher) return
  const w = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WATCH(process.pid)], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })
  watcher = w
  w.on('error', () => watcher === w && (watcher = null))
  w.on('exit', () => watcher === w && (watcher = null))
  if (w.pid) {
    try {
      setPriority(w.pid, constants.priority.PRIORITY_BELOW_NORMAL)
    } catch {
      /* not fatal */
    }
  }
  createInterface({ input: w.stdout! }).on('line', (line) => {
    if (watcher !== w) return
    const p = busyProgram(line, new Set([...app.getAppMetrics().map((m) => m.pid), w.pid ?? 0]))
    if (!p) return
    try {
      if (getPriority(p.pid) !== constants.priority.PRIORITY_NORMAL) return
      setPriority(p.pid, constants.priority.PRIORITY_BELOW_NORMAL)
      calmed.set(p.pid, p.name)
      log.info(`${p.name} keeps ${p.cores} processor threads busy: the game goes first now`)
    } catch {
      /* another user's program or a protected one: left alone */
    }
  })
}
