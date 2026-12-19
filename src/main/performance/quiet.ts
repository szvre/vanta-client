import { app } from 'electron'
import { constants, setPriority } from 'os'
import { logger } from '../core/log'

const log = logger('quiet')
let quiet = false

/**
 * While Minecraft runs, Vanta's own processes (main, window, GPU, helpers) drop to below-normal
 * Windows priority, so the launcher never competes with the game for CPU time. They go back to
 * normal when the last game closes. Downloads and installs (before launching) keep full priority.
 */
export function setLauncherQuiet(on: boolean): void {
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
