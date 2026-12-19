import type {
  ModrinthProject,
  ModrinthSearchRequest,
  ModrinthSearchResult,
  ModrinthTeamMember,
  ModrinthVersion
} from '@shared/types'
import { getJson, postJson } from '../core/http'

const API = 'https://api.modrinth.com/v2'

const cache = new Map<string, { at: number; value: unknown }>()
async function cachedJson<T>(url: string, ttl = 5 * 60 * 1000): Promise<T> {
  const c = cache.get(url)
  if (c && Date.now() - c.at < ttl) return c.value as T
  const value = await getJson<T>(url)
  cache.set(url, { at: Date.now(), value })
  if (cache.size > 500) cache.delete(cache.keys().next().value!)
  return value
}

export function search(req: ModrinthSearchRequest): Promise<ModrinthSearchResult> {
  const facets: string[][] = [[`project_type:${req.projectType}`]]
  if (req.gameVersions?.length) facets.push(req.gameVersions.map((v) => `versions:${v}`))
  if (req.loaders?.length) facets.push(req.loaders.map((l) => `categories:${l}`))
  for (const c of req.categories ?? []) facets.push([`categories:${c}`])
  if (req.clientSide) facets.push(['client_side:required', 'client_side:optional'])
  const q = new URLSearchParams({
    query: req.query.slice(0, 200),
    facets: JSON.stringify(facets),
    index: req.sort,
    offset: String(Math.max(0, req.offset | 0)),
    limit: String(Math.min(100, Math.max(1, req.limit | 0)))
  })
  return cachedJson<ModrinthSearchResult>(`${API}/search?${q}`, 60 * 1000)
}

const ID = /^[A-Za-z0-9_\-.]{2,64}$/
function checkId(id: string): string {
  if (!ID.test(id)) throw new Error('Bad Modrinth id')
  return id
}

export function project(id: string): Promise<ModrinthProject> {
  return cachedJson<ModrinthProject>(`${API}/project/${checkId(id)}`)
}

export async function projects(ids: string[]): Promise<ModrinthProject[]> {
  if (ids.length === 0) return []
  const out: ModrinthProject[] = []
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100).map(checkId)
    out.push(...(await cachedJson<ModrinthProject[]>(`${API}/projects?ids=${encodeURIComponent(JSON.stringify(chunk))}`)))
  }
  return out
}

export function members(id: string): Promise<ModrinthTeamMember[]> {
  return cachedJson<ModrinthTeamMember[]>(`${API}/project/${checkId(id)}/members`, 30 * 60 * 1000)
}

export function projectVersions(id: string, loaders?: string[], gameVersions?: string[]): Promise<ModrinthVersion[]> {
  const q = new URLSearchParams()
  if (loaders?.length) q.set('loaders', JSON.stringify(loaders))
  if (gameVersions?.length) q.set('game_versions', JSON.stringify(gameVersions))
  const qs = q.toString()
  return cachedJson<ModrinthVersion[]>(`${API}/project/${checkId(id)}/version${qs ? `?${qs}` : ''}`)
}

export function version(id: string): Promise<ModrinthVersion> {
  return cachedJson<ModrinthVersion>(`${API}/version/${checkId(id)}`)
}

export async function versions(ids: string[]): Promise<ModrinthVersion[]> {
  if (ids.length === 0) return []
  const out: ModrinthVersion[] = []
  for (let i = 0; i < ids.length; i += 100) {
    out.push(...(await cachedJson<ModrinthVersion[]>(`${API}/versions?ids=${encodeURIComponent(JSON.stringify(ids.slice(i, i + 100).map(checkId)))}`)))
  }
  return out
}

/** sha1 -> version for files Modrinth knows. */
export function versionsByHash(hashes: string[]): Promise<Record<string, ModrinthVersion>> {
  if (hashes.length === 0) return Promise.resolve({})
  return postJson<Record<string, ModrinthVersion>>(`${API}/version_files`, { hashes, algorithm: 'sha1' })
}

/** sha1 -> newest compatible version, for update checks. */
export function updatesByHash(hashes: string[], loaders: string[], gameVersions: string[]): Promise<Record<string, ModrinthVersion>> {
  if (hashes.length === 0) return Promise.resolve({})
  return postJson<Record<string, ModrinthVersion>>(`${API}/version_files/update`, { hashes, algorithm: 'sha1', loaders, game_versions: gameVersions })
}

export function gameVersionTags(): Promise<{ version: string; version_type: string; date: string; major: boolean }[]> {
  return cachedJson(`${API}/tag/game_version`, 60 * 60 * 1000)
}

export function categoryTags(): Promise<{ icon: string; name: string; project_type: string; header: string }[]> {
  return cachedJson(`${API}/tag/category`, 60 * 60 * 1000)
}
