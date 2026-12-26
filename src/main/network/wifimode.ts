import { execFile } from 'child_process'
import { createHash } from 'crypto'
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'fs'
import { join } from 'path'
import { promisify } from 'util'
import type { WifiModeStatus } from '@shared/types'
import { resourcePath, paths } from '../core/paths'
import { emit, toast } from '../core/events'
import { logger, errorText } from '../core/log'
import { powerMonitor } from 'electron'
import { getSettings, onSettingsChange, updateSettings } from '../settings'

const run = promisify(execFile)
const log = logger('wifi')

const programData = process.env['ProgramData'] ?? 'C:\\ProgramData'
const programFiles = process.env['ProgramFiles'] ?? 'C:\\Program Files'
// VANTA_NETWORK_DIR / VANTA_HELPER_SCRIPT exist only for the automated tests (a dry-run helper in a temp folder)
export const STATE_DIR = process.env['VANTA_NETWORK_DIR'] ?? join(programData, 'VantaClient', 'network')
const INBOX = join(STATE_DIR, 'inbox')
const HELPER_SCRIPT = process.env['VANTA_HELPER_SCRIPT'] ?? join(programFiles, 'VantaClient', 'NetworkHelper', 'vanta-network-helper.ps1')
const LEGACY_SCRIPT = join(programFiles, 'MinecraftWifiMode', 'minecraft-wifi-auto.ps1')
export const BUNDLED_HELPER_VERSION = '1.2.0'

interface HelperStatus {
  version?: string
  enabled?: boolean
  scope?: string
  scansOff?: boolean
  tracked?: number[]
  lastEvent?: string
  wifi?: string[]
  heartbeat?: string
  dryRun?: boolean
}

function readHelperStatus(): HelperStatus | undefined {
  const f = join(STATE_DIR, 'status.json')
  if (!existsSync(f)) return undefined
  try {
    return JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, '')) as HelperStatus
  } catch {
    return undefined
  }
}

let adapterCache: { at: number; names: string[] } | undefined
async function wifiAdapters(): Promise<string[]> {
  if (adapterCache && Date.now() - adapterCache.at < 60000) return adapterCache.names
  try {
    const { stdout } = await run(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', 'Get-NetAdapter -Physical | Where-Object NdisPhysicalMedium -eq 9 | ForEach-Object { $_.Name }'],
      { windowsHide: true, timeout: 15000 }
    )
    const names = stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
    adapterCache = { at: Date.now(), names }
    return names
  } catch {
    return []
  }
}

function helperInstalled(): boolean {
  return existsSync(HELPER_SCRIPT)
}

function helperRunning(st: HelperStatus | undefined): boolean {
  if (!st?.heartbeat) return false
  return Date.now() - Date.parse(st.heartbeat) < 75000
}

function logTail(lines = 60): string[] {
  const f = join(STATE_DIR, 'helper.log')
  if (!existsSync(f)) return []
  try {
    return readFileSync(f, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean).slice(-lines)
  } catch {
    return []
  }
}

export async function wifiStatus(): Promise<WifiModeStatus> {
  const s = getSettings().wifiMode
  const st = readHelperStatus()
  const adapters = process.platform === 'win32' ? await wifiAdapters() : []
  return {
    supported: process.platform === 'win32',
    wifiAdapters: adapters,
    helperInstalled: helperInstalled(),
    helperVersion: st?.version,
    helperRunning: helperRunning(st),
    legacyTaskInstalled: existsSync(LEGACY_SCRIPT),
    enabled: s.enabled,
    scope: s.scope,
    scansOff: !!st?.scansOff,
    trackedPids: st?.tracked ?? [],
    lastEvent: st?.lastEvent,
    log: logTail()
  }
}

function writeInbox(name: string, body: unknown): boolean {
  if (!existsSync(INBOX)) return false
  try {
    writeFileSync(join(INBOX, name), JSON.stringify(body))
    return true
  } catch (e) {
    log.warn(`could not write ${name} to the helper inbox: ${errorText(e)}`)
    return false
  }
}

/** Called by the launcher right after Minecraft's process starts. */
export function gameStarted(pid: number, instanceName: string): void {
  const s = getSettings().wifiMode
  if (!s.enabled || process.platform !== 'win32') return
  if (!helperInstalled()) {
    log.info('Wi-Fi mode is on but the helper is not installed; nothing to do')
    return
  }
  pushConfig()
  if (writeInbox(`session-${pid}.json`, { pid, instance: instanceName, created: Date.now() })) {
    log.info(`registered game PID ${pid} with the network helper`)
    setTimeout(() => emit('wifi', null), 4000)
  }
}

/** Called when the game process exits (the helper also notices this by itself). */
export function gameStopped(pid: number): void {
  const f = join(INBOX, `session-${pid}.json`)
  try {
    if (existsSync(f)) unlinkSync(f)
  } catch {
    /* the helper may already have removed it */
  }
  setTimeout(() => emit('wifi', null), 4000)
}

export function pushConfig(): void {
  // a test profile (own data folder) must not change the real helper's settings
  if (process.env['VANTA_DATA_DIR'] && !process.env['VANTA_NETWORK_DIR']) return
  const s = getSettings().wifiMode
  writeInbox('config.json', { enabled: s.enabled, scope: s.scope })
}

export function restoreNow(): void {
  if (!writeInbox('restore.json', {})) throw new Error('The network helper is not installed')
  setTimeout(() => emit('wifi', null), 3500)
}

function q(s: string): string {
  return `'${s.replace(/'/g, "''")}'`
}

/** Runs install-helper.ps1 elevated (one UAC prompt). Returns when the installer has finished. */
async function runElevated(extra: string[]): Promise<string> {
  const helperDir = resourcePath('helper')
  const installer = join(helperDir, 'install-helper.ps1')
  const script = join(helperDir, 'vanta-network-helper.ps1')
  if (!existsSync(installer) || !existsSync(script)) throw new Error('The helper files are missing from this Vanta install')
  const hash = createHash('sha256').update(readFileSync(script)).digest('hex').toUpperCase()
  const result = join(paths.temp(), `helper-result-${Date.now()}.txt`)
  mkdirSync(paths.temp(), { recursive: true })
  const inner = [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-WindowStyle',
    'Hidden',
    '-File',
    `"${installer}"`,
    '-Source',
    `"${helperDir}"`,
    '-ResultFile',
    `"${result}"`,
    '-ExpectedHash',
    hash,
    ...extra
  ].join(' ')
  const cmd = `Start-Process -FilePath 'powershell.exe' -Verb RunAs -WindowStyle Hidden -Wait -ArgumentList ${q(inner)}`
  try {
    await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { windowsHide: true, timeout: 5 * 60 * 1000 })
  } catch (e) {
    const msg = (e as { stderr?: string }).stderr ?? errorText(e)
    if (/cancel/i.test(msg)) throw new Error('The administrator prompt was cancelled, so nothing was changed.')
    throw new Error(`Could not run the helper installer: ${msg.split('\n')[0]}`)
  }
  const out = existsSync(result) ? readFileSync(result, 'utf8').replace(/^\uFEFF/, '').trim() : 'FAILED no result'
  try {
    unlinkSync(result)
  } catch {
    /* ignore */
  }
  if (!out.startsWith('OK')) throw new Error(`Helper installer: ${out.replace(/^FAILED\s*/, '')}`)
  return out
}

export async function installHelper(removeLegacy: boolean): Promise<WifiModeStatus> {
  log.info(`installing the network helper (removeLegacy=${removeLegacy})`)
  await runElevated(removeLegacy ? ['-RemoveLegacy'] : [])
  // give the task a moment to start and write its first status
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 500))
    if (helperRunning(readHelperStatus())) break
  }
  pushConfig()
  emit('wifi', null)
  toast('success', 'Wi-Fi mode helper installed', 'Wi-Fi mode now turns on by itself when you play.')
  return wifiStatus()
}

export async function uninstallHelper(): Promise<WifiModeStatus> {
  await runElevated(['-Uninstall'])
  emit('wifi', null)
  return wifiStatus()
}

export function helperNeedsUpdate(st: WifiModeStatus): boolean {
  return st.helperInstalled && !!st.helperVersion && st.helperVersion !== BUNDLED_HELPER_VERSION
}

export function initWifiMode(): void {
  onSettingsChange((s, prev) => {
    if (s.wifiMode.enabled !== prev.wifiMode.enabled || s.wifiMode.scope !== prev.wifiMode.scope) {
      pushConfig()
      setTimeout(() => emit('wifi', null), 3500)
    }
  })
  // After a game the helper leaves Wi-Fi scanning off, because turning it on cuts the connection for
  // about 4 seconds. Nobody at the PC for 10 minutes is a good moment for it.
  setInterval(() => {
    if (process.env['VANTA_DATA_DIR'] && !process.env['VANTA_NETWORK_DIR']) return
    if (powerMonitor.getSystemIdleTime() < 600) return
    const st = readHelperStatus()
    // a game started outside Vanta is not in `tracked`; the helper's last line says whether one is still open
    if (st?.version === BUNDLED_HELPER_VERSION && st.scansOff && !st.tracked?.length && st.lastEvent?.startsWith('No game running')) writeInbox('restore.json', { idle: true })
  }, 60_000).unref()
  // keep the helper's copy of the settings current
  if (helperInstalled()) pushConfig()
  // Wi-Fi mode comes with Vanta: the first time it opens (and once after an update that brings a
  // newer helper) it sets the helper up by itself. That needs one Windows admin prompt; if it is
  // declined it is not asked again automatically (Settings > Network still has the button).
  setTimeout(() => void autoSetup(), 6000)
}

async function autoSetup(): Promise<void> {
  if (process.env['VANTA_DATA_DIR']) return // a test profile must not install anything on the PC
  const s = getSettings()
  if (process.platform !== 'win32' || !s.wifiMode.enabled || s.wifiHelperAutoAsked === BUNDLED_HELPER_VERSION) return
  const st = readHelperStatus()
  const current = helperInstalled() && st?.version === BUNDLED_HELPER_VERSION
  if (current) {
    updateSettings({ wifiHelperAutoAsked: BUNDLED_HELPER_VERSION })
    return
  }
  if ((await wifiAdapters()).length === 0) return // no Wi-Fi on this PC: nothing to set up
  updateSettings({ wifiHelperAutoAsked: BUNDLED_HELPER_VERSION })
  try {
    await installHelper(existsSync(LEGACY_SCRIPT))
  } catch (e) {
    log.info(`automatic Wi-Fi mode setup skipped: ${errorText(e)}`)
    toast('info', 'Wi-Fi mode is not set up', 'You can set it up any time in Settings > Network.')
  }
}
