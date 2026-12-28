import { execFile } from 'child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'fs'
import { join } from 'path'
import { promisify } from 'util'
import type { Loader, LoaderVersion } from '@shared/types'
import { getJson, getText } from '../core/http'
import { paths } from '../core/paths'
import { downloadAll, downloadFile, isValid, type DownloadItem } from '../core/download'
import { extract, forEachEntry, readEntry } from '../core/zip'
import { safeJoin } from '../core/safepath'
import { logger } from '../core/log'
import type { Task } from '../core/events'
import { ensureVanillaJson, readVersionJson, writeVersionJson } from '../minecraft/manifest'
import { mavenPath, javaComponent, type Library, type VersionJson } from '../minecraft/versionjson'
import { clientJarPath, installVersionFiles, libraryArtifact } from '../minecraft/install'
import { ensureRuntime } from '../java/runtime'

const run = promisify(execFile)
const log = logger('loaders')

const FABRIC_META = 'https://meta.fabricmc.net/v2'
const FORGE_MAVEN = 'https://maven.minecraftforge.net/net/minecraftforge/forge'
const NEOFORGE_MAVEN = 'https://maven.neoforged.net/releases/net/neoforged/neoforge'
const NEOFORGE_VERSIONS = 'https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge'

// ---------------------------------------------------------------------------------------------
// version lists

const cache = new Map<string, { at: number; value: unknown }>()
async function cached<T>(key: string, fn: () => Promise<T>, ttl = 15 * 60 * 1000): Promise<T> {
  const c = cache.get(key)
  if (c && Date.now() - c.at < ttl) return c.value as T
  const value = await fn()
  cache.set(key, { at: Date.now(), value })
  return value
}

/** Minecraft version a NeoForge version targets: 21.1.x -> 1.21.1, 20.4.x -> 1.20.4, 26.1.0.x -> 26.1 */
export function neoforgeMc(v: string): string | undefined {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(v)
  if (!m) return undefined
  const [a, b, c] = [Number(m[1]), Number(m[2]), Number(m[3])]
  if (a === 0) return undefined // April Fools builds
  if (a >= 26) return `${a}.${b}${c !== 0 ? `.${c}` : ''}`
  return `1.${a}${b !== 0 ? `.${b}` : ''}`
}

async function neoforgeAll(): Promise<string[]> {
  return cached('neoforge', async () => (await getJson<{ versions: string[] }>(NEOFORGE_VERSIONS)).versions)
}

async function forgeAll(): Promise<string[]> {
  return cached('forge', async () => {
    const xml = await getText(`${FORGE_MAVEN}/maven-metadata.xml`)
    return [...xml.matchAll(/<version>([^<]+)<\/version>/g)].map((m) => m[1])
  })
}

async function forgePromos(): Promise<Record<string, string>> {
  return cached('forge-promos', async () => (await getJson<{ promos: Record<string, string> }>('https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json')).promos)
}

/** Minecraft versions each loader supports (for the version picker). */
export async function loaderGameVersions(loader: Loader): Promise<string[] | undefined> {
  switch (loader) {
    case 'vanilla':
      return undefined
    case 'fabric':
      return cached('fabric-game', async () => (await getJson<{ version: string }[]>(`${FABRIC_META}/versions/game`)).map((g) => g.version))
    case 'forge':
      return [...new Set((await forgeAll()).map((v) => v.split('-')[0]))]
    case 'neoforge':
      return [...new Set((await neoforgeAll()).map(neoforgeMc).filter((x): x is string => !!x))]
  }
}

/** Loader versions compatible with a Minecraft version, newest first. */
export async function listLoaderVersions(loader: Loader, mc: string): Promise<LoaderVersion[]> {
  switch (loader) {
    case 'vanilla':
      return []
    case 'fabric': {
      const list = await cached(`fabric-${mc}`, () => getJson<{ loader: { version: string; stable: boolean } }[]>(`${FABRIC_META}/versions/loader/${encodeURIComponent(mc)}`))
      const firstStable = list.find((l) => l.loader.stable)?.loader.version
      return list.map((l) => ({ version: l.loader.version, stable: l.loader.stable, tag: l.loader.version === firstStable ? 'recommended' : undefined }))
    }
    case 'forge': {
      const [all, promos] = await Promise.all([forgeAll(), forgePromos()])
      const rec = promos[`${mc}-recommended`]
      const latest = promos[`${mc}-latest`]
      return all
        .filter((v) => v.split('-')[0] === mc)
        .map((v) => {
          const short = v.split('-')[1]
          return { version: v, stable: true, tag: short === rec ? 'recommended' : short === latest ? 'latest' : undefined } as LoaderVersion
        })
    }
    case 'neoforge': {
      const all = (await neoforgeAll()).filter((v) => neoforgeMc(v) === mc).reverse()
      const firstStable = all.find((v) => !v.includes('beta'))
      return all.map((v) => ({ version: v, stable: !v.includes('beta'), tag: v === (firstStable ?? all[0]) ? 'recommended' : undefined }))
    }
  }
}

// ---------------------------------------------------------------------------------------------
// install

/** Installs vanilla + the loader and returns the version id to launch. */
export async function installGame(loader: Loader, mc: string, loaderVersion: string | undefined, task: Task, deep = false): Promise<string> {
  // both can come from a modpack file or another player's launcher and become part of addresses and file names
  for (const v of [mc, loaderVersion]) if (v && !/^[0-9A-Za-z][0-9A-Za-z.\-_+ ]{0,63}$/.test(v)) throw new Error('This asks for an unknown Minecraft or loader version.')
  await ensureVanillaJson(mc, task.signal)
  let launchId = mc
  if (loader === 'fabric') launchId = await installFabric(mc, loaderVersion, task)
  else if (loader === 'forge' || loader === 'neoforge') launchId = await installForgeLike(loader, mc, loaderVersion, task)
  const { resolveVersion } = await import('../minecraft/manifest')
  const v = await resolveVersion(launchId, task.signal)
  await installVersionFiles(v, task, { deep })
  return launchId
}

async function installFabric(mc: string, loaderVersion: string | undefined, task: Task): Promise<string> {
  task.stage('Installing Fabric')
  let lv = loaderVersion
  if (!lv) {
    const list = await listLoaderVersions('fabric', mc)
    lv = (list.find((l) => l.stable) ?? list[0])?.version
    if (!lv) throw new Error(`Fabric does not support Minecraft ${mc}`)
  }
  const id = `fabric-loader-${lv}-${mc}`
  if (!readVersionJson(id)) {
    const profile = await getJson<VersionJson>(`${FABRIC_META}/versions/loader/${encodeURIComponent(mc)}/${encodeURIComponent(lv)}/profile/json`)
    if (profile.inheritsFrom !== mc) throw new Error('Unexpected Fabric profile')
    profile.id = id
    writeVersionJson(profile)
  }
  return id
}

interface InstallProfile {
  spec?: number
  version?: string
  minecraft?: string
  json?: string
  path?: string
  data?: Record<string, { client: string; server: string }>
  processors?: { jar: string; classpath: string[]; args: string[]; outputs?: Record<string, string>; sides?: string[] }[]
  libraries?: Library[]
  // legacy (1.12.2 and older) profiles
  install?: { path: string; filePath: string; target: string; minecraft: string }
  versionInfo?: VersionJson
}

export function forgeInstallerUrl(loader: 'forge' | 'neoforge', version: string): string {
  return loader === 'forge'
    ? `${FORGE_MAVEN}/${version}/forge-${version}-installer.jar`
    : `${NEOFORGE_MAVEN}/${version}/neoforge-${version}-installer.jar`
}

/**
 * Installs Forge or NeoForge from the official installer jar, without running its GUI:
 * the installer is downloaded from the official maven (SHA-1 checked against the maven .sha1),
 * its install profile is read, the libraries it lists are downloaded and its processors are run
 * exactly like the official installer would. Legacy (pre-1.13) Forge profiles are unpacked directly.
 */
async function installForgeLike(loader: 'forge' | 'neoforge', mc: string, loaderVersion: string | undefined, task: Task): Promise<string> {
  const label = loader === 'forge' ? 'Forge' : 'NeoForge'
  task.stage(`Installing ${label}`)
  let lv = loaderVersion
  if (!lv) {
    const list = await listLoaderVersions(loader, mc)
    lv = (list.find((l) => l.tag === 'recommended') ?? list[0])?.version
    if (!lv) throw new Error(`${label} does not support Minecraft ${mc}`)
  }
  const url = forgeInstallerUrl(loader, lv)
  const installer = join(paths.installers(), `${loader}-${lv}-installer.jar`)
  const sha1 = (await getText(`${url}.sha1`)).trim().split(/\s+/)[0]
  const item = { url, dest: installer, sha1 }
  if (!(await isValid(item, true))) await downloadFile(item, task.signal)

  const profileBuf = await readEntry(installer, 'install_profile.json')
  if (!profileBuf) throw new Error(`${label} installer has no install profile`)
  const profile = JSON.parse(profileBuf.toString('utf8')) as InstallProfile

  // ---- legacy Forge (1.12.2 and older) ----
  if (profile.versionInfo && profile.install) {
    const v = profile.versionInfo
    const universal = safeJoin(paths.libraries(), mavenPath(profile.install.path))
    if (!existsSync(universal)) {
      const buf = await readEntry(installer, profile.install.filePath)
      if (!buf) throw new Error('Forge installer is missing its universal jar')
      mkdirSync(join(universal, '..'), { recursive: true })
      writeFileSync(universal, buf)
    }
    // the universal jar is installed locally, never downloaded
    v.libraries = v.libraries.map((l) => (l.name === profile.install!.path ? { ...l, url: undefined, downloads: { artifact: { path: mavenPath(l.name), url: '' } } } : l))
    v.inheritsFrom = v.inheritsFrom ?? mc
    writeVersionJson(v)
    return v.id
  }

  // ---- modern installer profile (spec 0/1) ----
  const versionBuf = await readEntry(installer, (profile.json ?? '/version.json').replace(/^\//, ''))
  if (!versionBuf) throw new Error(`${label} installer has no version.json`)
  const version = JSON.parse(versionBuf.toString('utf8')) as VersionJson
  const id = version.id

  // already installed? (version json present and every generated library exists)
  if (readVersionJson(id)) {
    const missing = version.libraries.some((l) => {
      const a = libraryArtifact(l)
      return a && !a.item && !existsSync(a.path)
    })
    if (!missing) return id
  }

  // 1. files shipped inside the installer under maven/
  task.stage(`Unpacking ${label}`)
  await extract(installer, paths.libraries(), (name) => (name.startsWith('maven/') && !name.endsWith('/') ? name.slice('maven/'.length) : undefined))

  // 2. vanilla client jar (the processors patch it)
  const vanilla = await ensureVanillaJson(mc, task.signal)
  const vanillaJar = clientJarPath(mc)
  if (vanilla.downloads?.client) {
    const c = { url: vanilla.downloads.client.url, dest: vanillaJar, sha1: vanilla.downloads.client.sha1, size: vanilla.downloads.client.size }
    if (!(await isValid(c))) await downloadFile(c, task.signal)
  }

  // 3. libraries the processors need + the version's own libraries
  const libItems: DownloadItem[] = []
  for (const lib of [...(profile.libraries ?? []), ...version.libraries]) {
    const a = libraryArtifact(lib)
    if (a?.item) libItems.push(a.item)
  }
  task.stage(`Downloading ${label} libraries`, 0, libItems.length)
  await downloadAll(libItems, { signal: task.signal, onProgress: (p) => task.progress(p.done, p.total) })

  // 4. processors
  const work = join(paths.installers(), `work-${loader}-${lv}`)
  rmSync(work, { recursive: true, force: true })
  mkdirSync(work, { recursive: true })
  try {
    const data: Record<string, string> = {
      SIDE: 'client',
      MINECRAFT_JAR: vanillaJar,
      MINECRAFT_VERSION: mc,
      ROOT: paths.meta(),
      INSTALLER: installer,
      LIBRARY_DIR: paths.libraries()
    }
    for (const [key, val] of Object.entries(profile.data ?? {})) {
      const v = val.client
      if (v.startsWith('[') && v.endsWith(']')) data[key] = safeJoin(paths.libraries(), mavenPath(v.slice(1, -1)))
      else if (v.startsWith("'") && v.endsWith("'")) data[key] = v.slice(1, -1)
      else if (v.startsWith('/')) {
        const out = safeJoin(work, v.slice(1))
        const buf = await readEntry(installer, v.slice(1))
        if (!buf) throw new Error(`${label} installer is missing ${v}`)
        mkdirSync(join(out, '..'), { recursive: true })
        writeFileSync(out, buf)
        data[key] = out
      } else data[key] = v
    }
    const subst = (s: string): string => {
      if (s.startsWith('[') && s.endsWith(']')) return safeJoin(paths.libraries(), mavenPath(s.slice(1, -1)))
      return s.replace(/\{([A-Z_]+)\}/g, (m, k: string) => data[k] ?? m)
    }

    const processors = (profile.processors ?? []).filter((p) => !p.sides || p.sides.includes('client'))
    if (processors.length) {
      const java = await ensureRuntime(javaComponent(await (async () => vanilla)()), { signal: task.signal })
      const javaCli = java.replace(/javaw\.exe$/i, 'java.exe')
      let i = 0
      for (const proc of processors) {
        task.throwIfCancelled()
        task.stage(`Running ${label} installer step ${++i} of ${processors.length}`, i, processors.length)
        const jar = safeJoin(paths.libraries(), mavenPath(proc.jar))
        const mainClass = await jarMainClass(jar)
        if (!mainClass) throw new Error(`Processor ${proc.jar} has no Main-Class`)
        const cp = [jar, ...proc.classpath.map((c) => safeJoin(paths.libraries(), mavenPath(c)))].join(process.platform === 'win32' ? ';' : ':')
        const args = proc.args.map(subst)
        log.info(`processor ${proc.jar}`)
        try {
          await run(javaCli, ['-cp', cp, mainClass, ...args], { cwd: work, windowsHide: true, maxBuffer: 64 * 1024 * 1024, timeout: 20 * 60 * 1000 })
        } catch (e) {
          const err = e as { stderr?: string; stdout?: string; message: string }
          log.error(`processor failed: ${(err.stderr || err.stdout || '').slice(-2000)}`)
          throw new Error(`${label} installer step ${i} failed (${proc.jar.split(':')[1]}). See the launcher log.`)
        }
      }
    }
  } finally {
    rmSync(work, { recursive: true, force: true })
  }

  version.inheritsFrom = version.inheritsFrom ?? mc
  writeVersionJson(version)
  return id
}

async function jarMainClass(jar: string): Promise<string | undefined> {
  let main: string | undefined
  await forEachEntry(jar, async (e, read) => {
    if (e.fileName === 'META-INF/MANIFEST.MF') {
      const text = (await read()).toString('utf8')
      main = /^Main-Class:\s*(\S+)/m.exec(text)?.[1]
      return 'stop'
    }
  })
  return main
}

/** Version id an installed instance launches, without network access. */
export function launchIdFor(loader: Loader, mc: string, loaderVersion?: string): string | undefined {
  if (loader === 'vanilla') return mc
  if (loader === 'fabric' && loaderVersion) return `fabric-loader-${loaderVersion}-${mc}`
  if (loader === 'neoforge' && loaderVersion) return `neoforge-${loaderVersion}`
  if (loader === 'forge' && loaderVersion) {
    // modern: "<mc>-forge-<ver>", legacy ids vary; look for the json on disk
    const short = loaderVersion.split('-').slice(1).join('-')
    for (const id of [`${mc}-forge-${short}`, `${mc}-forge${loaderVersion}`, `${mc}-Forge${short}`, loaderVersion]) {
      if (readVersionJson(id)) return id
    }
    return `${mc}-forge-${short}`
  }
  return undefined
}

