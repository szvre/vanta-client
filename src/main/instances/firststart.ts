import { existsSync, mkdirSync, writeFileSync } from 'fs'
import { join } from 'path'

/**
 * Settings for the very first start of an instance: sound at 60 %, music at 20 %, and no
 * "Welcome to Minecraft" page (narrator, accessibility) before the main menu. Minecraft fills in the
 * rest. An options.txt that is already there, for example from a modpack, is never touched.
 */
export function firstStartOptions(gameDir: string): boolean {
  const file = join(gameDir, 'options.txt')
  if (existsSync(file)) return false
  mkdirSync(gameDir, { recursive: true })
  writeFileSync(file, ['soundCategory_master:0.6', 'soundCategory_music:0.2', 'onboardAccessibility:false', ''].join('\n'))
  return true
}
