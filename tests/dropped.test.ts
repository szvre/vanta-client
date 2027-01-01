import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { describe, expect, it, vi } from 'vitest'
vi.mock('electron', () => import('./electron-mock'))
import { lookInside, unfit } from '../src/main/modrinth/dropped'
import { addToServer, lookIntoJar, unfitForServer } from '../src/main/hosting/dropped'
import { isStepForward } from '../src/main/modrinth/fit'
import type { Instance, ModrinthVersion } from '../src/shared/types'

/** A zip with uncompressed files, just enough to be read. */
function zip(files: Record<string, string>): Buffer {
  const crc = (b: Buffer): number => {
    let c = ~0
    for (const x of b) {
      c ^= x
      for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0)
    }
    return ~c >>> 0
  }
  const parts: Buffer[] = []
  const dir: Buffer[] = []
  let at = 0
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name)
    const d = Buffer.from(text)
    const h = Buffer.alloc(30)
    h.writeUInt32LE(0x04034b50, 0)
    h.writeUInt16LE(20, 4)
    h.writeUInt32LE(crc(d), 14)
    h.writeUInt32LE(d.length, 18)
    h.writeUInt32LE(d.length, 22)
    h.writeUInt16LE(n.length, 26)
    const c = Buffer.alloc(46)
    c.writeUInt32LE(0x02014b50, 0)
    h.copy(c, 6, 4, 30)
    c.writeUInt32LE(at, 42)
    parts.push(h, n, d)
    dir.push(c, n)
    at += 30 + n.length + d.length
  }
  const cd = Buffer.concat(dir)
  const e = Buffer.alloc(22)
  e.writeUInt32LE(0x06054b50, 0)
  e.writeUInt16LE(Object.keys(files).length, 8)
  e.writeUInt16LE(Object.keys(files).length, 10)
  e.writeUInt32LE(cd.length, 12)
  e.writeUInt32LE(at, 16)
  return Buffer.concat([...parts, cd, e])
}
const tmp = mkdtempSync(join(tmpdir(), 'vanta-drop-'))
const file = (name: string, files: Record<string, string>): string => {
  const p = join(tmp, name)
  writeFileSync(p, zip(files))
  return p
}
const fabric = { loader: 'fabric', name: 'PvP', mcVersion: '1.21.11' } as Instance

describe('files dragged into the window', () => {
  it('sees what a file is from what is inside', async () => {
    expect(await lookInside(file('a.jar', { 'fabric.mod.json': '{"id":"emf","name":"EMF"}' }))).toMatchObject({ type: 'mod', id: 'emf', name: 'EMF', loaders: ['fabric'] })
    expect(await lookInside(file('b.jar', { 'META-INF/neoforge.mods.toml': 'modId="jei"\ndisplayName="JEI"' }))).toMatchObject({ type: 'mod', id: 'jei', loaders: ['neoforge'] })
    expect((await lookInside(file('c.zip', { 'pack.mcmeta': '{}', 'assets/x': '' }))).type).toBe('resourcepack')
    expect((await lookInside(file('d.zip', { 'Shader/shaders/final.fsh': '' }))).type).toBe('shader')
    expect((await lookInside(file('e.zip', { 'notes.txt': '' }))).type).toBeUndefined()
    expect((await lookInside(file('f.jar', { 'Main.class': '' }))).type).toBeUndefined()
    writeFileSync(join(tmp, 'g.jar'), 'not a zip')
    await expect(lookInside(join(tmp, 'g.jar'))).rejects.toThrow()
  })
  it('refuses mods that would stop the game', () => {
    expect(unfit({ type: 'mod', loaders: ['fabric'], id: 'emf' }, fabric)).toBeUndefined()
    expect(unfit({ type: 'mod', loaders: ['forge'] }, fabric)).toMatch(/made for forge/)
    expect(unfit({ type: 'mod', loaders: ['fabric', 'forge'] }, fabric)).toBeUndefined()
    expect(unfit({ type: 'mod', loaders: ['fabric'], id: 'vanta' }, fabric)).toBeTruthy()
    expect(unfit({ type: 'mod', loaders: ['fabric'] }, { ...fabric, loader: 'vanilla' })).toMatch(/vanilla/)
    expect(unfit({ type: 'shader', loaders: [] }, { ...fabric, loader: 'vanilla' })).toBeUndefined()
  })
  it('offers only updates that are a step forward', () => {
    const v = (date: string, type = 'release', mc = '1.21.11'): ModrinthVersion => ({ date_published: date, version_type: type, game_versions: [mc], loaders: ['fabric'] }) as ModrinthVersion
    expect(isStepForward(v('2026-01-01'), v('2026-02-01'), fabric, 'mod')).toBe(true)
    expect(isStepForward(v('2026-02-01'), v('2026-01-01'), fabric, 'mod')).toBe(false)
    expect(isStepForward(v('2026-01-01'), v('2026-02-01', 'beta'), fabric, 'mod')).toBe(false)
    expect(isStepForward(v('2026-02-01', 'release', '1.21.9'), v('2026-01-01'), fabric, 'mod')).toBe(true)
  })
})

describe('plugins and mods dragged onto a server', () => {
  it('knows plugins from mods, and which server takes which', async () => {
    const plugin = await lookIntoJar(file('p1.jar', { 'plugin.yml': "version: 1\nname: 'EssentialsX' # the name\nmain: a.B\n" }))
    expect(plugin.plugin).toBe('EssentialsX')
    expect(unfitForServer(plugin, 'paper')).toBeUndefined()
    expect(unfitForServer(plugin, 'fabric')).toMatch(/only loads mods/)
    expect(unfitForServer(plugin, 'vanilla')).toMatch(/Paper server/)
    const mod = await lookIntoJar(file('m1.jar', { 'fabric.mod.json': '{"id":"lithium","name":"Lithium","depends":{"fabric-api":"*"}}' }))
    expect(mod).toMatchObject({ mod: 'lithium', title: 'Lithium', needs: ['fabric-api'] })
    expect(unfitForServer(mod, 'paper')).toMatch(/only loads plugins/)
    expect(unfitForServer(mod, 'fabric')).toBeUndefined()
    expect(unfitForServer(await lookIntoJar(file('m2.jar', { 'fabric.mod.json': '{"id":"zoom","environment":"client"}' })), 'fabric')).toMatch(/only works in the game/)
    expect(unfitForServer(await lookIntoJar(file('b.jar', { 'bungee.yml': 'name: x' })), 'paper')).toMatch(/BungeeCord/)
  })
  it('puts a plugin into plugins, and a newer one for a running server into update', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vanta-srv-'))
    const s = { name: 'My server', software: 'paper' as const, mcVersion: '1.21.11' }
    const one = await addToServer(dir, s, false, [file('Homes-1.0.jar', { 'plugin.yml': 'name: Homes' }), file('notes.txt', {})])
    expect(one.added).toEqual([{ name: 'Homes', file: 'Homes-1.0.jar', replaced: false }])
    expect(one.failed[0].why).toMatch(/only .jar/)
    expect(one.restart).toBe(false)
    const two = await addToServer(dir, s, true, [file('Homes-2.0.jar', { 'plugin.yml': 'name: Homes' })])
    expect(two).toMatchObject({ restart: true, added: [{ replaced: true }] })
    expect(readdirSync(join(dir, 'plugins')).sort()).toEqual(['Homes-1.0.jar', 'update'])
    expect(existsSync(join(dir, 'plugins', 'update', 'Homes-1.0.jar'))).toBe(true)
  })
  it('does not touch a mod a running Fabric server uses', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vanta-srv-'))
    mkdirSync(join(dir, 'mods'))
    writeFileSync(join(dir, 'mods', 'old.jar'), zip({ 'fabric.mod.json': '{"id":"lithium"}' }))
    const s = { name: 'F', software: 'fabric' as const, mcVersion: '1.21.11' }
    const r = await addToServer(dir, s, true, [file('new.jar', { 'fabric.mod.json': '{"id":"lithium"}' })])
    expect(r.failed[0].why).toMatch(/stop the server first/)
    expect(readdirSync(join(dir, 'mods'))).toEqual(['old.jar'])
  })
})
