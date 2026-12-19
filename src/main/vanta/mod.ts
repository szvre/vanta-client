import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'fs'
import { join } from 'path'
import type { Instance, Loader } from '@shared/types'
import { resourcePath } from '../core/paths'

/**
 * The Vanta in-game client is a Fabric mod. Each supported Minecraft version has its own build
 * in resources/mod (vanta-<modversion>+<mc>.jar). The launcher copies the matching jar into the
 * instance's mods folder before launch and removes stale Vanta jars.
 */

export interface VantaBuild {
  file: string
  mcVersion: string
  loader: Loader
}

export function availableBuilds(): VantaBuild[] {
  const dir = resourcePath('mod')
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .map((f) => /^vanta-[\d.]+\+(.+)\.jar$/.exec(f))
    .filter((m): m is RegExpExecArray => !!m)
    .map((m) => ({ file: join(dir, m[0]), mcVersion: m[1], loader: 'fabric' as Loader }))
}

export function vantaSupported(inst: Pick<Instance, 'loader' | 'mcVersion'>): VantaBuild | undefined {
  return availableBuilds().find((b) => b.loader === inst.loader && b.mcVersion === inst.mcVersion)
}

export function ensureVantaMod(inst: Instance, gdir: string): { installed: boolean; message: string } {
  const build = vantaSupported(inst)
  const mods = join(gdir, 'mods')
  if (!build) {
    return {
      installed: false,
      message: `Vanta in-game client: not available for ${inst.loader} ${inst.mcVersion} yet (builds: ${availableBuilds().map((b) => `${b.loader} ${b.mcVersion}`).join(', ') || 'none'})`
    }
  }
  mkdirSync(mods, { recursive: true })
  const name = build.file.split(/[\\/]/).pop()!
  for (const f of readdirSync(mods)) {
    if (/^vanta-[\d.]+\+.+\.jar(\.disabled)?$/.test(f) && f !== name) unlinkSync(join(mods, f))
  }
  const dest = join(mods, name)
  if (!existsSync(dest) || statSync(dest).size !== statSync(build.file).size) copyFileSync(build.file, dest)
  return { installed: true, message: `Vanta in-game client ${name} ready (press Right Shift in game)` }
}

export function removeVantaMod(gdir: string): void {
  const mods = join(gdir, 'mods')
  if (!existsSync(mods)) return
  for (const f of readdirSync(mods)) if (/^vanta-[\d.]+\+.+\.jar(\.disabled)?$/.test(f)) unlinkSync(join(mods, f))
}
