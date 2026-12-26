import { app } from 'electron'
import { constants, setPriority } from 'os'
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
