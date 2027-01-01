import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHash } from 'crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type { InstallPlan, Instance } from '../src/shared/types'

vi.mock('electron', async () => (await import('./electron-mock')).electronMock)
const NEW = Buffer.from('new pack')
const hashes = { sha1: createHash('sha1').update(NEW).digest('hex'), sha512: '' }
vi.mock('../src/main/modrinth/api', () => ({
  versions: async () => [{ id: 'v2', project_id: 'aaaa', version_number: '2', files: [{ url: 'x', filename: 'b-2.zip', primary: true, hashes, size: NEW.length }], dependencies: [] }],
  projects: async () => [],
  versionsByHash: async () => ({}),
  updatesByHash: async () => ({})
}))
vi.mock('../src/main/core/download', async (orig) => ({ ...(await orig<object>()), downloadFile: async (i: { dest: string }) => writeFileSync(i.dest, NEW) }))

let mods: typeof import('../src/main/modrinth/mods')
let packs: typeof import('../src/main/modrinth/packs')
let undo: typeof import('../src/main/modrinth/undo')
let store: typeof import('../src/main/instances/store')
let inst: Instance
let game: string
const HEAD = 'version:4671\nfov:0.5\n'
const options = (): string => readFileSync(join(game, 'options.txt'), 'utf8')
const on = async (type: 'resourcepack' | 'shader'): Promise<string[]> => (await mods.listInstalled(inst.id, type)).filter((m) => m.enabled).map((m) => m.fileName)

beforeAll(async () => {
  process.env['VANTA_DATA_DIR'] = join((await import('./electron-mock')).testRoot, 'packs')
  mods = await import('../src/main/modrinth/mods')
  packs = await import('../src/main/modrinth/packs')
  undo = await import('../src/main/modrinth/undo')
  store = await import('../src/main/instances/store')
})
beforeEach(() => {
  inst = store.createInstanceRecord({ name: 'Packs', mcVersion: '1.21.11', loader: 'fabric' })
  game = store.gameDir(inst)
  const dir = mods.contentDir(inst, 'resourcepack')
  for (const f of ['a & b.zip', 'b-1.zip', '§lc.zip', 'd.zip.disabled']) writeFileSync(join(dir, f), f)
  mkdirSync(join(dir, 'folder'))
  writeFileSync(join(game, 'options.txt'), `${HEAD}resourcePacks:["vanilla","file/b-1.zip","file/a \\u0026 b.zip","mod:extra"]\nincompatibleResourcePacks:[]\nlang:en_us\n`)
})

describe('resource packs', () => {
  it('shows only what Minecraft has switched on', async () => {
    expect(await on('resourcepack')).toEqual(['a & b.zip', 'b-1.zip'])
  })

  it('switches packs in options.txt and touches nothing else', async () => {
    await mods.setEnabled(inst.id, '§lc.zip', true, 'resourcepack')
    await mods.setEnabled(inst.id, 'b-1.zip', false, 'resourcepack')
    await mods.setEnabled(inst.id, 'd.zip.disabled', true, 'resourcepack')
    expect(packs.activePacks(inst, 'resourcepack')).toEqual(['vanilla', 'a & b.zip', 'mod:extra', '§lc.zip', 'd.zip'])
    expect(options().startsWith(HEAD)).toBe(true)
    expect(options().endsWith('\nlang:en_us\n')).toBe(true)
    expect((await on('resourcepack')).sort()).toEqual(['a & b.zip', 'd.zip', '§lc.zip'].sort())
  })

  it('keeps an updated pack on and in its place, also after undo', async () => {
    const plan = { items: [{ projectId: 'aaaa', versionId: 'v2', title: 'B', fileName: 'b-2.zip', reason: 'requested' }], alreadyInstalled: [], problems: [], conflicts: [] } as unknown as InstallPlan
    await undo.undoable(inst.id, 'resourcepack', 'update', () => mods.executePlan(inst.id, plan, 'resourcepack', 'b-1.zip'))
    expect(packs.activePacks(inst, 'resourcepack')).toEqual(['vanilla', 'b-2.zip', 'a & b.zip', 'mod:extra'])
    await undo.undo(inst.id, 'resourcepack')
    expect(packs.activePacks(inst, 'resourcepack')).toEqual(['vanilla', 'b-1.zip', 'a & b.zip', 'mod:extra'])
    await undo.undo(inst.id, 'resourcepack')
    expect(packs.activePacks(inst, 'resourcepack')[1]).toBe('b-2.zip')
  })

  it('reads the formats a pack is made for', () => {
    expect(packs.packRange({ pack_format: 34 })).toEqual([34, 34])
    expect(packs.packRange({ pack_format: 34, supported_formats: { min_inclusive: 34, max_inclusive: 64 } })).toEqual([34, 64])
    expect(packs.packRange({ min_format: [69, 0], max_format: 75 })).toEqual([69, 75])
    expect(packs.packRange({})).toBeUndefined()
  })
})

describe('shaders', () => {
  it('has one on at a time, the way Iris keeps it', async () => {
    const dir = mods.contentDir(inst, 'shader')
    for (const f of ['Sun: v1é.zip', 'Moon.zip'].map((x) => x.replace(':', '='))) writeFileSync(join(dir, f), f)
    const ini = join(game, 'config', 'iris.properties')
    mkdirSync(dirname(ini), { recursive: true })
    writeFileSync(ini, '#comment\nenableShaders=false\nshaderPack=Moon.zip\nmaxShadowRenderDistance=32\n')
    expect(await on('shader')).toEqual([])
    await mods.setEnabled(inst.id, 'Sun= v1é.zip', true, 'shader')
    expect(await on('shader')).toEqual(['Sun= v1é.zip'])
    expect(readFileSync(ini, 'utf8')).toBe('#comment\nenableShaders=true\nshaderPack=Sun\\= v1\\u00e9.zip\nmaxShadowRenderDistance=32\n')
    await mods.setEnabled(inst.id, 'Moon.zip', true, 'shader')
    expect(await on('shader')).toEqual(['Moon.zip'])
    await mods.setEnabled(inst.id, 'Moon.zip', false, 'shader')
    expect(await on('shader')).toEqual([])
  })
})

describe('fast clicks on a switch', () => {
  it('end the way the last click left it', async () => {
    const dir = mods.contentDir(inst, 'mod')
    writeFileSync(join(dir, 'x.jar'), 'x')
    // the list on screen may still have the old file name
    await Promise.all([false, true, false, true, false].map((v) => mods.setEnabled(inst.id, 'x.jar', v)))
    expect((await mods.listInstalled(inst.id)).map((m) => [m.fileName, m.enabled])).toEqual([['x.jar.disabled', false]])
    await Promise.all([true, false].map((v) => mods.setEnabled(inst.id, 'b-1.zip', v, 'resourcepack')))
    expect(await on('resourcepack')).not.toContain('b-1.zip')
    await Promise.all([false, true].map((v) => mods.setEnabled(inst.id, 'b-1.zip', v, 'resourcepack')))
    expect(await on('resourcepack')).toContain('b-1.zip')
    await expect(mods.setEnabled(inst.id, 'gone.jar', true)).rejects.toThrow('File not found')
  })
})
