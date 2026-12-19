import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'fs'
import { join } from 'path'
import type { InstallPlan, InstallPlanItem, InstalledMod, Instance, ModrinthVersion } from '@shared/types'
import { downloadFile, hashFile } from '../core/download'
import { safeJoin } from '../core/safepath'
import { emit, Task } from '../core/events'
import { logger, errorText } from '../core/log'
import { readEntry } from '../core/zip'
import { gameDir, getInstance, instanceDir } from '../instances/store'
import * as api from './api'

const log = logger('mods')

export type ContentType = 'mod' | 'resourcepack' | 'shader'

export function contentDir(inst: Instance, type: ContentType): string {
  const sub = type === 'mod' ? 'mods' : type === 'resourcepack' ? 'resourcepacks' : 'shaderpacks'
  const d = join(gameDir(inst), sub)
  mkdirSync(d, { recursive: true })
  return d
}

/** Modrinth loader names for an instance's content. */
export function loadersFor(inst: Instance, type: ContentType): string[] {
  if (type === 'resourcepack') return ['minecraft']
  if (type === 'shader') return ['iris', 'optifine', 'canvas', 'vanilla']
  if (inst.loader === 'vanilla') return []
  return [inst.loader]
}

export function isCompatible(v: ModrinthVersion, inst: Instance, type: ContentType): boolean {
  const loaders = loadersFor(inst, type)
  return v.game_versions.includes(inst.mcVersion) && (loaders.length === 0 || v.loaders.some((l) => loaders.includes(l)))
}

/** Best version for the instance: newest release, else newest beta, else newest alpha. */
export function pickVersion(list: ModrinthVersion[], inst: Instance, type: ContentType): ModrinthVersion | undefined {
  const ok = list.filter((v) => isCompatible(v, inst, type)).sort((a, b) => Date.parse(b.date_published) - Date.parse(a.date_published))
  return ok.find((v) => v.version_type === 'release') ?? ok.find((v) => v.version_type === 'beta') ?? ok[0]
}

function primaryFile(v: ModrinthVersion) {
  return v.files.find((f) => f.primary) ?? v.files[0]
}

// ---------------------------------------------------------------- local index

interface IndexEntry {
  sha1: string
  projectId?: string
  versionId?: string
  title?: string
  versionNumber?: string
  iconUrl?: string | null
  dependsOn?: string[]
  incompatible?: string[]
  /** checked with Modrinth (even if unknown there) */
  checked?: boolean
}

type ModIndex = Record<string, IndexEntry> // file name (without .disabled) -> entry

function indexPath(inst: Instance): string {
  const d = join(instanceDir(inst.id), '.vanta')
  mkdirSync(d, { recursive: true })
  return join(d, 'mods-index.json')
}

function readIndex(inst: Instance): ModIndex {
  try {
    return JSON.parse(readFileSync(indexPath(inst), 'utf8')) as ModIndex
  } catch {
    return {}
  }
}

function writeIndex(inst: Instance, idx: ModIndex): void {
  writeFileSync(indexPath(inst), JSON.stringify(idx, null, 1))
}

const baseName = (f: string) => f.replace(/\.disabled$/, '')

/** Reads the name/version a jar declares for itself (Fabric, Quilt, Forge/NeoForge). */
async function localMeta(file: string): Promise<{ name?: string; version?: string }> {
  try {
    const fab = await readEntry(file, 'fabric.mod.json')
    if (fab) {
      const j = JSON.parse(fab.toString('utf8').replace(/^﻿/, '')) as { name?: string; id?: string; version?: string }
      return { name: j.name ?? j.id, version: j.version }
    }
    for (const toml of ['META-INF/neoforge.mods.toml', 'META-INF/mods.toml']) {
      const t = await readEntry(file, toml)
      if (t) {
        const text = t.toString('utf8')
        const name = /displayName\s*=\s*"([^"]+)"/.exec(text)?.[1]
        const version = /^\s*version\s*=\s*"([^"]+)"/m.exec(text)?.[1]
        return { name, version: version?.includes('$') ? undefined : version }
      }
    }
  } catch {
    /* not a readable jar */
  }
  return {}
}

/** Lists installed content, identifying files through Modrinth by hash (cached). */
export async function listInstalled(instanceId: string, type: ContentType = 'mod', checkUpdates = false): Promise<InstalledMod[]> {
  const inst = getInstance(instanceId)
  const dir = contentDir(inst, type)
  const idx = readIndex(inst)
  const files = readdirSync(dir).filter((f) => {
    const b = baseName(f)
    return type === 'mod' ? b.endsWith('.jar') : b.endsWith('.zip') || statSync(join(dir, f)).isDirectory()
  })

  // hash new or changed files
  const unknown: string[] = []
  for (const f of files) {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) continue
    const key = baseName(f)
    if (!idx[key]) {
      idx[key] = { sha1: await hashFile(p, 'sha1') }
    }
    if (!idx[key].checked) unknown.push(idx[key].sha1)
  }
  if (unknown.length) {
    try {
      const found = await api.versionsByHash(unknown)
      const projIds = [...new Set(Object.values(found).map((v) => v.project_id))]
      const projs = await api.projects(projIds)
      for (const e of Object.values(idx)) {
        if (!unknown.includes(e.sha1)) continue
        const v = found[e.sha1]
        e.checked = true
        if (v) {
          const p = projs.find((x) => x.id === v.project_id)
          Object.assign(e, {
            projectId: v.project_id,
            versionId: v.id,
            versionNumber: v.version_number,
            title: p?.title,
            iconUrl: p?.icon_url,
            dependsOn: v.dependencies.filter((d) => d.dependency_type === 'required' && d.project_id).map((d) => d.project_id!),
            incompatible: v.dependencies.filter((d) => d.dependency_type === 'incompatible' && d.project_id).map((d) => d.project_id!)
          })
        }
      }
    } catch (e) {
      log.warn(`could not identify mods on Modrinth: ${errorText(e)}`)
    }
  }
  // drop entries for removed files
  for (const k of Object.keys(idx)) if (!files.some((f) => baseName(f) === k)) delete idx[k]
  writeIndex(inst, idx)

  let updates: Record<string, ModrinthVersion> = {}
  if (checkUpdates) {
    const hashes = Object.values(idx).filter((e) => e.projectId).map((e) => e.sha1)
    try {
      updates = await api.updatesByHash(hashes, loadersFor(inst, type), [inst.mcVersion])
    } catch (e) {
      log.warn(`update check failed: ${errorText(e)}`)
    }
  }

  const out: InstalledMod[] = []
  for (const f of files) {
    const p = join(dir, f)
    const e = idx[baseName(f)]
    const meta = e?.title ? {} : statSync(p).isFile() && type === 'mod' ? await localMeta(p) : {}
    const upd = e ? updates[e.sha1] : undefined
    out.push({
      fileName: f,
      enabled: !f.endsWith('.disabled'),
      size: statSync(p).size,
      name: e?.title ?? meta.name ?? baseName(f).replace(/\.(jar|zip)$/, ''),
      version: e?.versionNumber ?? meta.version,
      projectId: e?.projectId,
      versionId: e?.versionId,
      iconUrl: e?.iconUrl,
      dependsOn: e?.dependsOn,
      updateAvailable: upd && upd.id !== e?.versionId ? { versionId: upd.id, versionNumber: upd.version_number } : undefined
    })
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

// ---------------------------------------------------------------- install planning

/**
 * Works out exactly what installing a project means for this instance: the version to use,
 * required dependencies (recursively), what is already installed, and conflicts. Nothing is
 * downloaded here.
 */
export async function planInstall(instanceId: string, projectId: string, versionId: string | undefined, type: ContentType = 'mod'): Promise<InstallPlan> {
  const inst = getInstance(instanceId)
  const plan: InstallPlan = { items: [], alreadyInstalled: [], problems: [], conflicts: [] }
  if (type === 'mod' && inst.loader === 'vanilla') {
    plan.problems.push('This is a vanilla instance. Mods need Fabric, Forge or NeoForge: create a modded instance first.')
    return plan
  }
  const installed = await listInstalled(instanceId, type)
  const installedIds = new Set(installed.map((m) => m.projectId).filter(Boolean) as string[])
  const visited = new Set<string>()
  const newIncompat: string[] = []

  const add = async (pid: string, vid: string | undefined, reason: InstallPlanItem['reason']) => {
    if (visited.has(pid)) return
    visited.add(pid)
    const proj = await api.project(pid)
    if (installedIds.has(proj.id)) {
      if (reason === 'requested' && !vid) plan.alreadyInstalled.push(proj.title)
      else if (reason === 'dependency') plan.alreadyInstalled.push(proj.title)
      if (reason === 'dependency' || !vid) return
    }
    let ver: ModrinthVersion | undefined
    if (vid) {
      ver = await api.version(vid)
      if (!isCompatible(ver, inst, type)) {
        const alt = pickVersion(await api.projectVersions(proj.id, loadersFor(inst, type), [inst.mcVersion]), inst, type)
        if (reason === 'requested') {
          plan.problems.push(`${proj.title} ${ver.version_number} is not made for ${labelFor(inst)}.${alt ? ` Version ${alt.version_number} is.` : ''}`)
          return
        }
        ver = alt
      }
    } else {
      ver = pickVersion(await api.projectVersions(proj.id, loadersFor(inst, type), [inst.mcVersion]), inst, type)
    }
    if (!ver) {
      plan.problems.push(
        reason === 'requested'
          ? `${proj.title} has no version for ${labelFor(inst)}.`
          : `Required dependency ${proj.title} has no version for ${labelFor(inst)}.`
      )
      return
    }
    const file = primaryFile(ver)
    if (!file) {
      plan.problems.push(`${proj.title} ${ver.version_number} has no downloadable file.`)
      return
    }
    plan.items.push({
      projectId: proj.id,
      title: proj.title,
      versionId: ver.id,
      versionNumber: ver.version_number,
      fileName: file.filename,
      size: file.size,
      reason
    })
    for (const d of ver.dependencies) {
      if (d.dependency_type === 'incompatible' && d.project_id) newIncompat.push(d.project_id)
      if (d.dependency_type !== 'required') continue
      let depProject = d.project_id ?? undefined
      if (!depProject && d.version_id) depProject = (await api.version(d.version_id)).project_id
      if (depProject) await add(depProject, d.version_id ?? undefined, 'dependency')
    }
  }

  try {
    await add(projectId, versionId, 'requested')
  } catch (e) {
    plan.problems.push(`Could not read the mod from Modrinth: ${errorText(e)}`)
    return plan
  }

  // conflicts in both directions: new mods vs installed, installed vs new
  const newIds = new Set(plan.items.map((i) => i.projectId))
  for (const m of installed) {
    if (m.projectId && newIncompat.includes(m.projectId)) plan.conflicts.push(`${m.name} is marked incompatible with ${plan.items[0]?.title}.`)
  }
  const idx = readIndex(inst)
  for (const e of Object.values(idx)) {
    for (const bad of e.incompatible ?? []) {
      if (newIds.has(bad)) plan.conflicts.push(`Installed ${e.title ?? 'mod'} says it is incompatible with ${plan.items.find((i) => i.projectId === bad)?.title}.`)
    }
  }
  return plan
}

function labelFor(inst: Instance): string {
  return `${inst.loader === 'vanilla' ? 'Minecraft' : inst.loader[0].toUpperCase() + inst.loader.slice(1)} ${inst.mcVersion}`
}

/** Downloads every file in a plan (hash checked) into the instance and updates the index. */
export async function executePlan(instanceId: string, plan: InstallPlan, type: ContentType = 'mod', replaceFile?: string): Promise<void> {
  if (plan.problems.length) throw new Error(plan.problems[0])
  const inst = getInstance(instanceId)
  const dir = contentDir(inst, type)
  const task = new Task(`Installing ${plan.items[0]?.title ?? 'content'}`, { instanceId })
  try {
    const vers = await api.versions(plan.items.map((i) => i.versionId))
    const idx = readIndex(inst)
    let n = 0
    for (const item of plan.items) {
      task.stage(`Downloading ${item.title}`, n++, plan.items.length)
      const v = vers.find((x) => x.id === item.versionId)!
      const f = primaryFile(v)!
      const dest = safeJoin(dir, f.filename)
      await downloadFile({ url: f.url, dest, sha1: f.hashes.sha1, sha512: f.hashes.sha512, size: f.size }, task.signal)
      // verify the installed file
      if ((await hashFile(dest, 'sha1')) !== f.hashes.sha1) throw new Error(`${item.title} failed verification after install`)
      // remove other files of the same project (an update replaces the old jar)
      for (const [file, e] of Object.entries(idx)) {
        if (e.projectId === item.projectId && file !== f.filename) {
          for (const cand of [file, `${file}.disabled`]) {
            const p = join(dir, cand)
            if (existsSync(p)) unlinkSync(p)
          }
          delete idx[file]
        }
      }
      idx[f.filename] = {
        sha1: f.hashes.sha1,
        projectId: item.projectId,
        versionId: v.id,
        versionNumber: v.version_number,
        title: item.title,
        dependsOn: v.dependencies.filter((d) => d.dependency_type === 'required' && d.project_id).map((d) => d.project_id!),
        incompatible: v.dependencies.filter((d) => d.dependency_type === 'incompatible' && d.project_id).map((d) => d.project_id!),
        checked: true
      }
    }
    if (replaceFile && !plan.items.some((i) => i.fileName === replaceFile)) {
      const p = safeJoin(dir, replaceFile)
      if (existsSync(p)) unlinkSync(p)
    }
    const projs = await api.projects(plan.items.map((i) => i.projectId)).catch(() => [])
    for (const e of Object.values(idx)) {
      const p = projs.find((x) => x.id === e.projectId)
      if (p) e.iconUrl = p.icon_url
    }
    writeIndex(inst, idx)
    task.finish()
    emit('mods', { instanceId })
  } catch (e) {
    task.fail(e)
    throw e
  }
}

export function setEnabled(instanceId: string, fileName: string, enabled: boolean, type: ContentType = 'mod'): void {
  const inst = getInstance(instanceId)
  const dir = contentDir(inst, type)
  const from = safeJoin(dir, fileName)
  if (!existsSync(from)) throw new Error('File not found')
  const base = baseName(fileName)
  const to = safeJoin(dir, enabled ? base : `${base}.disabled`)
  if (from !== to) renameSync(from, to)
  emit('mods', { instanceId })
}

export function removeContent(instanceId: string, fileName: string, type: ContentType = 'mod'): void {
  const inst = getInstance(instanceId)
  const p = safeJoin(contentDir(inst, type), fileName)
  if (existsSync(p)) unlinkSync(p)
  emit('mods', { instanceId })
}

/** Installed mods that require `projectId` (to warn before removing a dependency). */
export async function dependents(instanceId: string, projectId: string): Promise<string[]> {
  const mods = await listInstalled(instanceId, 'mod')
  return mods.filter((m) => m.enabled && m.dependsOn?.includes(projectId)).map((m) => m.name)
}
