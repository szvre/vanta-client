import { LOADER_LABEL, type Instance, type TaskProgress } from '@shared/types'

export function compact(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1).replace(/\.0$/, '')}B`
  if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M`
  if (n >= 1e3) return `${(n / 1e3).toFixed(1).replace(/\.0$/, '')}K`
  return String(n)
}

export function bytes(n: number): string {
  if (n >= 1073741824) return `${(n / 1073741824).toFixed(1)} GB`
  if (n >= 1048576) return `${(n / 1048576).toFixed(1)} MB`
  if (n >= 1024) return `${Math.round(n / 1024)} KB`
  return `${n} B`
}

export function ago(t?: number): string {
  if (!t) return 'Never played'
  const s = (Date.now() - t) / 1000
  if (s < 60) return 'Just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

export function since(iso: string): string {
  return ago(Date.parse(iso)).replace('Never played', '')
}

export function duration(sec: number): string {
  if (!sec) return '0 min'
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  return h ? `${h} h ${m} min` : `${m} min`
}

export function loaderLine(i: Pick<Instance, 'loader' | 'mcVersion' | 'loaderVersion'>): string {
  return i.loader === 'vanilla' ? `Vanilla ${i.mcVersion}` : `${LOADER_LABEL[i.loader]} ${i.mcVersion}`
}

/**
 * What is going on with an instance. A task that has just finished still counts for the moment it stays in
 * the list, so nothing flashes when the next one follows (the game, then Java, then a mod).
 */
export function taskOf(tasks: Record<string, TaskProgress>, id?: string): TaskProgress | undefined {
  const mine = Object.values(tasks).filter((t) => t.instanceId === id)
  return mine.find((t) => t.status === 'running') ?? mine.filter((t) => t.status === 'done').pop()
}

export function cls(...parts: (string | false | undefined | null)[]): string {
  return parts.filter(Boolean).join(' ')
}
