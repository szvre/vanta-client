import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getAppMetrics: () => [] } }))
vi.mock('../src/main/core/log', () => ({ logger: () => ({ info: () => {}, warn: () => {}, error: () => {} }) }))
const { busyProgram } = await import('../src/main/performance/quiet')

describe('programs that keep the processor busy', () => {
  const own = new Set([77])
  it('finds renders and other heavy work', () => {
    expect(busyProgram('4242,blender,7.8', own)).toEqual({ pid: 4242, name: 'blender', cores: 7.8 })
    expect(busyProgram('4243,python,1.0\r', own)?.name).toBe('python')
  })
  it('leaves voice, recording, Windows, Java and Vanta alone', () => {
    for (const n of ['Discord', 'MedalEncoder', 'obs64', 'dwm', 'svchost', 'csrss', 'audiodg', 'javaw', 'java', 'explorer', 'nvcontainer', 'Vanta Client', 'System']) expect(busyProgram(`900,${n},3.0`, own), n).toBeNull()
    expect(busyProgram('77,blender,3.0', own)).toBeNull()
  })
  it('ignores what hardly uses the processor, and broken lines', () => {
    for (const l of ['900,blender,0.2', '4,x,9.0', '', 'blender', '900,blender,NaN']) expect(busyProgram(l, own)).toBeNull()
  })
})
