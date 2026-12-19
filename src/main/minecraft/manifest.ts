import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import type { McVersion } from '@shared/types'
import { getJson } from '../core/http'
import { paths } from '../core/paths'
import { downloadFile, isValid } from '../core/download'
import { mergeVersions, type VersionJson } from './versionjson'

const MANIFEST_URL = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json'

export interface ManifestEntry extends McVersion {
  url: string
  sha1: string
}

interface Manifest {
  latest: { release: string; snapshot: string }
  versions: ManifestEntry[]
}

let cached: { at: number; data: Manifest } | undefined

/** Mojang's version manifest (cached 10 minutes; falls back to the last copy on disk when offline). */
export async function getManifest(force = false): Promise<Manifest> {
  if (!force && cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.data
  const file = join(paths.meta(), 'version_manifest_v2.json')
  try {
    const data = await getJson<Manifest>(MANIFEST_URL)
    writeFileSync(file, JSON.stringify(data))
    cached = { at: Date.now(), data }
    return data
  } catch (e) {
    if (existsSync(file)) {
      const data = JSON.parse(readFileSync(file, 'utf8')) as Manifest
      cached = { at: Date.now() - 9 * 60 * 1000, data }
      return data
    }
    throw e
  }
}

export async function listVersions(): Promise<{ latest: { release: string; snapshot: string }; versions: McVersion[] }> {
  const m = await getManifest()
  return {
    latest: m.latest,
    versions: m.versions.map((v) => ({ id: v.id, type: v.type, releaseTime: v.releaseTime }))
  }
}

export function versionDir(id: string): string {
  const dir = join(paths.versions(), id)
  mkdirSync(dir, { recursive: true })
  return dir
}

export function versionJsonPath(id: string): string {
  return join(paths.versions(), id, `${id}.json`)
}

export function readVersionJson(id: string): VersionJson | undefined {
  const p = versionJsonPath(id)
  if (!existsSync(p)) return undefined
  return JSON.parse(readFileSync(p, 'utf8')) as VersionJson
}

export function writeVersionJson(v: VersionJson): void {
  versionDir(v.id)
  writeFileSync(versionJsonPath(v.id), JSON.stringify(v, null, 2))
}

/** Makes sure a vanilla version JSON is on disk (downloaded and SHA-1 checked). */
export async function ensureVanillaJson(id: string, signal?: AbortSignal): Promise<VersionJson> {
  const m = await getManifest()
  const entry = m.versions.find((v) => v.id === id)
  const dest = versionJsonPath(id)
  if (entry) {
    const item = { url: entry.url, dest, sha1: entry.sha1 }
    if (!(await isValid(item, true))) await downloadFile(item, signal)
  } else if (!existsSync(dest)) {
    throw new Error(`Minecraft ${id} does not exist in Mojang's version list`)
  }
  return JSON.parse(readFileSync(dest, 'utf8')) as VersionJson
}

/** Loads a version and resolves its inheritsFrom chain into one JSON. */
export async function resolveVersion(id: string, signal?: AbortSignal): Promise<VersionJson> {
  let v = readVersionJson(id)
  if (!v) v = await ensureVanillaJson(id, signal)
  let depth = 0
  while (v.inheritsFrom) {
    if (++depth > 8) throw new Error('Version inheritance is too deep')
    const parentId: string = v.inheritsFrom
    const parent = readVersionJson(parentId) ?? (await ensureVanillaJson(parentId, signal))
    v = mergeVersions(v, parent)
  }
  return v
}
