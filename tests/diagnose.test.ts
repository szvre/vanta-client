import { mkdirSync, mkdtempSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { expect, it, vi } from 'vitest'

vi.mock('electron', async () => (await import('./electron-mock')).electronMock)

const report = (text: string): string => {
  const dir = mkdtempSync(join(tmpdir(), 'vanta-crash-'))
  mkdirSync(join(dir, 'crash-reports'))
  writeFileSync(join(dir, 'crash-reports', 'crash-1-client.txt'), text)
  return dir
}

it('a slow shutdown is not a crash', async () => {
  const { diagnose } = await import('../src/main/minecraft/launch')
  const dir = report('---- Minecraft Crash Report ----\n// My bad.\n\nTime: 2026-12-20 22:04:08\nDescription: Client shutdown\n\njava.lang.Error: Watchdog\n\tat knot//me.cortex.voxy.common.thread.PerThreadContextExecutor.shutdown(PerThreadContextExecutor.java:91)\n')
  const d = diagnose([], dir, Date.now() - 5000)
  expect(d.closing).toBe(true)
  expect(d.problem).toContain('me.cortex.voxy.common')
})

it('a real crash is still one', async () => {
  const { diagnose } = await import('../src/main/minecraft/launch')
  const dir = report('---- Minecraft Crash Report ----\nDescription: Rendering overlay\n\njava.lang.OutOfMemoryError: Java heap space\n')
  const d = diagnose([], dir, Date.now() - 5000)
  expect(d.closing).toBeUndefined()
  expect(d.problem).toContain('ran out of memory')
})
