import { existsSync, readFileSync, statSync } from 'fs'
import { join } from 'path'
import type { AimSource } from '@shared/types'
import { gameDir, listInstances } from './store'

/** Mouse and view settings out of an options.txt; what is missing gets Minecraft's default. */
export function parseMouse(text: string): Omit<AimSource, 'instanceId' | 'name'> {
  const get = (k: string): string | undefined => new RegExp(`^${k}:(.*)$`, 'm').exec(text)?.[1].trim()
  const num = (k: string, d: number, a: number, b: number): number => {
    const v = parseFloat(get(k) ?? '')
    return Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d
  }
  return {
    sensitivity: num('mouseSensitivity', 0.5, 0, 1),
    fov: Math.round(70 + num('fov', 0, -1, 1) * 40),
    invert: get('invertYMouse') === 'true' || get('invertMouseY') === 'true',
    raw: get('rawMouseInput') !== 'false'
  }
}

/** For the aim trainer: the mouse settings of every instance that has been played, last used first. */
export function aimSources(): AimSource[] {
  const out: (AimSource & { at: number })[] = []
  for (const i of listInstances()) {
    const f = join(gameDir(i), 'options.txt')
    try {
      if (existsSync(f)) out.push({ instanceId: i.id, name: i.name, at: statSync(f).mtimeMs, ...parseMouse(readFileSync(f, 'utf8')) })
    } catch {
      /* unreadable: leave this one out */
    }
  }
  return out.sort((a, b) => b.at - a.at).map(({ at: _at, ...s }) => s)
}
