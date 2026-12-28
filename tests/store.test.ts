import { beforeAll, describe, expect, it, vi } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'

vi.mock('electron', async () => (await import('./electron-mock')).electronMock)

let store: typeof import('../src/main/instances/store')
let settings: typeof import('../src/main/settings')
let root: string

beforeAll(async () => {
  const m = await import('./electron-mock')
  root = join(m.testRoot, 'data')
  process.env['VANTA_DATA_DIR'] = root
  store = await import('../src/main/instances/store')
  settings = await import('../src/main/settings')
})

describe('instances', () => {
  it('creates, lists, renames, duplicates and deletes', async () => {
    const a = store.createInstanceRecord({ name: 'Test: Fabric', mcVersion: '1.21.11', loader: 'fabric', loaderVersion: '0.20.1' })
    expect(a.id).toBe('Test Fabric')
    expect(existsSync(join(root, 'instances', a.id, 'instance.json'))).toBe(true)
    const b = store.createInstanceRecord({ name: 'Test: Fabric', mcVersion: '1.21.11', loader: 'fabric' })
    expect(b.id).toBe('Test Fabric (2)') // never overwrites an existing instance
    expect(store.listInstances().map((i) => i.id)).toEqual(expect.arrayContaining([a.id, b.id]))

    store.updateInstance(a.id, { name: 'Renamed', memoryMb: 6144 })
    expect(store.getInstance(a.id).name).toBe('Renamed')
    expect(store.getInstance(a.id).memoryMb).toBe(6144)

    writeFileSync(join(store.gameDir(store.getInstance(a.id)), 'options.txt'), 'fov:90')
    const c = store.duplicateInstance(a.id)
    expect(c.id).not.toBe(a.id)
    expect(readFileSync(join(store.gameDir(c), 'options.txt'), 'utf8')).toBe('fov:90')

    await store.deleteInstance(b.id)
    const { trashed } = await import('./electron-mock')
    expect(trashed.some((p) => p.endsWith('Test Fabric (2)'))).toBe(true) // to the Recycle Bin, not hard-deleted
    expect(store.listInstances().some((i) => i.id === b.id)).toBe(false)
  })

  it('refuses instance ids that escape the instances folder', () => {
    expect(() => store.instanceDir('../../Windows')).toThrow()
    expect(() => store.getInstance('..')).toThrow()
  })
})

describe('settings', () => {
  it('persists, validates and keeps defaults for missing keys', () => {
    settings.updateSettings({ defaultMemoryMb: 5120, accent: '#ff8800' })
    const saved = JSON.parse(readFileSync(join(root, 'settings.json'), 'utf8'))
    expect(saved.defaultMemoryMb).toBe(5120)
    expect(settings.getSettings().wifiMode.enabled).toBe(true)
    expect(() => settings.updateSettings({ msaClientId: 'not-a-guid' })).toThrow()
  })
})

describe('what other programs and files must not be able to do', () => {
  it('never treats the instances folder itself as an instance', () => {
    for (const id of ['.', '..', '. .', '', '../x', 'a/../..']) expect(() => store.instanceDir(id)).toThrow()
  })
  it('starts only a Java, and sends sign-ins only encrypted', () => {
    const a = store.createInstanceRecord({ name: 'Java check', mcVersion: '1.21.11', loader: 'fabric' })
    expect(() => store.updateInstance(a.id, { javaPath: 'C:/Windows/System32/cmd.exe' })).toThrow(/java/)
    expect(() => store.updateInstance(a.id, { javaPath: '//evil/share/java.exe' })).toThrow(/java/)
    expect(store.updateInstance(a.id, { javaPath: 'C:/Java/bin/javaw.exe' }).javaPath).toContain('javaw.exe')
    for (const serviceUrl of ['http://evil.example', 'http://localhost.evil.example', 'ftp://x']) expect(() => settings.updateSettings({ serviceUrl })).toThrow()
    expect(settings.updateSettings({ serviceUrl: 'http://127.0.0.1:8787' }).serviceUrl).toContain('127.0.0.1')
    settings.updateSettings({ serviceUrl: '' })
  })
})
