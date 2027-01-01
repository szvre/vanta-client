import { BrowserWindow, ipcMain } from 'electron'
import { createServer, connect, type Server, type Socket } from 'net'
import { randomUUID } from 'crypto'
import { join as pathJoin } from 'path'
import type { P2PState } from '@shared/types'
import { emit, toast } from '../core/events'
import { logger, errorText } from '../core/log'
import { devServer, mainWindow } from '../core/windows'
import { p2pCall, onP2PSignal, onSocialOnline } from '../social'
import { pingServer } from '../servers'
import { setTunnelActive } from '../performance/quiet'

/**
 * Join codes, like Essential's world hosting: anyone with Vanta can join a server hosted on
 * another player's PC with a short code, without port forwarding. The two Vantas make a direct
 * WebRTC connection (ICE with public STUN servers finds a path through both routers); the
 * Vanta online service only passes the connection handshake. Each Minecraft TCP connection
 * becomes one reliable data channel. Game traffic never goes through Vanta's servers.
 *
 * WebRTC lives in Chromium, so a hidden window does the WebRTC part and this file does TCP.
 */
const log = logger('p2p')

type Msg =
  | { t: 'host-offer'; sid: string; from: string; sdp: string }
  | { t: 'answer'; sid: string; sdp: string }
  | { t: 'join'; sid: string }
  | { t: 'remote-answer'; sid: string; sdp: string }
  | { t: 'offer-ready'; sid: string; sdp: string }
  | { t: 'answer-ready'; sid: string; to: string; sdp: string }
  | { t: 'newch'; sid: string; ch: string }
  | { t: 'chopen'; sid: string; ch: string }
  | { t: 'data'; sid: string; ch: string; b: Uint8Array }
  | { t: 'close'; sid: string; ch: string }
  | { t: 'pause' | 'resume'; sid: string; ch: string }
  | { t: 'peer'; sid: string; state: string }
  | { t: 'end'; sid: string }

let worker: BrowserWindow | undefined
let workerReady: Promise<void> | undefined

// hosting
let hosting: { code: string; port: number; name: string; version: string } | undefined
// sid -> host-side sockets by channel
const hostSockets = new Map<string, Map<string, Socket>>()

// joining
interface Joined {
  sid: string
  code: string
  server: Server
  localPort: number
  sockets: Map<string, Socket>
  pending: Map<string, Buffer[]>
  /** channels waiting for the connection to the host */
  waiting: Set<string>
  state: string
  n: number
  dialing?: Promise<boolean>
}
let joined: Joined | undefined

/** This launcher joined its own server: Minecraft connects straight to it. */
let ownJoin = false

const MAX_CONNECTIONS = 8
const MAX_GUESTS = 64

let state: P2PState = { hosting: undefined, joined: undefined, players: 0 }
function publish(patch: Partial<P2PState>): void {
  state = { ...state, ...patch }
  setTunnelActive(!!joined || hostSockets.size > 0)
  emit('p2p', state)
}
export function p2pState(): P2PState {
  return state
}

// ---------------------------------------------------------------- worker window

function ensureWorker(): Promise<void> {
  if (worker && !worker.isDestroyed() && workerReady) return workerReady
  worker = new BrowserWindow({
    show: false,
    width: 10,
    height: 10,
    skipTaskbar: true,
    webPreferences: { preload: pathJoin(__dirname, '../preload/index.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false }
  })
  const w = worker
  workerReady = new Promise<void>((resolve) => w.webContents.once('did-finish-load', () => resolve()))
  if (devServer()) void w.loadURL(devServer() + '#p2p')
  else void w.loadFile(pathJoin(__dirname, '../renderer/index.html'), { hash: 'p2p' })
  w.on('closed', () => {
    worker = undefined
    workerReady = undefined
  })
  return workerReady
}

function toWorker(m: Msg): void {
  if (worker && !worker.isDestroyed()) worker.webContents.send('vanta:p2p', m)
}

ipcMain.on('vanta:p2p', (e, m: Msg) => {
  if (!worker || e.sender !== worker.webContents) return // only the worker may talk here
  void fromWorker(m).catch((err) => log.warn(`worker message: ${errorText(err)}`))
})

async function fromWorker(m: Msg): Promise<void> {
  switch (m.t) {
    case 'offer-ready':
      if (joined?.sid === m.sid) await p2pCall('/v1/p2p/signal', { code: joined.code, sid: m.sid, data: { type: 'offer', sdp: m.sdp } })
      break
    case 'answer-ready':
      await p2pCall('/v1/p2p/signal', { sid: m.sid, data: { type: 'answer', sdp: m.sdp } })
      break
    case 'chopen': {
      if (joined && joined.sid === m.sid) {
        // joiner: our channel is open; send what the game already wrote
        const buf = joined.pending.get(m.ch)
        joined.pending.delete(m.ch)
        for (const b of buf ?? []) toWorker({ t: 'data', sid: m.sid, ch: m.ch, b })
      } else if (hosting) {
        // host: a joiner opened a channel = one Minecraft connection; connect it to our server
        const map = hostSockets.get(m.sid) ?? new Map<string, Socket>()
        // Minecraft needs one connection (two while the server list asks): a guest can't flood the server with them
        if (map.size >= MAX_CONNECTIONS || (!hostSockets.has(m.sid) && hostSockets.size >= MAX_GUESTS)) {
          toWorker({ t: 'close', sid: m.sid, ch: m.ch })
          break
        }
        hostSockets.set(m.sid, map)
        const sock = connect({ host: '127.0.0.1', port: hosting.port })
        sock.setNoDelay(true)
        map.set(m.ch, sock)
        sock.on('data', (b: Buffer) => toWorker({ t: 'data', sid: m.sid, ch: m.ch, b }))
        const done = (): void => {
          map.delete(m.ch)
          toWorker({ t: 'close', sid: m.sid, ch: m.ch })
          countPlayers()
        }
        sock.on('close', done)
        sock.on('error', () => sock.destroy())
        countPlayers()
      }
      break
    }
    case 'data': {
      const sock = joined?.sid === m.sid ? joined.sockets.get(m.ch) : hostSockets.get(m.sid)?.get(m.ch)
      sock?.write(Buffer.from(m.b))
      break
    }
    case 'close': {
      const sock = joined?.sid === m.sid ? joined.sockets.get(m.ch) : hostSockets.get(m.sid)?.get(m.ch)
      sock?.end()
      break
    }
    case 'pause':
    case 'resume': {
      const sock = joined?.sid === m.sid ? joined.sockets.get(m.ch) : hostSockets.get(m.sid)?.get(m.ch)
      if (m.t === 'pause') sock?.pause()
      else sock?.resume()
      break
    }
    case 'peer':
      if (joined?.sid === m.sid) {
        const j = joined
        const was = j.state
        j.state = m.state
        log.info(`join ${j.code}: connection ${m.state}`)
        publish({ joined: { ...state.joined!, state: m.state === 'connected' ? 'connected' : 'connecting' } })
        if (m.state === 'connected') openWaiting(j)
        // the direct connection dropped (router, Wi-Fi, the host's launcher): connect again by itself
        else if ((m.state === 'failed' || m.state === 'closed') && was !== 'connecting') redial(j)
      } else if (hostSockets.has(m.sid) || m.state === 'connected' || m.state === 'failed') log.info(`guest connection ${m.sid.slice(0, 8)}: ${m.state}`)
      if (m.state === 'failed' || m.state === 'closed') {
        for (const s of hostSockets.get(m.sid)?.values() ?? []) s.destroy()
        hostSockets.delete(m.sid)
        if (joined?.sid !== m.sid) toWorker({ t: 'end', sid: m.sid }) // or failed guests would pile up
        countPlayers()
      }
      break
  }
}

function countPlayers(): void {
  let n = 0
  for (const m of hostSockets.values()) n += m.size
  publish({ players: n })
}

// ---------------------------------------------------------------- signals from the service

onP2PSignal((ev) => {
  const d = ev.data as { type?: string; sdp?: string }
  if (d?.type === 'offer' && typeof d.sdp === 'string') {
    if (!hosting) return
    void ensureWorker().then(() => toWorker({ t: 'host-offer', sid: ev.sid, from: ev.from, sdp: d.sdp! }))
    log.info(`join request from ${ev.fromName || ev.from}`)
  } else if (d?.type === 'answer' && typeof d.sdp === 'string' && joined?.sid === ev.sid) {
    toWorker({ t: 'remote-answer', sid: ev.sid, sdp: d.sdp })
  }
})

// ---------------------------------------------------------------- hosting

export async function startHosting(port: number, name: string, version: string): Promise<string> {
  const r = await p2pCall<{ code: string }>('/v1/p2p/host', { name, version })
  hosting = { code: r.code, port, name, version }
  log.info(`hosting "${name}" (${version}, port ${port}) with code ${r.code}`)
  await ensureWorker()
  publish({ hosting: { code: r.code, name, version } })
  return r.code
}

export async function stopHosting(): Promise<void> {
  if (!hosting) return
  hosting = undefined
  for (const [sid, m] of hostSockets) {
    for (const s of m.values()) s.destroy()
    toWorker({ t: 'end', sid })
  }
  hostSockets.clear()
  publish({ hosting: undefined, players: 0 })
  await p2pCall('/v1/p2p/unhost', {}).catch(() => undefined)
  if (!mainWindow()) closeIdleWorker()
}

// The service keeps codes in memory only, so after it restarts or the connection drops, the host
// registers again (with the same code when the service allows it).
onSocialOnline(() => {
  const h = hosting
  if (!h) return
  void p2pCall<{ code: string }>('/v1/p2p/host', { name: h.name, version: h.version, code: h.code })
    .then((r) => {
      if (hosting !== h) return
      if (r.code !== h.code) log.info(`the join code changed to ${r.code}`)
      h.code = r.code
      publish({ hosting: { code: r.code, name: h.name, version: h.version } })
    })
    .catch((e) => log.warn(`could not renew the join code: ${errorText(e)}`))
})

export function isHostingPort(port: number): boolean {
  return hosting?.port === port
}

// ---------------------------------------------------------------- joining

export async function lookup(code: string): Promise<{ name: string; version: string; host: string }> {
  const r = await p2pCall<{ name: string; version: string; host: string }>('/v1/p2p/lookup', { code: cleanCode(code) })
  // typed in by the host's launcher: nothing but a version may reach the installer
  if (!/^[0-9A-Za-z][0-9A-Za-z.\-]{0,23}$/.test(String(r.version))) throw new Error('That server sent an unknown Minecraft version.')
  return { name: String(r.name).slice(0, 48), version: r.version, host: String(r.host).slice(0, 16) }
}

function cleanCode(code: string): string {
  return String(code).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)
}

/** Opens a data channel for every Minecraft connection that came in before the host was reachable. */
function openWaiting(j: Joined): void {
  for (const ch of j.waiting) toWorker({ t: 'newch', sid: j.sid, ch })
  j.waiting.clear()
}

/** One or more attempts at a direct connection to the host. Resolves true once connected. */
function dial(j: Joined, tries: number): Promise<boolean> {
  j.dialing ??= (async () => {
    for (let n = 1; n <= tries && joined === j; n++) {
      toWorker({ t: 'end', sid: j.sid })
      j.sid = randomUUID()
      j.state = 'connecting'
      log.info(`join ${j.code}: connecting to the host (try ${n})`)
      toWorker({ t: 'join', sid: j.sid })
      for (let i = 0; i < 48 && joined === j; i++) {
        await new Promise((r) => setTimeout(r, 250))
        if ((j.state as string) === 'connected') return true
        if (j.state === 'failed') break
      }
    }
    return false
  })().finally(() => (j.dialing = undefined))
  return j.dialing
}

function redial(j: Joined): void {
  if (joined !== j || j.dialing) return
  for (const s of j.sockets.values()) s.destroy() // Minecraft shows its own "disconnected" screen
  void dial(j, 4).then((ok) => {
    if (joined !== j) return
    log.info(`join ${j.code}: ${ok ? 'connected again' : 'could not reconnect'}`)
    if (ok) return
    void leave()
    toast('error', 'Lost the connection to the host', 'Enter the code again to rejoin.')
  })
}

/**
 * Connects to the host behind a code. Returns a local address ("127.0.0.1:port") for the game at once;
 * `ready` settles when their Minecraft server answers through the connection, or can't be reached.
 */
export async function join(code: string): Promise<{ address: string; ready: Promise<void> }> {
  await leave()
  const c = cleanCode(code)
  // your own server: there is nothing to connect, Minecraft can go straight to it
  if (hosting?.code === c) {
    const address = `127.0.0.1:${hosting.port}`
    ownJoin = true
    publish({ joined: { code: c, address, state: 'connected' } })
    return { address, ready: Promise.resolve() }
  }
  await ensureWorker()
  const j: Joined = { sid: randomUUID(), code: c, server: createServer(), localPort: 0, sockets: new Map(), pending: new Map(), waiting: new Set(), state: 'connecting', n: 0 }
  joined = j
  j.server.on('connection', (sock) => {
    const ch = `c${++j.n}`
    sock.setNoDelay(true)
    j.sockets.set(ch, sock)
    j.pending.set(ch, [])
    if (j.state === 'connected') toWorker({ t: 'newch', sid: j.sid, ch })
    else j.waiting.add(ch)
    sock.on('data', (b: Buffer) => {
      const pend = j.pending.get(ch)
      if (pend) pend.push(b)
      else toWorker({ t: 'data', sid: j.sid, ch, b })
    })
    sock.on('close', () => {
      j.sockets.delete(ch)
      j.pending.delete(ch)
      j.waiting.delete(ch)
      toWorker({ t: 'close', sid: j.sid, ch })
    })
    sock.on('error', () => sock.destroy())
  })
  await new Promise<void>((resolve, reject) => {
    j.server.once('error', reject)
    j.server.listen(0, '127.0.0.1', () => resolve())
  })
  const addr = j.server.address()
  j.localPort = typeof addr === 'object' && addr ? addr.port : 0
  const address = `127.0.0.1:${j.localPort}`
  publish({ joined: { code: c, address, state: 'connecting' } })
  return { address, ready: reach(j, address) }
}

async function reach(j: Joined, address: string): Promise<void> {
  if (!(await dial(j, 3))) {
    if (joined !== j) throw new Error('Cancelled')
    await leave()
    throw new Error(
      "Couldn't make a direct connection to the host. Both networks need to allow peer-to-peer (most home Wi-Fi does; some school, work or mobile networks block it). The host can turn on a playit.gg address for you instead."
    )
  }
  // "connected" so far only means the two launchers found each other: ask the server itself
  let st = await pingServer(address, 6000)
  if (!st.online) st = await pingServer(address, 6000)
  if (joined !== j) throw new Error('Cancelled')
  if (!st.online) {
    await leave()
    throw new Error("Reached your friend's PC, but their Minecraft server didn't answer. Ask them to check that it is running, then try again.")
  }
  log.info(`join ${j.code}: server answers (${st.version ?? 'unknown version'}) at ${address}`)
}

/** The launcher's window closed: the hidden one must not keep Vanta running when nobody needs it. */
export function closeIdleWorker(): void {
  if (!hosting && !joined && worker && !worker.isDestroyed()) worker.destroy()
}

/** The instance the open connection is for. */
let game: string | undefined
export function useFor(instanceId: string): void {
  game = instanceId
}

/** Minecraft was closed (or crashed): nobody uses the connection any more. */
export function gameClosed(instanceId: string): void {
  if (game !== instanceId || !state.joined) return
  log.info(`join ${state.joined.code}: the game was closed, so the connection is too`)
  void leave()
}

export async function leave(): Promise<void> {
  game = undefined
  if (ownJoin) {
    ownJoin = false
    publish({ joined: undefined })
  }
  const j = joined
  if (!j) return
  joined = undefined
  for (const s of j.sockets.values()) s.destroy()
  j.server.close()
  toWorker({ t: 'end', sid: j.sid })
  publish({ joined: undefined })
  if (!mainWindow()) closeIdleWorker()
}
