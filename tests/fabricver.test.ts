import { describe, expect, it, vi } from 'vitest'
import type { Instance, ModrinthVersion } from '@shared/types'
import { fits } from '../src/main/modrinth/fabricver'

vi.mock('electron', async () => (await import('./electron-mock')).electronMock)

const inst = { id: 'x', name: 'x', mcVersion: '1.21.11', loader: 'fabric', created: 0, playTime: 0, vantaMod: false, installed: true } as Instance
const ver = (id: string, num: string, type: ModrinthVersion['version_type'], date: string): ModrinthVersion => ({
  id, project_id: 'p', name: id, version_number: num, game_versions: ['1.21.11'], loaders: ['fabric'], version_type: type, date_published: date, downloads: 0, files: [], dependencies: []
})

describe('Fabric version rules', () => {
  it('reads the usual kinds', () => {
    expect(fits('*', '1.0')).toBe(true)
    expect(fits('>=0.8.4', '0.8.15+mc1.21.11')).toBe(true)
    expect(fits('>=0.8.4 <0.8.15', '0.8.15')).toBe(false)
    expect(fits('<0.8.15', '0.8.15-beta.2+mc1.21.11')).toBe(true)
    expect(fits(['=0.8.4', '=0.8.12'], '0.8.12+mc1.21.11')).toBe(true)
    expect(fits(['=0.8.4', '=0.8.12'], '0.8.15+mc1.21.11')).toBe(false)
    expect(fits('0.8.x', '0.8.15')).toBe(true)
    expect(fits('~0.8.2', '0.9.0')).toBe(false)
    expect(fits('^1.2', '1.9')).toBe(true)
    expect(fits('>=1.22-', '1.21.11')).toBe(false)
  })
  it('says so when it cannot tell', () => {
    expect(fits('>=2.0', 'mc-special build')).toBeUndefined()
    expect(fits('${version}', '1.0')).toBeUndefined()
  })
})

describe('choosing a version that suits every mod', async () => {
  const { chooseVersion, guessVersion } = await import('../src/main/modrinth/fit')
  const list = [
    ver('new', 'mc1.21.11-0.8.15-fabric', 'release', '2026-12-08'),
    ver('beta', 'mc1.21.11-0.8.15-beta.2-fabric', 'beta', '2026-11-25'),
    ver('r12', 'mc1.21.11-0.8.12-fabric', 'release', '2026-06-01'),
    ver('r11', 'mc1.21.11-0.8.11-fabric', 'release', '2026-05-01')
  ]
  it('reads the version out of a Modrinth name', () => {
    expect(guessVersion(list[1], '1.21.11')).toBe('0.8.15-beta.2')
    expect(guessVersion(list[2], '1.21.11')).toBe('0.8.12')
  })
  it('takes the finished version that fits, not the newest', () => {
    expect(chooseVersion(list, [['=0.8.11', '=0.8.12', '=0.8.15-beta.2']], [], inst)?.id).toBe('r12')
    expect(chooseVersion(list, [['=0.8.11', '=0.8.12'], '<=0.8.11'], [], inst)?.id).toBe('r11')
    expect(chooseVersion(list, ['>=0.9'], [], inst)).toBeUndefined()
  })
})
