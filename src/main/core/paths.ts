import { app } from 'electron'
import { join } from 'path'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'

/**
 * All of Vanta's data lives under one root, %APPDATA%\VantaClient by default.
 * A pointer file in the default location lets the user move the root (Settings > Storage).
 */
let root: string | undefined

function defaultRoot(): string {
  return join(app.getPath('appData'), 'VantaClient')
}

export function dataRoot(): string {
  if (root) return root
  if (process.env["VANTA_DATA_DIR"]) {
    root = process.env["VANTA_DATA_DIR"]
    mkdirSync(root, { recursive: true })
    return root
  }
  const def = defaultRoot()
  const pointer = join(def, 'location.json')
  root = def
  if (existsSync(pointer)) {
    try {
      const p = JSON.parse(readFileSync(pointer, 'utf8')).dataDir
      if (typeof p === 'string' && p.length > 3) root = p
    } catch {
      /* ignore a broken pointer, use the default */
    }
  }
  mkdirSync(root, { recursive: true })
  return root
}

export function setDataRoot(dir: string): void {
  const def = defaultRoot()
  mkdirSync(def, { recursive: true })
  writeFileSync(join(def, 'location.json'), JSON.stringify({ dataDir: dir }, null, 2))
  root = dir
  mkdirSync(dir, { recursive: true })
}

/** Used by tests and the CLI harness: point the data root somewhere without writing a pointer. */
export function overrideDataRoot(dir: string): void {
  root = dir
  mkdirSync(dir, { recursive: true })
}

function sub(...parts: string[]): string {
  const p = join(dataRoot(), ...parts)
  mkdirSync(p, { recursive: true })
  return p
}

export const paths = {
  root: () => dataRoot(),
  meta: () => sub('meta'),
  versions: () => sub('meta', 'versions'),
  libraries: () => sub('meta', 'libraries'),
  assets: () => sub('meta', 'assets'),
  runtimes: () => sub('meta', 'runtimes'),
  installers: () => sub('meta', 'installers'),
  instances: () => sub('instances'),
  cache: () => sub('cache'),
  thumbs: () => sub('cache', 'thumbs'),
  textures: () => sub('cache', 'textures'),
  skins: () => sub('skins'),
  logs: () => sub('logs'),
  temp: () => sub('cache', 'tmp'),
  settingsFile: () => join(dataRoot(), 'settings.json'),
  accountsFile: () => join(dataRoot(), 'accounts.dat')
}

/** Files shipped with the app (helper scripts, the Vanta mod jar). */
export function resourcePath(...parts: string[]): string {
  if (app.isPackaged) return join(process.resourcesPath, ...parts)
  // dev: repository root
  const repo = join(app.getAppPath())
  if (parts[0] === 'mod' || parts[0] === 'start') return join(repo, parts[0], 'dist', ...parts.slice(1))
  return join(repo, ...parts)
}
