import { statSync } from 'fs'
import yauzl from 'yauzl'
import { fits } from './fabricver'

/** What a mod file says about itself: its id, what it needs, what it can't run with, and the mods packed inside it. */
export interface Jar {
  id: string
  name: string
  version: string
  /** other ids it stands in for */
  provides: string[]
  depends: Rules
  breaks: Rules
  /** built against the scrambled names Minecraft had up to 1.21.11: its code can't run on 26.1 or newer, whatever its rules say */
  old?: boolean
  /** only loaded on a server */
  server: boolean
  nested: Jar[]
}
export type Rules = Record<string, string | string[]>
export type JarRead = { jar?: Jar; /** can't be opened */ broken?: boolean; /** a mod for these loaders */ madeFor?: string[] }

const MAVEN = 'maven:'

function openZip(from: string | Buffer): Promise<yauzl.ZipFile> {
  return new Promise((res, rej) => {
    const opts = { lazyEntries: true, autoClose: false, strictFileNames: false, validateEntrySizes: true }
    const done = (err: Error | null, zf?: yauzl.ZipFile): void => (err || !zf ? rej(err ?? new Error('zip open failed')) : res(zf))
    if (typeof from === 'string') yauzl.open(from, opts, done)
    else yauzl.fromBuffer(from, opts, done)
  })
}

/** The entries of a zip that `want` picks, by name. */
async function pick(from: string | Buffer, want: (name: string) => boolean): Promise<Map<string, Buffer>> {
  const zf = await openZip(from)
  try {
    const entries = await new Promise<yauzl.Entry[]>((res, rej) => {
      const out: yauzl.Entry[] = []
      zf.on('error', rej)
      zf.on('end', () => res(out))
      zf.on('entry', (e: yauzl.Entry) => {
        if (want(e.fileName)) out.push(e)
        zf.readEntry()
      })
      zf.readEntry()
    })
    const got = new Map<string, Buffer>()
    for (const e of entries) {
      const s = await new Promise<NodeJS.ReadableStream>((res, rej) => zf.openReadStream(e, (err, x) => (err || !x ? rej(err ?? new Error('zip read failed')) : res(x))))
      const chunks: Buffer[] = []
      for await (const c of s) chunks.push(c as Buffer)
      got.set(e.fileName, Buffer.concat(chunks))
    }
    return got
  } finally {
    zf.close()
  }
}

const rules = (x: unknown): Rules =>
  Object.fromEntries(
    Object.entries((x && typeof x === 'object' ? x : {}) as Record<string, unknown>).map(([k, v]) => [k, typeof v === 'string' ? v : Array.isArray(v) ? v.map(String) : '*'])
  )

function fromFabric(raw: Buffer): Jar | undefined {
  // some mods have line breaks inside their texts, which strict JSON does not allow
  const j = JSON.parse(raw.toString('utf8').replace(/^\uFEFF/, '').replace(/[\n\r\t]+/g, ' ')) as Record<string, unknown>
  if (typeof j.id !== 'string') return undefined
  return {
    id: j.id,
    name: typeof j.name === 'string' ? j.name : j.id,
    version: String(j.version ?? '0'),
    provides: Array.isArray(j.provides) ? j.provides.map(String) : [],
    depends: rules(j.depends),
    breaks: rules(j.breaks),
    server: j.environment === 'server',
    nested: []
  }
}

/** Forge and NeoForge: enough of the .toml to know the ids, versions and dependencies. */
export function fromToml(text: string, manifest = ''): Jar | undefined {
  const val = (block: string, key: string): string | undefined => new RegExp(`^\\s*${key}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|(\\w+))`, 'm').exec(block)?.slice(1).find((x) => x !== undefined)
  const blocks = text.replace(/^\s*#.*$/gm, '').split(/^\s*(?=\[\[)/m)
  const mods = blocks.filter((b) => /^\[\[\s*mods\s*\]\]/.test(b))
  const id = mods[0] && val(mods[0], 'modId')
  if (!id) return undefined
  let version = val(mods[0], 'version') ?? '0'
  if (version.includes('$')) version = /^Implementation-Version:\s*(\S+)/m.exec(manifest)?.[1] ?? '?'
  const jar: Jar = { id, name: val(mods[0], 'displayName') ?? id, version, provides: mods.slice(1).map((m) => val(m, 'modId')).filter((x): x is string => !!x), depends: {}, breaks: {}, server: false, nested: [] }
  for (const b of blocks) {
    if (!/^\[\[\s*dependencies\./.test(b)) continue
    const on = val(b, 'modId')
    if (!on || /server/i.test(val(b, 'side') ?? '')) continue
    const type = (val(b, 'type') ?? (val(b, 'mandatory') === 'false' ? 'optional' : 'required')).toLowerCase()
    const range = val(b, 'versionRange')
    const rule = range && !range.includes('$') ? MAVEN + range : '*'
    if (type === 'required') jar.depends[on] = rule
    else if (type === 'incompatible') jar.breaks[on] = rule
  }
  return jar
}

async function look(from: string | Buffer, loader: string, depth: number): Promise<JarRead> {
  const fabric = loader === 'fabric'
  const tomls = loader === 'neoforge' ? ['META-INF/neoforge.mods.toml', 'META-INF/mods.toml'] : ['META-INF/mods.toml']
  const got = await pick(from, (n) => n === 'fabric.mod.json' || n === 'META-INF/MANIFEST.MF' || /^META-INF\/(neoforge\.)?mods\.toml$/.test(n) || (depth > 0 && (fabric ? /^META-INF\/jars\/[^/]+\.jar$/ : /^META-INF\/jarjar\/[^/]+\.jar$/).test(n)))
  let jar: Jar | undefined
  if (fabric) {
    const raw = got.get('fabric.mod.json')
    jar = raw && fromFabric(raw)
  } else {
    const t = tomls.map((n) => got.get(n)).find(Boolean)
    jar = t && fromToml(t.toString('utf8'), got.get('META-INF/MANIFEST.MF')?.toString('utf8'))
  }
  if (!jar) {
    const madeFor = [got.has('fabric.mod.json') && 'Fabric', got.has('META-INF/neoforge.mods.toml') && 'NeoForge', got.has('META-INF/mods.toml') && 'Forge'].filter((x): x is string => !!x)
    return { madeFor }
  }
  if (fabric && /^Fabric-Mapping-Namespace:\s*intermediary/m.test(got.get('META-INF/MANIFEST.MF')?.toString('utf8') ?? '')) jar.old = true
  for (const [n, b] of got) if (n.endsWith('.jar')) {
    const inner = await look(b, loader, depth - 1).catch(() => undefined)
    if (inner?.jar) jar.nested.push(inner.jar)
  }
  return { jar }
}

const cache = new Map<string, JarRead>()

/** Reads one mod file. The answer is kept while the file stays the same. */
export async function readJar(file: string, loader = 'fabric'): Promise<JarRead> {
  const st = statSync(file)
  const key = `${loader} ${st.size} ${Math.round(st.mtimeMs)} ${file.replace(/\.disabled$/, '')}`
  const known = cache.get(key)
  if (known) return known
  let r: JarRead
  try {
    r = await look(file, loader, 3)
  } catch (e) {
    if (/^(EBUSY|EPERM|EACCES|ENOENT)$/.test((e as NodeJS.ErrnoException).code ?? '')) throw e
    r = { broken: true }
  }
  if (cache.size > 1500) cache.delete(cache.keys().next().value!)
  cache.set(key, r)
  return r
}

// ---------------------------------------------------------------- Forge's version ranges

function mavenCompare(a: string, b: string): number | undefined {
  const split = (s: string): string[] => s.replace(/\+.*$/, '').split(/[.-]/)
  const x = split(a)
  const y = split(b)
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const p = x[i] ?? '0'
    const q = y[i] ?? '0'
    if (p === q) continue
    if (!/^\d+$/.test(p) || !/^\d+$/.test(q)) return undefined
    if (+p !== +q) return Math.sign(+p - +q)
  }
  return 0
}

function inRange(range: string, version: string): boolean | undefined {
  const r = range.trim()
  if (!r || r === '*') return true
  if (!/^[[(]/.test(r)) return true // a bare version only "recommends" it
  let unsure = false
  for (const m of r.matchAll(/([[(])([^\])]*)([\])])/g)) {
    const [lo, hi] = m[2].includes(',') ? m[2].split(',').map((s) => s.trim()) : [m[2].trim(), m[2].trim()]
    const l = lo ? mavenCompare(version, lo) : 1
    const h = hi ? mavenCompare(version, hi) : -1
    if (l === undefined || h === undefined) unsure = true
    else if ((l > 0 || (l === 0 && m[1] === '[')) && (h < 0 || (h === 0 && m[3] === ']'))) return true
  }
  return unsure ? undefined : false
}

/** Does a version suit a rule? Undefined: can't tell, so nothing should be changed because of it. */
export function suits(rule: string | string[], version: string): boolean | undefined {
  return typeof rule === 'string' && rule.startsWith(MAVEN) ? inRange(rule.slice(MAVEN.length), version) : fits(rule, version)
}

/** Minecraft 26.1 and newer is no longer scrambled; those before have versions like 1.21.11 */
export const unscrambled = (mc: string): boolean => !mc.startsWith('1.')

const plain = (v: string): string => v.replace(/\+.*$/, '').replace(/-$/, '')

/** A rule in words: ">=26.1 <26.2" -> "26.1 or newer, but older than 26.2" */
export function inWords(rule: string | string[]): string {
  const list = Array.isArray(rule) ? rule : [rule]
  const one = (r: string): string => {
    if (r.startsWith(MAVEN)) {
      const m = /^([[(])([^,\])]*)(,?)([^\])]*)([\])])$/.exec(r.slice(MAVEN.length).trim())
      if (!m) return r.slice(MAVEN.length)
      if (!m[3]) return m[2]
      return [m[2] && (m[1] === '[' ? `${m[2]} or newer` : `newer than ${m[2]}`), m[4] && (m[5] === ']' ? `${m[4]} or older` : `older than ${m[4].trim()}`)].filter(Boolean).join(', but ') || 'any version'
    }
    const parts = r.trim().split(/\s+/).filter(Boolean)
    return (
      parts
        .map((p) => {
          const [, op, v] = /^(>=|<=|>|<|=|~|\^)?(.*)$/.exec(p)!
          if (v === '*' || v === '') return 'any version'
          if (op === '>=') return `${plain(v)} or newer`
          if (op === '<=') return `${plain(v)} or older`
          if (op === '>') return `newer than ${plain(v)}`
          if (op === '<') return `older than ${plain(v)}`
          if (op === '~') return `${plain(v).split('.').slice(0, 2).join('.')}.x`
          if (op === '^') return `${plain(v).split('.')[0]}.x`
          return plain(v)
        })
        .filter((x, i, a) => a.indexOf(x) === i)
        .join(', but ') || 'any version'
    )
  }
  const words = [...new Set(list.map(one))]
  return words.length > 4 ? `${words.slice(0, 3).join(', ')} or another one` : words.length > 1 ? `${words.slice(0, -1).join(', ')} or ${words.at(-1)}` : (words[0] ?? 'any version')
}
