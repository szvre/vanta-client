import { shell } from 'electron'
import { execFile } from 'child_process'
import { copyFileSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'fs'
import { join } from 'path'
import { promisify } from 'util'
import type { BedrockGraphics, BedrockRunning, BedrockStatus } from '@shared/types'
import { logger } from '../core/log'

const run = promisify(execFile)
const log = logger('bedrock')

/**
 * Bedrock Edition on Windows is a Microsoft Store / Xbox app. Vanta does not launch its files
 * directly (that would bypass Store licensing): it starts the installed official game through
 * the "minecraft:" protocol it registers, reads its status, and edits its own options.txt
 * (only while the game is closed) for graphics presets.
 */

const PACKAGES = [
  { name: 'Microsoft.MinecraftUWP', edition: 'release' as const, uri: 'minecraft:', exe: 'Minecraft.Windows' },
  { name: 'Microsoft.MinecraftWindowsBeta', edition: 'preview' as const, uri: 'minecraft-preview:', exe: 'Minecraft.WindowsBeta' }
]

async function ps(cmd: string): Promise<string> {
  const { stdout } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { windowsHide: true, timeout: 20000 })
  return stdout
}

/** Data roots of the GDK build (%APPDATA%\Minecraft Bedrock\Users\*) and the old UWP build. */
export function bedrockDataRoots(): string[] {
  const roots: string[] = []
  const appData = process.env['APPDATA']
  const local = process.env['LOCALAPPDATA']
  if (appData) {
    const users = join(appData, 'Minecraft Bedrock', 'Users')
    if (existsSync(users)) {
      for (const d of readdirSync(users, { withFileTypes: true })) if (d.isDirectory()) roots.push(join(users, d.name))
    }
  }
  if (local) {
    const uwp = join(local, 'Packages', 'Microsoft.MinecraftUWP_8wekyb3d8bbwe', 'LocalState')
    if (existsSync(join(uwp, 'games'))) roots.push(uwp)
  }
  return roots
}

/** The options.txt the game used most recently (one per signed-in Xbox user). */
export function optionsFile(): string | undefined {
  const files = bedrockDataRoots()
    .map((r) => join(r, 'games', 'com.mojang', 'minecraftpe', 'options.txt'))
    .filter((f) => existsSync(f))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)
  return files[0]
}

export async function bedrockStatus(): Promise<BedrockStatus> {
  if (process.platform !== 'win32') {
    return { installed: false, running: false, platformNote: 'Bedrock Edition integration is available on Windows only.' }
  }
  let found: { name: string; version: string; edition: 'release' | 'preview' } | undefined
  try {
    const out = await ps(
      // -Name takes a single name, so query each package in turn
      `${PACKAGES.map((p) => `'${p.name}'`).join(',')} | ForEach-Object { Get-AppxPackage -Name $_ } | ForEach-Object { "$($_.Name)|$($_.Version)" }`
    )
    for (const line of out.split(/\r?\n/).filter(Boolean)) {
      const [name, version] = line.trim().split('|')
      const p = PACKAGES.find((x) => x.name === name)
      if (p && (!found || p.edition === 'release')) found = { name, version, edition: p.edition }
    }
  } catch (e) {
    log.warn(`could not query Store packages: ${e}`)
  }
  return {
    installed: !!found,
    packageName: found?.name,
    version: found?.version,
    edition: found?.edition,
    dataDir: bedrockDataRoots()[0],
    running: await isRunning(),
    platformNote: found
      ? 'Bedrock is launched through the official Microsoft Store app, so your Microsoft account and license are handled by Minecraft itself. Mods and the Vanta in-game menu are Java-only; the Right Shift HUD below works over Bedrock.'
      : 'Minecraft for Windows (Bedrock) is not installed. Get it from the Microsoft Store or the Xbox app.'
  }
}

async function isRunning(): Promise<boolean> {
  try {
    return (await bedrockRunning()).running
  } catch {
    return false
  }
}

export async function launchBedrock(edition: 'release' | 'preview' = 'release'): Promise<void> {
  const st = await bedrockStatus()
  if (!st.installed) throw new Error('Minecraft for Windows is not installed')
  const p = PACKAGES.find((x) => x.edition === edition) ?? PACKAGES[0]
  asked = 'starting'
  askedAt = Date.now()
  await shell.openExternal(p.uri)
}

export async function openStorePage(): Promise<void> {
  await shell.openExternal('ms-windows-store://pdp/?ProductId=9NBLGGH2JHXJ')
}

// ---------------- graphics (options.txt) ----------------

const KEYS: Record<keyof BedrockGraphics, string> = {
  renderDistance: 'gfx_viewdistance',
  vsync: 'gfx_vsync',
  fancyGraphics: 'gfx_fancygraphics',
  smoothLighting: 'gfx_smoothlighting',
  fancyClouds: 'gfx_toggleclouds',
  particleRenderDistance: 'gfx_particleviewdistance',
  maxFramerate: 'gfx_max_framerate'
}

function parse(text: string): Map<string, string> {
  const m = new Map<string, string>()
  for (const line of text.split(/\r?\n/)) {
    const i = line.indexOf(':')
    if (i > 0) m.set(line.slice(0, i), line.slice(i + 1))
  }
  return m
}

export function readGraphics(): BedrockGraphics | undefined {
  const f = optionsFile()
  if (!f) return undefined
  const m = parse(readFileSync(f, 'utf8'))
  const num = (k: string) => (m.has(k) ? Number(m.get(k)) : undefined)
  const bool = (k: string) => (m.has(k) ? m.get(k) === '1' : undefined)
  const vd = num(KEYS.renderDistance)
  return {
    renderDistance: vd !== undefined ? Math.round(vd / 16) : undefined,
    vsync: bool(KEYS.vsync),
    fancyGraphics: bool(KEYS.fancyGraphics),
    smoothLighting: bool(KEYS.smoothLighting),
    fancyClouds: bool(KEYS.fancyClouds),
    particleRenderDistance: num(KEYS.particleRenderDistance),
    maxFramerate: num(KEYS.maxFramerate)
  }
}

/** Writes graphics settings (only keys the file already has). The game must be closed. */
export async function writeGraphics(g: BedrockGraphics): Promise<BedrockGraphics | undefined> {
  if (await isRunning()) throw new Error('Close Minecraft Bedrock first: it overwrites options.txt when it exits.')
  const f = optionsFile()
  if (!f) throw new Error('Bedrock options.txt not found. Start Bedrock once first.')
  const text = readFileSync(f, 'utf8')
  const values: Partial<Record<string, string>> = {}
  if (g.renderDistance !== undefined) values[KEYS.renderDistance] = String(Math.max(4, Math.min(96, Math.round(g.renderDistance))) * 16)
  if (g.vsync !== undefined) values[KEYS.vsync] = g.vsync ? '1' : '0'
  if (g.fancyGraphics !== undefined) values[KEYS.fancyGraphics] = g.fancyGraphics ? '1' : '0'
  if (g.smoothLighting !== undefined) values[KEYS.smoothLighting] = g.smoothLighting ? '1' : '0'
  if (g.fancyClouds !== undefined) values[KEYS.fancyClouds] = g.fancyClouds ? '1' : '0'
  if (g.particleRenderDistance !== undefined) values[KEYS.particleRenderDistance] = String(Math.max(0, Math.min(2, Math.round(g.particleRenderDistance))))
  if (g.maxFramerate !== undefined) values[KEYS.maxFramerate] = String(Math.max(0, Math.min(1000, Math.round(g.maxFramerate))))
  copyFileSync(f, `${f}.vanta-backup`)
  const lines = text.split(/\r?\n/).map((line) => {
    const i = line.indexOf(':')
    if (i <= 0) return line
    const k = line.slice(0, i)
    return k in values ? `${k}:${values[k]}` : line
  })
  writeFileSync(f, lines.join('\n'))
  return readGraphics()
}

export const BEDROCK_PRESETS: Record<'performance' | 'balanced' | 'quality', BedrockGraphics> = {
  performance: { renderDistance: 10, vsync: false, fancyGraphics: false, smoothLighting: false, fancyClouds: false, particleRenderDistance: 0, maxFramerate: 0 },
  balanced: { renderDistance: 16, vsync: false, fancyGraphics: true, smoothLighting: true, fancyClouds: true, particleRenderDistance: 1, maxFramerate: 0 },
  quality: { renderDistance: 32, vsync: true, fancyGraphics: true, smoothLighting: true, fancyClouds: true, particleRenderDistance: 2, maxFramerate: 0 }
}

/** Whether Bedrock (Minecraft for Windows, release or Preview) is running right now. */
// What Vanta asked the game to do last, so "Starting" and "Closing" stay right even while the
// launcher sits hidden behind the game.
let asked: 'starting' | 'stopping' | null = null
let askedAt = 0
let seenSince = 0

/**
 * Bedrock's state from its process. (tasklist /V, which reports window titles, can take 20 s
 * when run from Vanta, so it isn't used: a game Vanta just opened counts as starting for its
 * first 10 seconds.) Open = running; closing after Stop; gone = idle.
 */
export async function bedrockRunning(): Promise<BedrockRunning> {
  if (process.platform !== 'win32') return { running: false, state: 'idle' }
  let rows: string[][] = []
  try {
    const { stdout } = await run('tasklist', ['/FO', 'CSV', '/NH', '/FI', 'IMAGENAME eq Minecraft.Windows*'], { windowsHide: true, timeout: 8000 })
    rows = stdout
      .split(/\r?\n/)
      .filter((l) => l.startsWith('"'))
      .map((l) => l.slice(1, -1).split('","'))
      .filter((c) => PACKAGES.some((p) => c[0]?.toLowerCase() === `${p.exe.toLowerCase()}.exe`))
  } catch {
    // unknown: keep the last answer rather than flashing Play
    return last
  }
  const now = Date.now()
  const pkg = rows.length ? PACKAGES.find((p) => rows[0][0].toLowerCase() === `${p.exe.toLowerCase()}.exe`) : undefined
  let state: BedrockRunning['state']
  if (!rows.length) {
    seenSince = 0
    if (asked === 'starting' && now - askedAt < 45000) state = 'starting'
    else {
      asked = null
      state = 'idle'
    }
  } else {
    if (!seenSince) seenSince = now
    if (asked === 'stopping' && now - askedAt < 20000) state = 'stopping'
    else if (asked === 'starting' && now - seenSince < 10000) state = 'starting'
    else {
      if (asked) asked = null
      state = 'running'
    }
  }
  last = { running: state === 'running' || state === 'stopping', state, edition: pkg?.edition }
  return last
}
let last: BedrockRunning = { running: false, state: 'idle' }

/**
 * Closes Bedrock like clicking X on its window, so the game saves; if it is still open
 * after 10 seconds it is ended.
 */
export async function stopBedrock(): Promise<void> {
  if (process.platform !== 'win32') return
  asked = 'stopping'
  askedAt = Date.now()
  const names = PACKAGES.map((p) => `'${p.exe}'`).join(',')
  await ps(`Get-Process -Name ${names} -ErrorAction SilentlyContinue | ForEach-Object { [void]$_.CloseMainWindow() }`).catch(() => '')
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 500))
    if ((await bedrockRunning()).state === 'idle') return
  }
  log.info('Bedrock did not close its window in time; ending the process')
  await ps(`Get-Process -Name ${names} -ErrorAction SilentlyContinue | Stop-Process -Force`).catch(() => '')
}
