import { existsSync, unlinkSync } from 'fs'
import { join } from 'path'
import type { Instance, Loader } from '@shared/types'
import { downloadAll, downloadFile, type DownloadItem } from '../core/download'
import { MRPACK_HOSTS, isTrustedUrl } from '../core/http'
import { paths } from '../core/paths'
import { safeJoin } from '../core/safepath'
import { extract, readEntry } from '../core/zip'
import { Task } from '../core/events'
import { logger } from '../core/log'
import { createInstanceRecord, gameDir, deleteInstance, saveInstance } from '../instances/store'
import { installInstance } from '../minecraft/launch'
import * as api from './api'

const log = logger('mrpack')

interface PackIndex {
  formatVersion: number
  game: string
  versionId: string
  name: string
  summary?: string
  files: {
    path: string
    hashes: { sha1: string; sha512: string }
    env?: { client?: 'required' | 'optional' | 'unsupported'; server?: string }
    downloads: string[]
    fileSize: number
  }[]
  dependencies: Record<string, string>
}

export interface PackInfo {
  name: string
  version: string
  mcVersion: string
  loader: Loader
  loaderVersion?: string
  fileCount: number
  summary?: string
}

export async function readPack(file: string): Promise<{ index: PackIndex; info: PackInfo }> {
  const buf = await readEntry(file, 'modrinth.index.json')
  if (!buf) throw new Error('This is not a Modrinth modpack (.mrpack): modrinth.index.json is missing')
  let index: PackIndex
  try {
    index = JSON.parse(buf.toString('utf8')) as PackIndex
  } catch {
    throw new Error('The modpack index is not valid JSON')
  }
  if (index.formatVersion !== 1) throw new Error(`Unsupported modpack format version ${index.formatVersion}`)
  if (index.game !== 'minecraft') throw new Error(`This modpack is for "${index.game}", not Minecraft`)
  const d = index.dependencies ?? {}
  const mc = d['minecraft']
  if (!mc) throw new Error('The modpack does not say which Minecraft version it needs')
  let loader: Loader = 'vanilla'
  let loaderVersion: string | undefined
  if (d['fabric-loader']) [loader, loaderVersion] = ['fabric', d['fabric-loader']]
  else if (d['neoforge']) [loader, loaderVersion] = ['neoforge', d['neoforge']]
  else if (d['forge']) [loader, loaderVersion] = ['forge', `${mc}-${d['forge']}`]
  else if (d['quilt-loader']) throw new Error('Quilt modpacks are not supported yet (Fabric, Forge and NeoForge are)')
  if (!Array.isArray(index.files)) throw new Error('The modpack file list is invalid')
  return {
    index,
    info: { name: String(index.name ?? 'Modpack').slice(0, 64), version: String(index.versionId ?? ''), mcVersion: mc, loader, loaderVersion, fileCount: index.files.length, summary: index.summary }
  }
}

/**
 * Creates a new instance from a .mrpack. Every file path is checked (no writing outside the
 * instance), every download must come from a host the format allows and match its hashes.
 * Existing instances are never touched: the pack always gets a new instance folder.
 */
export async function importPack(file: string, source?: Instance['source'], nameOverride?: string): Promise<Instance> {
  const { index, info } = await readPack(file)
  const inst = createInstanceRecord(
    { name: nameOverride ?? info.name, mcVersion: info.mcVersion, loader: info.loader, loaderVersion: info.loaderVersion, icon: 'builtin:pack' },
    { source: source ?? { type: 'modrinth', name: info.name } }
  )
  const task = new Task(`Importing ${info.name}`, { instanceId: inst.id })
  try {
    const gdir = gameDir(inst)
    const items: DownloadItem[] = []
    for (const f of index.files) {
      if (f.env?.client === 'unsupported') continue
      const dest = safeJoin(gdir, f.path)
      const url = (f.downloads ?? []).find((u) => isTrustedUrl(u, MRPACK_HOSTS))
      if (!url) throw new Error(`The modpack wants to download ${f.path} from a host that is not allowed`)
      if (!f.hashes?.sha1 || !f.hashes?.sha512) throw new Error(`${f.path} has no hashes in the modpack`)
      items.push({ url, dest, sha1: f.hashes.sha1, sha512: f.hashes.sha512, size: f.fileSize, allowHosts: MRPACK_HOSTS })
    }
    task.stage('Downloading modpack files', 0, items.length)
    await downloadAll(items, { signal: task.signal, concurrency: 10, onProgress: (p) => task.progress(p.done, p.total) })
    task.stage('Copying modpack settings')
    for (const prefix of ['overrides/', 'client-overrides/']) {
      await extract(file, gdir, (name) => (name.startsWith(prefix) && name.length > prefix.length ? name.slice(prefix.length) : undefined))
    }
    task.finish()
  } catch (e) {
    task.fail(e)
    log.error('modpack import failed, removing the half-made instance', e)
    await deleteInstance(inst.id).catch(() => undefined)
    throw e
  }
  saveInstance(inst)
  return installInstance(inst.id)
}

/** Downloads a modpack version from Modrinth and imports it. */
export async function installModrinthPack(projectId: string, versionId?: string): Promise<Instance> {
  const proj = await api.project(projectId)
  if (proj.project_type !== 'modpack') throw new Error(`${proj.title} is not a modpack`)
  const vers = versionId ? [await api.version(versionId)] : await api.projectVersions(projectId)
  const v = vers.find((x) => x.version_type === 'release') ?? vers[0]
  if (!v) throw new Error(`${proj.title} has no versions`)
  const f = v.files.find((x) => x.primary && x.filename.endsWith('.mrpack')) ?? v.files.find((x) => x.filename.endsWith('.mrpack'))
  if (!f) throw new Error(`${proj.title} ${v.version_number} has no .mrpack file`)
  const dest = join(paths.temp(), `${v.id}.mrpack`)
  await downloadFile({ url: f.url, dest, sha1: f.hashes.sha1, sha512: f.hashes.sha512, size: f.size })
  try {
    const inst = await importPack(dest, { type: 'modrinth', projectId: proj.id, versionId: v.id, name: proj.title }, proj.title)
    if (proj.icon_url) {
      try {
        const iconDest = join(paths.temp(), `${proj.id}-icon`)
        await downloadFile({ url: proj.icon_url, dest: iconDest })
        const { setIconFile } = await import('../instances/store')
        const ext = /\.(png|jpe?g|webp|gif)(\?|$)/i.exec(proj.icon_url)?.[1] ?? 'png'
        const { renameSync } = await import('fs')
        renameSync(iconDest, `${iconDest}.${ext}`)
        inst.icon = setIconFile(inst.id, `${iconDest}.${ext}`)
        saveInstance(inst)
      } catch {
        /* icon is optional */
      }
    }
    return inst
  } finally {
    if (existsSync(dest)) unlinkSync(dest)
  }
}
