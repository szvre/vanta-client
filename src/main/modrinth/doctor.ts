import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, copyFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import type { Checkup, FixStep, InstalledMod, Instance, ModProblem, ModrinthVersion, ProblemGroup, UpdateAllResult } from '@shared/types'
import { downloadFile, isValid } from '../core/download'
import { emit, Task } from '../core/events'
import { errorText, logger } from '../core/log'
import { paths } from '../core/paths'
import { safeJoin } from '../core/safepath'
import { gameDir, getInstance, instanceDir, saveInstance } from '../instances/store'
import { listLoaderVersions } from '../loaders'
import { lastCrash, setCrash } from '../minecraft/crash'
import * as api from './api'
import { compareVersions, parseVersion } from './fabricver'
import { inWords, readJar, suits, type Jar } from './jar'
import { contentDir, isCompatible, listInstalled, loadersFor } from './mods'
import { evaluate, solve, type Candidate, type Entry, type Env, type Issue, type Solved, type Source, type State } from './solve'
import { undoable } from './undo'

const log = logger('doctor')
const LOADER: Record<Instance['loader'], string> = { fabric: 'Fabric Loader', forge: 'Forge', neoforge: 'NeoForge', vanilla: 'Minecraft' }

// ---------------------------------------------------------------- what is there

export interface Ward {
  inst: Instance
  state: State
  env: Env
  installed: InstalledMod[]
}

const shortLoader = (inst: Instance): string | undefined => (inst.loader === 'forge' ? inst.loaderVersion?.split('-').at(-1) : inst.loaderVersion)
const release = (mc: string): string | undefined => (/^\d+(\.\d+)+$/.test(mc) ? mc : undefined)

/** Reads every switched-on mod of an instance. */
export async function load(id: string): Promise<Ward> {
  const inst = getInstance(id)
  const dir = contentDir(inst, 'mod')
  const installed = await listInstalled(id, 'mod')
  const env: Env = { mc: release(inst.mcVersion), loader: inst.loader }
  try {
    env.overrides = (JSON.parse(readFileSync(join(gameDir(inst), 'config', 'fabric_loader_dependencies.json'), 'utf8')) as { overrides?: Env['overrides'] }).overrides
  } catch {
    /* most players have none */
  }
  const entries: Entry[] = []
  const list = installed.filter((m) => m.enabled)
  let next = 0
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (next < list.length) {
        const m = list[next++]
        const r = await readJar(join(dir, m.fileName), inst.loader)
        // files without a mod in them (or for another loader) are passed over by the loader: they don't stop it
        if (r.jar || r.broken) entries.push({ key: m.fileName, name: r.jar?.name ?? m.name, file: m.fileName, jar: r.jar, broken: r.broken, projectId: m.projectId, versionId: m.versionId })
      }
    })
  )
  entries.sort((a, b) => a.key.localeCompare(b.key))
  return { inst, state: { entries, loaderVersion: shortLoader(inst) }, env, installed }
}

// ---------------------------------------------------------------- where versions come from

const store = (): string => {
  const d = join(paths.cache(), 'mods')
  mkdirSync(d, { recursive: true })
  return d
}

async function fetchJar(v: ModrinthVersion): Promise<{ path: string; file: ModrinthVersion['files'][0] } | undefined> {
  const file = v.files.find((f) => f.primary) ?? v.files[0]
  if (!file) return undefined
  const item = { url: file.url, dest: join(store(), `${file.hashes.sha1}.jar`), sha1: file.hashes.sha1, sha512: file.hashes.sha512, size: file.size }
  if (!(await isValid(item))) await downloadFile(item)
  return { path: item.dest, file }
}

/** What the version of a Modrinth entry most likely is: "mc1.21.11-0.8.12-fabric" -> 0.8.12 */
export function guessVersion(v: Pick<ModrinthVersion, 'version_number'>, mc: string): string | undefined {
  const s = v.version_number.split(mc).join(' ')
  const m = /(\d+\.\d+(?:\.\d+)*)(-(?:alpha|beta|rc|pre)[.-]?\d*)?/i.exec(s)
  return m && parseVersion(m[0]) ? m[0] : undefined
}

/** Mods other mods ask for by an id that isn't their Modrinth name. */
const KNOWN: Record<string, string> = {
  fabric: 'P7dR8mSH', 'fabric-api': 'P7dR8mSH', 'fabric-language-kotlin': 'Ha28R6CL', 'cloth-config': '9s6osm5g', 'cloth-config2': '9s6osm5g', cloth_config: '9s6osm5g',
  modmenu: 'mOgUt4GM', yet_another_config_lib_v3: '1eAoo2KR', architectury: 'lhGA9TYQ', geckolib: '8BmcQJ2H', owo: 'ccKDOlHs', sodium: 'AANobbMI', iris: 'YL57xq9U',
  indium: 'Orvt0mRa', placeholder_api: 'eXts2L7r', 'placeholder-api': 'eXts2L7r', kotlinforforge: 'ordsPcFz', midnightlib: 'codAaoxh', forgeconfigapiport: 'ohNO6lps'
}
const isApiPart = (id: string): boolean => /^fabric-(.+-v\d+|api-base|convention-tags.*|content-registries.*)$/.test(id)

/** The project a mod id belongs to. Whether that is right shows when the file is opened. */
export async function projectOf(id: string): Promise<string | undefined> {
  const known = KNOWN[id] ?? (isApiPart(id) ? KNOWN.fabric : undefined)
  if (known) return known
  for (const slug of new Set([id, id.replace(/_/g, '-'), id.replace(/_/g, '')])) {
    try {
      if (/^[\w-]{3,64}$/.test(slug)) return (await api.project(slug)).id
    } catch {
      /* no such project */
    }
  }
  return undefined
}

const answers = (jar: Jar, id: string): boolean => jar.id === id || jar.provides.includes(id) || jar.nested.some((n) => answers(n, id))

export class Shelf implements Source {
  offline = false
  /** what had no version at all, for the explanation */
  readonly none = new Set<string>()
  readonly unknown = new Set<string>()
  private lists = new Map<string, Promise<Candidate[]>>()

  constructor(
    private ward: Ward,
    private signal?: AbortSignal
  ) {}

  private async list(pid: string): Promise<ModrinthVersion[]> {
    this.signal?.throwIfAborted()
    const { inst } = this.ward
    try {
      const l = await api.projectVersions(pid, loadersFor(inst, 'mod'), [inst.mcVersion])
      return l.filter((v) => isCompatible(v, inst, 'mod')).sort((a, b) => Date.parse(b.date_published) - Date.parse(a.date_published))
    } catch (e) {
      if (!/404/.test(errorText(e))) this.offline = true
      return []
    }
  }

  private make(v: ModrinthVersion, id: string | undefined, how: Entry['how'], key?: string): Candidate['make'] {
    return async () => {
      this.signal?.throwIfAborted()
      const got = await fetchJar(v).catch((e) => {
        log.warn(`${v.version_number}: ${errorText(e)}`)
        this.offline = true
        return undefined
      })
      if (!got) return undefined
      const { jar } = await readJar(got.path, this.ward.inst.loader)
      if (!jar || (id && !answers(jar, id))) return undefined
      return { key: key ?? `new:${v.project_id}`, name: jar.name, jar, projectId: v.project_id, versionId: v.id, from: got.path, how }
    }
  }

  versionsOf(e: Entry): Promise<Candidate[]> {
    const known = this.lists.get(e.key)
    if (known) return known
    const p = (async (): Promise<Candidate[]> => {
      const id = e.jar?.id
      const pid = e.projectId ?? (id ? await projectOf(id) : undefined)
      if (!pid) {
        this.unknown.add(e.key)
        return []
      }
      const { inst } = this.ward
      const list = await this.list(pid)
      if (!list.length && !this.offline) this.none.add(e.key)
      const at = list.findIndex((v) => v.id === e.versionId)
      const mine = at >= 0 ? list[at] : undefined
      const mineTest = mine && mine.version_type !== 'release'
      const test = (v: ModrinthVersion): number => (v.version_type === 'release' || mineTest ? 0 : 1.6)
      // a file Modrinth doesn't know is compared by its number
      const cur = e.jar && parseVersion(e.jar.version)
      const isNewer = (v: ModrinthVersion, i: number): boolean => {
        if (mine) return i < at
        const g = guessVersion(v, inst.mcVersion)
        const w = g && parseVersion(g)
        return !cur || !w || compareVersions(w, cur) >= 0
      }
      const out: Candidate[] = []
      // counted apart: a mod with many betas would otherwise never get back to its last finished version
      const seen = { up: 0, down: 0, upTest: 0, downTest: 0 }
      list.forEach((v, i) => {
        if (e.broken && v === mine) return void out.push({ cost: 0.5, make: this.make(v, id, 'again') })
        if (v === mine) return
        const n = isNewer(v, i)
        const beta = test(v) > 0
        const rank = seen[`${n ? 'up' : 'down'}${beta ? 'Test' : ''}`]++
        if (rank >= (beta ? 4 : 8)) return
        out.push({ cost: (n ? 1 + rank * 0.05 : 2 + rank * 0.2) + test(v), test: beta, guess: guessVersion(v, inst.mcVersion), make: this.make(v, id, n ? 'update' : 'older') })
      })
      return out
    })()
    this.lists.set(e.key, p)
    return p
  }

  async providersOf(id: string, neededBy: Entry[]): Promise<Candidate[]> {
    const { inst, installed } = this.ward
    const out: Candidate[] = []
    const dir = contentDir(inst, 'mod')
    // it may be there, but switched off
    for (const m of installed.filter((x) => !x.enabled)) {
      const jar = (await readJar(join(dir, m.fileName), inst.loader).catch(() => undefined))?.jar
      if (jar && answers(jar, id))
        out.push({ cost: 0.5, guess: jar.id === id ? jar.version : undefined, make: async () => ({ key: m.fileName, name: jar.name, jar, projectId: m.projectId, versionId: m.versionId, switchOn: m.fileName, how: 'on' }) })
    }
    const pids = new Set<string>()
    const first = await projectOf(id)
    if (first) pids.add(first)
    for (const n of neededBy) {
      if (!n.versionId) continue
      const v = await api.version(n.versionId).catch(() => undefined)
      for (const d of v?.dependencies ?? []) if (d.dependency_type === 'required' && d.project_id) pids.add(d.project_id)
    }
    const there = new Set(this.ward.state.entries.map((e) => e.projectId))
    for (const pid of pids) {
      if (there.has(pid) && pid !== first) continue
      const list = await this.list(pid)
      list.slice(0, 6).forEach((v, i) => out.push({ cost: 1 + i * 0.05 + (v.version_type === 'release' ? 0 : 0.5) + (pid === first ? 0 : 0.2), test: v.version_type !== 'release', make: this.make(v, id, 'add') }))
    }
    return out
  }

  async loaderFor(rule: string | string[]): Promise<string | undefined> {
    const { inst } = this.ward
    const list = await listLoaderVersions(inst.loader, inst.mcVersion)
    const short = (v: string): string => (inst.loader === 'forge' ? v.split('-').at(-1)! : v)
    return list.map((l) => ({ ...l, version: short(l.version) })).filter((l) => suits(rule, l.version) === true).sort((a, b) => +b.stable - +a.stable)[0]?.version
  }

  /** The version an update would bring, as an entry in place of `e`. */
  async at(e: Entry, versionId: string): Promise<Entry | undefined> {
    const v = await api.version(versionId)
    // some mods change their id between versions: the project says it is the same one
    const x = await this.make(v, e.projectId === v.project_id ? undefined : e.jar?.id, 'update')()
    return x && { ...x, key: e.key, file: e.file, was: e }
  }
}

// ---------------------------------------------------------------- in words

const versionOf = (e?: Entry): string => (e?.jar?.version ?? '').replace(/\+.*$/, '')
const nameOf = (id: string): string => ({ 'fabric-api': 'Fabric API', fabric: 'Fabric API', modmenu: 'Mod Menu', 'cloth-config': 'Cloth Config', 'cloth-config2': 'Cloth Config', yet_another_config_lib_v3: 'YetAnotherConfigLib' })[id] ?? (isApiPart(id) ? 'Fabric API' : id)

function tell(i: Issue, w: Ward): ModProblem {
  const n = i.mod.name
  const mc = w.inst.mcVersion
  const iconUrl = w.installed.find((m) => m.fileName === i.mod.file)?.iconUrl
  switch (i.kind) {
    case 'broken':
      return { title: `${i.mod.file} is damaged`, text: 'The file can\'t be opened. It may not have finished downloading.', iconUrl }
    case 'twice':
      return { title: `${n} is installed twice`, text: `${i.mod.file} and ${i.other?.file ?? 'another file'} are the same mod.`, iconUrl }
    case 'game':
      return { title: `${n} ${versionOf(i.mod)} isn't made for Minecraft ${mc}`, text: i.rule === '*' ? undefined : `It needs Minecraft ${inWords(i.rule!)}.`, iconUrl }
    case 'loader':
      return { title: `${n} needs another ${LOADER[w.inst.loader]}`, text: `It needs ${inWords(i.rule!)}. You have ${w.state.loaderVersion}.`, iconUrl }
    case 'missing':
      return { title: `${n} needs ${nameOf(i.id!)}, which isn't installed`, iconUrl }
    case 'version':
      return { title: `${n} needs another version of ${i.other?.name ?? nameOf(i.id!)}`, text: `It needs ${inWords(i.rule!)}. You have ${versionOf(i.other)}.`, iconUrl }
    case 'clash':
      return i.rule === '*'
        ? { title: `${n} and ${i.other!.name} can't run together`, iconUrl }
        : { title: `${n} ${versionOf(i.mod)} and ${i.other!.name} ${versionOf(i.other)} can't run together`, text: `${n} doesn't work with ${i.other!.name} ${inWords(i.rule!)}.`, iconUrl }
  }
}

function stepsFor(w: Ward, to: State, shelf: Shelf, only?: Set<string>, issues: Issue[] = []): FixStep[] {
  const out: FixStep[] = []
  const now = new Map(to.entries.map((e) => [e.key, e]))
  const icon = (file?: string): string | null | undefined => w.installed.find((m) => m.fileName === file)?.iconUrl
  if (to.loaderVersion !== w.state.loaderVersion && (!only || only.has('loader'))) out.push({ kind: 'loader', name: LOADER[w.inst.loader], from: w.state.loaderVersion, to: to.loaderVersion })
  for (const e of w.state.entries) {
    if (only && !only.has(e.key)) continue
    const x = now.get(e.key)
    if (x === e) continue
    if (x) {
      const a = versionOf(e)
      const b = versionOf(x)
      out.push({ kind: x.how === 'older' || x.how === 'again' ? x.how : 'update', name: e.name, from: a, to: a === b ? x.jar?.version : b, iconUrl: icon(e.file) })
      continue
    }
    const twice = issues.find((i) => i.kind === 'twice' && (i.mod.key === e.key || i.other?.key === e.key))
    const why = twice
      ? 'One copy is enough. The other one stays.'
      : shelf.offline
        ? 'Vanta could not reach Modrinth to look for another version.'
        : shelf.unknown.has(e.key)
          ? "It doesn't work here, and it isn't on Modrinth, so Vanta can't look for another version. You have to remove it."
          : shelf.none.has(e.key)
            ? `There is no version of it for Minecraft ${w.inst.mcVersion}. You have to remove it.`
            : 'No version of it works with the rest of your mods. You have to remove it.'
    out.push({ kind: 'remove', name: e.name, from: versionOf(e) || undefined, why, iconUrl: icon(e.file) })
  }
  const old = new Set(w.state.entries.map((e) => e.key))
  for (const e of to.entries) if (!old.has(e.key) && (!only || only.has(e.key))) out.push({ kind: e.how === 'on' ? 'on' : 'add', name: e.name, to: versionOf(e), iconUrl: icon(e.switchOn) })
  return out
}

// ---------------------------------------------------------------- crashes that are not about versions

/** "Reason: [HARD_DEP a 1.0 {depends b @ [>=2]}, ...]": the rules Fabric found broken, the same in every language. */
export function loaderSaid(tail: string[]): Set<string> {
  const line = tail.filter((l) => /(^|[^e] )Reason: \[/.test(l) && !/Immediate reason/.test(l)).at(-1) ?? ''
  return new Set([...line.matchAll(/HARD_DEP (\S+) \S+ \{(depends|breaks) (\S+) @/g)].map((m) => `${m[1]}|${m[2]}|${m[3]}`))
}

const PLATFORM = /^(java|javax|jdk|sun|com\.sun|net\.minecraft|com\.mojang|net\.fabricmc|net\.neoforged|net\.minecraftforge|cpw\.mods|org\.(spongepowered|lwjgl|slf4j|apache|joml|objectweb)|it\.unimi|io\.netty|com\.google|com\.llamalad7|oshi|kotlin|scala)\b/

/** The mod a crash points to. `sure` when the loader itself names it. */
export async function suspect(text: string, w: Ward): Promise<{ entry: Entry; sure: boolean } | undefined> {
  const find = (id: string): Entry | undefined => w.state.entries.find((e) => e.jar && e.jar.id !== 'vanta' && answers(e.jar, id))
  for (const re of [/due to errors, provided by '([\w-]+)'/, /Mixin apply for mod ([\w-]+) failed/, /mixins?[\w.-]*\.json:\S+ from mod ([\w-]+)[^\n]*(?:failed|->)/i, /(?:Critical injection failure|InvalidMixinException|MixinApplyError|InjectionError)[^\n]*from mod ([\w-]+)/, /\((?:Mod )?ID: ([\w-]+)\) encountered an error/i, /Mod ([\w-]+) (?:has failed to load|encountered an error)/i]) {
    const m = re.exec(text)
    const e = m && find(m[1])
    if (e) return { entry: e, sure: true }
  }
  // the first foreign class in the crash: whose file is it from?
  const frames = [...text.matchAll(/^\s*at (?:[\w.-]+\/\/|[\w.-]+@[\w.+-]+\/|TRANSFORMER\/[\w@.+-]+\/)?([\w$.]+)\.[\w$<>]+\(/gm)].map((m) => m[1]).filter((c) => !PLATFORM.test(c) && c.includes('.'))
  const dir = contentDir(w.inst, 'mod')
  const { forEachEntry } = await import('../core/zip')
  for (const c of [...new Set(frames)].slice(0, 4)) {
    const path = `${c.replace(/\$.*$/, '').replace(/\./g, '/')}.class`
    for (const e of w.state.entries) {
      if (!e.file || !e.jar || e.jar.id === 'vanta') continue
      let hit = false
      await forEachEntry(join(dir, e.file), async (z) => {
        if (z.fileName === path) return ((hit = true), 'stop')
      }).catch(() => undefined)
      if (hit) return { entry: e, sure: false }
    }
  }
  return undefined
}

const TROUBLE: Record<string, { title: string; text?: string }> = {
  memory: { title: 'Minecraft ran out of memory', text: 'Give this instance more memory in Edit instance. If it already has a lot, close other programs first.' },
  gpu: { title: 'The graphics driver crashed', text: 'Install the newest driver for your graphics card. If it only happens in this instance, try it without shaders.' },
  login: { title: 'Your Minecraft session was rejected', text: 'Click your account on the right and sign in again.' },
  opengl: { title: 'Your graphics driver is missing', text: 'Install the driver for your graphics card from NVIDIA, AMD or Intel.' }
}

// ---------------------------------------------------------------- the check and the fix

interface Plan {
  ward: Ward
  to: State
  groups: ProblemGroup[]
  files: boolean
  java: boolean
  /** the switched-on files it was worked out for */
  mods: string[]
}
const plans = new Map<string, Plan>()
export const modFiles = (id: string): string[] => readdirSync(contentDir(getInstance(id), 'mod')).filter((f) => f.endsWith('.jar')).sort()
const sameMods = (id: string, files: string[]): boolean => modFiles(id).join('\n') === files.join('\n')

/** Everything that is wrong with an instance, and what would put it right. Changes nothing. */
export async function check(id: string): Promise<Checkup> {
  const inst = getInstance(id)
  const crash = lastCrash(id)
  const groups: ProblemGroup[] = []
  const exact = crash ? words(crash.tail, crash.report) : []
  if (inst.loader === 'vanilla') {
    if (crash) groups.push(...other(inst, crash.kind))
    const files = groups.some((g) => g.steps.some((s) => s.kind === 'files'))
    plans.set(id, { ward: { inst, state: { entries: [] }, env: { loader: 'vanilla' }, installed: [] }, to: { entries: [] }, groups, files, java: groups.some((g) => g.steps.some((s) => s.kind === 'java')), mods: modFiles(id) })
    return { instanceId: id, groups, exact }
  }
  const w = await load(id)
  const aboutNow = !!crash && sameMods(id, crash.mods)
  if (crash && aboutNow) w.env.said = loaderSaid(crash.tail)
  const shelf = new Shelf(w)
  let solved: Solved = await solve(w.state, w.env, shelf, { remove: true })
  for (const g of solved.groups) groups.push({ problems: unique(g.issues.map((i) => tell(i, w))), steps: g.solved ? stepsFor(w, solved.state, shelf, g.keys, g.issues) : [] })

  // the versions are fine: something went wrong while the game was running or loading
  if (!groups.length && crash && aboutNow && !(crash.kind && TROUBLE[crash.kind]) && crash.kind !== 'java') {
    let report = ''
    if (crash.report) report = readFileSync(crash.report, 'utf8').slice(0, 60000).split(/^-- System Details --/m)[0]
    const s = await suspect(`${crash.tail.join('\n')}\n${report}`, w)
    if (s) {
      const start = crash.seconds < 90
      const newest = (await shelf.versionsOf(s.entry)).filter((c) => c.cost < 1.5).sort((a, b) => a.cost - b.cost)[0]
      const better = await newest?.make()
      const entries = better ? w.state.entries.map((e) => (e === s.entry ? { ...better, key: e.key, file: e.file } : e)) : w.state.entries.filter((e) => e !== s.entry)
      solved = await solve({ ...w.state, entries }, w.env, shelf, { remove: true })
      const steps = stepsFor(w, solved.state, shelf)
      for (const x of steps)
        if (x.kind === 'remove' && x.name === s.entry.name) {
          if (s.sure) x.why = shelf.unknown.has(s.entry.key) ? "It isn't on Modrinth, so Vanta can't look for another version. You have to remove it." : 'You already have the newest version. You have to remove it until the author fixes it.'
          else (x.kind = 'off'), (x.why = 'There is no newer version. It is switched off, not deleted, so you can switch it on again in Mods.')
        }
      groups.push({
        problems: [
          {
            title: s.sure ? `${s.entry.name} ${start ? 'stopped Minecraft from starting' : 'crashed Minecraft'}` : `${s.entry.name} probably caused the crash`,
            text: s.sure ? 'Its versions fit, but it fails when Minecraft loads it.' : 'It is the first mod named in the crash report.',
            iconUrl: w.installed.find((m) => m.fileName === s.entry.file)?.iconUrl
          }
        ],
        steps
      })
    }
  }
  if (!groups.length && crash && aboutNow) groups.push(...other(inst, crash.kind))
  const has = (k: FixStep['kind']): boolean => groups.some((g) => g.steps.some((s) => s.kind === k))
  plans.set(id, { ward: w, to: solved.state, groups, files: has('files'), java: has('java'), mods: modFiles(id) })
  log.info(`${id}: ${groups.length ? groups.map((g) => g.problems.map((p) => p.title).join('; ') + ' -> ' + (g.steps.map((s) => `${s.kind} ${s.name} ${s.from ?? ''}>${s.to ?? ''}`).join(', ') || 'nothing')).join(' | ') : 'no problems'}`)
  return { instanceId: id, groups, exact, offline: shelf.offline || undefined }
}

const unique = (l: ModProblem[]): ModProblem[] => l.filter((p, i) => l.findIndex((x) => x.title === p.title) === i)

/** Problems that are not about a mod. */
function other(inst: Instance, kind?: string): ProblemGroup[] {
  if (kind && TROUBLE[kind]) return [{ problems: [TROUBLE[kind]], steps: [] }]
  if (kind === 'java')
    return inst.javaPath
      ? [{ problems: [{ title: 'This instance uses a Java that is too old' }], steps: [{ kind: 'java', name: 'Java', why: "Vanta uses its own Java, which fits this Minecraft version, instead of the one you picked." }] }]
      : [{ problems: [{ title: 'The Java that is used is too old', text: 'Remove the custom Java path in Settings, then Vanta uses the right one by itself.' }], steps: [] }]
  return [
    {
      problems: [{ title: kind === 'files' ? 'Game files are missing or damaged' : "Vanta couldn't find a mod that causes this", text: kind === 'files' ? undefined : 'It may be a damaged game file. If it keeps happening, the crash report says more.' }],
      steps: [{ kind: 'files', name: 'Game files', why: 'Every file of Minecraft and the loader is checked, and damaged ones are downloaded again.' }]
    }
  ]
}

/** The lines of the log that say what is wrong, without the technical rest. */
function words(tail: string[], report?: string): string[] {
  const lines = tail.flatMap((l) => l.split('\n'))
  const from = lines.findIndex((l) => /mods? (are|is) incompatible|Incompatible mod|Missing or unsupported mandatory|Mod loading has failed/i.test(l))
  if (from >= 0) {
    const part = lines.slice(from)
    const end = part.findIndex((l, i) => i > 0 && /^\s*at \S+\(/.test(l))
    return part.slice(0, end > 0 ? end : 40).slice(0, 60)
  }
  if (report && existsSync(report)) {
    const t = readFileSync(report, 'utf8').split(/\r?\n/)
    const d = t.findIndex((l) => l.startsWith('Description:'))
    if (d >= 0) return t.slice(d, d + 14).filter((l) => l.trim())
  }
  return lines.filter((l) => /error|exception|failed/i.test(l)).slice(-12)
}

/** Puts a worked-out set of mods into the folder. All files are there already, so this can't stop half-way for a download. */
export async function putInPlace(w: Ward, to: State, off: Set<string> = new Set()): Promise<void> {
  const dir = contentDir(w.inst, 'mod')
  const now = new Map(to.entries.map((e) => [e.key, e]))
  const gone = w.state.entries.filter((e) => now.get(e.key) !== e)
  try {
    for (const e of gone) {
      renameSync(join(dir, e.file!), join(dir, `${e.file}.vanta-old`))
      renameSync(join(dir, `${e.file}.vanta-old`), join(dir, e.file!))
    }
  } catch {
    throw new Error('Close Minecraft first: it is using its mods.')
  }
  const old = new Set(w.state.entries)
  const put: { temp: string; name: string }[] = []
  for (const e of to.entries) {
    if (old.has(e) || !e.from) continue
    const v = await api.version(e.versionId!)
    const f = v.files.find((x) => x.primary) ?? v.files[0]
    const temp = safeJoin(dir, `${f.filename}.vanta-new`)
    copyFileSync(e.from, temp)
    put.push({ temp, name: f.filename })
  }
  for (const e of gone) {
    if (off.has(e.key)) renameSync(join(dir, e.file!), join(dir, `${e.file}.disabled`))
    else rmSync(join(dir, e.file!), { force: true })
  }
  for (const p of put) renameSync(p.temp, safeJoin(dir, p.name))
  for (const e of to.entries) if (e.switchOn && existsSync(join(dir, e.switchOn))) renameSync(join(dir, e.switchOn), join(dir, e.switchOn.replace(/\.disabled$/, '')))
  emit('mods', { instanceId: w.inst.id })
}

/** Downloads older than a day are only in the way. */
function tidy(): void {
  for (const f of readdirSync(store())) {
    const p = join(store(), f)
    try {
      if (Date.now() - statSync(p).mtimeMs > 24 * 3600 * 1000) rmSync(p, { force: true })
    } catch {
      /* in use */
    }
  }
}

/** Does what the last check worked out, then looks again. */
export async function fix(id: string, repairFiles: (deep: boolean) => Promise<unknown>): Promise<Checkup> {
  const p = plans.get(id)
  const steps = p?.groups.flatMap((g) => g.steps) ?? []
  if (!p || !steps.length) return check(id)
  const names = new Set(steps.filter((s) => s.kind === 'off').map((s) => s.name))
  if (!sameMods(id, p.mods)) return check(id) // changed since: look again first
  const task = new Task(`Fixing ${p.ward.inst.name}`, { instanceId: id, cancellable: false })
  try {
    task.stage('Changing mods')
    if (p.ward.inst.loader !== 'vanilla') await undoable(id, 'mod', 'fix', () => putInPlace(p.ward, p.to, new Set(p.ward.state.entries.filter((e) => names.has(e.name)).map((e) => e.key))))
    if (p.to.loaderVersion !== p.ward.state.loaderVersion) {
      const v = p.to.loaderVersion!
      saveInstance({ ...getInstance(id), loaderVersion: p.ward.inst.loader === 'forge' ? `${p.ward.inst.mcVersion}-${v}` : v, launchId: undefined, installed: false })
      await repairFiles(false)
    }
    if (p.java) saveInstance({ ...getInstance(id), javaPath: undefined })
    if (p.files) await repairFiles(true)
    setCrash(id, undefined)
    plans.delete(id)
    task.finish()
    tidy()
  } catch (e) {
    task.fail(e)
    throw e
  }
  return check(id)
}

// ---------------------------------------------------------------- before every start, and Update all

/** What could not be solved last time, so a start isn't held up by looking for it again. */
const tried = new Map<string, { sig: string; at: number }>()

/** Changes versions (and adds what is missing) so that everything fits. Takes nothing away. */
export async function makeFit(id: string, say: (line: string) => void): Promise<boolean> {
  const w = await load(id)
  const start = evaluate(w.state, w.env)
  if (!start.length) return false
  const sig = w.state.entries.map((e) => e.key).join('\n')
  const last = tried.get(id)
  if (last?.sig === sig && Date.now() - last.at < 10 * 60000) return false
  const shelf = new Shelf(w)
  const s = await solve(w.state, w.env, shelf, { remove: false, tries: 120 })
  // a new loader has to be installed first: that is left to the check
  if (s.state.loaderVersion !== w.state.loaderVersion) return false
  for (const g of s.groups) if (!g.solved) for (const i of g.issues) say(tell(i, w).title)
  if (s.groups.some((g) => !g.solved)) tried.set(id, { sig, at: Date.now() })
  const steps = stepsFor(w, s.state, shelf)
  if (!steps.length) return false
  await putInPlace(w, s.state)
  for (const x of steps) say(x.kind === 'add' ? `${x.name} added: another mod needs it` : x.kind === 'on' ? `${x.name} is switched on: another mod needs it` : `${x.name} ${x.from ?? ''} changed to ${x.to}, which fits your other mods`)
  return true
}

const heldFile = (id: string): string => join(instanceDir(id), '.vanta', 'held.json')
/** Updates that were left out last time: not offered again until something new comes out. */
export function heldUpdates(id: string): Set<string> {
  try {
    return new Set(JSON.parse(readFileSync(heldFile(id), 'utf8')) as string[])
  } catch {
    return new Set()
  }
}

/** Updates everything at once, but only to versions that can run together. */
export async function updateMods(id: string, list: InstalledMod[]): Promise<UpdateAllResult> {
  const out: UpdateAllResult = { updated: [], kept: [], failed: [], also: [] }
  const w = await load(id)
  const task = new Task('Updating mods', { instanceId: id })
  try {
    const shelf = new Shelf(w, task.signal)
    const start = new Set(evaluate(w.state, w.env).map((i) => i.key))
    const next = new Map<string, Entry>()
    const asleep: InstalledMod[] = []
    let n = 0
    const queue = [...list]
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        for (let m = queue.shift(); m; m = queue.shift()) {
          task.stage(`Downloading ${m.name}`, n++, list.length)
          const e = w.state.entries.find((x) => x.file === m.fileName)
          if (!e) {
            asleep.push(m)
            continue
          }
          const x = await shelf.at(e, m.updateAvailable!.versionId).catch(() => undefined)
          task.throwIfCancelled()
          if (x) next.set(e.key, x)
          else out.failed.push(m.name)
        }
      })
    )
    task.stage('Checking that they work together')
    let state: State = { ...w.state, entries: w.state.entries.map((e) => next.get(e.key) ?? e) }
    state = (await solve(state, w.env, shelf, { remove: false, ignore: start, tries: 200 })).state
    // what still clashes goes back to the version it had
    for (let i = 0; i < list.length; i++) {
      const bad = evaluate(state, w.env).filter((x) => !start.has(x.key)).flatMap((x) => [x.mod, x.other]).find((e) => e?.was)
      if (!bad) break
      state = { ...state, entries: state.entries.map((e) => (e === bad ? e.was! : e)) }
    }
    if (state.loaderVersion !== w.state.loaderVersion) state = w.state
    task.throwIfCancelled()
    task.stage('Putting them in place')
    await undoable(id, 'mod', 'update', async () => {
      await putInPlace(w, state)
      const { executePlan, planInstall } = await import('./mods')
      for (const m of asleep) {
        try {
          await executePlan(id, await planInstall(id, m.projectId!, m.updateAvailable!.versionId, 'mod'), 'mod', m.fileName)
          out.updated.push(m.name)
        } catch {
          out.failed.push(m.name)
        }
      }
    })
    const now = new Map(state.entries.map((e) => [e.key, e]))
    const held = [...next].filter(([k, x]) => now.get(k) !== x).map(([, x]) => x.versionId!)
    writeFileSync(heldFile(id), JSON.stringify(held))
    for (const [k, x] of next) (now.get(k) === x || now.get(k)?.how === 'update' ? out.updated : out.kept).push(x.name)
    for (const e of state.entries) if (!next.has(e.key) && !w.state.entries.includes(e)) out.also.push(e.name)
    task.finish()
    tidy()
    return out
  } catch (e) {
    task.fail(e)
    throw e
  }
}
