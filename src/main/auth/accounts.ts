import { BrowserWindow, safeStorage, shell } from 'electron'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'fs'
import type { Account, AccountsState } from '@shared/types'
import { paths } from '../core/paths'
import { emit } from '../core/events'
import { logger } from '../core/log'
import { AuthError, getProfile, minecraftLogin, xboxIdentity, pollDeviceCode, refreshMs, startDeviceCode, type McProfile, type McSession } from './microsoft'
import { getSettings } from '../settings'
import { cancelWindowSignIn, forgetMicrosoftAccounts, signInWithWindow } from './window'

const log = logger('accounts')

interface StoredAccount {
  id: string
  name: string
  msRefreshToken: string
  mcAccessToken?: string
  mcExpiresAt?: number
  xuid?: string
  gamertag?: string
  profile?: McProfile
  needsReauth?: boolean
}

interface Store {
  version: 1
  activeId?: string
  accounts: StoredAccount[]
}

let store: Store | undefined
let signIn: AbortController | undefined

/** Client ID of the Azure app registration (public, not a secret). */
export function msaClientId(): string | undefined {
  const fromSettings = getSettings().msaClientId?.trim()
  if (fromSettings) return fromSettings
  const built = (import.meta as { env?: Record<string, string> }).env?.MAIN_VITE_MSA_CLIENT_ID
  return built?.trim() || process.env['VANTA_MSA_CLIENT_ID']?.trim() || undefined
}

function load(): Store {
  if (store) return store
  store = { version: 1, accounts: [] }
  const f = paths.accountsFile()
  if (existsSync(f)) {
    try {
      if (!safeStorage.isEncryptionAvailable()) throw new Error('OS encryption unavailable')
      const json = safeStorage.decryptString(readFileSync(f))
      store = JSON.parse(json) as Store
    } catch (e) {
      log.error('could not read the account store; accounts need to sign in again', e)
      try {
        renameSync(f, f + '.unreadable')
      } catch {
        /* ignore */
      }
    }
  }
  return store
}

function save(): void {
  if (!store) return
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows data protection is unavailable, so accounts cannot be stored safely.')
  const tmp = paths.accountsFile() + '.tmp'
  writeFileSync(tmp, safeStorage.encryptString(JSON.stringify(store)))
  renameSync(tmp, paths.accountsFile())
  emit('accounts', null)
}

function toPublic(a: StoredAccount): Account {
  const skin = a.profile?.skins.find((s) => s.state === 'ACTIVE') ?? a.profile?.skins[0]
  return {
    id: a.id,
    name: a.name,
    type: 'msa',
    skinUrl: skin?.url,
    skinVariant: skin?.variant === 'SLIM' ? 'slim' : 'classic',
    capes: a.profile?.capes.map((c) => ({ id: c.id, alias: c.alias, url: c.url, active: c.state === 'ACTIVE' })),
    needsReauth: a.needsReauth
  }
}

export function getAccounts(): AccountsState {
  const s = load()
  return { accounts: s.accounts.map(toPublic), activeId: s.activeId }
}

export function setActive(id: string): void {
  const s = load()
  if (!s.accounts.some((a) => a.id === id)) throw new Error('Unknown account')
  s.activeId = id
  save()
}

export function removeAccount(id: string): void {
  const s = load()
  s.accounts = s.accounts.filter((a) => a.id !== id)
  if (s.activeId === id) s.activeId = s.accounts[0]?.id
  save()
}

/**
 * Starts sign-in: returns the code to show; `onDone` fires when the browser step finishes.
 * The verification page is opened in the user's default browser.
 */
export async function beginSignIn(
  onDone: (result: { ok: true; account: Account } | { ok: false; error: string }) => void
): Promise<{ userCode: string; verificationUri: string; expiresIn: number; message: string }> {
  const clientId = msaClientId()
  if (!clientId) throw new AuthError('Microsoft sign-in is not configured yet. Add your Azure client ID in Settings > Accounts (see docs/SETUP.md).', 'no_client_id')
  signIn?.abort()
  const ctrl = new AbortController()
  signIn = ctrl
  const dc = await startDeviceCode(clientId)
  void shell.openExternal(dc.verificationUri)
  ;(async () => {
    try {
      const ms = await pollDeviceCode(clientId, dc.deviceCode, dc.interval, dc.expiresIn, ctrl.signal)
      emit('authProgress', { stage: 'xbox', message: 'Signing in to Xbox Live' })
      const mc = await minecraftLogin(ms.accessToken)
      const acc = upsert(ms.refreshToken, mc)
      emit('authProgress', { stage: 'done', message: `Signed in as ${mc.name}` })
      onDone({ ok: true, account: toPublic(acc) })
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      if (!ctrl.signal.aborted) log.error('sign-in failed', e)
      emit('authProgress', { stage: 'error', message: msg })
      onDone({ ok: false, error: msg })
    } finally {
      if (signIn === ctrl) signIn = undefined
    }
  })()
  return { userCode: dc.userCode, verificationUri: dc.verificationUri, expiresIn: dc.expiresIn, message: dc.message }
}

export function cancelSignIn(): void {
  signIn?.abort()
  signIn = undefined
  cancelWindowSignIn()
}

/**
 * Main sign-in: Microsoft's page in a Vanta window ("Choose an account" lists the Microsoft
 * accounts used before), then Xbox Live and the Minecraft ownership check.
 */
export async function signInInteractive(parent: BrowserWindow | undefined, selectAccount = true): Promise<Account> {
  const clientId = msaClientId()
  if (!clientId) throw new AuthError('Microsoft sign-in is not set up yet.', 'no_client_id')
  emit('authProgress', { stage: 'window', message: 'Sign in on the Microsoft page' })
  const ms = await signInWithWindow(clientId, parent, { selectAccount })
  try {
    emit('authProgress', { stage: 'xbox', message: 'Signing in to Xbox Live' })
    const mc = await minecraftLogin(ms.accessToken)
    emit('authProgress', { stage: 'profile', message: `Found ${mc.name}` })
    const acc = upsert(ms.refreshToken, mc)
    emit('authProgress', { stage: 'done', message: `Signed in as ${mc.name}` })
    return toPublic(acc)
  } catch (e) {
    log.error('sign-in failed after the Microsoft page', e)
    throw e
  }
}

export async function forgetRememberedMicrosoftAccounts(): Promise<void> {
  await forgetMicrosoftAccounts()
}

function upsert(refreshToken: string, mc: McSession): StoredAccount {
  const s = load()
  const existing = s.accounts.find((a) => a.id === mc.uuid)
  const acc: StoredAccount = {
    id: mc.uuid,
    name: mc.name,
    msRefreshToken: refreshToken,
    mcAccessToken: mc.accessToken,
    mcExpiresAt: mc.expiresAt,
    ...(mc.xuid ? { xuid: mc.xuid } : {}),
    profile: mc.profile
  }
  if (existing) Object.assign(existing, acc, { needsReauth: false })
  else s.accounts.push(acc)
  s.activeId = mc.uuid
  save()
  return existing ?? acc
}

/**
 * Returns a valid Minecraft session for an account, refreshing tokens when they are close to
 * expiry. Marks the account as needing a new sign-in when Microsoft refuses the refresh token.
 */
interface Session {
  uuid: string
  name: string
  accessToken: string
  xuid?: string
}
const renewing = new Map<string, Promise<Session>>()

/** A valid Minecraft session. Several askers at once share one renewal instead of signing in side by side. */
export function getSession(id: string): Promise<Session> {
  const now = renewing.get(id)
  if (now) return now
  const p = readSession(id).finally(() => renewing.delete(id))
  renewing.set(id, p)
  return p
}

async function readSession(id: string): Promise<Session> {
  const s = load()
  const a = s.accounts.find((x) => x.id === id)
  if (!a) throw new AuthError('Account not found. Add it again.', 'missing')
  const fresh = a.mcAccessToken && a.mcExpiresAt && a.mcExpiresAt - Date.now() > 10 * 60 * 1000
  if (!fresh) {
    const clientId = msaClientId()
    if (!clientId) throw new AuthError('Microsoft sign-in is not configured (no client ID).', 'no_client_id')
    try {
      const ms = await refreshMs(clientId, a.msRefreshToken)
      const mc = await minecraftLogin(ms.accessToken)
      Object.assign(a, {
        name: mc.name,
        msRefreshToken: ms.refreshToken,
        mcAccessToken: mc.accessToken,
        mcExpiresAt: mc.expiresAt,
        ...(mc.xuid ? { xuid: mc.xuid } : {}),
        profile: mc.profile,
        needsReauth: false
      })
      save()
    } catch (e) {
      if (e instanceof AuthError && (e.code === 'reauth' || e.code === 'not_owned')) {
        a.needsReauth = true
        save()
      }
      throw e
    }
  }
  return { uuid: a.id, name: a.name, accessToken: a.mcAccessToken!, xuid: a.xuid }
}

let lastSync = 0
let syncing: Promise<void> | undefined

/** Were the names and skins read a short while ago (or are being read now)? */
export const profilesFresh = (ageMs: number): boolean => !syncing && Date.now() - lastSync < ageMs

/**
 * Brings every account's name, skin and capes up to date with Microsoft (a changed username
 * shows without signing in again). Runs when Vanta opens and when its window gets focus.
 */
export function syncProfiles(maxAgeMs = 0): Promise<void> {
  if (syncing) return syncing
  if (Date.now() - lastSync < maxAgeMs) return Promise.resolve()
  lastSync = Date.now()
  syncing = (async () => {
    const before = JSON.stringify(getAccounts())
    for (const a of [...load().accounts]) {
      if (a.needsReauth) continue
      await refreshProfile(a.id).catch((e) => log.warn(`could not update ${a.name}: ${e instanceof Error ? e.message : e}`))
    }
    if (JSON.stringify(getAccounts()) !== before) {
      log.info('account names, skins or capes changed: updated')
      emit('accounts', null)
    }
  })().finally(() => (syncing = undefined))
  return syncing
}

/** The Xbox side of an account (gamertag and XUID), to compare with the account Bedrock uses. */
export async function xboxOf(id: string): Promise<{ xuid?: string; gamertag?: string }> {
  const a = load().accounts.find((x) => x.id === id)
  if (!a) return {}
  if (a.xuid && a.gamertag) return { xuid: a.xuid, gamertag: a.gamertag }
  const clientId = msaClientId()
  if (!clientId || a.needsReauth) return {}
  const ms = await refreshMs(clientId, a.msRefreshToken)
  a.msRefreshToken = ms.refreshToken
  save()
  Object.assign(a, await xboxIdentity(ms.accessToken))
  save()
  return { xuid: a.xuid, gamertag: a.gamertag }
}

/** Re-reads the profile (after a skin or cape change). */
export async function refreshProfile(id: string): Promise<Account> {
  const sess = await getSession(id)
  const profile = await getProfile(sess.accessToken)
  const a = load().accounts.find((x) => x.id === id)
  if (!a) throw new AuthError('This account was removed.', 'missing')
  if (profile) {
    a.profile = profile
    a.name = profile.name
    save()
  }
  return toPublic(a)
}
