// The Vanta online service on Cloudflare. One Durable Object holds all live connections and keeps players,
// chats and sessions in its own SQLite database, so nothing is lost when Cloudflare moves or restarts it.
//
//   FORWARD_KEY  secret shared with an old address that passes requests on (server.mjs with FORWARD_TO)

import { DurableObject } from 'cloudflare:workers'
import { connect } from 'cloudflare:sockets'
import { createCore } from './core.mjs'

const TABLES = { users: 'vanta_users', chats: 'vanta_chats', sessions: 'vanta_sessions' }
/** A listener that stopped reading is let go once this much waits for it. */
const MAX_WAITING = 256

async function canReach(hostname, port) {
  let sock
  try {
    sock = connect({ hostname, port })
    return await Promise.race([sock.opened.then(() => true), new Promise((r) => setTimeout(() => r(false), 5000))])
  } catch {
    return false
  } finally {
    sock?.close().catch(() => undefined)
  }
}

export class VantaOnline extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    const sql = ctx.storage.sql
    const db = { users: {}, sessions: {}, chats: {} }
    for (const [kind, table] of Object.entries(TABLES)) {
      sql.exec(`CREATE TABLE IF NOT EXISTS ${table} (k TEXT PRIMARY KEY, data TEXT NOT NULL) WITHOUT ROWID`)
      for (const r of sql.exec(`SELECT k, data FROM ${table}`)) db[kind][r.k] = JSON.parse(r.data)
    }
    this.since = Date.now()
    this.core = createCore({
      db,
      write: (changed) =>
        ctx.storage.transactionSync(() => {
          // first what was deleted: a player may be back already
          for (const kind of ['users', 'chats']) for (const k of changed.removed[kind]) sql.exec(`DELETE FROM ${TABLES[kind]} WHERE k = ?`, k)
          for (const [kind, table] of Object.entries(TABLES))
            for (const [k, v] of Object.entries(changed[kind])) // rows that stayed the same cost no write
              sql.exec(`INSERT INTO ${table} (k, data) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET data = excluded.data WHERE data <> excluded.data`, k, JSON.stringify(v))
          for (const k of changed.gone) sql.exec(`DELETE FROM ${TABLES.sessions} WHERE k = ?`, k)
        }),
      canReach,
      askMojang: !!env.MOJANG_API, // only the tests' stand-in; the real one refuses Cloudflare
      ...(env.TEST_KEYS ? JSON.parse(env.TEST_KEYS) : {}),
      devAuth: env.VANTA_DEV_AUTH === '1',
      mojangSession: env.MOJANG_SESSION || undefined,
      mojangApi: env.MOJANG_API || undefined
    })
  }

  /** Cloudflare keeps a busy object on the code it started with, so after an upload it has to stop by itself. */
  outdated(request) {
    const latest = Date.parse(request.headers.get('x-vanta-version') ?? '')
    return latest > Date.parse(this.env.VERSION?.timestamp) && Date.now() - this.since > 10000
  }

  /** Gives the core what it knows from Node: a request it can read and a response it can write to. */
  async fetch(request) {
    if (this.outdated(request)) {
      await this.core.flush()
      this.ctx.abort('a newer version was uploaded') // the launchers connect again by themselves
    }
    const url = new URL(request.url)
    const closed = []
    let open = true
    const close = () => {
      if (!open) return
      open = false
      for (const f of closed) f()
    }
    const req = {
      method: request.method,
      url: url.pathname + url.search,
      headers: Object.fromEntries(request.headers),
      ip: request.headers.get('x-vanta-caller') ?? '',
      trusted: request.headers.get('x-vanta-trusted') === '1',
      local: ['127.0.0.1', 'localhost'].includes(url.hostname),
      on: (event, f) => event === 'close' && closed.push(f),
      [Symbol.asyncIterator]: () => (request.body ?? new ReadableStream({ start: (c) => c.close() }))[Symbol.asyncIterator]()
    }
    return new Promise((resolve) => {
      const enc = new TextEncoder()
      let out
      let head
      const res = {
        headersSent: false,
        writeHead(status, headers) {
          res.headersSent = true
          head = { status, headers }
        },
        write(text) {
          if (!out) {
            const { Connection, ...headers } = head.headers
            const stream = new ReadableStream({ start: (c) => void (out = c), cancel: close }, new CountQueuingStrategy({ highWaterMark: MAX_WAITING }))
            request.signal?.addEventListener('abort', close)
            resolve(new Response(stream, { status: head.status, headers }))
          }
          if (!open) return
          if (out.desiredSize <= 0) {
            close()
            out.error(new Error('not reading'))
          } else out.enqueue(enc.encode(text))
        },
        end(text) {
          if (!out) return resolve(new Response(text, head))
          if (!open) return
          close()
          out.close()
        }
      }
      void this.core.handle(req, res)
    })
  }
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname
    if (path === '/health') return Response.json({ ok: true })
    if (!path.startsWith('/v1/')) return Response.json({ error: 'Not found' }, { status: 404 })
    const headers = new Headers(request.headers)
    // Cloudflare sets CF-Connecting-IP itself; only the old address may name somebody else as the caller
    const passedOn = env.FORWARD_KEY && request.headers.get('x-vanta-forward') === env.FORWARD_KEY
    headers.set('x-vanta-caller', (passedOn && request.headers.get('x-vanta-ip')) || request.headers.get('cf-connecting-ip') || '')
    headers.delete('x-vanta-forward')
    headers.set('x-vanta-trusted', passedOn && request.headers.get('x-vanta-checked') === '1' ? '1' : '0')
    headers.set('x-vanta-version', env.VERSION?.timestamp ?? '')
    try {
      return await env.ONLINE.get(env.ONLINE.idFromName('main')).fetch(new Request(request, { headers, signal: request.signal }))
    } catch {
      return Response.json({ error: 'The Vanta service is restarting. Try again in a moment.' }, { status: 503 })
    }
  }
}
