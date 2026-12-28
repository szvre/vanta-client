import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { firstStartOptions } from '../src/main/instances/firststart'

let dir = ''
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'vanta-first-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

it('gives a new instance its sound and skips the welcome page, the caution page and the tutorial', () => {
  expect(firstStartOptions(join(dir, 'new'))).toBe(true)
  const o = readFileSync(join(dir, 'new', 'options.txt'), 'utf8')
  expect(o).toContain('soundCategory_master:0.6\n')
  expect(o).toContain('soundCategory_music:0.2\n')
  expect(o).toContain('onboardAccessibility:false\n')
  expect(o).toContain('skipMultiplayerWarning:true\n')
  expect(o).toContain('tutorialStep:none\n')
})

it("never touches a player's own options", () => {
  writeFileSync(join(dir, 'options.txt'), 'soundCategory_master:1.0\n')
  expect(firstStartOptions(dir)).toBe(false)
  expect(readFileSync(join(dir, 'options.txt'), 'utf8')).toBe('soundCategory_master:1.0\n')
})
