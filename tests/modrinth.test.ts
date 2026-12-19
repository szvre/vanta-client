import { describe, expect, it, vi } from 'vitest'
import type { Instance, ModrinthVersion } from '@shared/types'

vi.mock('electron', async () => (await import('./electron-mock')).electronMock)

const inst = { id: 'x', name: 'x', mcVersion: '1.21.11', loader: 'fabric', created: 0, playTime: 0, vantaMod: false, installed: true } as Instance
const ver = (id: string, gv: string[], loaders: string[], type: ModrinthVersion['version_type'], date: string): ModrinthVersion => ({
  id, project_id: 'p', name: id, version_number: id, game_versions: gv, loaders, version_type: type, date_published: date, downloads: 0, files: [], dependencies: []
})

describe('mod compatibility', async () => {
  const mods = await import('../src/main/modrinth/mods')
  it('matches loader and game version exactly', () => {
    expect(mods.isCompatible(ver('a', ['1.21.11'], ['fabric'], 'release', '2026-01-01'), inst, 'mod')).toBe(true)
    expect(mods.isCompatible(ver('b', ['1.21.10'], ['fabric'], 'release', '2026-01-01'), inst, 'mod')).toBe(false)
    expect(mods.isCompatible(ver('c', ['1.21.11'], ['neoforge'], 'release', '2026-01-01'), inst, 'mod')).toBe(false)
    // shaders and resource packs are not tied to the mod loader
    expect(mods.isCompatible(ver('d', ['1.21.11'], ['iris'], 'release', '2026-01-01'), inst, 'shader')).toBe(true)
    expect(mods.isCompatible(ver('e', ['1.21.11'], ['minecraft'], 'release', '2026-01-01'), inst, 'resourcepack')).toBe(true)
  })
  it('prefers the newest release over newer betas', () => {
    const list = [
      ver('beta-new', ['1.21.11'], ['fabric'], 'beta', '2026-03-01'),
      ver('rel-old', ['1.21.11'], ['fabric'], 'release', '2026-01-01'),
      ver('rel-new', ['1.21.11'], ['fabric'], 'release', '2026-02-01'),
      ver('rel-wrong', ['1.21.10'], ['fabric'], 'release', '2026-04-01')
    ]
    expect(mods.pickVersion(list, inst, 'mod')?.id).toBe('rel-new')
    expect(mods.pickVersion([list[0]], inst, 'mod')?.id).toBe('beta-new')
    expect(mods.pickVersion([list[3]], inst, 'mod')).toBeUndefined()
  })
})

describe('loader metadata helpers', async () => {
  const loaders = await import('../src/main/loaders/index')
  it('maps NeoForge versions to Minecraft versions', () => {
    expect(loaders.neoforgeMc('21.1.268')).toBe('1.21.1')
    expect(loaders.neoforgeMc('20.4.237')).toBe('1.20.4')
    expect(loaders.neoforgeMc('21.0.167')).toBe('1.21')
    expect(loaders.neoforgeMc('26.1.0.5-beta')).toBe('26.1')
    expect(loaders.neoforgeMc('0.25w14craftmine.3')).toBeUndefined()
  })
  it('builds launch ids', () => {
    expect(loaders.launchIdFor('vanilla', '1.21.11')).toBe('1.21.11')
    expect(loaders.launchIdFor('fabric', '1.21.11', '0.20.1')).toBe('fabric-loader-0.20.1-1.21.11')
    expect(loaders.launchIdFor('neoforge', '1.21.1', '21.1.268')).toBe('neoforge-21.1.268')
  })
  it('only downloads installers from the official mavens', () => {
    expect(loaders.forgeInstallerUrl('forge', '1.20.1-47.4.28')).toMatch(/^https:\/\/maven\.minecraftforge\.net\//)
    expect(loaders.forgeInstallerUrl('neoforge', '21.1.268')).toMatch(/^https:\/\/maven\.neoforged\.net\//)
  })
})

describe('modpack safety', async () => {
  const http = await import('../src/main/core/http')
  it('accepts only the hosts the .mrpack format allows', () => {
    expect(http.isTrustedUrl('https://cdn.modrinth.com/data/AANobbMI/versions/x/sodium.jar', http.MRPACK_HOSTS)).toBe(true)
    expect(http.isTrustedUrl('https://github.com/a/b/releases/download/v1/x.jar', http.MRPACK_HOSTS)).toBe(true)
    expect(http.isTrustedUrl('http://cdn.modrinth.com/x.jar', http.MRPACK_HOSTS)).toBe(false) // no plain http
    expect(http.isTrustedUrl('https://evil.example.com/x.jar', http.MRPACK_HOSTS)).toBe(false)
    expect(http.isTrustedUrl('https://cdn.modrinth.com.evil.example/x.jar', http.MRPACK_HOSTS)).toBe(false)
  })
})
