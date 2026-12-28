import { existsSync, mkdirSync, writeFileSync } from 'fs'
import { join } from 'path'

/**
 * Settings for the very first start of an instance: sound at 60 %, music at 20 %, no
 * "Welcome to Minecraft" page (narrator, accessibility) before the main menu, no caution page before
 * Multiplayer and no tutorial pop-ups ("Move with W, A, S and D"). Minecraft fills in the rest. An options.txt that is already there, for example from a modpack, is never touched.
 */
export function firstStartOptions(gameDir: string): boolean {
  const file = join(gameDir, 'options.txt')
  if (existsSync(file)) return false
  mkdirSync(gameDir, { recursive: true })
  writeFileSync(file, ['soundCategory_master:0.6', 'soundCategory_music:0.2', 'onboardAccessibility:false', 'skipMultiplayerWarning:true', 'tutorialStep:none', ''].join('\n'))
  return true
}
