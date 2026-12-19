import { describe, expect, it } from 'vitest'
import { profileJvmArgs, profileUsesHighPriority } from '../src/main/performance/profiles'

describe('performance profiles', () => {
  it('the faster profiles use tuned G1, never ZGC (ZGC measured worse 0.1% lows on servers)', () => {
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
