import type { PerformanceProfileId } from '@shared/types'

/**
 * JVM flags for a profile. These are standard HotSpot options; nothing here claims more than it
 * does: GC choice changes pause behaviour (stutter), not raw throughput.
 *
 * Chosen by measurement (2026-12-19, i5-12400F + RTX 4060, 145-mod Fabric pack on a server with
 * 150 mobs, 45 s runs, 2 each): Generational ZGC averaged the same FPS but its worst frames were
 * far worse (0.1% low ~12 FPS vs ~55 with G1, frame-time spread 4.1 ms vs 1.2 ms), so the faster
 * profiles use tuned G1. Java's defaults and tuned G1 measured the same.
 *
 * Measured again 2026-12-31 (same PC, 150-mod PvP pack, server with 150 mobs, hangs from the clean-up
 * within 30 s): Java kept using 1.8 GB of the 7 GB it may have, so it cleaned up every 1.5 s and went
 * through all of its memory every 3 s. With more room from the start (see startMemory), a small young part
 * (the pause grows with it) and that big round only when the memory is really filling up:
 * 28 hangs, 235 ms, longest 26 ms -> 15 hangs, 108 ms, longest 9 ms, and about 10 % more FPS.
 * ZGC stalled for 80 to 200 ms with the Health Indicators mod; Shenandoah had no pauses but 10 % less FPS.
 */
export function profileJvmArgs(profile: PerformanceProfileId, javaMajor: number): string[] {
  const common = ['-XX:+UnlockExperimentalVMOptions', '-XX:+DisableExplicitGC', '-XX:+ParallelRefProcEnabled']
  const g1 = [
    '-XX:+UseG1GC',
    '-XX:G1HeapRegionSize=16M',
    '-XX:G1NewSizePercent=16',
    '-XX:G1MaxNewSizePercent=18',
    '-XX:G1ReservePercent=10',
    '-XX:MaxGCPauseMillis=50',
    '-XX:-G1UseAdaptiveIHOP',
    '-XX:InitiatingHeapOccupancyPercent=70',
    // looking for classes nobody needs any more takes 10 to 30 ms each time and finds next to nothing
    '-XX:-ClassUnloadingWithConcurrentMark',
    '-XX:ReservedCodeCacheSize=512M',
    // otherwise every 77 MB of new machine code starts the big round through the memory, whatever the line above says
    '-XX:SweeperThreshold=100',
    '-XX:MetaspaceSize=512M'
  ]
  // Java 8 (Minecraft up to 1.16) does not know all of these and would not start
  const old = ['-XX:+UseG1GC', '-XX:G1NewSizePercent=20', '-XX:G1ReservePercent=20', '-XX:MaxGCPauseMillis=50', '-XX:G1HeapRegionSize=16M']
  switch (profile) {
    case 'custom':
      return []
    case 'balanced':
      return []
    case 'high-fps':
    case 'competitive':
      return [...common, ...(javaMajor >= 17 ? g1 : old)]
  }
}

/** Memory Java takes at the start, in MB: 60 % of what it may use, but never more than a quarter of the PC's. */
export function startMemory(memoryMb: number, pcMb: number, freeMb = pcMb): number {
  const want = Math.round(Math.min(memoryMb, Math.max(1024, Math.min(memoryMb * 0.6, pcMb / 4))))
  return freeMb > want * 1.4 ? want : Math.min(memoryMb, 1024)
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
