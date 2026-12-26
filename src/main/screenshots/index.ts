import { clipboard, ClipboardItem, nativeImage, shell } from 'electron'
import { execFile } from 'child_process'
import { createHash } from 'crypto'
import { existsSync, readdirSync, statSync, writeFileSync } from 'fs'
import { extname, join } from 'path'
import { promisify } from 'util'
import type { Screenshot } from '@shared/types'
import { paths } from '../core/paths'
import { isInside } from '../core/safepath'
import { emit } from '../core/events'
import { gameDir, listInstances } from '../instances/store'
import { bedrockDataRoots } from '../bedrock'

const run = promisify(execFile)
const IMAGE = new Set(['.png', '.jpg', '.jpeg'])

/** Folders Vanta treats as screenshot folders (used both for discovery and as an allow-list). */
export function screenshotRoots(): { dir: string; instanceId: string; instanceName: string; source: Screenshot['source'] }[] {
  const roots: { dir: string; instanceId: string; instanceName: string; source: Screenshot['source'] }[] = []
  for (const inst of listInstances()) {
    roots.push({ dir: join(gameDir(inst), 'screenshots'), instanceId: inst.id, instanceName: inst.name, source: 'java' })
  }
  for (const r of bedrockDataRoots()) {
    roots.push({ dir: join(r, 'games', 'com.mojang', 'Screenshots'), instanceId: 'bedrock', instanceName: 'Bedrock Edition', source: 'bedrock' })
  }
  return roots
}

function walk(dir: string, depth: number, out: string[]): void {
  if (!existsSync(dir) || depth < 0) return
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, d.name)
    if (d.isDirectory()) walk(p, depth - 1, out)
    else if (IMAGE.has(extname(d.name).toLowerCase())) out.push(p)
  }
}

export function listScreenshots(): Screenshot[] {
  const out: Screenshot[] = []
  for (const root of screenshotRoots()) {
    const files: string[] = []
    walk(root.dir, root.source === 'bedrock' ? 3 : 0, files)
    for (const f of files) {
      try {
        const st = statSync(f)
        out.push({
          path: f,
          fileName: f.split(/[\\/]/).pop()!,
          instanceId: root.instanceId,
          instanceName: root.instanceName,
          time: st.mtimeMs,
          size: st.size,
          source: root.source
        })
      } catch {
        /* vanished */
      }
    }
  }
  return out.sort((a, b) => b.time - a.time)
}

/** Only files inside a known screenshot folder may be served, copied or deleted. */
export function assertScreenshot(path: string): string {
  if (!IMAGE.has(extname(path).toLowerCase())) throw new Error('Not an image')
  if (!screenshotRoots().some((r) => isInside(r.dir, path))) throw new Error('That file is not in a screenshot folder')
  if (!existsSync(path)) throw new Error('The screenshot no longer exists')
  return path
}

/** Small JPEG thumbnail, cached on disk (keyed by path + modification time). */
export async function thumbnail(path: string): Promise<string> {
  assertScreenshot(path)
  const st = statSync(path)
  const key = createHash('sha1').update(`${path}|${st.mtimeMs}|${st.size}`).digest('hex')
  const out = join(paths.thumbs(), `${key}.jpg`)
  if (existsSync(out)) return out
  let img: Electron.NativeImage
  try {
    img = await nativeImage.createThumbnailFromPath(path, { width: 480, height: 270 })
  } catch {
    img = nativeImage.createFromPath(path)
    const { width, height } = img.getSize()
    if (width > 480) img = img.resize({ width: 480, height: Math.round((height / width) * 480), quality: 'good' })
  }
  writeFileSync(out, img.toJPEG(82))
  return out
}

export async function copyImage(path: string): Promise<void> {
  const img = nativeImage.createFromPath(assertScreenshot(path))
  if (img.isEmpty()) throw new Error('Could not read the image')
  const png = img.toPNG()
  await clipboard.write([new ClipboardItem({ 'image/png': new Blob([new Uint8Array(png)], { type: 'image/png' }) })])
}

/** Puts the file itself on the clipboard (paste into Explorer, Discord, etc.). */
export async function copyFile(path: string): Promise<void> {
  assertScreenshot(path)
  await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Set-Clipboard -LiteralPath $env:VANTA_FILE'], { windowsHide: true, timeout: 10000, env: { ...process.env, VANTA_FILE: path } })
}

export function reveal(path: string): void {
  shell.showItemInFolder(assertScreenshot(path))
}

export async function openExternal(path: string): Promise<void> {
  const err = await shell.openPath(assertScreenshot(path))
  if (err) throw new Error(err)
}

/** Moves to the Recycle Bin (recoverable). */
export async function remove(path: string): Promise<void> {
  await shell.trashItem(assertScreenshot(path))
  emit('screenshots', null)
}
