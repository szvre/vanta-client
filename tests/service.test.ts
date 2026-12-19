import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createServer, type Server } from 'http'
import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import type { AddressInfo } from 'net'

// fake Mojang: two players and no skins
const ALICE = '11111111-1111-1111-1111-111111111111'
const BOB = '22222222-2222-2222-2222-222222222222'
const mojang = createServer((req, res) => {
  const name = /\/users\/profiles\/minecraft\/(\w+)/.exec(req.url ?? '')?.[1]
  const players: Record<string, string> = { alice: ALICE, bob: BOB }
  if (name && players[name.toLowerCase()]) {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ id: players[name.toLowerCase()].replace(/-/g, ''), name }))
  } else {
    res.writeHead(404)
    res.end()
  }
})

let base = ''
let service: Server
beforeAll(async () => {
  await new Promise<void>((r) => mojang.listen(0, '127.0.0.1', r))
  const mport = (mojang.address() as AddressInfo).port
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'vanta-service-'))
  process.env.VANTA_DEV_AUTH = '1'
  process.env.MOJANG_API = `http://127.0.0.1:${mport}`
  process.env.MOJANG_SESSION = `http://127.0.0.1:${mport}`
  // @ts-expect-error plain JS module
  service = (await import('../service/server.mjs')).server as Server
  await new Promise<void>((r) => service.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(service.address() as AddressInfo).port}`
})
afterAll(() => {
  service?.close()
  mojang.close()
})

async function post(path: string, body: unknown, token?: string) {
  const r = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) })
  return { status: r.status, body: (await r.json()) as Record<string, unknown> }
}
async function login(uuid: string, name: string) {
  return (await post('/v1/auth/dev', { uuid, name })).body.token as string
}
/** Opens the live event stream and collects events. */
function listen(token: string) {
  const events: { ev: string; data: Record<string, unknown> }[] = []
  const ctrl = new AbortController()
  void (async () => {
    const res = await fetch(base + '/v1/events', { headers: { Authorization: `Bearer ${token}` }, signal: ctrl.signal })
    const reader = res.body!.getReader()
    const dec = new TextDecoder()
    let buf = ''
    try {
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
          if (ev && data) events.push({ ev, data: JSON.parse(data) })
        }
      }
    } catch {
      /* aborted */
    }
  })()
  return { events, close: () => ctrl.abort() }
}
const until = async (f: () => boolean) => {
  for (let i = 0; i < 100 && !f(); i++) await new Promise((r) => setTimeout(r, 30))
  expect(f()).toBe(true)
}

describe('Vanta online service', () => {
  it('refuses requests without a session and unknown routes', async () => {
    expect((await post('/v1/status', {})).status).toBe(401)
    expect((await post('/v1/nope', {})).status).toBe(404)
  })

  it('friends, presence, chat and the tab badge lookup', async () => {
    const a = await login(ALICE, 'Alice')
    const b = await login(BOB, 'Bob')
    const ea = listen(a)
    const eb = listen(b)
    await until(() => ea.events.some((e) => e.ev === 'state') && eb.events.some((e) => e.ev === 'state'))

    // nobody can message a stranger
    expect((await post('/v1/messages/send', { to: BOB, text: 'hi' }, a)).status).toBe(403)
    // unknown player
    expect((await post('/v1/friends/request', { name: 'Nobody' }, a)).status).toBe(404)

    expect((await post('/v1/friends/request', { name: 'Bob' }, a)).body.status).toBe('requested')
    await until(() => eb.events.some((e) => e.ev === 'state' && (e.data.incoming as { uuid: string }[]).some((r) => r.uuid === ALICE)))
    expect((await post('/v1/friends/accept', { uuid: ALICE }, b)).body.status).toBe('friends')
    await until(() => ea.events.some((e) => e.ev === 'state' && (e.data.friends as { uuid: string; online: boolean }[]).some((f) => f.uuid === BOB && f.online)))

    await post('/v1/status', { state: 'playing', game: 'Ranked Optimized · Java 1.21.11', server: 'mc.hypixel.net' }, b)
    await until(() => ea.events.some((e) => e.ev === 'presence' && e.data.state === 'playing' && e.data.server === 'mc.hypixel.net'))

    const sent = await post('/v1/messages/send', { to: BOB, text: '  gg  ' }, a)
    expect(sent.body.text).toBe('gg')
    await until(() => eb.events.some((e) => e.ev === 'message' && e.data.text === 'gg'))
    const hist = await post('/v1/messages/history', { with: ALICE }, b)
    expect((hist.body.messages as { text: string }[]).map((m) => m.text)).toEqual(['gg'])

    // tab badge: both online, a stranger is not
    const vp = await post('/v1/vanta-players', { uuids: [ALICE, BOB, '33333333-3333-3333-3333-333333333333'] })
    expect((vp.body.vanta as string[]).sort()).toEqual([ALICE, BOB])
    // the logo can no longer be hidden: a stale "badge: false" is ignored
    await post('/v1/settings', { badge: false }, b)
    expect((await post('/v1/vanta-players', { uuids: [ALICE, BOB] })).body.vanta).toEqual([ALICE, BOB])
    // Bob goes offline -> Alice sees it
    eb.close()
    await until(() => ea.events.some((e) => e.ev === 'presence' && e.data.uuid === BOB && e.data.online === false))
    ea.close()
  })
})
