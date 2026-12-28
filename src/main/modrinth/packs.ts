import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type { Instance } from '@shared/types'
import { readEntry } from '../core/zip'
import { gameDir } from '../instances/store'
import { firstStartOptions } from '../instances/firststart'
import { clientJarPath } from '../minecraft/install'

/**
 * Which resource packs and shaders are really on. A file in the folder is only on offer: the game
 * keeps its choice in options.txt (packs) and Iris in iris.properties (one shader pack).
 */
type PackType = 'resourcepack' | 'shader'

const optionsFile = (inst: Instance): string => join(gameDir(inst), 'options.txt')
const irisFile = (inst: Instance): string => join(gameDir(inst), 'config', 'iris.properties')
const text = (f: string): string => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const bare = (id: string): string => id.replace(/^file\//, '')
/** Before 1.13 packs were listed by file name alone. */
const idOf = (inst: Instance, file: string): string => (/^1\.([0-9]|1[0-2])(\.|$)/.test(inst.mcVersion) ? file : `file/${file}`)

/** The value of `key` in a file of `key<sep>value` lines. */
function line(t: string, key: string, sep: string): string | undefined {
  return t.split(/\r?\n/).find((l) => l.startsWith(key + sep))?.slice(key.length + 1)
}

/** The file with one line changed or added; everything else stays as it is. */
function withLine(t: string, key: string, sep: string, value: string): string {
  const eol = t.includes('\r\n') ? '\r\n' : '\n'
  const lines = t.split(/\r?\n/)
  const i = lines.findIndex((l) => l.startsWith(key + sep))
  if (i >= 0) lines[i] = key + sep + value
  else lines.splice(lines.at(-1) === '' ? lines.length - 1 : lines.length, 0, key + sep + value)
  return lines.join(eol)
}

function list(t: string, key: string): string[] {
  try {
    const l = JSON.parse(line(t, key, ':') ?? '[]') as unknown
    return Array.isArray(l) ? l.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

const unescape = (v: string): string => v.trimStart().replace(/\\u([0-9a-f]{4})|\\(.)/gi, (_, u: string, c: string) => (u ? String.fromCharCode(parseInt(u, 16)) : c))
const escape = (v: string): string =>
  v.replace(/^ |[\\:=#!]/g, (c) => `\\${c}`).replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)

/** File names of what the game has switched on, in the game's own order. */
export function activePacks(inst: Instance, type: PackType): string[] {
  if (type === 'resourcepack') return list(text(optionsFile(inst)), 'resourcePacks').map(bare)
  const t = text(irisFile(inst))
  const pack = unescape(line(t, 'shaderPack', '=') ?? '')
  return pack && line(t, 'enableShaders', '=')?.trim() !== 'false' ? [pack] : []
}

function writeShader(inst: Instance, pack: string | undefined): void {
  const f = irisFile(inst)
  let t = text(f)
  if (pack !== undefined) t = withLine(t, 'shaderPack', '=', escape(pack))
  t = withLine(t, 'enableShaders', '=', String(pack !== undefined))
  mkdirSync(dirname(f), { recursive: true })
  writeFileSync(f, t)
}

export async function setPackActive(inst: Instance, type: PackType, file: string, on: boolean): Promise<void> {
  if (type === 'shader') {
    if (on || activePacks(inst, 'shader').includes(file)) writeShader(inst, on ? file : undefined)
    return
  }
  // the game drops a pack made for other versions unless it is also on its "use it anyway" list
  const old = on && !(await fits(inst, file))
  firstStartOptions(gameDir(inst))
  const f = optionsFile(inst)
  let t = text(f)
  const id = idOf(inst, file)
  const without = (k: string): string[] => list(t, k).filter((x) => bare(x) !== file)
  const packs = without('resourcePacks')
  const odd = without('incompatibleResourcePacks')
  t = withLine(t, 'resourcePacks', ':', JSON.stringify(on ? [...packs, id] : packs))
  t = withLine(t, 'incompatibleResourcePacks', ':', JSON.stringify(old ? [...odd, id] : odd))
  writeFileSync(f, t)
}

/** An update gave a pack a new file name: it stays on, and in its place. */
export function renamePack(inst: Instance, type: PackType, from: string, to: string): void {
  if (from === to || !activePacks(inst, type).includes(from)) return
  if (type === 'shader') return writeShader(inst, to)
  const f = optionsFile(inst)
  let t = text(f)
  for (const k of ['resourcePacks', 'incompatibleResourcePacks'])
    if (list(t, k).some((x) => bare(x) === from)) t = withLine(t, k, ':', JSON.stringify(list(t, k).map((x) => (bare(x) === from ? idOf(inst, to) : x))))
  writeFileSync(f, t)
}

type Format = number | [number, number?]
interface PackMeta {
  pack_format?: number
  supported_formats?: number | [number, number] | { min_inclusive?: number; max_inclusive?: number }
  min_format?: Format
  max_format?: Format
}

/** The range of resource pack formats a pack says it works with. */
export function packRange(p: PackMeta): [number, number] | undefined {
  const major = (v?: Format): number | undefined => (Array.isArray(v) ? v[0] : v)
  const min = major(p.min_format)
  const max = major(p.max_format)
  if (min !== undefined && max !== undefined) return [min, max]
  const s = p.supported_formats
  if (typeof s === 'number') return [s, s]
  if (Array.isArray(s)) return [s[0], s[1]]
  if (s?.min_inclusive !== undefined && s.max_inclusive !== undefined) return [s.min_inclusive, s.max_inclusive]
  return typeof p.pack_format === 'number' ? [p.pack_format, p.pack_format] : undefined
}

/** False only when both sides are known and don't match. */
async function fits(inst: Instance, file: string): Promise<boolean> {
  try {
    const p = join(gameDir(inst), 'resourcepacks', file)
    const raw = statSync(p).isDirectory() ? readFileSync(join(p, 'pack.mcmeta')) : await readEntry(p, 'pack.mcmeta')
    const ver = await readEntry(clientJarPath(inst.mcVersion), 'version.json')
    if (!raw || !ver) return true
    const range = packRange((JSON.parse(raw.toString('utf8').replace(/^\uFEFF/, '')) as { pack?: PackMeta }).pack ?? {})
    const v = (JSON.parse(ver.toString('utf8')) as { pack_version?: number | { resource?: number; resource_major?: number } }).pack_version
    const now = typeof v === 'number' ? v : (v?.resource_major ?? v?.resource)
    return !range || now === undefined || (now >= range[0] && now <= range[1])
  } catch {
    return true
  }
}
