import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'fs'
import { join } from 'path'
import { paths } from '../core/paths'
import { downloadAll, downloadFile, isValid, type DownloadItem } from '../core/download'
import { extract } from '../core/zip'
import { safeJoin } from '../core/safepath'
import type { Task } from '../core/events'
import { mavenPath, nativesClassifier, rulesAllow, type Library, type VersionJson } from './versionjson'
import { versionDir } from './manifest'

export interface AssetIndex {
  objects: Record<string, { hash: string; size: number }>
  virtual?: boolean
  map_to_resources?: boolean
}

function fixUrl(url: string): string {
  return url
    .replace(/^http:\/\//, 'https://')
    .replace('://files.minecraftforge.net/maven/', '://maven.minecraftforge.net/')
}

/** Where a library lives in the shared store and where to download it from. */
export function libraryArtifact(lib: Library): { path: string; item?: DownloadItem } | undefined {
  if (lib.clientreq === false) return undefined
  const a = lib.downloads?.artifact
  if (a) {
    const rel = a.path ?? mavenPath(lib.name)
    const dest = safeJoin(paths.libraries(), rel)
    return { path: dest, item: a.url ? { url: fixUrl(a.url), dest, sha1: a.sha1, size: a.size } : undefined }
  }
  if (lib.downloads?.classifiers && !lib.downloads.artifact) return undefined // natives-only entry
  const rel = mavenPath(lib.name)
  const dest = safeJoin(paths.libraries(), rel)
  const base = fixUrl(lib.url ?? 'https://libraries.minecraft.net/')
  return { path: dest, item: { url: (base.endsWith('/') ? base : base + '/') + rel, dest, sha1: lib.sha1, size: lib.size } }
}

/** Natives jar for libraries that use classifier natives (Minecraft before 1.19). */
export function libraryNatives(lib: Library): { path: string; item?: DownloadItem } | undefined {
  const classifier = nativesClassifier(lib)
  if (!classifier) return undefined
  const a = lib.downloads?.classifiers?.[classifier]
  if (a) {
    const dest = safeJoin(paths.libraries(), a.path ?? mavenPath(`${lib.name}:${classifier}`))
    return { path: dest, item: { url: fixUrl(a.url), dest, sha1: a.sha1, size: a.size } }
  }
  const rel = mavenPath(`${lib.name}:${classifier}`)
  const dest = safeJoin(paths.libraries(), rel)
  const base = fixUrl(lib.url ?? 'https://libraries.minecraft.net/')
  return { path: dest, item: { url: (base.endsWith('/') ? base : base + '/') + rel, dest } }
}

export function activeLibraries(v: VersionJson): Library[] {
  return v.libraries.filter((l) => rulesAllow(l.rules))
}

export function nativesDir(versionId: string): string {
  const d = join(paths.meta(), 'natives', versionId)
  mkdirSync(d, { recursive: true })
  return d
}

export function clientJarPath(id: string): string {
  return join(paths.versions(), id, `${id}.jar`)
}

/** Installs everything a resolved version needs: client jar, libraries, natives, assets, log config. */
export async function installVersionFiles(v: VersionJson, task: Task, opts: { deep?: boolean; concurrency?: number } = {}): Promise<void> {
  const signal = task.signal
  const rootId = v.jar ?? v.id

  // 1. client jar
  task.stage('Downloading the game')
  if (v.downloads?.client) {
    const item = { url: v.downloads.client.url, dest: clientJarPath(rootId), sha1: v.downloads.client.sha1, size: v.downloads.client.size }
    versionDir(rootId)
    if (!(await isValid(item, opts.deep))) await downloadFile(item, signal)
  } else if (!existsSync(clientJarPath(rootId))) {
    throw new Error(`No client download for ${rootId}`)
  }
  task.throwIfCancelled()

  // 2. libraries (+ classifier natives)
  const libs = activeLibraries(v)
  const items: DownloadItem[] = []
  const missingLocal: string[] = []
  for (const lib of libs) {
    const art = libraryArtifact(lib)
    if (art?.item) items.push(art.item)
    else if (art && !existsSync(art.path)) missingLocal.push(lib.name)
    const nat = libraryNatives(lib)
    if (nat?.item) items.push(nat.item)
  }
  if (missingLocal.length) throw new Error(`Missing generated libraries (reinstall the loader): ${missingLocal.slice(0, 3).join(', ')}`)
  task.stage('Downloading libraries', 0, items.length)
  await downloadAll(items, { signal, deep: opts.deep, concurrency: opts.concurrency, onProgress: (p) => task.progress(p.done, p.total) })

  // 3. extract classifier natives
  const nativeLibs = libs.filter((l) => nativesClassifier(l))
  if (nativeLibs.length) {
    task.stage('Unpacking native libraries')
    const out = nativesDir(v.id)
    for (const lib of nativeLibs) {
      const nat = libraryNatives(lib)
      if (!nat || !existsSync(nat.path)) continue
      const exclude = lib.extract?.exclude ?? ['META-INF/']
      await extract(nat.path, out, (name) => (exclude.some((e) => name.startsWith(e)) ? undefined : name))
    }
  }

  // 4. assets
  await installAssets(v, task, opts)

  // 5. logging config (Mojang's patched log4j configs; also the Log4Shell fix for old versions)
  const lc = v.logging?.client
  if (lc) {
    const dest = safeJoin(join(paths.assets(), 'log_configs'), lc.file.id)
    const item = { url: lc.file.url, dest, sha1: lc.file.sha1, size: lc.file.size }
    if (!(await isValid(item))) await downloadFile(item, signal)
  }
}

export async function installAssets(v: VersionJson, task: Task, opts: { deep?: boolean; concurrency?: number } = {}): Promise<AssetIndex | undefined> {
  if (!v.assetIndex) return undefined
  const idxPath = join(paths.assets(), 'indexes', `${v.assetIndex.id}.json`)
  const idxItem = { url: v.assetIndex.url, dest: idxPath, sha1: v.assetIndex.sha1, size: v.assetIndex.size }
  if (!(await isValid(idxItem, true))) await downloadFile(idxItem, task.signal)
  const index = JSON.parse(readFileSync(idxPath, 'utf8')) as AssetIndex
  const items: DownloadItem[] = Object.values(index.objects).map((o) => ({
    url: `https://resources.download.minecraft.net/${o.hash.slice(0, 2)}/${o.hash}`,
    dest: join(paths.assets(), 'objects', o.hash.slice(0, 2), o.hash),
    sha1: o.hash,
    size: o.size
  }))
  task.stage('Downloading assets', 0, items.length)
  await downloadAll(items, { signal: task.signal, deep: opts.deep, concurrency: opts.concurrency ?? 16, onProgress: (p) => task.progress(p.done, p.total) })
  return index
}

/** Old versions read assets from a "virtual" folder or the game's resources folder. */
export function prepareLegacyAssets(v: VersionJson, gameDir: string): string | undefined {
  if (!v.assetIndex) return undefined
  const idxPath = join(paths.assets(), 'indexes', `${v.assetIndex.id}.json`)
  if (!existsSync(idxPath)) return undefined
  const index = JSON.parse(readFileSync(idxPath, 'utf8')) as AssetIndex
  if (!index.virtual && !index.map_to_resources) return undefined
  const target = index.map_to_resources ? join(gameDir, 'resources') : join(paths.assets(), 'virtual', v.assetIndex.id)
  for (const [name, o] of Object.entries(index.objects)) {
    const dest = safeJoin(target, name)
    const src = join(paths.assets(), 'objects', o.hash.slice(0, 2), o.hash)
    if (existsSync(dest) && statSync(dest).size === o.size) continue
    mkdirSync(join(dest, '..'), { recursive: true })
    if (existsSync(src)) copyFileSync(src, dest)
  }
  return target
}
