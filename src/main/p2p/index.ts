import { BrowserWindow, ipcMain } from 'electron'
import { createServer, connect, type Server, type Socket } from 'net'
import { randomUUID } from 'crypto'
import { join as pathJoin } from 'path'
import type { P2PState } from '@shared/types'
import { emit } from '../core/events'
import { logger, errorText } from '../core/log'
import { p2pCall, onP2PSignal } from '../social'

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
  state: string
  n: number
}
let joined: Joined | undefined

let state: P2PState = { hosting: undefined, joined: undefined, players: 0 }
function publish(patch: Partial<P2PState>): void {
  state = { ...state, ...patch }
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
  if (process.env['ELECTRON_RENDERER_URL']) void w.loadURL(process.env['ELECTRON_RENDERER_URL'] + '#p2p')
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
    case 'peer':
      if (joined?.sid === m.sid) {
        joined.state = m.state
        publish({ joined: { ...state.joined!, state: m.state } })
      }
      if (m.state === 'failed' || m.state === 'closed') {
        for (const s of hostSockets.get(m.sid)?.values() ?? []) s.destroy()
        hostSockets.delete(m.sid)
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
}

export function isHostingPort(port: number): boolean {
  return hosting?.port === port
}

// ---------------------------------------------------------------- joining

export async function lookup(code: string): Promise<{ name: string; version: string; host: string }> {
  return p2pCall('/v1/p2p/lookup', { code: cleanCode(code) })
}

function cleanCode(code: string): string {
  return String(code).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)
}

/** Connects to the host behind a code; returns a local address ("127.0.0.1:port") for the game. */
export async function join(code: string): Promise<string> {
  await leave()
  const c = cleanCode(code)
  await lookup(c)
  await ensureWorker()
  const sid = randomUUID()
  const j: Joined = { sid, code: c, server: createServer(), localPort: 0, sockets: new Map(), pending: new Map(), state: 'connecting', n: 0 }
  joined = j
  j.server.on('connection', (sock) => {
    const ch = `c${++j.n}`
    sock.setNoDelay(true)
    j.sockets.set(ch, sock)
    j.pending.set(ch, [])
    toWorker({ t: 'newch', sid, ch })
    sock.on('data', (b: Buffer) => {
      const pend = j.pending.get(ch)
      if (pend) pend.push(b)
      else toWorker({ t: 'data', sid, ch, b })
    })
    sock.on('close', () => {
      j.sockets.delete(ch)
      toWorker({ t: 'close', sid, ch })
    })
    sock.on('error', () => sock.destroy())
  })
  await new Promise<void>((resolve, reject) => {
    j.server.once('error', reject)
    j.server.listen(0, '127.0.0.1', () => resolve())
  })
  const addr = j.server.address()
  j.localPort = typeof addr === 'object' && addr ? addr.port : 0
  publish({ joined: { code: c, address: `127.0.0.1:${j.localPort}`, state: 'connecting' } })
  toWorker({ t: 'join', sid })
  // wait for the direct connection (or give a clear error)
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 250))
    if (joined !== j) throw new Error('Cancelled')
    if (j.state === 'connected') return `127.0.0.1:${j.localPort}`
    if (j.state === 'failed') break
  }
  await leave()
  throw new Error(
    "Couldn't make a direct connection to the host. Both networks need to allow peer-to-peer (most home Wi-Fi does; some school, work or mobile networks block it). The host can also open their port instead."
  )
}

export async function leave(): Promise<void> {
  const j = joined
  if (!j) return
  joined = undefined
  for (const s of j.sockets.values()) s.destroy()
  j.server.close()
  toWorker({ t: 'end', sid: j.sid })
  publish({ joined: undefined })
}
