import { shell } from 'electron'
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { extname, join } from 'path'
import type { CreateInstanceRequest, Instance } from '@shared/types'
import { paths } from '../core/paths'
import { isInside, toFolderName } from '../core/safepath'
import { emit } from '../core/events'
import { logger } from '../core/log'
import { getSettings } from '../settings'

const log = logger('instances')

export function instanceDir(id: string): string {
  if (!/^[A-Za-z0-9 _\-().,'!&+]+$/.test(id)) throw new Error('Bad instance id')
  const dir = join(paths.instances(), id)
  if (/^[. ]+$/.test(id) || !isInside(paths.instances(), dir)) throw new Error('Bad instance id')
  return dir
}

export function gameDir(inst: Instance): string {
  const d = inst.gameDir && inst.gameDir.length > 3 ? inst.gameDir : join(instanceDir(inst.id), 'minecraft')
  mkdirSync(d, { recursive: true })
  return d
}

export function listInstances(): Instance[] {
  const out: Instance[] = []
  for (const d of readdirSync(paths.instances(), { withFileTypes: true })) {
    if (!d.isDirectory()) continue
    const f = join(paths.instances(), d.name, 'instance.json')
    if (!existsSync(f)) continue
    try {
      const inst = JSON.parse(readFileSync(f, 'utf8')) as Instance
      inst.id = d.name
      out.push(inst)
    } catch (e) {
      log.warn(`skipping unreadable ${f}: ${e}`)
    }
  }
  return out.sort((a, b) => (b.lastPlayed ?? b.created) - (a.lastPlayed ?? a.created))
}

export function getInstance(id: string): Instance {
  const f = join(instanceDir(id), 'instance.json')
  if (!existsSync(f)) throw new Error('This instance no longer exists')
  const inst = JSON.parse(readFileSync(f, 'utf8')) as Instance
  inst.id = id
  return inst
}

export function saveInstance(inst: Instance): Instance {
  const dir = instanceDir(inst.id)
  mkdirSync(dir, { recursive: true })
  const f = join(dir, 'instance.json')
  writeFileSync(f + '.tmp', JSON.stringify(inst, null, 2))
  renameSync(f + '.tmp', f)
  emit('instances', null)
  return inst
}

/** The program an instance starts with: only ever a Java. */
function checkJava(p: unknown): void {
  if (p && (typeof p !== 'string' || !/[\\/]javaw?(\.exe)?$/i.test(p) || /^[\\/]{2}/.test(p))) throw new Error('Pick java.exe or javaw.exe on this PC')
}

export function updateInstance(id: string, patch: Partial<Instance>): Instance {
  const inst = getInstance(id)
  const allowed: (keyof Instance)[] = ['name', 'icon', 'javaPath', 'memoryMb', 'jvmArgs', 'resolution', 'vantaMod', 'performanceProfile', 'gameDir']
  checkJava(patch.javaPath)
  for (const k of allowed) if (k in patch) (inst as unknown as Record<string, unknown>)[k] = patch[k]
  if (inst.name !== undefined) inst.name = inst.name.trim().slice(0, 64) || 'Instance'
  if (inst.memoryMb !== undefined) inst.memoryMb = Math.max(512, Math.min(65536, Math.round(inst.memoryMb)))
  return saveInstance(inst)
}

function uniqueFolder(name: string): string {
  const base = toFolderName(name)
  let id = base
  let n = 2
  while (existsSync(join(paths.instances(), id))) id = `${base} (${n++})`
  return id
}

export function createInstanceRecord(req: CreateInstanceRequest, extra: Partial<Instance> = {}): Instance {
  const name = req.name.trim().slice(0, 64)
  if (!name) throw new Error('Give the instance a name')
  checkJava(req.javaPath)
  const id = uniqueFolder(name)
  const dir = instanceDir(id)
  mkdirSync(join(dir, 'minecraft'), { recursive: true })
  const s = getSettings()
  const inst: Instance = {
    id,
    name,
    mcVersion: req.mcVersion,
    loader: req.loader,
    loaderVersion: req.loaderVersion,
    icon: req.icon ?? 'builtin:grass',
    created: Date.now(),
    playTime: 0,
    javaPath: req.javaPath,
    memoryMb: req.memoryMb ?? s.defaultMemoryMb,
    gameDir: req.gameDir,
    vantaMod: req.vantaMod ?? true,
    installed: false,
    ...extra
  }
  if (req.iconFile) inst.icon = setIconFile(id, req.iconFile)
  return saveInstance(inst)
}

export function setIconFile(id: string, file: string): string {
  const ext = extname(file).toLowerCase()
  if (!['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext)) throw new Error('Pick a PNG, JPG, WebP or GIF image')
  const name = `icon${ext}`
  copyFileSync(file, join(instanceDir(id), name))
  return name
}

export function duplicateInstance(id: string): Instance {
  const src = getInstance(id)
  const newId = uniqueFolder(`${src.name} copy`)
  cpSync(instanceDir(id), instanceDir(newId), {
    recursive: true,
    filter: (p) => !/[\\/](logs|crash-reports)([\\/]|$)/.test(p.slice(instanceDir(id).length))
  })
  const copy: Instance = { ...src, id: newId, name: `${src.name} copy`, created: Date.now(), lastPlayed: undefined, playTime: 0 }
  // a custom game dir is not copied: the copy gets its own folder
  if (src.gameDir) {
    delete copy.gameDir
    cpSync(src.gameDir, join(instanceDir(newId), 'minecraft'), { recursive: true })
  }
  return saveInstance(copy)
}

/** Moves the instance folder to the Recycle Bin (recoverable). */
export async function deleteInstance(id: string): Promise<void> {
  const dir = instanceDir(id)
  if (!existsSync(dir)) return
  await shell.trashItem(dir)
  emit('instances', null)
}
