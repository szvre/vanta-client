import { describe, expect, it } from 'vitest'
import { fromToml, inWords, suits, unscrambled, type Jar } from '../src/main/modrinth/jar'
import { evaluate, solve, type Candidate, type Entry, type Env, type Source, type State } from '../src/main/modrinth/solve'

const env: Env = { mc: '26.3', loader: 'fabric' }
const jar = (id: string, version: string, depends: Jar['depends'] = {}, breaks: Jar['breaks'] = {}, nested: Jar[] = []): Jar => ({ id, name: id, version, provides: [], depends, breaks, server: false, nested })
const entry = (j: Jar): Entry => ({ key: `${j.id}.jar`, file: `${j.id}.jar`, name: j.id, jar: j })
const state = (...jars: Jar[]): State => ({ entries: jars.map(entry), loaderVersion: '0.20.1' })
/** a shop with every version, newest first */
const shop = (all: Jar[]): Source => {
  const offer = (list: Jar[], how: Entry['how']): Candidate[] => list.map((j, i) => ({ cost: 1 + i * 0.1, guess: j.version, make: async () => ({ key: `new:${j.id}`, name: j.id, jar: j, how }) }))
  return {
    versionsOf: async (e) => offer(all.filter((j) => j.id === e.jar?.id && j.version !== e.jar.version), 'older'),
    providersOf: async (id) => offer(all.filter((j) => j.id === id), 'add')
  }
}
const have = (s: State): string[] => s.entries.map((e) => `${e.jar!.id} ${e.jar!.version}`).sort()

describe('what does not fit together', () => {
  it('sees wrong Minecraft versions, missing mods, clashes and doubles', () => {
    const s = state(jar('a', '1.0.0', { minecraft: '1.20.1' }), jar('b', '1.0.0', { nolib: '*' }), jar('c', '1.0.0', {}, { d: '<2' }), jar('d', '1.5.0'))
    s.entries.push({ ...entry(jar('d', '1.4.0')), key: 'd2.jar' })
    expect(evaluate(s, env).map((i) => `${i.kind} ${i.mod.name}`)).toEqual(['twice d', 'game a', 'missing b', 'clash c'])
  })

  it('leaves packed mods alone unless something needs them', () => {
    const old = jar('inner', '1.0.0', { minecraft: '1.21' })
    expect(evaluate(state(jar('a', '1.0.0', {}, {}, [old])), env)).toEqual([])
    expect(evaluate(state(jar('a', '1.0.0', { inner: '*' }, {}, [old])), env)[0].kind).toBe('game')
  })

  it("follows Fabric's own exceptions", () => {
    const s = state(jar('a', '1.0.0', { minecraft: '1.21' }))
    expect(evaluate(s, { ...env, overrides: { a: { '-depends': { minecraft: '' } } } })).toEqual([])
  })
})

describe('finding versions that fit', () => {
  // Sodium 0.9.4 and Iris 1.11.7 clash, Voxy wants Iris older than 1.12, and two add-ons want one exact Sodium
  const all = [
    jar('sodium', '0.9.4', {}, { iris: '<=1.12.0' }), jar('sodium', '0.9.3', {}, { iris: '<=1.11.2' }),
    jar('iris', '1.12.3'), jar('iris', '1.11.7'),
    jar('extra', '7.0.0', { sodium: '=0.9.4' }), jar('extra', '6.0.0', { sodium: '=0.9.3' }),
    jar('options', '7.0.0', { sodium: '=0.9.4' }), jar('options', '6.0.0', { sodium: '=0.9.3' }),
    jar('voxy', '2.1.0', { sodium: '=0.9.4' }, { iris: '>=1.12' }), jar('voxy', '2.0.0', { sodium: '=0.9.3' }, { iris: '>=1.12' })
  ]
  const good = ['extra 6.0.0', 'iris 1.11.7', 'options 6.0.0', 'sodium 0.9.3', 'voxy 2.0.0']

  it('takes the add-ons along', async () => {
    const r = await solve(state(all[0], all[3], all[4], all[6], all[8]), env, shop(all), { remove: true })
    expect(have(r.state)).toEqual(good)
    expect(r.groups.every((g) => g.solved)).toBe(true)
  })

  it('still finds it when the quick search gives up', async () => {
    const r = await solve(state(all[0], all[2], all[4], all[6], all[8]), env, shop(all), { remove: true, tries: 25 })
    expect(have(r.state)).toEqual(good)
  })

  it('takes a finished version before a beta, and changes nothing it need not', async () => {
    const parts = [jar('sodium', '0.9.4', {}, { iris: '<=1.11.7' }), jar('sodium', '0.9.3-beta.3'), jar('sodium', '0.9.2'), jar('extra', '7.0.0', { sodium: '=0.9.4' }), jar('extra', '5.0.0', { sodium: '=0.9.2' }), jar('extra', '4.0.0', { sodium: '=0.9.2' })]
    const src = shop(parts)
    const betas: Source = { ...src, versionsOf: async (e) => (await src.versionsOf(e)).map((c) => ({ ...c, test: c.guess?.includes('beta') })) }
    const r = await solve(state(parts[0], jar('iris', '1.11.7'), parts[4]), env, betas, { remove: false })
    expect(have(r.state)).toEqual(['extra 5.0.0', 'iris 1.11.7', 'sodium 0.9.2'])
  })

  it('adds what is missing', async () => {
    const r = await solve(state(jar('a', '1.0.0', { lib: '>=2' })), env, shop([jar('lib', '3.0.0'), jar('lib', '1.0.0')]), { remove: true })
    expect(have(r.state)).toEqual(['a 1.0.0', 'lib 3.0.0'])
  })

  it('removes a mod only when nothing else helps, and never without being allowed to', async () => {
    const s = state(jar('a', '1.0.0', { minecraft: '1.20.1' }), jar('b', '1.0.0'))
    expect(have((await solve(s, env, shop([]), { remove: true })).state)).toEqual(['b 1.0.0'])
    const kept = await solve(s, env, shop([]), { remove: false })
    expect(have(kept.state)).toEqual(['a 1.0.0', 'b 1.0.0'])
    expect(kept.groups[0].solved).toBe(false)
  })

  it("never touches Vanta's own mod", async () => {
    const r = await solve(state(jar('vanta', '1.0.0'), jar('b', '1.0.0', {}, { vanta: '*' })), env, shop([]), { remove: true })
    expect(have(r.state)).toEqual(['vanta 1.0.0'])
  })
})

describe('rules', () => {
  it("reads Forge's ranges", () => {
    expect(suits('maven:[1.20,1.21)', '1.20.4')).toBe(true)
    expect(suits('maven:[1.20,1.21)', '1.21')).toBe(false)
    const j = fromToml('[[mods]]\nmodId="x"\nversion="2"\n[[dependencies.x]]\nmodId="minecraft"\nmandatory=true\nversionRange="[1.21,)"\n')
    expect(j?.depends.minecraft).toBe('maven:[1.21,)')
  })

  it('says them in words', () => {
    expect(inWords('>=26.1 <26.2')).toBe('26.1 or newer, but older than 26.2')
    expect(inWords(['=0.9.3', '=0.9.4'])).toBe('0.9.3 or 0.9.4')
  })

  it('knows which Minecraft versions have readable code', () => {
    expect([unscrambled('1.21.11'), unscrambled('26.1')]).toEqual([false, true])
  })
})
