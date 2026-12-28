import { mkdirSync, mkdtempSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { expect, it, vi } from 'vitest'

vi.mock('electron', async () => (await import('./electron-mock')).electronMock)

it('takes the last change of the mods back, and does it again', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'vanta-undo-'))
  process.env['VANTA_DATA_DIR'] = dir
  const mods = join(dir, 'instances/x/minecraft/mods')
  mkdirSync(mods, { recursive: true })
  writeFileSync(join(dir, 'instances/x/instance.json'), JSON.stringify({ id: 'x', name: 'x', mcVersion: '26.3', loader: 'fabric', created: 0, playTime: 0, vantaMod: false, installed: true }))
  writeFileSync(join(mods, 'a-1.jar'), 'one')
  writeFileSync(join(mods, 'b.jar'), 'b')
  const { undo, undoable, undoInfo } = await import('../src/main/modrinth/undo')
  expect(undoInfo('x', 'mod')).toBeNull()
  await undoable('x', 'mod', 'update', async () => {
    unlinkSync(join(mods, 'a-1.jar'))
    writeFileSync(join(mods, 'a-2.jar'), 'two')
  })
  expect(undoInfo('x', 'mod')).toMatchObject({ next: 'undo', what: 'update' })
  await undo('x', 'mod')
  expect(readdirSync(mods).sort()).toEqual(['a-1.jar', 'b.jar'])
  expect(readFileSync(join(mods, 'a-1.jar'), 'utf8')).toBe('one')
  expect(undoInfo('x', 'mod')?.next).toBe('redo')
  await undo('x', 'mod')
  expect(readdirSync(mods).sort()).toEqual(['a-2.jar', 'b.jar'])
  expect(undoInfo('x', 'mod')?.next).toBe('undo')
})
