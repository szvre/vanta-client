import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { spawn } from 'child_process'
import { createHash } from 'crypto'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'fs'
import { createServer } from 'net'
import { join } from 'path'
import type { InstallPlan, Instance, ModrinthVersion } from '../src/shared/types'

vi.mock('electron', async () => (await import('./electron-mock')).electronMock)
const NEW = Buffer.from('the new jar')
const sha1 = createHash('sha1').update(NEW).digest('hex')
const version = { id: 'v2', project_id: 'aaaa', version_number: '2', files: [{ url: 'x', filename: 'mod-2.jar', primary: true, hashes: { sha1, sha512: '' }, size: NEW.length }], dependencies: [] } as unknown as ModrinthVersion
vi.mock('../src/main/modrinth/api', () => ({ versions: async () => [version], projects: async () => [], versionsByHash: async () => ({}), updatesByHash: async () => ({}) }))
vi.mock('../src/main/core/download', async (orig) => ({ ...(await orig<object>()), downloadFile: async (i: { dest: string }) => writeFileSync(i.dest, NEW) }))

let mods: typeof import('../src/main/modrinth/mods')
let store: typeof import('../src/main/instances/store')
let inst: Instance
let dir: string
const plan: InstallPlan = { items: [{ projectId: 'aaaa', versionId: 'v2', title: 'Mod', fileName: 'mod-2.jar', reason: 'requested' } as InstallPlan['items'][0]], alreadyInstalled: [], problems: [], conflicts: [] }

beforeAll(async () => {
  process.env['VANTA_DATA_DIR'] = join((await import('./electron-mock')).testRoot, 'content')
  mods = await import('../src/main/modrinth/mods')
  store = await import('../src/main/instances/store')
})
beforeEach(() => {
  inst = store.createInstanceRecord({ name: 'Content', mcVersion: '1.21.11', loader: 'fabric' })
  dir = mods.contentDir(inst, 'mod')
})

describe('installed content', () => {
  it('replaces the old version of a mod', async () => {
    writeFileSync(join(dir, 'mod-1.jar'), 'old')
    await mods.executePlan(inst.id, plan, 'mod', 'mod-1.jar')
    expect(readdirSync(dir)).toEqual(['mod-2.jar'])
  })

  it('keeps a switched-off mod off when it is updated', async () => {
    writeFileSync(join(dir, 'mod-1.jar.disabled'), 'old')
    await mods.executePlan(inst.id, plan, 'mod', 'mod-1.jar.disabled')
    expect(readdirSync(dir)).toEqual(['mod-2.jar.disabled'])
  })

  it.runIf(process.platform === 'win32')('changes nothing while a running game holds the old jar', async () => {
    const old = join(dir, 'mod-1.jar')
    writeFileSync(old, 'old')
    const ps = spawn('powershell.exe', ['-NoProfile', '-Command', "$f=[IO.File]::Open($env:F,'Open','Read','Read'); 'held'; [void][Console]::In.ReadLine(); $f.Close()"], { env: { ...process.env, F: old }, windowsHide: true })
    await new Promise((r) => ps.stdout.once('data', r))
    await expect(mods.executePlan(inst.id, plan, 'mod', 'mod-1.jar')).rejects.toThrow('mod-1.jar is in use')
    expect(() => mods.removeContent(inst.id, 'mod-1.jar')).toThrow('in use')
    expect(readdirSync(dir)).toEqual(['mod-1.jar'])
    ps.stdin.end('\n')
    await new Promise((r) => ps.once('exit', r))
    await mods.executePlan(inst.id, plan, 'mod', 'mod-1.jar')
    expect(readdirSync(dir)).toEqual(['mod-2.jar'])
  })

  it('removes a resource pack that is a folder, and keeps the lists of each kind apart', async () => {
    await mods.executePlan(inst.id, plan)
    const packs = mods.contentDir(inst, 'resourcepack')
    mkdirSync(join(packs, 'My pack', 'assets'), { recursive: true })
    expect((await mods.listInstalled(inst.id, 'resourcepack')).map((m) => m.name)).toEqual(['My pack'])
    mods.removeContent(inst.id, 'My pack', 'resourcepack')
    expect(existsSync(join(packs, 'My pack'))).toBe(false)
    expect((await mods.listInstalled(inst.id, 'mod'))[0].projectId).toBe('aaaa') // still known
  })

  it('looks again at a file that was swapped for another one with the same name', async () => {
    await mods.executePlan(inst.id, plan)
    writeFileSync(join(dir, 'mod-2.jar'), 'something else entirely')
    expect((await mods.listInstalled(inst.id, 'mod'))[0].projectId).toBeUndefined()
  })
})

describe('server ping', () => {
  it('survives a program that is not a Minecraft server', async () => {
    const { pingServer } = await import('../src/main/servers')
    const srv = createServer((s) => (s.on('error', () => undefined), s.write(Buffer.alloc(64, 0xff))))
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r))
    const st = await pingServer(`127.0.0.1:${(srv.address() as { port: number }).port}`, 4000)
    expect(st).toMatchObject({ online: false })
    srv.close()
  })
})
