import { existsSync, readdirSync, renameSync, unlinkSync } from 'fs'
import { join } from 'path'
import type { InstalledMod, Instance, ModrinthVersion } from '@shared/types'
import { downloadFile } from '../core/download'
import { emit } from '../core/events'
import { errorText, logger } from '../core/log'
import { safeJoin } from '../core/safepath'
import { readEntry } from '../core/zip'
import { getInstance, saveInstance } from '../instances/store'
import * as api from './api'
import { fits, parseVersion } from './fabricver'
import { contentDir, isCompatible, listInstalled, loadersFor, type ContentType } from './mods'

const log = logger('fit-mods')
type Rules = Record<string, string | string[]>

interface Jar {
  file: string
  id: string
  name: string
  version: string
  depends: Rules
  breaks: Rules
}

async function readJar(dir: string, file: string): Promise<Jar | undefined> {
  try {
    const raw = await readEntry(join(dir, file), 'fabric.mod.json')
    if (!raw) return undefined
    // some mods have line breaks inside their texts, which strict JSON does not allow
    const j = JSON.parse(raw.toString('utf8').replace(/^\uFEFF/, '').replace(/[\n\r\t]+/g, ' ')) as Partial<Jar>
    if (!j.id || !j.version) return undefined
    return { file, id: j.id, name: j.name ?? j.id, version: j.version, depends: j.depends ?? {}, breaks: j.breaks ?? {} }
  } catch {
    return undefined
  }
}

const readAll = async (dir: string): Promise<Jar[]> => {
  const out: Jar[] = []
  for (const f of readdirSync(dir)) if (f.endsWith('.jar')) {
    const j = await readJar(dir, f)
    if (j) out.push(j)
  }
  return out
}

/** What the version of a Modrinth entry most likely is: "mc1.21.11-0.8.12-fabric" -> 0.8.12 */
export function guessVersion(v: Pick<ModrinthVersion, 'version_number'>, mc: string): string | undefined {
  const s = v.version_number.split(mc).join(' ')
  const m = /(\d+\.\d+(?:\.\d+)*)(-(?:alpha|beta|rc|pre)[.-]?\d*)?/i.exec(s)
  return m && parseVersion(m[0]) ? m[0] : undefined
}

/** The version of a mod that suits every rule: a finished one before a test version, then the newest. */
export function chooseVersion(list: ModrinthVersion[], rules: (string | string[])[], pinned: (string | undefined)[], inst: Instance): ModrinthVersion | undefined {
  const good = list
    .filter((v) => isCompatible(v, inst, 'mod'))
    .filter((v) => {
      const g = guessVersion(v, inst.mcVersion)
      return g ? rules.every((r) => fits(r, g) === true) : pinned.includes(v.id)
    })
    .sort((a, b) => Date.parse(b.date_published) - Date.parse(a.date_published))
  return good.find((v) => pinned.includes(v.id)) ?? good.find((v) => v.version_type === 'release') ?? good[0]
}

/** The rules the other mods have for one mod's version. */
const rulesFor = (jars: Pick<Jar, 'id' | 'depends' | 'breaks'>[], id: string): { needs: (string | string[])[]; breaks: (string | string[])[] } => ({
  needs: jars.filter((x) => x.id !== id && x.depends[id] !== undefined).map((x) => x.depends[id]),
  breaks: jars.filter((x) => x.id !== id && x.breaks[id] !== undefined).map((x) => x.breaks[id])
})

/** Is this really a step forward? Not when it is older, or a test version in place of a finished one. */
export function isStepForward(now: ModrinthVersion | undefined, next: ModrinthVersion, inst: Instance, type: ContentType): boolean {
  if (!now || !isCompatible(now, inst, type)) return true // what is there is made for another Minecraft version
  if (now.version_type === 'release' && next.version_type !== 'release') return false
  return Date.parse(next.date_published) > Date.parse(now.date_published)
}

/** Installed content with the updates that are worth offering: not one that another installed mod can't work with. */
export async function listWithUpdates(id: string, type: ContentType, fresh: boolean): Promise<InstalledMod[]> {
  const list = await listInstalled(id, type, fresh ? true : 'known')
  const some = list.filter((m) => m.updateAvailable)
  if (!some.length) return list
  const inst = getInstance(id)
  const ids = some.flatMap((m) => [m.versionId, m.updateAvailable!.versionId]).filter((v): v is string => !!v)
  const infos = await versionInfos(ids).catch(() => new Map<string, ModrinthVersion>())
  const jars = type === 'mod' && inst.loader === 'fabric' ? await readAll(contentDir(inst, 'mod')) : []
  for (const m of some) {
    const next = infos.get(m.updateAvailable!.versionId)
    if (!next) continue
    const jar = jars.find((j) => j.file === m.fileName)
    const guess = jar && guessVersion(next, inst.mcVersion)
    const rules = jar && rulesFor(jars, jar.id)
    const clash = guess && rules && (rules.needs.some((r) => fits(r, guess) === false) || rules.breaks.some((r) => fits(r, guess) === true))
    if (clash || !isStepForward(m.versionId ? infos.get(m.versionId) : undefined, next, inst, type)) m.updateAvailable = undefined
  }
  return list
}

/** A version on Modrinth never changes, so each is asked for once. */
const infoCache = new Map<string, ModrinthVersion>()
async function versionInfos(ids: string[]): Promise<Map<string, ModrinthVersion>> {
  const ask = [...new Set(ids)].filter((i) => !infoCache.has(i))
  if (ask.length) for (const v of await api.versions(ask)) infoCache.set(v.id, v)
  return infoCache
}

const inUse = (e: unknown): boolean => /^(EBUSY|EPERM|EACCES)\b/.test(errorText(e))
const LATER = 'Some mods need another version. Vanta changes them when you start the game again.'

const busy = new Map<string, Promise<void>>()

/**
 * Fabric refuses to start when one mod does not like the version of another, or can't be there
 * together with it. Vanta adds Sodium and others by itself, so it also has to make them fit what the
 * player adds: it swaps the version (Voxy wants an older Sodium), or sets the mod it added aside
 * while the other one is there (VulkanMod replaces Sodium). Mods the player chose are never removed.
 */
export function fitMods(id: string, say: (line: string) => void = () => {}): Promise<void> {
  const p = (busy.get(id) ?? Promise.resolve()).then(() => run(id, say)).catch((e) => say(inUse(e) ? LATER : `Mods not checked: ${errorText(e)}`))
  busy.set(id, p)
  return p.finally(() => busy.get(id) === p && busy.delete(id))
}

async function run(id: string, say: (line: string) => void): Promise<void> {
  const inst = getInstance(id)
  if (inst.loader !== 'fabric') return
  const dir = contentDir(inst, 'mod')
  let changed = false
  let jars = await readAll(dir)

  // 1. bring back what was set aside for a mod that is gone (or switched off) now
  const aside = { ...inst.setAside }
  for (const [file, forId] of Object.entries(aside)) {
    const off = safeJoin(dir, `${file}.disabled`)
    if (!existsSync(off)) delete aside[file] // the player took it out or switched it on
    else if (!jars.some((j) => j.id === forId)) {
      delete aside[file]
      const back = await readJar(dir, `${file}.disabled`)
      if (existsSync(join(dir, file)) || (back && jars.some((j) => j.id === back.id))) continue
      renameSync(off, join(dir, file))
      say(`${back?.name ?? file} is back on`)
      changed = true
    }
  }
  if (changed) jars = await readAll(dir)

  // 2. mods that can't be there together: the one Vanta added gives way
  const known = await listInstalled(id, 'mod')
  const project = (j: Jar): string | undefined => known.find((m) => m.fileName === j.file)?.projectId
  const ours = (j: Jar): boolean => (getInstance(id).defaultMods ?? []).includes(project(j) ?? '-')
  const putAside = (j: Jar, by: Jar): void => {
    renameSync(join(dir, j.file), join(dir, `${j.file}.disabled`))
    aside[j.file] = by.id
    jars = jars.filter((x) => x !== j)
    changed = true
    say(`${j.name} is switched off while ${by.name} is installed: they can't run together`)
    // and what can't start without it
    for (const x of [...jars]) if (x.depends[j.id] !== undefined && ours(x)) putAside(x, by)
  }
  for (const a of [...jars])
    for (const [other, rule] of Object.entries(a.breaks)) {
      const b = jars.find((j) => j.id === other)
      if (!b || !jars.includes(a) || fits(rule, b.version) !== true) continue
      // a rule about some versions only is settled below by another version, if there is one
      if (rule !== '*' && !(Array.isArray(rule) && rule.includes('*'))) continue
      if (ours(b) && !ours(a)) putAside(b, a)
      else if (ours(a) && !ours(b)) putAside(a, b)
      else say(`${a.name} and ${b.name} can't run together. Switch one of them off in Mods.`)
    }

  // 3. versions that don't suit another mod
  for (const j of [...jars]) {
    const wants = jars.filter((x) => x !== j && (fits(x.depends[j.id] ?? '*', j.version) === false || (x.breaks[j.id] !== undefined && fits(x.breaks[j.id], j.version) === true)))
    if (!wants.length) continue
    const who = wants.map((x) => x.name).join(', ')
    const pid = project(j)
    try {
      if (!pid) throw new Error('it is not from Modrinth')
      const pins = await Promise.all(
        jars.map(async (x) => {
          const vid = x.depends[j.id] === undefined ? undefined : known.find((m) => m.fileName === x.file)?.versionId
          return vid ? (await api.version(vid)).dependencies.find((d) => d.project_id === pid)?.version_id : undefined
        })
      )
      const rules = jars.map((x) => x.depends[j.id]).filter((r) => r !== undefined)
      const pick = chooseVersion(await api.projectVersions(pid, loadersFor(inst, 'mod'), [inst.mcVersion]), rules, pins.map((p) => p ?? undefined), inst)
      const f = pick && (pick.files.find((x) => x.primary) ?? pick.files[0])
      if (!pick || !f) throw new Error('no version suits all of them')
      const temp = `${f.filename}.vanta-new`
      await downloadFile({ url: f.url, dest: safeJoin(dir, temp), sha1: f.hashes.sha1, sha512: f.hashes.sha512, size: f.size })
      const got = await readJar(dir, temp)
      if (!got || jars.some((x) => fits(x.depends[j.id] ?? '*', got.version) === false || (x.breaks[j.id] !== undefined && fits(x.breaks[j.id], got.version) === true))) {
        unlinkSync(join(dir, temp))
        throw new Error('no version suits all of them')
      }
      try {
        unlinkSync(join(dir, j.file))
      } catch (e) {
        unlinkSync(join(dir, temp)) // the game is open and holds the old file: nothing changes until the next start
        throw e
      }
      renameSync(join(dir, temp), safeJoin(dir, f.filename))
      jars[jars.indexOf(j)] = { ...got, file: f.filename }
      changed = true
      say(`${j.name} ${j.version} changed to ${got.version}, which ${who} needs`)
    } catch (e) {
      say(inUse(e) ? LATER : `${who} may not start with ${j.name} ${j.version}: ${errorText(e)}`)
    }
  }

  const before = inst.setAside ?? {}
  if (JSON.stringify(before) !== JSON.stringify(aside)) saveInstance({ ...getInstance(id), setAside: Object.keys(aside).length ? aside : undefined })
  if (changed) {
    log.info(`${id}: mods made to fit`)
    emit('mods', { instanceId: id })
  }
}
