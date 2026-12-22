// Vanta online service: Minecraft-verified sign-in, friends, chat, online status and the
// "who plays on Vanta" lookup used for the tab-list badge.
//
// No dependencies (Node 20+). Clients talk to it with JSON over HTTPS and receive live events
// over Server-Sent Events. Identity is proven the same way Minecraft servers do it: the client
// calls Mojang's session "join" with a one-time serverId from us, then we ask Mojang "hasJoined".
//
//   PORT              port to listen on (default 8787)
//   DATA_DIR          where data.json is kept (default ./data)
//   VANTA_DEV_AUTH=1  allow /v1/auth/dev (no Mojang check). For local tests only: refused unless
//                     the request comes from this machine.

import { createServer } from 'node:http'
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { connect } from 'node:net'

const PORT = Number(process.env.PORT || 8787)
const DATA_DIR = process.env.DATA_DIR || join(process.cwd(), 'data')
const DEV_AUTH = process.env.VANTA_DEV_AUTH === '1'
const MOJANG_SESSION = process.env.MOJANG_SESSION || 'https://sessionserver.mojang.com'
const MOJANG_API = process.env.MOJANG_API || 'https://api.mojang.com'
const SESSION_DAYS = 30
const MAX_HISTORY = 200
const MAX_TEXT = 500
const MAX_FRIENDS = 200

// ---------------------------------------------------------------- storage

// Storage: Postgres when DATABASE_URL is set (hosts with no lasting disk, e.g. Render's free tier),
// otherwise data.json in DATA_DIR. Everything is kept in memory; in Postgres each player, chat
// and session is its own row and only rows that changed are written, so saving stays cheap
// however many players there are.
const DATABASE_URL = process.env.DATABASE_URL
const FILE = join(DATA_DIR, 'data.json')
let pg
/** @type {{ users: Record<string, any>, sessions: Record<string, {uuid: string, exp: number}>, chats: Record<string, any[]> }} */
let db = { users: {}, sessions: {}, chats: {} }
const dirty = { users: new Set(), chats: new Set(), sessions: new Set(), gone: new Set() }
if (DATABASE_URL) {
  const { default: pgLib } = await import('pg')
  pg = new pgLib.Pool({ connectionString: DATABASE_URL, ssl: /localhost|127\.0\.0\.1/.test(DATABASE_URL) ? false : { rejectUnauthorized: false }, max: 3, idleTimeoutMillis: 30000 })
  await pg.query(`CREATE TABLE IF NOT EXISTS vanta_users (uuid text PRIMARY KEY, data jsonb NOT NULL);
    CREATE TABLE IF NOT EXISTS vanta_chats (k text PRIMARY KEY, data jsonb NOT NULL);
    CREATE TABLE IF NOT EXISTS vanta_sessions (h text PRIMARY KEY, data jsonb NOT NULL)`)
  for (const r of (await pg.query('SELECT uuid, data FROM vanta_users')).rows) db.users[r.uuid] = r.data
  for (const r of (await pg.query('SELECT k, data FROM vanta_chats')).rows) db.chats[r.k] = r.data
  for (const r of (await pg.query('SELECT h, data FROM vanta_sessions')).rows) db.sessions[r.h] = r.data
  // move over data saved by the earlier one-document format
  const old = await pg.query('SELECT data FROM vanta_state WHERE id = 1').catch(() => ({ rows: [] }))
  if (old.rows[0]?.data && !Object.keys(db.users).length) {
    db = old.rows[0].data
    for (const k of Object.keys(db.users)) dirty.users.add(k)
    for (const k of Object.keys(db.chats)) dirty.chats.add(k)
    for (const k of Object.keys(db.sessions)) dirty.sessions.add(k)
  }
  console.log(`loaded ${Object.keys(db.users).length} players from the database`)
} else {
  mkdirSync(DATA_DIR, { recursive: true })
  if (existsSync(FILE)) db = JSON.parse(readFileSync(FILE, 'utf8'))
}
let saveTimer
let saving = Promise.resolve()
const pick = (set, from) => {
  const o = {}
  for (const k of set) if (from[k] !== undefined) o[k] = from[k]
  set.clear()
  return JSON.stringify(o)
}
function save() {
  if (saveTimer) return
  saveTimer = setTimeout(() => {
    saveTimer = undefined
    if (!pg) {
      for (const set of Object.values(dirty)) set.clear()
      writeFileSync(FILE + '.tmp', JSON.stringify(db))
      renameSync(FILE + '.tmp', FILE)
      return
    }
    const users = pick(dirty.users, db.users)
    const chats = pick(dirty.chats, db.chats)
    const sessions = pick(dirty.sessions, db.sessions)
    const gone = [...dirty.gone]
    dirty.gone.clear()
    saving = saving
      .then(async () => {
        if (users !== '{}') await pg.query('INSERT INTO vanta_users (uuid, data) SELECT key, value FROM jsonb_each($1::jsonb) ON CONFLICT (uuid) DO UPDATE SET data = EXCLUDED.data', [users])
        if (chats !== '{}') await pg.query('INSERT INTO vanta_chats (k, data) SELECT key, value FROM jsonb_each($1::jsonb) ON CONFLICT (k) DO UPDATE SET data = EXCLUDED.data', [chats])
        if (sessions !== '{}') await pg.query('INSERT INTO vanta_sessions (h, data) SELECT key, value FROM jsonb_each($1::jsonb) ON CONFLICT (h) DO UPDATE SET data = EXCLUDED.data', [sessions])
        if (gone.length) await pg.query('DELETE FROM vanta_sessions WHERE h = ANY($1)', [gone])
      })
      .catch((e) => console.error('save failed:', e.message))
  }, 1000)
}

const hash = (s) => createHash('sha256').update(s).digest('hex')
const dashed = (u) => u.replace(/-/g, '').toLowerCase().replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
const isUuid = (u) => typeof u === 'string' && /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i.test(u)
const chatKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`)

function user(uuid) {
  dirty.users.add(uuid)
  return (db.users[uuid] ??= { uuid, name: '', skinUrl: undefined, friends: [], incoming: [], outgoing: [], unread: {}, settings: { badge: true, shareServer: true }, lastSeen: 0 })
}

// ---------------------------------------------------------------- live connections

/** uuid -> Set of SSE responses */
const streams = new Map()
/** uuid -> { state, game, server, edition, since } */
const status = new Map()

/** uuid -> last heartbeat (the in-game client reports in every 30 s instead of keeping a stream open) */
const beats = new Map()
const BEAT_MS = 90000

/** join code -> host; WebRTC sessions (sid -> the two players). In memory: a restart just means hosting again. */
const p2pHosts = new Map()
const p2pSessions = new Map()
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
setInterval(() => {
  const old = Date.now() - 6 * 3600e3
  for (const [k, v] of p2pSessions) if (v.at < old) p2pSessions.delete(k)
}, 600e3).unref()

const online = (uuid) => (streams.get(uuid)?.size ?? 0) > 0 || Date.now() - (beats.get(uuid) ?? 0) < BEAT_MS

function send(uuid, event, data) {
  for (const res of streams.get(uuid) ?? []) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
}

function presenceOf(uuid, viewer) {
  const u = db.users[uuid]
  const st = status.get(uuid)
  const on = online(uuid)
  return {
    uuid,
    name: u?.name ?? '',
    skinUrl: u?.skinUrl,
    online: on,
    lastSeen: on ? Date.now() : (u?.lastSeen ?? 0),
    state: on ? (st?.state ?? 'online') : 'offline',
    game: on ? st?.game : undefined,
    server: on && u?.settings?.shareServer ? st?.server : undefined,
    unread: viewer ? (db.users[viewer]?.unread?.[uuid] ?? 0) : 0
  }
}

function snapshot(uuid) {
  const me = user(uuid)
  return {
    me: { uuid, name: me.name, settings: me.settings },
    friends: me.friends.map((f) => presenceOf(f, uuid)),
    incoming: me.incoming.map((f) => ({ uuid: f, name: db.users[f]?.name ?? '', skinUrl: db.users[f]?.skinUrl })),
    outgoing: me.outgoing.map((f) => ({ uuid: f, name: db.users[f]?.name ?? '', skinUrl: db.users[f]?.skinUrl }))
  }
}

function broadcastPresence(uuid) {
  for (const f of db.users[uuid]?.friends ?? []) send(f, 'presence', presenceOf(uuid, f))
}

// ---------------------------------------------------------------- Mojang lookups

async function mojangJson(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'vanta-online-service' }, signal: AbortSignal.timeout(8000) })
  if (r.status === 204 || r.status === 404) return undefined
  if (!r.ok) throw new Error(`Mojang answered ${r.status}`)
  return r.json()
}

async function skinOf(uuid) {
  try {
    const p = await mojangJson(`${MOJANG_SESSION}/session/minecraft/profile/${uuid.replace(/-/g, '')}`)
    const tex = p?.properties?.find((x) => x.name === 'textures')
    if (!tex) return undefined
    const t = JSON.parse(Buffer.from(tex.value, 'base64').toString('utf8'))
    const url = t?.textures?.SKIN?.url
    return typeof url === 'string' && url.startsWith('http://textures.minecraft.net/') ? url.replace('http://', 'https://') : url
  } catch {
    return undefined
  }
}

// ---------------------------------------------------------------- HTTP plumbing

const limits = new Map()
function limited(key, max, perMs) {
  const now = Date.now()
  const l = limits.get(key)
  if (!l || now - l.start > perMs) {
    limits.set(key, { start: now, n: 1 })
    return false
  }
  return ++l.n > max
}
setInterval(() => {
  for (const [uuid, t] of beats) {
    if (Date.now() - t < BEAT_MS) continue
    beats.delete(uuid)
    if (!online(uuid)) {
      status.delete(uuid)
      user(uuid).lastSeen = t
      save()
      broadcastPresence(uuid)
    }
  }
}, 30000).unref()

setInterval(() => {
  const now = Date.now()
  for (const [k, l] of limits) if (now - l.start > 600000) limits.delete(k)
  for (const [t, s] of Object.entries(db.sessions))
    if (s.exp < now) {
      delete db.sessions[t]
      dirty.gone.add(t)
    }
  if (dirty.gone.size) save()
}, 600000).unref()

function json(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(body))
}

async function body(req) {
  let size = 0
  const chunks = []
  for await (const c of req) {
    size += c.length
    if (size > 64 * 1024) throw Object.assign(new Error('Request too large'), { code: 413 })
    chunks.push(c)
  }
  if (!chunks.length) return {}
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw Object.assign(new Error('Bad JSON'), { code: 400 })
  }
}

function authed(req) {
  const m = /^Bearer ([A-Za-z0-9_-]{20,})$/.exec(req.headers.authorization ?? '')
  if (!m) return undefined
  const s = db.sessions[hash(m[1])]
  if (!s || s.exp < Date.now()) return undefined
  return s.uuid
}

/**
 * The caller's real address. Render's edge (Cloudflare) sets CF-Connecting-IP itself, so callers
 * can't fake it; the first X-Forwarded-For entry is whatever the caller sent, so it is never used.
 */
function ip(req) {
  const h = req.headers['cf-connecting-ip'] ?? req.headers['true-client-ip']
  return String((Array.isArray(h) ? h[0] : h) ?? req.socket.remoteAddress ?? '').trim()
}

function newSession(uuid) {
  const token = randomBytes(32).toString('base64url')
  db.sessions[hash(token)] = { uuid, exp: Date.now() + SESSION_DAYS * 864e5 }
  dirty.sessions.add(hash(token))
  save()
  return token
}

/** One-time serverIds handed out for the Mojang join check. */
const challenges = new Map()

// ---------------------------------------------------------------- routes

const routes = {
  'GET /health': async () => ({ ok: true }),
  // ---- peer-to-peer hosting: a join code points at a Vanta player hosting a server on their PC.
  // The service only passes the WebRTC handshake between the two Vantas; game traffic goes
  // directly between the players' PCs.
  'POST /v1/p2p/host': async (req, b, uuid) => {
    const name = String(b.name ?? 'Server').slice(0, 48)
    const version = String(b.version ?? '').slice(0, 24)
    let code = [...p2pHosts].find(([, h]) => h.uuid === uuid)?.[0]
    // a host coming back after a restart keeps its code, unless someone else has it now
    if (!code && /^[A-HJ-NP-Z2-9]{6}$/.test(String(b.code ?? '')) && !p2pHosts.has(b.code)) code = b.code
    if (!code) {
      do code = Array.from(randomBytes(6), (x) => CODE_CHARS[x % CODE_CHARS.length]).join('')
      while (p2pHosts.has(code))
    }
    p2pHosts.set(code, { uuid, name, version, at: Date.now() })
    return { code }
  },
  'POST /v1/p2p/unhost': async (req, b, uuid) => {
    for (const [c, h] of p2pHosts) if (h.uuid === uuid) p2pHosts.delete(c)
    return { ok: true }
  },
  'POST /v1/p2p/lookup': async (req, b, uuid) => {
    if (limited(`p2plookup:${uuid}`, 20, 60000)) throw Object.assign(new Error('Slow down'), { code: 429 })
    const h = p2pHosts.get(String(b.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, ''))
    if (!h || !online(h.uuid)) throw Object.assign(new Error('No server is using that code right now.'), { code: 404 })
    return { name: h.name, version: h.version, host: db.users[h.uuid]?.name ?? '' }
  },
  'POST /v1/p2p/signal': async (req, b, uuid) => {
    if (limited(`p2psig:${uuid}`, 120, 60000)) throw Object.assign(new Error('Slow down'), { code: 429 })
    const sid = String(b.sid ?? '').slice(0, 64)
    if (!/^[A-Za-z0-9-]{8,64}$/.test(sid)) throw Object.assign(new Error('Bad session'), { code: 400 })
    const data = b.data
    if (JSON.stringify(data ?? null).length > 32768) throw Object.assign(new Error('Too big'), { code: 413 })
    let to
    if (b.code) {
      // a joiner opening a session with the host behind a code
      const h = p2pHosts.get(String(b.code).toUpperCase())
      if (!h) throw Object.assign(new Error('No server is using that code right now.'), { code: 404 })
      to = h.uuid
      p2pSessions.set(sid, { a: uuid, b: to, at: Date.now() })
    } else {
      // replies only within a session the other side opened
      const ss = p2pSessions.get(sid)
      if (!ss || (ss.a !== uuid && ss.b !== uuid)) throw Object.assign(new Error('Unknown session'), { code: 404 })
      to = ss.a === uuid ? ss.b : ss.a
    }
    send(to, 'p2p', { from: uuid, fromName: db.users[uuid]?.name ?? '', sid, data })
    return { ok: true }
  },
  // A hosted Vanta server asks: what address does the internet see, and can it reach my port?
  // Only ever connects back to the caller's own address, one port, a few times a minute.
  'GET /v1/portcheck': async (req) => {
    const addr = ip(req)
    if (limited(`portcheck:${addr}`, 6, 60000)) throw Object.assign(new Error('Slow down'), { code: 429 })
    const port = Number(new URL(req.url, 'http://x').searchParams.get('port'))
    if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Object.assign(new Error('Bad port'), { code: 400 })
    const v4 = addr.replace(/^::ffff:/, '')
    if (!/^\d+\.\d+\.\d+\.\d+$/.test(v4)) return { ip: v4, open: null }
    const open = await new Promise((resolve) => {
      const sock = connect({ host: v4, port, timeout: 5000 })
      sock.once('connect', () => { sock.destroy(); resolve(true) })
      sock.once('timeout', () => { sock.destroy(); resolve(false) })
      sock.once('error', () => resolve(false))
    })
    return { ip: v4, open }
  },

  'POST /v1/auth/challenge': async () => {
    const serverId = randomBytes(16).toString('hex')
    challenges.set(serverId, Date.now())
    setTimeout(() => challenges.delete(serverId), 120000).unref()
    return { serverId }
  },

  'POST /v1/auth/verify': async (req, b) => {
    const { name, serverId } = b
    if (typeof name !== 'string' || !/^[A-Za-z0-9_]{1,16}$/.test(name)) throw Object.assign(new Error('Bad name'), { code: 400 })
    if (typeof serverId !== 'string' || !challenges.delete(serverId)) throw Object.assign(new Error('Unknown or used challenge'), { code: 400 })
    const p = await mojangJson(`${MOJANG_SESSION}/session/minecraft/hasJoined?username=${encodeURIComponent(name)}&serverId=${serverId}`)
    if (!p?.id) throw Object.assign(new Error('Mojang could not confirm this account'), { code: 401 })
    const uuid = dashed(p.id)
    const u = user(uuid)
    u.name = p.name
    u.skinUrl = (await skinOf(uuid)) ?? u.skinUrl
    save()
    return { token: newSession(uuid), uuid, name: p.name }
  },

  'POST /v1/auth/dev': async (req, b) => {
    const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '')
    if (!DEV_AUTH || !local) throw Object.assign(new Error('Not found'), { code: 404 })
    if (!isUuid(b.uuid) || typeof b.name !== 'string') throw Object.assign(new Error('Bad request'), { code: 400 })
    const uuid = dashed(b.uuid)
    user(uuid).name = b.name
    save()
    return { token: newSession(uuid), uuid, name: b.name }
  },

  'GET /v1/events': async (req, b, uuid, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
    const wasOnline = online(uuid)
    const set = streams.get(uuid) ?? new Set()
    streams.set(uuid, set)
    set.add(res)
    res.write(`event: state\ndata: ${JSON.stringify(snapshot(uuid))}\n\n`)
    if (!wasOnline) broadcastPresence(uuid)
    const ping = setInterval(() => res.write(': ping\n\n'), 25000)
    req.on('close', () => {
      clearInterval(ping)
      set.delete(res)
      if (!set.size) {
        streams.delete(uuid)
        status.delete(uuid)
        user(uuid).lastSeen = Date.now()
        save()
        broadcastPresence(uuid)
      }
    })
    return undefined // stream stays open
  },

  'GET /v1/state': async (req, b, uuid) => snapshot(uuid),

  'POST /v1/status': async (req, b, uuid) => {
    const wasOnline = online(uuid)
    if (b.heartbeat === true) beats.set(uuid, Date.now())
    if (!wasOnline && online(uuid)) user(uuid).lastSeen = Date.now()
    const clean = (s, n) => (typeof s === 'string' && s.trim() ? s.trim().slice(0, n) : undefined)
    const state = ['online', 'playing', 'away'].includes(b.state) ? b.state : 'online'
    status.set(uuid, { state, game: clean(b.game, 80), server: clean(b.server, 120), since: Date.now() })
    broadcastPresence(uuid)
    return { ok: true }
  },

  'POST /v1/settings': async (req, b, uuid) => {
    const s = user(uuid).settings
    if (typeof b.shareServer === 'boolean') s.shareServer = b.shareServer
    save()
    broadcastPresence(uuid)
    return s
  },

  'POST /v1/friends/request': async (req, b, uuid) => {
    if (limited(`fr:${uuid}`, 20, 3600000)) throw Object.assign(new Error('Too many friend requests. Try again later.'), { code: 429 })
    const name = typeof b.name === 'string' ? b.name.trim() : ''
    if (!/^[A-Za-z0-9_]{1,16}$/.test(name)) throw Object.assign(new Error("That isn't a valid Minecraft username"), { code: 400 })
    const p = await mojangJson(`${MOJANG_API}/users/profiles/minecraft/${encodeURIComponent(name)}`)
    if (!p?.id) throw Object.assign(new Error(`No Minecraft player is called ${name}`), { code: 404 })
    const other = dashed(p.id)
    if (other === uuid) throw Object.assign(new Error("That's you"), { code: 400 })
    const me = user(uuid)
    const them = user(other)
    if (!them.name) them.name = p.name
    if (me.friends.includes(other)) return { status: 'friends' }
    if (me.friends.length >= MAX_FRIENDS) throw Object.assign(new Error('Your friend list is full'), { code: 400 })
    if (!them.skinUrl) them.skinUrl = await skinOf(other)
    if (me.incoming.includes(other)) return accept(uuid, other)
    if (!me.outgoing.includes(other)) me.outgoing.push(other)
    if (!them.incoming.includes(uuid)) them.incoming.push(uuid)
    save()
    send(other, 'state', snapshot(other))
    send(uuid, 'state', snapshot(uuid))
    return { status: 'requested', name: them.name, playsVanta: !!db.users[other]?.lastSeen || online(other) }
  },

  'POST /v1/friends/accept': async (req, b, uuid) => {
    if (!isUuid(b.uuid) || !user(uuid).incoming.includes(dashed(b.uuid))) throw Object.assign(new Error('No such request'), { code: 404 })
    return accept(uuid, dashed(b.uuid))
  },

  'POST /v1/friends/decline': async (req, b, uuid) => {
    if (!isUuid(b.uuid)) throw Object.assign(new Error('Bad request'), { code: 400 })
    const other = dashed(b.uuid)
    const me = user(uuid)
    const them = user(other)
    me.incoming = me.incoming.filter((x) => x !== other)
    me.outgoing = me.outgoing.filter((x) => x !== other)
    them.incoming = them.incoming.filter((x) => x !== uuid)
    them.outgoing = them.outgoing.filter((x) => x !== uuid)
    save()
    send(uuid, 'state', snapshot(uuid))
    send(other, 'state', snapshot(other))
    return { ok: true }
  },

  'POST /v1/friends/remove': async (req, b, uuid) => {
    if (!isUuid(b.uuid)) throw Object.assign(new Error('Bad request'), { code: 400 })
    const other = dashed(b.uuid)
    user(uuid).friends = user(uuid).friends.filter((x) => x !== other)
    user(other).friends = user(other).friends.filter((x) => x !== uuid)
    save()
    send(uuid, 'state', snapshot(uuid))
    send(other, 'state', snapshot(other))
    return { ok: true }
  },

  'POST /v1/messages/send': async (req, b, uuid) => {
    if (!isUuid(b.to)) throw Object.assign(new Error('Bad request'), { code: 400 })
    const to = dashed(b.to)
    if (!user(uuid).friends.includes(to)) throw Object.assign(new Error('You can only message friends'), { code: 403 })
    const text = typeof b.text === 'string' ? b.text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, MAX_TEXT) : ''
    if (!text) throw Object.assign(new Error('Empty message'), { code: 400 })
    if (limited(`msg:${uuid}`, 15, 10000)) throw Object.assign(new Error("You're sending messages too fast"), { code: 429 })
    const msg = { id: randomBytes(8).toString('hex'), from: uuid, to, text, at: Date.now() }
    const key = chatKey(uuid, to)
    const list = (db.chats[key] ??= [])
    dirty.chats.add(key)
    list.push(msg)
    if (list.length > MAX_HISTORY) list.splice(0, list.length - MAX_HISTORY)
    const them = user(to)
    them.unread[uuid] = (them.unread[uuid] ?? 0) + 1
    save()
    send(to, 'message', msg)
    send(uuid, 'message', msg)
    send(to, 'presence', presenceOf(uuid, to))
    return msg
  },

  'POST /v1/messages/history': async (req, b, uuid) => {
    if (!isUuid(b.with)) throw Object.assign(new Error('Bad request'), { code: 400 })
    const other = dashed(b.with)
    if (!user(uuid).friends.includes(other)) throw Object.assign(new Error('Not a friend'), { code: 403 })
    return { messages: (db.chats[chatKey(uuid, other)] ?? []).slice(-100) }
  },

  'POST /v1/messages/read': async (req, b, uuid) => {
    if (!isUuid(b.with)) throw Object.assign(new Error('Bad request'), { code: 400 })
    delete user(uuid).unread[dashed(b.with)]
    save()
    return { ok: true }
  },

  // Public: which of these players are on Vanta right now (and allow the badge).
  'POST /v1/vanta-players': async (req, b) => {
    if (limited(`vp:${ip(req)}`, 30, 60000)) throw Object.assign(new Error('Slow down'), { code: 429 })
    const ids = Array.isArray(b.uuids) ? b.uuids.filter(isUuid).slice(0, 500).map(dashed) : []
    return { vanta: ids.filter((u) => online(u)) } // the logo is always shown
  }
}

function accept(uuid, other) {
  const me = user(uuid)
  const them = user(other)
  me.incoming = me.incoming.filter((x) => x !== other)
  them.outgoing = them.outgoing.filter((x) => x !== uuid)
  me.outgoing = me.outgoing.filter((x) => x !== other)
  them.incoming = them.incoming.filter((x) => x !== uuid)
  if (!me.friends.includes(other)) me.friends.push(other)
  if (!them.friends.includes(uuid)) them.friends.push(uuid)
  save()
  send(uuid, 'state', snapshot(uuid))
  send(other, 'state', snapshot(other))
  return { status: 'friends' }
}

const PUBLIC = new Set(['GET /health', 'GET /v1/portcheck', 'POST /v1/auth/challenge', 'POST /v1/auth/verify', 'POST /v1/auth/dev', 'POST /v1/vanta-players'])

export const server = createServer(async (req, res) => {
  const path = (req.url ?? '/').split('?')[0]
  const key = `${req.method} ${path}`
  const handler = routes[key]
  if (!handler) return json(res, 404, { error: 'Not found' })
  try {
    let uuid
    if (!PUBLIC.has(key)) {
      uuid = authed(req)
      if (!uuid) return json(res, 401, { error: 'Sign in again' })
    }
    if (PUBLIC.has(key) && key.startsWith('POST /v1/auth') && limited(`auth:${ip(req)}`, 30, 60000)) return json(res, 429, { error: 'Slow down' })
    const b = req.method === 'POST' ? await body(req) : {}
    const out = await handler(req, b, uuid, res)
    if (out !== undefined) json(res, 200, out)
  } catch (e) {
    if (!res.headersSent) json(res, e.code && e.code >= 400 && e.code < 600 ? e.code : 500, { error: e.code ? e.message : 'Server error' })
    if (!e.code) console.error(e)
  }
})

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  server.listen(PORT, () => console.log(`Vanta online service on :${PORT}${DEV_AUTH ? ' (dev sign-in enabled for localhost)' : ''}`))
}
