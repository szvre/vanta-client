import { app } from 'electron'
import type { GameSession, SocialChatMessage, SocialFriend, SocialState } from '@shared/types'
import { emit, toast } from '../core/events'
import { logger, errorText } from '../core/log'
import { getAccounts, getSession, refreshProfile } from '../auth/accounts'
import { getSettings, onSettingsChange, updateSettings } from '../settings'
import { getInstance } from '../instances/store'
import { bedrockRunning } from '../bedrock'
import { certificate, certificateProof, profileByName, signedProfile } from './proof'

const log = logger('social')

/** The Vanta online service, unless it is switched off in Settings. Everything that goes online asks here. */
export function serviceUrl(): string | undefined {
  return getSettings().online ? address() : undefined
}

/** Its address: Settings, else the build's MAIN_VITE_SERVICE_URL, else none. */
function address(): string | undefined {
  const fromSettings = getSettings().serviceUrl?.trim()
  const built = (import.meta as { env?: Record<string, string> }).env?.MAIN_VITE_SERVICE_URL
  // a development run can point at a local test service
  const dev = !app.isPackaged ? process.env['VANTA_SERVICE_URL']?.trim() : undefined
  const url = dev || fromSettings || built?.trim() || process.env['VANTA_SERVICE_URL']?.trim()
  return url ? url.replace(/\/+$/, '') : undefined
}

let state: SocialState = { connection: 'off', friends: [], incoming: [], outgoing: [] }
let token: string | undefined
let tokenFor: string | undefined
let abort: AbortController | undefined
let retry: ReturnType<typeof setTimeout> | undefined
let retryMs = 2000
let generation = 0
const games = new Map<string, { name: string; version: string; server?: string; running: boolean }>()
let bedrockOn = false
let bedrockTimer: ReturnType<typeof setInterval> | undefined

function publish(patch: Partial<SocialState>): void {
  state = { ...state, ...patch }
  emit('social', state)
}

export function socialState(): SocialState {
  return state
}

const OFF = 'The Vanta online service is switched off (Settings → Accounts → Advanced).'

/** even: also while the service is switched off (only to delete what it has stored) */
async function call<T>(path: string, body?: unknown, even = false): Promise<T> {
  const url = even ? address() : serviceUrl()
  if (!url) throw new Error(address() ? OFF : 'The Vanta online service is not set up.')
  const res = await fetch(url + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body ?? {}),
    signal: AbortSignal.timeout(20000)
  })
  const data = (await res.json().catch(() => ({}))) as { error?: string }
  if (res.status === 401 && token) {
    token = undefined
    void reconnect(true)
  }
  if (!res.ok) throw new Error(data.error ?? `The Vanta service answered ${res.status}`)
  return data as T
}

/** Proves who we are with what Mojang signed for this account, and gets a service session token. */
async function signIn(accountId: string, gen: number, even = false): Promise<void> {
  const url = address()!
  if (!app.isPackaged && process.env['VANTA_SOCIAL_DEV'] === '1') {
    // local tests only: the service must also run with VANTA_DEV_AUTH=1 on this machine
    const a = getAccounts().accounts.find((x) => x.id === accountId)
    const r = await fetch(url + '/v1/auth/dev', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uuid: accountId, name: a?.name ?? process.env['VANTA_SOCIAL_DEV_NAME'] ?? 'Dev' }) })
    if (!r.ok) throw new Error(`dev sign-in failed (${r.status})`)
    token = ((await r.json()) as { token: string }).token
    tokenFor = accountId
    return
  }
  // the service checks the name with Mojang, so a changed username has to be known first
  await refreshProfile(accountId).catch(() => undefined)
  const session = await getSession(accountId)
  const [cert, profile] = await Promise.all([certificate(session.accessToken), signedProfile(session.uuid)])
  const { serverId } = await call<{ serverId: string }>('/v1/auth/challenge', undefined, even)
  const r = await call<{ token: string }>('/v1/auth/verify', { name: session.name, serverId, profile, certificate: certificateProof(cert, serverId) }, even)
  if (gen !== generation) return // another account was picked meanwhile
  token = r.token
  tokenFor = accountId
}

function activeAccount(): string | undefined {
  // development only: a fake identity for testing against a local service started with VANTA_DEV_AUTH=1
  const devId = !app.isPackaged && process.env['VANTA_SOCIAL_DEV'] === '1' ? process.env['VANTA_SOCIAL_DEV_UUID'] : undefined
  return getAccounts().activeId ?? devId
}

/** (Re)connects for the active account. Safe to call any time; it settles on the current state. */
export async function reconnect(force = false, renewed = false): Promise<void> {
  const url = serviceUrl()
  const accountId = activeAccount()
  clearTimeout(retry)
  if (!url || !accountId) {
    generation++ // a sign-in still under way must not count any more
    abort?.abort()
    token = undefined
    const disabled = !url && !!address()
    publish({ connection: disabled ? 'disabled' : !url ? 'unconfigured' : 'no-account', friends: [], incoming: [], outgoing: [], me: undefined, error: disabled ? OFF : undefined })
    return
  }
  if (!force && tokenFor === accountId && abort && !abort.signal.aborted && state.connection === 'online') return
  abort?.abort()
  const gen = ++generation
  const ctrl = new AbortController()
  abort = ctrl
  publish({ connection: 'connecting', error: undefined })
  try {
    if (!token || tokenFor !== accountId) await signIn(accountId, gen)
    if (gen !== generation) return
    const res = await fetch(url + '/v1/events', { headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' }, signal: ctrl.signal })
    if (res.status === 401) {
      // the service restarted and forgot the session: prove who we are again at once (once; then the normal waits apply)
      token = undefined
      if (!renewed) return void reconnect(true, true)
      throw new Error('session expired')
    }
    if (!res.ok || !res.body) throw new Error(`The Vanta service answered ${res.status}`)
    retryMs = 2000
    void sendStatus()
    const reader = res.body.getReader()
    const dec = new TextDecoder()
    let buf = ''
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buf += dec.decode(value, { stream: true })
      let i: number
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const chunk = buf.slice(0, i)
        buf = buf.slice(i + 2)
        const ev = /^event: (.+)$/m.exec(chunk)?.[1]
        const data = /^data: (.*)$/m.exec(chunk)?.[1]
        if (ev && data) onEvent(ev, JSON.parse(data))
      }
    }
    throw new Error('connection closed')
  } catch (e) {
    if (ctrl.signal.aborted || gen !== generation) return
    const msg = errorText(e)
    log.warn(`online service: ${msg}`)
    publish({ connection: 'error', error: friendly(msg) })
    retry = setTimeout(() => void reconnect(), retryMs)
    retryMs = Math.min(retryMs * 2, 60000)
  }
}

function friendly(msg: string): string {
  if (/fetch failed|ENOTFOUND|ECONNREFUSED|timed? ?out|50[234]/i.test(msg)) return "Can't reach the Vanta online service. Trying again…"
  if (/no client ID|not configured|approved|Microsoft|Minecraft|session/i.test(msg)) return `Your Minecraft sign-in is needed for friends: ${msg}`
  return msg
}

/** Join-code hosting (p2p) uses the same signed-in connection to pass its handshake. */
export interface P2PSignal {
  from: string
  fromName: string
  sid: string
  data: unknown
}
const onlineListeners: (() => void)[] = []
/** Runs every time the connection to the service is up (again). */
export function onSocialOnline(cb: () => void): void {
  onlineListeners.push(cb)
}
const p2pListeners: ((s: P2PSignal) => void)[] = []
export function onP2PSignal(cb: (s: P2PSignal) => void): void {
  p2pListeners.push(cb)
}
export async function p2pCall<T>(path: string, body?: unknown): Promise<T> {
  if (!getSettings().online) throw new Error(OFF)
  if (state.connection !== 'online') {
    void reconnect()
    throw new Error('Sign in to Vanta with your Microsoft account first (the Friends page shows the connection).')
  }
  return call<T>(path, body)
}

function onEvent(ev: string, data: unknown): void {
  if (ev === 'p2p') {
    for (const l of p2pListeners) l(data as P2PSignal)
    return
  }
  if (ev === 'state') {
    const s = data as Pick<SocialState, 'me' | 'friends' | 'incoming' | 'outgoing'>
    const before = new Set(state.incoming.map((x) => x.uuid))
    publish({ connection: 'online', error: undefined, ...s, friends: sortFriends(s.friends) })
    for (const l of onlineListeners) l()
    for (const r of s.incoming) if (!before.has(r.uuid) && state.connection === 'online') toast('info', 'Friend request', `${r.name} wants to be friends`)
  } else if (ev === 'presence') {
    const p = data as SocialFriend
    const old = state.friends.find((f) => f.uuid === p.uuid)
    if (!old) return
    publish({ friends: sortFriends(state.friends.map((f) => (f.uuid === p.uuid ? p : f))) })
    if (!old.online && p.online && getSettings().notifications) toast('info', `${p.name} is online`)
  } else if (ev === 'message') {
    const m = data as SocialChatMessage
    emit('socialMessage', m)
    const me = state.me?.uuid
    if (m.from !== me) {
      const f = state.friends.find((x) => x.uuid === m.from)
      if (f && openChat !== m.from) {
        publish({ friends: state.friends.map((x) => (x.uuid === m.from ? { ...x, unread: (x.unread ?? 0) + 1 } : x)) })
        if (getSettings().notifications) toast('info', f.name, m.text.length > 90 ? m.text.slice(0, 90) + '…' : m.text)
      }
    }
  }
}

function sortFriends(list: SocialFriend[]): SocialFriend[] {
  return [...list].sort((a, b) => Number(b.online) - Number(a.online) || (a.state === 'playing' ? -1 : 0) - (b.state === 'playing' ? -1 : 0) || a.name.localeCompare(b.name))
}

// ---------------------------------------------------------------- status

async function sendStatus(): Promise<void> {
  if (!token || state.connection === 'off') return
  const playing = [...games.values()].find((g) => g.running)
  const body = playing
    ? { state: 'playing', game: `${playing.name} · Java ${playing.version}`, server: playing.server }
    : bedrockOn
      ? { state: 'playing', game: 'Bedrock Edition' }
      : { state: 'online' }
  await call('/v1/status', body).catch((e) => log.warn(`status: ${errorText(e)}`))
}

/** Called by the launcher whenever a Java game session changes. */
export function onGameSession(s: GameSession, server?: string): void {
  const running = ['launching', 'running'].includes(s.status)
  let g = games.get(s.instanceId)
  if (!g) {
    try {
      const inst = getInstance(s.instanceId)
      g = { name: inst.name, version: inst.mcVersion, running }
    } catch {
      g = { name: s.instanceId, version: '', running }
    }
    games.set(s.instanceId, g)
  }
  const changed = g.running !== running || (server !== undefined && server !== g.server)
  g.running = running
  if (server !== undefined) g.server = server || undefined
  if (!running) g.server = undefined
  if (changed) void sendStatus()
}

export function startSocial(): void {
  void reconnect()
  onSettingsChange((s, prev) => {
    if (s.online !== prev.online) void reconnect(true)
  })
  bedrockTimer = setInterval(async () => {
    if (state.connection !== 'online') return
    const on = (await bedrockRunning()).running
    if (on !== bedrockOn) {
      bedrockOn = on
      void sendStatus()
    }
  }, 15000)
  app.on('before-quit', () => {
    clearInterval(bedrockTimer)
    abort?.abort()
  })
}

// ---------------------------------------------------------------- actions

let openChat: string | undefined

export async function addFriend(name: string): Promise<{ status: string }> {
  const clean = name.trim()
  if (!/^[A-Za-z0-9_]{1,16}$/.test(clean)) throw new Error("That isn't a valid Minecraft username")
  return call('/v1/friends/request', { name: clean, profile: await profileByName(clean) })
}
export async function respondFriend(uuid: string, accept: boolean): Promise<void> {
  await call(accept ? '/v1/friends/accept' : '/v1/friends/decline', { uuid })
}
export async function removeFriend(uuid: string): Promise<void> {
  await call('/v1/friends/remove', { uuid })
}
export async function sendMessage(to: string, text: string): Promise<SocialChatMessage> {
  return call('/v1/messages/send', { to, text })
}
export async function chatHistory(withUuid: string): Promise<SocialChatMessage[]> {
  openChat = withUuid
  const r = await call<{ messages: SocialChatMessage[] }>('/v1/messages/history', { with: withUuid })
  await call('/v1/messages/read', { with: withUuid }).catch(() => undefined)
  publish({ friends: state.friends.map((f) => (f.uuid === withUuid ? { ...f, unread: 0 } : f)) })
  return r.messages
}
export function closeChat(): void {
  openChat = undefined
}
export async function markRead(withUuid: string): Promise<void> {
  await call('/v1/messages/read', { with: withUuid }).catch(() => undefined)
  publish({ friends: state.friends.map((f) => (f.uuid === withUuid ? { ...f, unread: 0 } : f)) })
}
/** Deletes what the service has stored about the active account. It is switched off first, or Vanta would sign up again at once. */
export async function deleteOnlineData(): Promise<void> {
  const accountId = activeAccount()
  if (!accountId) throw new Error('Add the Minecraft account first whose data you want to delete.')
  if (!address()) throw new Error('The Vanta online service is not set up.')
  updateSettings({ online: false })
  await reconnect(true)
  await signIn(accountId, generation, true)
  try {
    await call('/v1/account/delete', { confirm: true }, true)
  } finally {
    token = undefined
    tokenFor = undefined
  }
  log.info('online data deleted')
}
export async function socialSettings(patch: { badge?: boolean; shareServer?: boolean }): Promise<void> {
  const s = await call<{ badge: boolean; shareServer: boolean }>('/v1/settings', patch)
  if (state.me) publish({ me: { ...state.me, settings: s } })
}
