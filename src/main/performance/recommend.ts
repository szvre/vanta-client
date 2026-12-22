import os from 'os'
import type { PerformanceRecommendation, SystemStats } from '@shared/types'
import { getInstance } from '../instances/store'
import * as api from '../modrinth/api'
import { listInstalled, loadersFor, pickVersion } from '../modrinth/mods'

/**
 * Well-known client performance mods per loader. Each one is checked against the instance's exact
 * Minecraft version and loader on Modrinth before it is offered. New instances get them by themselves (defaults.ts).
 */
const CANDIDATES: Record<string, { slug: string; reason: string }[]> = {
  fabric: [
    { slug: 'sodium', reason: 'Rewrites chunk rendering. Usually the single biggest FPS gain.' },
    { slug: 'lithium', reason: 'Optimises game logic (ticking, AI, physics) without changing behaviour.' },
    { slug: 'ferrite-core', reason: 'Cuts memory use a lot, which means fewer GC pauses.' },
    { slug: 'entityculling', reason: "Skips rendering entities and block entities you can't see." },
    { slug: 'immediatelyfast', reason: 'Speeds up immediate-mode rendering (HUD, text, particles).' },
    { slug: 'modernfix', reason: 'Faster launch and lower memory use.' },
    { slug: 'krypton', reason: 'Lighter network code: less work per packet on busy servers.' }
    // measured on top of these (22 December 2026, RTX 4060): More Culling, BadOptimizations, Gnetum,
    // Ixeris and Better Block Entities together gave no more FPS (950 and 966 on average), so they are left out
  ],
  neoforge: [
    { slug: 'sodium', reason: 'Rewrites chunk rendering (NeoForge build).' },
    { slug: 'ferrite-core', reason: 'Cuts memory use a lot.' },
    { slug: 'modernfix', reason: 'Faster launch and lower memory use.' },
    { slug: 'entityculling', reason: "Skips rendering entities you can't see." },
    { slug: 'immediatelyfast', reason: 'Speeds up immediate-mode rendering.' }
  ],
  forge: [
    { slug: 'embeddium', reason: 'Sodium-based renderer for Forge.' },
    { slug: 'ferrite-core', reason: 'Cuts memory use a lot.' },
    { slug: 'modernfix', reason: 'Faster launch and lower memory use.' },
    { slug: 'entityculling', reason: "Skips rendering entities you can't see." }
  ]
}

/** Mods that replace each other: offering one when another is installed would conflict. */
const REPLACES: Record<string, string[]> = { sodium: ['embeddium', 'rubidium'], embeddium: ['sodium', 'rubidium'] }

export async function recommendations(instanceId: string): Promise<PerformanceRecommendation[]> {
  const inst = getInstance(instanceId)
  const list = CANDIDATES[inst.loader] ?? []
  if (list.length === 0) return []
  const installed = await listInstalled(instanceId, 'mod')
  const installedIds = new Set(installed.map((m) => m.projectId))
  const projs = await api.projects(list.map((c) => c.slug)).catch(() => [])
  const installedSlugs = new Set(projs.filter((p) => installedIds.has(p.id)).map((p) => p.slug))
  return Promise.all(
    list.map(async (c) => {
      const p = projs.find((x) => x.slug === c.slug)
      if (!p) return { projectId: c.slug, slug: c.slug, title: c.slug, description: c.reason, available: false, installed: false, reason: 'Not found on Modrinth' }
      const isInstalled = installedIds.has(p.id)
      const conflict = (REPLACES[c.slug] ?? []).find((s) => installedSlugs.has(s))
      let available = false
      try {
        available = !!pickVersion(await api.projectVersions(p.id, loadersFor(inst, 'mod'), [inst.mcVersion]), inst, 'mod')
      } catch {
        available = false
      }
      return {
        projectId: p.id,
        slug: p.slug,
        title: p.title,
        description: c.reason,
        iconUrl: p.icon_url,
        available: available && !conflict,
        installed: isInstalled,
        reason: conflict ? `You already have ${conflict}, which does the same job` : available ? undefined : `No version for ${inst.loader} ${inst.mcVersion} yet`
      }
    })
  )
}

// ---------------- lightweight system monitor ----------------

let lastCpu = os.cpus().map((c) => c.times)

let lastStats: SystemStats | undefined
let lastStatsAt = 0
export function systemStats(): SystemStats {
  // the use is measured between two looks: two askers right after each other would get nonsense
  if (lastStats && Date.now() - lastStatsAt < 900) return lastStats
  lastStatsAt = Date.now()
  const now = os.cpus().map((c) => c.times)
  let idle = 0
  let total = 0
  now.forEach((t, i) => {
    const p = lastCpu[i] ?? t
    const d = (k: keyof typeof t) => t[k] - p[k]
    const tot = d('user') + d('nice') + d('sys') + d('idle') + d('irq')
    idle += d('idle')
    total += tot
  })
  lastCpu = now
  return (lastStats = {
    cpuPercent: total > 0 ? Math.round((1 - idle / total) * 100) : 0,
    memUsedMb: Math.round((os.totalmem() - os.freemem()) / 1048576),
    memTotalMb: Math.round(os.totalmem() / 1048576)
  })
}
