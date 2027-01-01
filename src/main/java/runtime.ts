import { execFile } from 'child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, chmodSync } from 'fs'
import { dirname, join } from 'path'
import { promisify } from 'util'
import type { JavaInstall } from '@shared/types'
import { getJson } from '../core/http'
import { downloadAll, type DownloadItem } from '../core/download'
import { paths } from '../core/paths'
import { safeJoin } from '../core/safepath'
import { logger } from '../core/log'

const run = promisify(execFile)
const log = logger('java')

const RUNTIME_INDEX =
  'https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json'

function platformKey(): string {
  if (process.platform === 'win32') return process.arch === 'ia32' ? 'windows-x86' : process.arch === 'arm64' ? 'windows-arm64' : 'windows-x64'
  if (process.platform === 'darwin') return process.arch === 'arm64' ? 'mac-os-arm64' : 'mac-os'
  return 'linux'
}

interface RuntimeEntry {
  manifest: { sha1: string; size: number; url: string }
  version: { name: string; released: string }
}

interface RuntimeManifest {
  files: Record<
    string,
    | { type: 'file'; executable?: boolean; downloads: { raw: { sha1: string; size: number; url: string } } }
    | { type: 'directory' }
    | { type: 'link'; target: string }
  >
}

export function runtimeJava(component: string): string {
  const exe = process.platform === 'win32' ? 'javaw.exe' : 'java'
  return join(paths.runtimes(), component, 'bin', exe)
}

/**
 * Installs one of Mojang's official Java runtimes (the same ones the official launcher uses),
 * every file SHA-1 checked. Returns the path to javaw.exe.
 */
export async function ensureRuntime(
  component: string,
  opts: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {}
): Promise<string> {
  const dir = join(paths.runtimes(), component)
  const marker = join(dir, '.vanta-runtime')
  const installed = existsSync(marker) && existsSync(runtimeJava(component))
  const asked = join(dir, '.vanta-checked') // when Mojang was last asked for a newer one
  if (installed && existsSync(asked) && Date.now() - statSync(asked).mtimeMs < DAY) return runtimeJava(component)
  let index: Record<string, Record<string, RuntimeEntry[]>>
  try {
    index = await getJson(RUNTIME_INDEX, installed ? { retries: 1, timeoutMs: 8000 } : {})
  } catch (e) {
    if (!installed || opts.signal?.aborted) throw e
    log.warn(`could not check for a newer Java, using the installed one: ${String(e)}`)
    return runtimeJava(component)
  }
  const entries = index[platformKey()]?.[component]
  if (!entries || entries.length === 0) throw new Error(`Mojang has no Java runtime "${component}" for this platform`)
  const entry = entries[0]
  if (installed && readFileSync(marker, 'utf8').trim() === entry.manifest.sha1) {
    writeFileSync(asked, '')
    return runtimeJava(component)
  }
  log.info(`installing Java runtime ${component} ${entry.version.name}`)
  const manifest = await getJson<RuntimeManifest>(entry.manifest.url)
  const items: DownloadItem[] = []
  const executables: string[] = []
  for (const [rel, f] of Object.entries(manifest.files)) {
    const dest = safeJoin(dir, rel)
    if (f.type === 'directory') mkdirSync(dest, { recursive: true })
    else if (f.type === 'file') {
      items.push({ url: f.downloads.raw.url, dest, sha1: f.downloads.raw.sha1, size: f.downloads.raw.size })
      if (f.executable) executables.push(dest)
    }
  }
  await downloadAll(items, { signal: opts.signal, onProgress: (p) => opts.onProgress?.(p.done, p.total) })
  if (process.platform !== 'win32') for (const e of executables) chmodSync(e, 0o755)
  writeFileSync(marker, entry.manifest.sha1)
  writeFileSync(asked, '')
  removeArchive(classArchive(component)) // belongs to the Java that was there before
  await makeClassArchive(component)
  return runtimeJava(component)
}

const DAY = 24 * 60 * 60 * 1000
const classArchive = (component: string): string => join(paths.runtimes(), component, 'bin', 'server', 'classes.jsa')

/** Java writes its archive read-only, which Windows refuses to delete. */
function removeArchive(file: string): void {
  try {
    if (!existsSync(file)) return
    chmodSync(file, 0o666)
    rmSync(file, { force: true })
  } catch (e) {
    log.warn(`could not remove ${file} (${String(e).slice(0, 120)})`) // in use; Java ignores one that does not fit
  }
}

/**
 * Java normally comes with an archive of its own classes, ready to use. Mojang's runtimes leave it out, so every start
 * reads and checks thousands of classes again. Java can make the archive itself, in about a second.
 */
export async function makeClassArchive(component: string): Promise<void> {
  const file = classArchive(component)
  const java = join(paths.runtimes(), component, 'bin', 'java.exe')
  if (process.platform !== 'win32' || existsSync(file) || !existsSync(java) || !existsSync(join(paths.runtimes(), component, 'lib', 'classlist'))) return
  const half = `${file}.new`
  try {
    await run(java, ['-Xshare:dump', `-XX:SharedArchiveFile=${half}`], { timeout: 60000, windowsHide: true })
    renameSync(half, file)
    log.info(`${component}: class archive made`)
  } catch (e) {
    removeArchive(half)
    log.warn(`${component}: no class archive (${String(e).slice(0, 200)})`)
  }
}

/** For the runtimes that are already there. */
export async function makeClassArchives(): Promise<void> {
  if (!existsSync(paths.runtimes())) return
  for (const d of readdirSync(paths.runtimes())) if (existsSync(join(paths.runtimes(), d, '.vanta-runtime'))) await makeClassArchive(d)
}

/** Reads "java -version" and returns version info, or undefined if it is not a working Java. */
export async function probeJava(path: string): Promise<JavaInstall | undefined> {
  const javaExe = path.replace(/javaw\.exe$/i, 'java.exe')
  try {
    const { stderr, stdout } = await run(existsSync(javaExe) ? javaExe : path, ['-XshowSettings:properties', '-version'], {
      timeout: 15000,
      windowsHide: true
    })
    const text = stderr + stdout
    const ver = /java\.version = (\S+)/.exec(text)?.[1] ?? /version "([^"]+)"/.exec(text)?.[1]
    if (!ver) return undefined
    const arch = /os\.arch = (\S+)/.exec(text)?.[1] ?? 'unknown'
    const major = ver.startsWith('1.') ? Number(ver.split('.')[1]) : Number(ver.split(/[.+-]/)[0])
    return { path, version: ver, major, arch, source: 'custom' }
  } catch {
    return undefined
  }
}

/** Finds installed Java runtimes: Vanta's own, common install folders, JAVA_HOME and PATH. */
export async function detectJavas(): Promise<JavaInstall[]> {
  const candidates = new Map<string, JavaInstall['source']>()
  const exe = process.platform === 'win32' ? 'javaw.exe' : 'java'
  const addHome = (home: string, src: JavaInstall['source']) => {
    const p = join(home, 'bin', exe)
    if (existsSync(p)) candidates.set(p.toLowerCase(), src)
  }
  const scan = (root: string, src: JavaInstall['source'], depth = 1) => {
    if (!existsSync(root)) return
    try {
      for (const d of readdirSync(root, { withFileTypes: true })) {
        if (!d.isDirectory()) continue
        const home = join(root, d.name)
        addHome(home, src)
        if (depth > 1) scan(home, src, depth - 1)
      }
    } catch {
      /* unreadable */
    }
  }
  scan(paths.runtimes(), 'mojang')
  if (process.platform === 'win32') {
    const pf = [process.env['ProgramFiles'], process.env['ProgramFiles(x86)']].filter(Boolean) as string[]
    for (const p of pf) {
      for (const vendor of ['Java', 'Eclipse Adoptium', 'Eclipse Foundation', 'Zulu', 'Microsoft', 'Amazon Corretto', 'BellSoft', 'Semeru']) {
        scan(join(p, vendor), 'system')
      }
    }
    const appData = process.env['APPDATA']
    const local = process.env['LOCALAPPDATA']
    if (appData) scan(join(appData, 'ModrinthApp', 'meta', 'java_versions'), 'modrinth')
    if (local) scan(join(local, 'Packages', 'Microsoft.4297127D64EC6_8wekyb3d8bbwe', 'LocalCache', 'Local', 'runtime'), 'system', 3)
    const home = process.env['USERPROFILE']
    if (home) {
      for (const d of ['.jdks']) scan(join(home, d), 'system')
      try {
        for (const d of readdirSync(home)) if (/^\.?jdk/i.test(d)) addHome(join(home, d), 'system')
      } catch {
        /* ignore */
      }
    }
  }
  if (process.env['JAVA_HOME']) addHome(process.env['JAVA_HOME'], 'system')
  for (const dir of (process.env['PATH'] ?? '').split(process.platform === 'win32' ? ';' : ':')) {
    const p = join(dir, exe)
    if (dir && existsSync(p) && !/javapath|Oracle\\Java\\javapath/i.test(dir)) candidates.set(p.toLowerCase(), 'system')
  }
  const results = await Promise.all(
    [...candidates.entries()].map(async ([p, src]) => {
      const real = findCase(p)
      const info = await probeJava(real)
      return info ? { ...info, source: src } : undefined
    })
  )
  return results.filter((x): x is JavaInstall => !!x).sort((a, b) => b.major - a.major)
}

function findCase(lower: string): string {
  // paths were lower-cased for de-duplication; Windows is case-insensitive so this is fine,
  // but keep a nicer display by checking the parent listing.
  try {
    const dir = dirname(lower)
    const base = readdirSync(dir).find((f) => f.toLowerCase() === lower.slice(dir.length + 1))
    return base ? join(dir, base) : lower
  } catch {
    return lower
  }
}
