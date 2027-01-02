import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync } from 'fs'
import { join } from 'path'
import type { Instance, Loader } from '@shared/types'
import { resourcePath } from '../core/paths'

/**
 * The Vanta in-game client is a Fabric mod. Its builds are in resources/mod (vanta-<modversion>+<mc>.jar);
 * some of them also run on the versions next to theirs (COVERS). The launcher copies the matching jar into the
 * instance's mods folder before launch and removes stale Vanta jars.
 */

export interface VantaBuild {
  file: string
  mcVersion: string
  loader: Loader
}

/** Builds that run on more versions than the one in their name. The same range is in each build's gradle.properties. */
export const COVERS: Record<string, string[]> = {
  '26.4': ['26.4.1', '26.4'],
  '26.1': ['26.1.2', '26.1.1', '26.1'],
  '1.21.10': ['1.21.10', '1.21.9'],
  '1.21.8': ['1.21.8', '1.21.7', '1.21.6']
}

export function availableBuilds(): VantaBuild[] {
  const dir = resourcePath('mod')
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .map((f) => /^vanta-[\d.]+\+(.+)\.jar$/.exec(f))
    .filter((m): m is RegExpExecArray => !!m)
    .flatMap((m) => (COVERS[m[1]] ?? [m[1]]).map((mc) => ({ file: join(dir, m[0]), mcVersion: mc, loader: 'fabric' as Loader })))
}

export function vantaSupported(inst: Pick<Instance, 'loader' | 'mcVersion'>): VantaBuild | undefined {
  return availableBuilds().find((b) => b.loader === inst.loader && b.mcVersion === inst.mcVersion)
}

export function ensureVantaMod(inst: Instance, gdir: string): { installed: boolean; message: string } {
  const build = vantaSupported(inst)
  const mods = join(gdir, 'mods')
  if (!build) {
    removeVantaMod(gdir) // one for another Minecraft version would stop the game
    return {
      installed: false,
      message: `Vanta in-game client: doesn't work with ${inst.loader} ${inst.mcVersion}, the game starts without it`
    }
  }
  mkdirSync(mods, { recursive: true })
  const name = build.file.split(/[\\/]/).pop()!
  for (const f of readdirSync(mods)) {
    if (/^vanta-[\d.]+\+.+\.jar(\.disabled)?$/.test(f) && f !== name) unlinkSync(join(mods, f))
  }
  const dest = join(mods, name)
  if (!existsSync(dest) || !readFileSync(dest).equals(readFileSync(build.file))) copyFileSync(build.file, dest) // two builds can have the same size
  return { installed: true, message: `Vanta in-game client ${name} ready (press Right Shift in game)` }
}

export function removeVantaMod(gdir: string): void {
  const mods = join(gdir, 'mods')
  if (!existsSync(mods)) return
  for (const f of readdirSync(mods)) if (/^vanta-[\d.]+\+.+\.jar(\.disabled)?$/.test(f)) unlinkSync(join(mods, f))
}
