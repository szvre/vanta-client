import type { PerformanceProfileId } from '@shared/types'

/**
 * JVM flags for a profile. These are standard HotSpot options; nothing here claims more than it
 * does: GC choice changes pause behaviour (stutter), not raw throughput.
 *
 * Chosen by measurement (2026-12-19, i5-12400F + RTX 4060, 145-mod Fabric pack on a server with
 * 150 mobs, 45 s runs, 2 each): Generational ZGC averaged the same FPS but its worst frames were
 * far worse (0.1% low ~12 FPS vs ~55 with G1, frame-time spread 4.1 ms vs 1.2 ms), so the faster
 * profiles use tuned G1. Java's defaults and tuned G1 measured the same.
 */
export function profileJvmArgs(profile: PerformanceProfileId, javaMajor: number): string[] {
  const common = ['-XX:+UnlockExperimentalVMOptions', '-XX:+DisableExplicitGC', '-XX:+ParallelRefProcEnabled']
  const g1 = [
    '-XX:+UseG1GC',
    '-XX:G1NewSizePercent=20',
    '-XX:G1ReservePercent=20',
    '-XX:MaxGCPauseMillis=50',
    '-XX:G1HeapRegionSize=32M'
  ]
  switch (profile) {
    case 'custom':
      return []
    case 'balanced':
      return []
    case 'high-fps':
    case 'competitive':
      void javaMajor
      return [...common, ...g1]
  }
}

/**
 * More threads for Java's compiler. Right after joining, a big modpack runs on code Java has not
 * translated yet, and Java's own choice of 4 threads (on 8 to 15 processor threads) is fully busy for the
 * first ten seconds. Measured 2026-12-23 (12 threads, 130-mod PvP pack, 3 runs each): 6-10 s after joining
 * 318 -> 473 FPS, 1-5 s 104 -> 123, later about the same. From 16 threads on Java takes 12 by itself.
 */
export function compilerArgs(threads: number, own: string[]): string[] {
  if (threads < 8 || threads >= 16 || own.some((a) => a.includes('CICompilerCount') || a.includes('Tiered') || a === '-Xint')) return []
  return [`-XX:CICompilerCount=${threads >= 12 ? 8 : 6}`]
}

export function profileUsesHighPriority(profile: PerformanceProfileId): boolean {
  return profile === 'competitive'
}
