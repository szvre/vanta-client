import { copyFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { join } from 'path'
import { DEFAULT_SETTINGS, THEMES, christmasSeason, MENU_DESIGNS, type Settings } from '@shared/types'
import { paths } from './core/paths'
import { logger } from './core/log'

const log = logger('settings')
let current: Settings | undefined

export function getSettings(): Settings {
  if (current) return current
  current = structuredClone(DEFAULT_SETTINGS)
  const f = paths.settingsFile()
  if (existsSync(f)) {
    try {
      const saved = JSON.parse(readFileSync(f, 'utf8')) as Partial<Settings>
      current = { ...current, ...saved, wifiMode: { ...DEFAULT_SETTINGS.wifiMode, ...(saved.wifiMode ?? {}) } }
      // v2: bigger default interface; removed themes fall back to Charcoal
      if ((saved.settingsVersion ?? 1) < 2) {
        if ((saved.uiScale ?? 100) === 100) current.uiScale = 115
        current.settingsVersion = 2
      }
      if (!THEMES.some((t) => t.id === current!.theme)) current.theme = 'dark'
      if (current.theme.startsWith('christmas') && !christmasSeason()) current.theme = 'dark'
      if (current.language !== 'de') current.language = 'en'
      current.online = current.online !== false
    } catch (e) {
      log.error('settings.json is unreadable; using defaults', e)
      try {
        copyFileSync(f, `${f}.unreadable`) // the next change writes over it
      } catch {
        /* nothing more to do */
      }
    }
  }
  return current
}

const listeners: ((s: Settings, prev: Settings) => void)[] = []
export function onSettingsChange(fn: (s: Settings, prev: Settings) => void): void {
  listeners.push(fn)
}

export function updateSettings(patch: Partial<Settings>): Settings {
  const prev = getSettings()
  const next: Settings = { ...prev, ...patch }
  // validation
  next.defaultMemoryMb = clamp(Math.round(next.defaultMemoryMb), 512, 65536)
  next.maxConcurrentDownloads = clamp(Math.round(next.maxConcurrentDownloads), 1, 32)
  next.uiScale = clamp(Math.round(next.uiScale ?? 115), 75, 150)
  if (!['square', 'normal', 'round'].includes(next.corners)) next.corners = 'normal'
  if (!THEMES.some((t) => t.id === next.theme)) next.theme = 'dark'
  if (next.language !== 'de') next.language = 'en'
  next.online = next.online !== false
  if (!MENU_DESIGNS.some((d) => d.id === next.menuDesign)) next.menuDesign = 'rail'
  if (next.heroStyle && !['classic', 'glow', 'gradient', 'plain', 'image'].includes(next.heroStyle)) next.heroStyle = 'glow'
  for (const k of ['buttonColor', 'buttonBg', 'frameColor'] as const) if (next[k] && !/^#[0-9a-fA-F]{6}$/.test(next[k]!)) next[k] = undefined
  if (!/^#[0-9a-fA-F]{6}$/.test(next.accent)) next.accent = DEFAULT_SETTINGS.accent
  if (next.msaClientId && !/^[0-9a-fA-F-]{36}$/.test(next.msaClientId.trim())) throw new Error('The client ID must be a GUID like 1a2b3c4d-....')
  // sign-ins and messages go there: never unencrypted, except to this PC (tests)
  if (next.serviceUrl && !/^(https:\/\/[^\s]+|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?)$/.test(next.serviceUrl.trim())) throw new Error('The service address must start with https://')
  current = next
  const f = paths.settingsFile()
  writeFileSync(f + '.tmp', JSON.stringify(next, null, 2))
  renameSync(f + '.tmp', f)
  if (next.menuDesign !== prev.menuDesign) writeMenuDesign()
  for (const l of listeners) {
    try {
      l(next, prev)
    } catch (e) {
      log.error('settings listener failed', e)
    }
  }
  return next
}

export const menuFile = (): string => join(paths.root(), 'menu.json')

/** The in-game main menu reads its design from here, also while a game is running or when it was started outside Vanta. */
export function writeMenuDesign(): void {
  try {
    const text = JSON.stringify({ design: getSettings().menuDesign })
    if (existsSync(menuFile()) && readFileSync(menuFile(), 'utf8') === text) return
    writeFileSync(menuFile() + '.tmp', text)
    renameSync(menuFile() + '.tmp', menuFile())
  } catch (e) {
    log.error('could not write menu.json', e)
  }
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo))
}
