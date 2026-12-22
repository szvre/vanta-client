/**
 * Wi-Fi mode lifecycle, end to end: the launcher's real gameStarted/gameStopped code talks to the
 * real network helper script, run in -DryRun mode (it logs the netsh commands instead of running
 * them, so no admin rights are needed and the PC's Wi-Fi is never touched).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { execFileSync, spawn, type ChildProcess } from 'child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join, resolve } from 'path'

vi.mock('electron', async () => (await import('./electron-mock')).electronMock)

const state = mkdtempSync(join(tmpdir(), 'vanta-wifi-test-'))
process.env['VANTA_NETWORK_DIR'] = state
process.env['VANTA_HELPER_SCRIPT'] = resolve('helper/vanta-network-helper.ps1')

function findJava(): string | undefined {
  const home = process.env['JAVA_HOME']
  if (home && existsSync(join(home, 'bin', 'java.exe'))) return join(home, 'bin', 'java.exe')
  try {
    return execFileSync('where', ['java'], { encoding: 'utf8' }).split(/\r?\n/)[0].trim() || undefined
  } catch {
    return undefined
  }
}
const java = process.platform === 'win32' ? findJava() : undefined
const log = () => (existsSync(join(state, 'helper.log')) ? readFileSync(join(state, 'helper.log'), 'utf8') : '')
async function waitFor(re: RegExp, ms = 20000): Promise<boolean> {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (re.test(log())) return true
    await new Promise((r) => setTimeout(r, 250))
  }
  return false
}

let helper: ChildProcess | undefined
beforeAll(async () => {
  if (!java) return
  process.env['VANTA_DATA_DIR'] = join(state, 'data')
  helper = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', process.env['VANTA_HELPER_SCRIPT']!, '-StateDir', state, '-DryRun', '-MaxLoops', '60'], { stdio: 'ignore', windowsHide: true })
  await waitFor(/started: Wi-Fi scans ON/)
})
afterAll(() => helper?.kill())

describe.skipIf(!java)('Wi-Fi mode lifecycle (dry run)', () => {
  it('turns scans off for a Vanta game, and back on afterwards only when it is asked to', async () => {
    const wifi = await import('../src/main/network/wifimode')
    const src = join(state, 'Sleep.java')
    writeFileSync(src, 'public class Sleep { public static void main(String[] a) throws Exception { Thread.sleep(Long.parseLong(a[0])); } }')
    const game = spawn(java!, ['-DVANTA_HELPER_SELFTEST=1', src, '60000', '--assetIndex', 'x'], { stdio: 'ignore', windowsHide: true })
    await new Promise((r) => setTimeout(r, 800))

    wifi.gameStarted(game.pid!, 'Vitest instance')
    expect(existsSync(join(state, 'inbox', `session-${game.pid}.json`)) || /Vitest instance/.test(log())).toBe(true)
    expect(await waitFor(/Game started by Vanta: 'Vitest instance'/)).toBe(true)

    const status = await wifi.wifiStatus()
    expect(status.helperInstalled).toBe(true)
    const hasWifi = status.wifiAdapters.length > 0
    expect(status.helperRunning).toBe(true)
    if (hasWifi) expect(await waitFor(/scans OFF/)).toBe(true)

    game.kill()
    wifi.gameStopped(game.pid!)
    expect(await waitFor(/Game closed: 'Vitest instance'/)).toBe(true)
    if (hasWifi) {
      // turning them on cuts the connection for a few seconds, so that waits until the PC is idle
      expect(await waitFor(/No game running: scans stay OFF for now/)).toBe(true)
      await new Promise((r) => setTimeout(r, 4000))
      expect(log().split("Game closed: 'Vitest instance'").pop()).not.toMatch(/scans ON/)
      writeFileSync(join(state, 'inbox', 'restore.json'), JSON.stringify({ idle: true }))
      expect(await waitFor(/The PC is idle: Wi-Fi scans ON/)).toBe(true)
    }
    expect(existsSync(join(state, 'inbox', `session-${game.pid}.json`))).toBe(false)
  }, 60000)

  it('restore now is delivered to the helper', async () => {
    const wifi = await import('../src/main/network/wifimode')
    wifi.restoreNow()
    expect(await waitFor(/Restore requested/)).toBe(true)
  }, 30000)

  it('does nothing when Wi-Fi mode is switched off', async () => {
    const { updateSettings } = await import('../src/main/settings')
    updateSettings({ wifiMode: { enabled: false, scope: 'vanta' } })
    const wifi = await import('../src/main/network/wifimode')
    wifi.gameStarted(999999, 'Off test')
    expect(existsSync(join(state, 'inbox', 'session-999999.json'))).toBe(false)
  })
})
