import { rmSync } from 'fs'
import { cp } from 'fs/promises'
import { join } from 'path'
import type { InstalledMod, Instance, ModrinthVersion, UpgradeMod, UpgradePlan, UpgradeResult, UpgradeTarget } from '@shared/types'
import { emit, Task } from '../core/events'
import { errorText, logger } from '../core/log'
import { createInstanceRecord, gameDir, getInstance, instanceDir, listInstances, saveInstance } from '../instances/store'
import { listLoaderVersions, loaderGameVersions } from '../loaders'
import { listVersions } from '../minecraft/manifest'
import { removeVantaMod, vantaSupported } from '../vanta/mod'
import * as api from './api'
import { load, projectOf, putInPlace, Shelf, type Ward } from './doctor'
import { readJar, suits, unscrambled } from './jar'
import { contentDir, listInstalled, loadersFor, pickVersion } from './mods'
import { solve, type Entry, type State } from './solve'

const log = logger('upgrade')
const isVanta = (m: { fileName: string }): boolean => /^vanta-[\d.]+\+.+\.jar(\.disabled)?$/.test(m.fileName)

/** Newer Minecraft versions, and how many of the instance's mods are out for each. */
export async function targets(id: string): Promise<UpgradeTarget[]> {
  const inst = getInstance(id)
  const { versions } = await listVersions()
  const at = versions.findIndex((v) => v.id === inst.mcVersion)
  const known = await loaderGameVersions(inst.loader).catch(() => undefined)
  const list = versions.slice(0, at < 0 ? undefined : at).filter((v) => v.type === 'release' && (!known || known.includes(v.id)))
  if (!list.length || inst.loader === 'vanilla') return list.map((v) => ({ id: v.id, date: v.releaseTime, ready: 0, total: 0 }))
  const mods = (await listInstalled(id, 'mod')).filter((m) => m.enabled && !isVanta(m))
  const projs = new Map((await api.projects([...new Set(mods.map((m) => m.projectId).filter((p): p is string => !!p))])).map((p) => [p.id, p]))
  return list.map((v) => ({ id: v.id, date: v.releaseTime, vanta: !!vantaSupported({ loader: inst.loader, mcVersion: v.id }), total: mods.length, ready: mods.filter((m) => m.projectId && projs.get(m.projectId)?.game_versions?.includes(v.id)).length }))
}

interface Found {
  mod: InstalledMod
  version?: ModrinthVersion
  /** the file that is there says it works on the new version too */
  same?: boolean
}

async function find(inst: Instance, mods: InstalledMod[], mc: string): Promise<Found[]> {
  const next: Instance = { ...inst, mcVersion: mc }
  const dir = contentDir(inst, 'mod')
  const news = await api.updatesByHash(mods.map((m) => m.sha1).filter((h): h is string => !!h), loadersFor(inst, 'mod'), [mc])
  const out: Found[] = []
  const queue = [...mods]
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let m = queue.shift(); m; m = queue.shift()) {
        let version = m.sha1 ? news[m.sha1] : undefined
        const jar = (await readJar(join(dir, m.fileName), inst.loader).catch(() => undefined))?.jar
        // a file from somewhere else: the same mod may be on Modrinth (checked again once it is downloaded)
        const pid = m.projectId ?? (jar && (await projectOf(jar.id)))
        // a finished version is better than the newest test version
        if (pid && (!version || version.version_type !== 'release')) version = pickVersion(await api.projectVersions(pid, loadersFor(inst, 'mod'), [mc]).catch(() => []), next, 'mod') ?? version
        const rule = jar?.depends['minecraft']
        out.push({ mod: m, version, same: version ? version.id === m.versionId : !(jar?.old && unscrambled(mc)) && rule !== undefined && rule !== '*' && suits(rule, mc) === true })
      }
    })
  )
  return out.sort((a, b) => a.mod.name.localeCompare(b.mod.name))
}

/** Two instances with the same name can't be told apart: the new one gets a number. */
function freeName(name: string): string {
  const names = new Set(listInstances().map((i) => i.name))
  let out = name
  for (let n = 2; names.has(out); n++) out = `${name} (${n})`
  return out
}

/** A name for the upgraded copy: "pvp 26.3" -> "pvp 26.4" */
export const upgradedName = (name: string, from: string, to: string): string => (name.includes(from) ? name.split(from).join(to) : `${name} ${to}`)

/** What an upgrade would do, mod by mod. Nothing is downloaded or changed. */
export async function plan(id: string, mc: string): Promise<UpgradePlan> {
  const inst = getInstance(id)
  const all = inst.loader === 'vanilla' ? [] : (await listInstalled(id, 'mod')).filter((m) => !isVanta(m))
  const found = await find(inst, all.filter((m) => m.enabled), mc)
  const tell = (f: Found): UpgradeMod => ({ name: f.mod.name, iconUrl: f.mod.iconUrl, from: f.mod.version, to: f.version?.version_number, test: f.version && f.version.version_type !== 'release' ? true : undefined, unknown: f.mod.projectId ? undefined : true })
  return {
    mc,
    name: upgradedName(inst.name, inst.mcVersion, mc),
    ready: found.filter((f) => f.version && !f.same).map(tell),
    same: found.filter((f) => f.same).map(tell),
    missing: found.filter((f) => !f.version && !f.same).map(tell),
    off: all.filter((m) => !m.enabled).length,
    vanta: !!vantaSupported({ loader: inst.loader, mcVersion: mc })
  }
}

/** Puts an instance (or a copy of it) on a newer Minecraft version, with every mod that has a version for it. */
export async function upgrade(id: string, mc: string, copy: boolean, install: (id: string) => Promise<unknown>): Promise<UpgradeResult> {
  const from = getInstance(id)
  if (!(await listVersions()).versions.some((v) => v.id === mc && v.type === 'release')) throw new Error('This Minecraft version does not exist')
  const task = new Task(`Upgrading ${from.name} to ${mc}`, { instanceId: id })
  let made: Instance | undefined
  try {
    task.stage('Looking for a loader')
    const loader = from.loader === 'vanilla' ? undefined : await listLoaderVersions(from.loader, mc)
    const loaderVersion = loader && (loader.find((l) => l.tag === 'recommended') ?? loader.find((l) => l.stable) ?? loader[0])?.version
    if (loader && !loaderVersion) throw new Error(`${from.loader} has no version for Minecraft ${mc} yet`)

    // 1. every mod in its new version, worked out before anything is touched
    const off: UpgradeResult['off'] = []
    let ward: Ward | undefined
    let to: State | undefined
    let asleep: InstalledMod[] = []
    let updated = 0
    if (from.loader !== 'vanilla') {
      ward = await load(id)
      const gone = ward.installed.filter(isVanta).map((m) => m.fileName)
      ward.state.entries = ward.state.entries.filter((e) => !gone.includes(e.file!))
      const next: Ward = { ...ward, inst: { ...from, mcVersion: mc, loaderVersion }, env: { ...ward.env, mc }, state: { ...ward.state, loaderVersion: from.loader === 'forge' ? loaderVersion?.split('-').at(-1) : loaderVersion } }
      const shelf = new Shelf(next, task.signal)
      const mods = ward.installed.filter((m) => !isVanta(m))
      const found = await find(from, mods, mc)
      const entries: Entry[] = []
      const queue = found.filter((f) => f.mod.enabled)
      asleep = found.filter((f) => !f.mod.enabled && f.version && !f.same).map((f) => f.mod)
      const total = queue.length
      let n = 0
      await Promise.all(
        Array.from({ length: 6 }, async () => {
          for (let f = queue.shift(); f; f = queue.shift()) {
            task.throwIfCancelled()
            task.stage(`Downloading ${f.mod.name}`, n++, total)
            const e = ward!.state.entries.find((x) => x.file === f.mod.fileName)
            if (!e) continue
            if (f.same) {
              entries.push(e)
              continue
            }
            const x = f.version && (await shelf.at(e, f.version.id).catch(() => undefined))
            const old = !!x?.jar?.old && unscrambled(mc)
            if (x && !old) entries.push({ ...x, was: undefined })
            else off.push({ name: f.mod.name, iconUrl: f.mod.iconUrl, why: old ? `Its newest version is still built for Minecraft 1.21.11 and older, so it would crash.` : f.version ? 'It could not be downloaded.' : f.mod.projectId ? `There is no version for ${mc} yet.` : "It isn't on Modrinth, so Vanta can't look for a new version." })
          }
        })
      )
      task.throwIfCancelled()
      task.stage('Checking that they work together')
      to = (await solve({ ...next.state, entries }, next.env, shelf, { remove: true, tries: 200 })).state
      const left = new Map(to.entries.map((e) => [e.key, e]))
      for (const e of entries) if (!left.has(e.key)) off.push({ name: e.name, iconUrl: ward.installed.find((m) => m.fileName === e.key)?.iconUrl, why: 'It does not work with your other mods on this version, or something it needs is missing.' })
      const old = new Map(ward.state.entries.map((e) => [e.key, e]))
      updated = to.entries.filter((e) => old.get(e.key) !== e).length
    }

    // 2. the instance
    task.stage(copy ? 'Copying worlds and settings' : 'Changing the instance')
    let inst = from
    if (copy) {
      made = createInstanceRecord({ name: freeName(upgradedName(from.name, from.mcVersion, mc)), mcVersion: from.mcVersion, loader: from.loader, icon: from.icon })
      const skip = /^[\\/](logs|crash-reports|\.vanta|instance\.json|hs_err[^\\/]*)([\\/]|$)/
      const base = instanceDir(id)
      await cp(base, instanceDir(made.id), { recursive: true, filter: (p) => !skip.test(p.slice(base.length)) && !/^[\\/]minecraft[\\/](logs|crash-reports)([\\/]|$)/.test(p.slice(base.length)) })
      if (from.gameDir) await cp(from.gameDir, join(instanceDir(made.id), 'minecraft'), { recursive: true })
      inst = { ...from, id: made.id, name: made.name, created: Date.now(), lastPlayed: undefined, playTime: 0, gameDir: undefined }
    }
    const { launchId: _l, setAside: _s, defaultModsNext: _d, source: _p, ...rest } = inst
    inst = saveInstance({ ...rest, name: copy ? inst.name : upgradedName(from.name, from.mcVersion, mc), mcVersion: mc, loaderVersion, installed: false })

    // 3. its mods: what has no version stays there, switched off, so it can be updated later
    if (ward && to) {
      task.stage('Putting the mods in place')
      removeVantaMod(gameDir(inst))
      const there: Ward = { ...ward, inst }
      await putInPlace(there, to, new Set(ward.state.entries.map((e) => e.key).filter((k) => !to!.entries.some((e) => e.key === k))))
      const { executePlan } = await import('./mods')
      for (const m of asleep) {
        try {
          const item = await itemFor(inst, m)
          if (item) await executePlan(inst.id, { items: [item], alreadyInstalled: [], problems: [], conflicts: [] }, 'mod', m.fileName)
        } catch (e) {
          log.warn(`${m.name} stays as it is: ${errorText(e)}`)
        }
      }
    }
    made = undefined // from here on it is a proper instance: a failed download can be tried again with Play
    task.finish()
    emit('instances', null)
    await install(inst.id)
    log.info(`${id} -> ${inst.id} ${mc}: ${updated} updated, off: ${off.map((o) => o.name).join(', ') || 'none'}`)
    return { instanceId: inst.id, name: inst.name, updated, off: off.sort((a, b) => a.name.localeCompare(b.name)) }
  } catch (e) {
    if (made) rmSync(instanceDir(made.id), { recursive: true, force: true })
    emit('instances', null)
    task.fail(e)
    throw e
  }
}

async function itemFor(inst: Instance, m: InstalledMod) {
  const v = pickVersion(await api.projectVersions(m.projectId!, loadersFor(inst, 'mod'), [inst.mcVersion]), inst, 'mod')
  const f = v && (v.files.find((x) => x.primary) ?? v.files[0])
  return v && f ? { projectId: m.projectId!, title: m.name, versionId: v.id, versionNumber: v.version_number, fileName: f.filename, size: f.size, reason: 'requested' as const } : undefined
}
