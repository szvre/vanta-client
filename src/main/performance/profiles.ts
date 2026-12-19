import type { PerformanceProfileId } from '@shared/types'

export interface ProfileInfo {
  id: PerformanceProfileId
  label: string
  description: string
}

export const PROFILES: ProfileInfo[] = [
  { id: 'balanced', label: 'Balanced', description: "Java's standard memory settings, and the in-game Lowest latency mode (unlimited FPS, no VSync, direct mouse input)." },
  {
    id: 'high-fps',
    label: 'High FPS',
    description: 'Tuned G1 memory settings for short, even pauses, and the in-game High FPS + lowest latency mode (no clouds, fewer particles, no entity shadows).'
  },
  {
    id: 'competitive',
    label: 'Competitive',
    description: 'High FPS, plus the game runs at above-normal Windows priority so background apps steal less frame time.'
  },
  { id: 'custom', label: 'Custom', description: 'Only your own JVM arguments are used.' }
]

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

export function profileUsesHighPriority(profile: PerformanceProfileId): boolean {
  return profile === 'competitive'
}
