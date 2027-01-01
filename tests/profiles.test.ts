import { describe, expect, it } from 'vitest'
import { compilerArgs, profileJvmArgs, profileUsesHighPriority, startMemory } from '../src/main/performance/profiles'

describe('performance profiles', () => {
  it('gives Java more compiler threads where its own choice is too few, and leaves your own flags alone', () => {
    expect(compilerArgs(12, [])).toEqual(['-XX:CICompilerCount=8'])
    expect(compilerArgs(8, [])).toEqual(['-XX:CICompilerCount=6'])
    expect(compilerArgs(4, [])).toEqual([])
    expect(compilerArgs(16, [])).toEqual([])
    expect(compilerArgs(12, ['-XX:CICompilerCount=3'])).toEqual([])
    expect(compilerArgs(12, ['-XX:TieredStopAtLevel=1', '-XX:-TieredCompilation'])).toEqual([])
  })
  it('gives Java room from the start, within what the PC has', () => {
    expect(startMemory(7168, 16384)).toBe(4096)
    expect(startMemory(4096, 16384)).toBe(2458)
    expect(startMemory(4096, 8192)).toBe(2048)
    expect(startMemory(1024, 8192)).toBe(1024)
    expect(startMemory(512, 8192)).toBe(512)
    expect(startMemory(7168, 16384, 8000)).toBe(4096)
    expect(startMemory(7168, 16384, 4500)).toBe(1024)
  })
  it('the faster profiles use tuned G1, never ZGC (ZGC measured worse 0.1% lows on servers)', () => {
    expect(profileJvmArgs('competitive', 8).some((x) => x.includes('IHOP'))).toBe(false)
    for (const p of ['high-fps', 'competitive'] as const)
      for (const java of [17, 21, 25]) {
        const a = profileJvmArgs(p, java)
        expect(a).toContain('-XX:+UseG1GC')
        expect(a.some((x) => x.includes('ZGC') || x.includes('ZGenerational'))).toBe(false)
      }
  })
  it("balanced and custom leave Java's defaults; only competitive raises priority", () => {
    expect(profileJvmArgs('balanced', 21)).toEqual([])
    expect(profileJvmArgs('custom', 21)).toEqual([])
    expect(profileUsesHighPriority('competitive')).toBe(true)
    expect(profileUsesHighPriority('high-fps')).toBe(false)
    expect(profileUsesHighPriority('balanced')).toBe(false)
  })
})
