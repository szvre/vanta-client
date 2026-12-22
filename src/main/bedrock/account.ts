import { execFile } from 'child_process'
import { shell } from 'electron'
import { promisify } from 'util'
import type { BedrockAccount } from '@shared/types'
import { getAccounts, xboxOf } from '../auth/accounts'
import { logger, errorText } from '../core/log'

const run = promisify(execFile)
const log = logger('bedrock')

/**
 * Bedrock plays as the Xbox account Windows is signed in to (one for the whole PC). Windows gives
 * apps no way to switch it, so Vanta reads which one it is, compares it with the account picked in
 * Vanta, and opens the Xbox app, where it is changed.
 */
async function windowsXbox(): Promise<{ xuid?: string; gamertag?: string }> {
  if (process.platform !== 'win32') return {}
  try {
    const { stdout } = await run('reg', ['query', 'HKCU\\Software\\Microsoft\\XboxLive'], { windowsHide: true, timeout: 8000 })
    const get = (k: string): string | undefined => new RegExp(`^\\s*${k}\\s+REG_\\w+\\s+(.+?)\\s*$`, 'mi').exec(stdout)?.[1]
    return { xuid: get('Xuid'), gamertag: get('UniqueModernGamertag') ?? get('Gamertag') }
  } catch {
    return {}
  }
}

export async function bedrockAccount(): Promise<BedrockAccount> {
  const win = await windowsXbox()
  const s = getAccounts()
  const mine = s.accounts.find((a) => a.id === s.activeId)
  if (!mine) return { gamertag: win.gamertag }
  let xbox: { xuid?: string; gamertag?: string } = {}
  try {
    xbox = await xboxOf(mine.id)
  } catch (e) {
    log.warn(`could not read the Xbox side of ${mine.name}: ${errorText(e)}`)
  }
  return {
    gamertag: win.gamertag,
    vantaName: mine.name,
    vantaGamertag: xbox.gamertag,
    same: xbox.xuid && win.xuid ? xbox.xuid === win.xuid : undefined
  }
}

/** The Xbox app: profile picture > Settings or Sign out changes the account Bedrock uses. */
export async function openXboxApp(): Promise<void> {
  await shell.openExternal('msxbox:').catch(() => shell.openExternal('ms-windows-store://pdp/?ProductId=9MV0B5HZVK9Z'))
}
