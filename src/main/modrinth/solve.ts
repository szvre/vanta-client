import { compareVersions, parseVersion } from './fabricver'
import { suits, type Jar } from './jar'

/**
 * Works out which versions of an instance's mods can run together. The loader (Fabric, Forge...)
 * refuses to start when a single rule between two mods is broken, and names only a few of them at
 * a time; this looks at every rule at once and searches for the smallest change that keeps them all.
 */

export interface Entry {
  /** stays the same while the mod changes its version */
  key: string
  name: string
  /** file name in the mods folder, or undefined for one that would be added */
  file?: string
  jar?: Jar
  broken?: boolean
  projectId?: string
  versionId?: string
  /** the downloaded file of a version that would be put in */
  from?: string
  /** a switched-off file that would be switched on */
  switchOn?: string
  /** going back to this one is possible too (it is what the player has now) */
  was?: Entry
  /** how the step should be told */
  how?: 'update' | 'older' | 'again' | 'add' | 'on'
}

export interface State {
  entries: Entry[]
  loaderVersion?: string
}

export interface Env {
  /** undefined for test versions of Minecraft, whose numbers can't be compared */
  mc?: string
  loader: string
  /** Fabric's own way to change what a mod asks for (config/fabric_loader_dependencies.json) */
  overrides?: Record<string, Record<string, Record<string, string | string[]>>>
  /** rules the loader said are broken, where Vanta can't tell from the version numbers: "a|depends|b" */
  said?: Set<string>
}

export interface Issue {
  key: string
  kind: 'broken' | 'twice' | 'game' | 'loader' | 'missing' | 'version' | 'clash'
  mod: Entry
  /** the mod it is about (clash, version, twice) */
  other?: Entry
  /** id of what is needed */
  id?: string
  rule?: string | string[]
}

/** A version that could be put in. `make` downloads it, so it is only called when it is really tried. */
export interface Candidate {
  cost: number
  /** a beta or alpha in place of a finished version */
  test?: boolean
  /** the version its name suggests, to skip the hopeless ones without a download */
  guess?: string
  make: () => Promise<Entry | undefined>
}

export interface Source {
  versionsOf: (e: Entry) => Promise<Candidate[]>
  providersOf: (id: string, neededBy: Entry[]) => Promise<Candidate[]>
  loaderFor?: (rule: string | string[]) => Promise<string | undefined>
}

const PARTS = ['depends', 'breaks'] as const
function ruled(jar: Jar, env: Env): Pick<Jar, 'depends' | 'breaks'> {
  const o = env.overrides?.[jar.id]
  if (!o) return jar
  const out = { depends: { ...jar.depends }, breaks: { ...jar.breaks } }
  for (const p of PARTS) {
    if (o[p]) out[p] = { ...o[p] }
    for (const [k, v] of Object.entries(o[`+${p}`] ?? {})) out[p][k] = v
    for (const k of Object.keys(o[`-${p}`] ?? {})) delete out[p][k]
  }
  return out
}

interface Provider {
  jar: Jar
  entry: Entry
  top: boolean
}
type Failure = Pick<Issue, 'kind' | 'other' | 'id' | 'rule'>

/** Parts of the loaders themselves, always there. */
const BUILT_IN = /^(java|mixinextras|mixin|fabric-loader|javafml|lowcodefml|quilt_loader)$/

const newer = (a: Jar, b: Jar): boolean => {
  const x = parseVersion(a.version)
  const y = parseVersion(b.version)
  return !!x && !!y && compareVersions(x, y) > 0
}

/** Every rule that is broken. */
export function evaluate(state: State, env: Env): Issue[] {
  const issues: Issue[] = []
  const seen = new Set<string>()
  const report = (mod: Entry, f: Failure): void => {
    const key = `${f.kind}:${mod.jar?.id ?? mod.key}:${f.kind === 'broken' ? '' : (f.id ?? '')}`
    if (!seen.has(key)) (seen.add(key), issues.push({ key, mod, ...f }))
  }
  const mods = state.entries.filter((e) => e.jar && !e.jar.server)
  const byId = new Map<string, Provider[]>()
  const add = (jar: Jar, entry: Entry, top: boolean): void => {
    if (jar.server) return
    for (const id of new Set([jar.id, ...jar.provides])) byId.set(id, [...(byId.get(id) ?? []), { jar, entry, top }])
    for (const n of jar.nested) add(n, entry, false)
  }
  for (const e of state.entries) if (e.broken) report(e, { kind: 'broken' })
  for (const e of mods) add(e.jar!, e, true)

  const viable = new Map<Jar, Failure | null>()
  /** Why a mod packed inside another one can't be used, or nothing. */
  const inside = (jar: Jar): Failure | null => {
    if (viable.has(jar)) return viable.get(jar)!
    viable.set(jar, null) // mods that need each other are fine
    let bad: Failure | null = null
    for (const [id, rule] of Object.entries(ruled(jar, env).depends)) if ((bad = need(jar, id, rule))) break
    viable.set(jar, bad)
    return bad
  }
  const need = (jar: Jar, id: string, rule: string | string[]): Failure | null => {
    if (id === 'minecraft') return env.mc && suits(rule, env.mc) === false ? { kind: 'game', id, rule } : null
    if (id === 'fabricloader' || id === 'neoforge' || id === 'forge')
      return state.loaderVersion && (id === 'fabricloader' ? 'fabric' : id) === env.loader && suits(rule, state.loaderVersion) === false ? { kind: 'loader', id, rule } : null
    if (BUILT_IN.test(id)) return null
    const have = byId.get(id)
    if (!have) return { kind: 'missing', id, rule }
    const top = have.find((p) => p.top)
    const fit = have.filter((p) => {
      const s = suits(rule, p.jar.version)
      return s ?? !env.said?.has(`${jar.id}|depends|${id}`)
    })
    if (!fit.length) return { kind: 'version', id, rule, other: (top ?? have[0]).entry }
    let why: Failure | null = null
    const inner: (string | string[])[] = []
    for (const p of fit) {
      const f = p.top ? null : inside(p.jar)
      if (!f) return null
      why = f
      if (f.kind === 'game') inner.push(f.rule!)
    }
    return why?.kind === 'game' ? { ...why, rule: inner.flat() } : why
  }

  const first = new Map<string, Entry>()
  for (const e of mods) {
    const jar = e.jar!
    const twin = first.get(jar.id)
    if (twin) {
      const old = newer(twin.jar!, jar) ? e : twin
      report(old, { kind: 'twice', id: jar.id, other: old === e ? twin : e })
      continue
    }
    first.set(jar.id, e)
  }
  for (const e of mods) {
    const r = ruled(e.jar!, env)
    for (const [id, rule] of Object.entries(r.depends)) {
      const f = need(e.jar!, id, rule)
      if (f) report(e, f)
    }
    for (const [id, rule] of Object.entries(r.breaks)) {
      if (id === 'minecraft') {
        if (env.mc && suits(rule, env.mc) === true) report(e, { kind: 'game', id, rule: '*' })
        continue
      }
      const hit = byId.get(id)?.find((p) => p.top && p.entry !== e && (suits(rule, p.jar.version) ?? !!env.said?.has(`${e.jar!.id}|breaks|${id}`)))
      if (hit) report(e, { kind: 'clash', id, rule, other: hit.entry })
    }
  }
  const order: Issue['kind'][] = ['broken', 'twice', 'game', 'loader', 'missing', 'version', 'clash']
  return issues.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))
}

export interface Solved {
  state: State
  /** problems solved together, and the mods (keys) that change for it */
  groups: { issues: Issue[]; keys: Set<string>; solved: boolean }[]
}

const REMOVE = 40
const fixed = (e: Entry): boolean => e.jar?.id === 'vanta'
const swap = (s: State, old: Entry, now?: Entry): State => ({ ...s, entries: s.entries.flatMap((e) => (e === old ? (now ? [now] : []) : [e])) })

interface Move {
  cost: number
  make: () => Promise<State | undefined>
}

async function movesFor(state: State, issue: Issue, src: Source, remove: boolean, changed: Set<string>): Promise<Move[]> {
  const out: Move[] = []
  const change = async (e: Entry, ok: (version: string) => boolean = () => true): Promise<void> => {
    if (fixed(e)) return
    if (e.was) out.push({ cost: 1.2, make: async () => swap(state, e, e.was) })
    if (changed.has(e.key)) return
    for (const c of await src.versionsOf(e)) {
      if (c.guess !== undefined && !ok(c.guess)) continue
      out.push({ cost: c.cost, make: async () => ((x) => x && swap(state, e, { ...x, key: e.key, file: e.file, was: undefined }))(await c.make()) })
    }
  }
  const drop = (e: Entry, cost = REMOVE): void => {
    if (!fixed(e) && (remove || cost < REMOVE)) out.push({ cost, make: async () => swap(state, e) })
  }
  const { mod, other, rule } = issue
  switch (issue.kind) {
    case 'twice':
      drop(mod, 1)
      if (other) drop(other, 1.5)
      break
    case 'loader': {
      const v = await src.loaderFor?.(rule!).catch(() => undefined)
      if (v) out.push({ cost: 1.1, make: async () => ({ ...state, loaderVersion: v }) })
      await change(mod)
      drop(mod)
      break
    }
    case 'missing':
      for (const c of await src.providersOf(issue.id!, [mod]))
        if (c.guess === undefined || suits(rule!, c.guess) !== false) out.push({ cost: c.cost, make: async () => ((x) => x && { ...state, entries: [...state.entries, x] })(await c.make()) })
      await change(mod)
      drop(mod)
      break
    case 'version':
      if (other) await change(other, (v) => suits(rule!, v) !== false)
      await change(mod)
      drop(mod)
      break
    case 'clash':
      if (other) await change(other, (v) => suits(rule!, v) !== true)
      await change(mod)
      drop(mod)
      if (other) drop(other)
      break
    default:
      await change(mod)
      drop(mod)
  }
  return out
}

const signature = (s: State): string => s.loaderVersion + '\n' + s.entries.map((e) => `${e.key}=${e.jar?.id}@${e.jar?.version}${e.from ?? e.switchOn ?? ''}`).sort().join('\n')

/** The cheapest way out of one problem that causes no other one. */
async function solveOne(start: State, issue: Issue, others: Set<string>, env: Env, src: Source, remove: boolean, tries: number): Promise<State | undefined> {
  const was = new Map(start.entries.map((e) => [e.key, e]))
  const mine = (s: State): Issue[] => evaluate(s, env).filter((i) => !others.has(i.key))
  const next = (s: State, i: Issue, drop: boolean): Promise<Move[]> => movesFor(s, i, src, drop, new Set(s.entries.filter((e) => was.get(e.key) !== e).map((e) => e.key)))

  // 1. cheapest first
  const open: { rank: number; cost: number; why?: string; make: () => Promise<State | undefined> }[] = [{ rank: 0, cost: 0, make: async () => start }]
  const done = new Set<string>()
  for (let n = 0; n < tries && open.length; n++) {
    let best = 0
    for (let i = 1; i < open.length; i++) if (open[i].rank < open[best].rank) best = i
    const node = open.splice(best, 1)[0]
    const st = await node.make().catch(() => undefined)
    if (!st) continue
    const sig = signature(st)
    if (done.has(sig)) continue
    done.add(sig)
    const left = mine(st)
    if (!left.length) return st
    // the step did not solve what it was for: only worth following when nothing better is left
    const vain = node.why !== undefined && left.some((i) => i.key === node.why) ? 2 : 0
    for (const m of await next(st, left[0], remove)) {
      const cost = node.cost + m.cost + vain
      open.push({ cost, why: left[0].key, rank: cost + 0.9 * (left.length - 1), make: m.make })
    }
  }

  // 2. a long chain (one mod takes five others along): follow each step to its end, only steps that help
  const seen = new Set<string>()
  let budget = tries
  const follow = async (st: State, depth: number): Promise<State | undefined> => {
    const left = mine(st)
    if (!left.length) return st
    if (depth > 14) return undefined
    for (const m of (await next(st, left[0], false)).sort((x, y) => x.cost - y.cost)) {
      if (budget-- <= 0) return undefined
      const to = await m.make().catch(() => undefined)
      if (!to || seen.has(signature(to))) continue
      seen.add(signature(to))
      if (mine(to).some((i) => i.key === left[0].key)) continue
      const end = await follow(to, depth + 1)
      if (end) return end
    }
    return undefined
  }
  const chain = await follow(start, 0)
  if (chain || !remove) return chain

  // 3. nothing fits: take out as few as possible, so that the game starts at all
  let st = start
  for (;;) {
    const left = mine(st)
    if (!left.length) return st
    const out = [left[0].mod, left[0].other].filter((e): e is Entry => !!e && !fixed(e) && st.entries.includes(e))
    if (!out.length) return undefined
    st = out.map((e) => swap(st, e)).sort((x, y) => mine(x).length - mine(y).length)[0]
  }
}

/** A long way to the solution may have changed mods that would have been fine as they were: those go back. */
function withoutDetours(from: State, to: State, env: Env): State {
  let state = to
  const fine = new Set(evaluate(to, env).map((i) => i.key))
  const now = new Map(to.entries.map((e) => [e.key, e]))
  for (const e of from.entries) {
    const changed = now.get(e.key)
    if (!changed || changed === e) continue
    const back = swap(state, changed, e)
    if (evaluate(back, env).every((i) => fine.has(i.key))) state = back
  }
  return state
}

const finishedOnly = (src: Source): Source => ({
  versionsOf: async (e) => (await src.versionsOf(e)).filter((c) => !c.test),
  providersOf: async (id, by) => (await src.providersOf(id, by)).filter((c) => !c.test),
  loaderFor: async (rule) => src.loaderFor?.(rule)
})

/** Solves everything it can. With `remove`, a mod that fits nowhere is taken out as the last resort. */
export async function solve(start: State, env: Env, src: Source, opts: { remove: boolean; ignore?: Set<string>; tries?: number }): Promise<Solved> {
  let state = start
  const groups: Solved['groups'] = []
  const stuck = new Set(opts.ignore ?? [])
  for (;;) {
    const now = evaluate(state, env)
    const issue = now.find((i) => !stuck.has(i.key))
    if (!issue) break
    const others = new Set(now.filter((i) => i !== issue).map((i) => i.key))
    const tries = opts.tries ?? 400
    // finished versions first: betas multiply the ways to try, and are more likely to crash
    const found = (await solveOne(state, issue, others, env, finishedOnly(src), false, tries)) ?? (await solveOne(state, issue, others, env, src, opts.remove, tries))
    const next = found && withoutDetours(start, found, env)
    if (!next) {
      stuck.add(issue.key)
      groups.push({ issues: [issue], keys: new Set(), solved: false })
      continue
    }
    const after = new Set(evaluate(next, env).map((i) => i.key))
    const before = new Map(state.entries.map((e) => [e.key, e]))
    const keys = new Set<string>()
    for (const e of next.entries) if (before.get(e.key) !== e) keys.add(e.key)
    for (const k of before.keys()) if (!next.entries.some((e) => e.key === k)) keys.add(k)
    if (next.loaderVersion !== state.loaderVersion) keys.add('loader')
    const group = { issues: now.filter((i) => !after.has(i.key)), keys, solved: true }
    // a mod that changes for two problems: they are told together
    for (const g of [...groups]) if (g.solved && [...g.keys].some((k) => keys.has(k))) {
      group.issues.unshift(...g.issues)
      for (const k of g.keys) keys.add(k)
      groups.splice(groups.indexOf(g), 1)
    }
    groups.push(group)
    state = next
  }
  return { state, groups }
}
