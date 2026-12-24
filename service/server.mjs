// The Vanta online service on any computer or host with Node 20+ (the live one runs on Cloudflare: worker.mjs).
//
//   PORT              port to listen on (default 8787)
//   DATA_DIR          where data.json is kept (default ./data)
//   VANTA_DEV_AUTH=1  allow /v1/auth/dev (no Mojang check). For local tests only: refused unless
//                     the request comes from this machine.
//   FORWARD_TO        address of the live service: this one then only passes requests on, so older launchers
//   FORWARD_KEY       that still know this address keep working. The key is the same secret on both sides.

import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { Readable } from 'node:stream'
import { join } from 'node:path'
import { connect } from 'node:net'
import { createCore } from './core.mjs'

const PORT = Number(process.env.PORT || 8787)
const FORWARD_TO = (process.env.FORWARD_TO || '').replace(/\/+$/, '')
const FORWARD_KEY = process.env.FORWARD_KEY || ''
const DEV_AUTH = process.env.VANTA_DEV_AUTH === '1'

/** Render's edge sets CF-Connecting-IP itself; the first X-Forwarded-For entry is whatever the caller sent, so it is never used. */
function callerIp(req) {
  const h = req.headers['cf-connecting-ip'] ?? req.headers['true-client-ip']
  return String((Array.isArray(h) ? h[0] : h) ?? req.socket.remoteAddress ?? '').trim()
}

function canReach(host, port) {
  return new Promise((resolve) => {
    const sock = connect({ host, port, timeout: 5000 })
    sock.once('connect', () => { sock.destroy(); resolve(true) })
    sock.once('timeout', () => { sock.destroy(); resolve(false) })
    sock.once('error', () => resolve(false))
  })
}

const MOJANG_SESSION = process.env.MOJANG_SESSION || 'https://sessionserver.mojang.com'
const MOJANG_API = process.env.MOJANG_API || 'https://api.mojang.com'
async function mojang(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'vanta-online-service' }, signal: AbortSignal.timeout(8000) })
  if (r.status === 204 || r.status === 404) return undefined
  if (!r.ok) throw new Error(`Mojang answered ${r.status}`)
  return r.json()
}

/**
 * Older launchers leave the questions to Mojang to the service, but the live one can't ask Mojang. So this one
 * asks, and adds the profile Mojang signed. Returns the new body, or undefined when there is nothing to add.
 */
async function withProfile(path, raw) {
  const b = JSON.parse(raw || '{}')
  if (b.profile || !/^[A-Za-z0-9_]{1,16}$/.test(b.name ?? '')) return undefined
  let p
  if (path === '/v1/auth/verify' && /^[0-9a-f]{32}$/.test(b.serverId ?? '')) p = await mojang(`${MOJANG_SESSION}/session/minecraft/hasJoined?username=${b.name}&serverId=${b.serverId}`)
  else if (path === '/v1/friends/request') p = await mojang(`${MOJANG_API}/users/profiles/minecraft/${b.name}`)
  else return undefined
  if (!p?.id) throw Object.assign(new Error(path === '/v1/auth/verify' ? 'Mojang could not confirm this account' : `No Minecraft player is called ${b.name}`), { code: path === '/v1/auth/verify' ? 401 : 404 })
  const t = (await mojang(`${MOJANG_SESSION}/session/minecraft/profile/${p.id}?unsigned=false`))?.properties?.find((x) => x.name === 'textures')
  return t && JSON.stringify({ ...b, profile: { value: t.value, signature: t.signature } })
}

async function text(req) {
  const chunks = []
  let size = 0
  for await (const c of req) {
    if ((size += c.length) > 64 * 1024) throw Object.assign(new Error('Request too large'), { code: 413 })
    chunks.push(c)
  }
  return Buffer.concat(chunks).toString('utf8')
}

async function forward(req, res) {
  const gone = new AbortController()
  res.on('close', () => gone.abort())
  try {
    const headers = { 'X-Vanta-Forward': FORWARD_KEY, 'X-Vanta-IP': callerIp(req) }
    for (const h of ['authorization', 'content-type', 'accept']) if (req.headers[h]) headers[h] = req.headers[h]
    const post = req.method === 'POST'
    let body = post ? await text(req) : undefined
    const added = post ? await withProfile(req.url.split('?')[0], body) : undefined
    if (added) {
      body = added
      headers['X-Vanta-Checked'] = '1' // only what this server asked Mojang itself counts, never a profile the caller sent
    }
    const r = await fetch(FORWARD_TO + req.url, { method: req.method, headers, body, signal: gone.signal })
    res.writeHead(r.status, { 'Content-Type': r.headers.get('content-type') ?? 'application/json', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' })
    if (r.body) Readable.fromWeb(r.body).on('error', () => res.destroy()).pipe(res)
    else res.end()
  } catch (e) {
    const code = e instanceof SyntaxError ? 400 : Number.isInteger(e.code) ? e.code : 502
    if (!res.headersSent) res.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: code === 502 ? 'The Vanta service is not reachable' : e.message }))
    else res.destroy()
  }
}

function startCore() {
  const dir = process.env.DATA_DIR || join(process.cwd(), 'data')
  const file = join(dir, 'data.json')
  mkdirSync(dir, { recursive: true })
  const db = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { users: {}, sessions: {}, chats: {} }
  return createCore({
    db,
    write: () => {
      writeFileSync(file + '.tmp', JSON.stringify(db))
      renameSync(file + '.tmp', file)
    },
    canReach,
    devAuth: DEV_AUTH,
    mojangSession: process.env.MOJANG_SESSION || undefined,
    mojangApi: process.env.MOJANG_API || undefined,
    ...(process.env.TEST_KEYS ? JSON.parse(process.env.TEST_KEYS) : {})
  })
}

const core = FORWARD_TO ? undefined : startCore()
export const server = createServer((req, res) => {
  if (!core) return req.url === '/health' ? res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"ok":true}') : void forward(req, res)
  req.ip = callerIp(req)
  req.local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '')
  void core.handle(req, res)
})

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  server.listen(PORT, () => console.log(`Vanta online service on :${PORT}${FORWARD_TO ? ` (passing on to ${FORWARD_TO})` : ''}${DEV_AUTH ? ' (dev sign-in enabled for localhost)' : ''}`))
}
