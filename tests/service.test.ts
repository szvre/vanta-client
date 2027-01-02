import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createServer, type Server } from 'http'
import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import type { AddressInfo } from 'net'
import { createPrivateKey, generateKeyPairSync, sign } from 'crypto'
import { certificateProof } from '../src/main/social/proof'

// fake Mojang: two players and no skins
const ALICE = '11111111-1111-1111-1111-111111111111'
const BOB = '22222222-2222-2222-2222-222222222222'
/** Stand-ins for Mojang's two signing keys (VANTA_TEST_KEYS: the ones a running service was started with). */
const pair = () => {
  const k = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'der' }, privateKeyEncoding: { type: 'pkcs8', format: 'der' } })
  return { pub: k.publicKey.toString('base64'), priv: k.privateKey.toString('base64') }
}
const KEYS = process.env.VANTA_TEST_KEYS ? (JSON.parse(process.env.VANTA_TEST_KEYS) as { profile: ReturnType<typeof pair>; certificate: ReturnType<typeof pair> }) : { profile: pair(), certificate: pair() }
const mojangSigns = (key: { priv: string }, data: Buffer) => sign('RSA-SHA1', data, createPrivateKey({ key: Buffer.from(key.priv, 'base64'), format: 'der', type: 'pkcs8' })).toString('base64')
function profileOf(uuid: string, name: string, at = Date.now()) {
  const value = Buffer.from(JSON.stringify({ timestamp: at, profileId: uuid.replace(/-/g, ''), profileName: name, textures: {} })).toString('base64')
  return { value, signature: mojangSigns(KEYS.profile, Buffer.from(value)) }
}
function certificateOf(uuid: string, expiresAt = Date.now() + 3600e3) {
  const mine = pair()
  const head = Buffer.alloc(24)
  Buffer.from(uuid.replace(/-/g, ''), 'hex').copy(head)
  head.writeBigInt64BE(BigInt(expiresAt), 16)
  const pem = (b64: string, kind: string) => `-----BEGIN RSA ${kind} KEY-----\n${b64}\n-----END RSA ${kind} KEY-----\n`
  return { keyPair: { privateKey: pem(mine.priv, 'PRIVATE'), publicKey: pem(mine.pub, 'PUBLIC') }, publicKeySignatureV2: mojangSigns(KEYS.certificate, Buffer.concat([head, Buffer.from(mine.pub, 'base64')])), expiresAt: new Date(expiresAt).toISOString() }
}
const PROBE = process.env.VANTA_TEST_PROBE ? { 'x-probe': process.env.VANTA_TEST_PROBE } : undefined
/** The live service can't ask Mojang, so what older launchers send only works on Node and through the forwarder. */
const OLD_CLIENTS = process.env.VANTA_TEST_OLD !== '0'

const mojang = createServer((req, res) => {
  // the check Minecraft servers do; 'refused' is a serverId nobody joined with
  const joined = /hasJoined\?username=(\w+)&serverId=[0-9a-f]{32}$/.exec(req.url ?? '')?.[1]
  if (joined === 'Alice') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ id: ALICE.replace(/-/g, ''), name: 'Alice' }))
    return
  }
  const wanted = /\/session\/minecraft\/profile\/([0-9a-f]{32})\?unsigned=false/.exec(req.url ?? '')?.[1]
  if (wanted) {
    const isAlice = wanted === ALICE.replace(/-/g, '')
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ properties: [{ name: 'textures', ...profileOf(isAlice ? ALICE : BOB, isAlice ? 'Alice' : 'Bob') }] }))
    return
  }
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
let service: Server | undefined
/** VANTA_TEST_BASE: run against a service that is already up (wrangler dev, or a forwarding server.mjs). */
const RUNNING = process.env.VANTA_TEST_BASE
beforeAll(async () => {
  await new Promise<void>((r) => mojang.listen(Number(process.env.VANTA_TEST_MOJANG ?? 0), '127.0.0.1', r))
  if (RUNNING) {
    base = RUNNING
    return
  }
  const mport = (mojang.address() as AddressInfo).port
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'vanta-service-'))
  process.env.VANTA_DEV_AUTH = '1'
  process.env.TEST_KEYS = JSON.stringify({ profileKeys: [KEYS.profile.pub], certificateKeys: [KEYS.certificate.pub] })
  process.env.MOJANG_API = `http://127.0.0.1:${mport}`
  process.env.MOJANG_SESSION = `http://127.0.0.1:${mport}`
  // @ts-expect-error plain JS module
  service = (await import('../service/server.mjs')).server as Server
  await new Promise<void>((r) => service!.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(service!.address() as AddressInfo).port}`
})
afterAll(() => {
  service?.close()
  mojang.close()
})

async function post(path: string, body: unknown, token?: string) {
  const r = await fetch(base + path, { method: 'POST', headers: { ...PROBE, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) })
  return { status: r.status, body: (await r.json()) as Record<string, unknown> }
}
/** One sign-in per player: the service allows 30 a minute from one address. */
const tokens = new Map<string, string>()
async function login(uuid: string, name: string) {
  let t = tokens.get(uuid)
  if (!t) tokens.set(uuid, (t = (await post('/v1/auth/dev', { uuid, name })).body.token as string))
  return t
}
/** Opens the live event stream and collects events. */
function listen(token: string) {
  const events: { ev: string; data: Record<string, unknown> }[] = []
  const ctrl = new AbortController()
  void (async () => {
    const res = await fetch(base + '/v1/events', { headers: { ...PROBE, Authorization: `Bearer ${token}` }, signal: ctrl.signal })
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
    if (OLD_CLIENTS) expect((await post('/v1/friends/request', { name: 'Nobody' }, a)).status).toBe(404)
    // a profile that is somebody else's
    expect((await post('/v1/friends/request', { name: 'Nobody', profile: profileOf(BOB, 'Bob') }, a)).status).toBe(400)

    expect((await post('/v1/friends/request', { name: 'Bob', profile: profileOf(BOB, 'Bob') }, a)).body.status).toBe('requested')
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

  it('signs in with what Mojang signed, and with nothing else', async () => {
    const challenge = async () => (await post('/v1/auth/challenge', {})).body.serverId as string
    const cert = certificateOf(ALICE)
    const profile = profileOf(ALICE, 'Alice')
    const attempt = async (over: (id: string) => object) => {
      const serverId = await challenge()
      return post('/v1/auth/verify', { name: 'Alice', serverId, profile, certificate: certificateProof(cert, serverId), ...over(serverId) })
    }
    const ok = await attempt(() => ({}))
    expect(ok.body).toMatchObject({ uuid: ALICE, name: 'Alice' })
    expect((await post('/v1/status', { state: 'online' }, ok.body.token as string)).status).toBe(200)
    const refused = [
      () => ({ certificate: undefined }), // only the public profile
      () => ({ profile: profileOf(BOB, 'Bob') }), // Bob's profile with Alice's key
      () => ({ profile: { ...profile, signature: certificateOf(ALICE).publicKeySignatureV2 } }), // not Mojang's signature
      () => ({ profile: profileOf(ALICE, 'Alice', Date.now() - 2 * 864e5) }), // an old profile
      () => ({ certificate: certificateProof(cert, 'f'.repeat(32)) }), // an answer to another challenge
      (id: string) => ({ certificate: certificateProof(certificateOf(ALICE, Date.now() - 1000), id) }), // run out
      (id: string) => ({ certificate: certificateProof({ ...cert, keyPair: certificateOf(ALICE).keyPair }, id) }) // a key Mojang never signed
    ]
    for (const r of refused) expect((await attempt(r)).status).toBe(401)
  })

  it.runIf(OLD_CLIENTS)('older launchers: signs in with the check Minecraft servers use, once per challenge', async () => {
    const { serverId } = (await post('/v1/auth/challenge', {})).body
    expect(serverId).toMatch(/^[0-9a-f]{32}$/)
    const r = await post('/v1/auth/verify', { name: 'Alice', serverId })
    expect(r.body).toMatchObject({ uuid: ALICE, name: 'Alice' })
    expect((await post('/v1/status', { state: 'online' }, r.body.token as string)).status).toBe(200)
    expect((await post('/v1/auth/verify', { name: 'Alice', serverId })).status).toBe(400)
    const other = (await post('/v1/auth/challenge', {})).body.serverId
    expect((await post('/v1/auth/verify', { name: 'Bob', serverId: other })).status).toBe(401)
  })

  it.runIf(OLD_CLIENTS)('older launchers: friend request by name only', async () => {
    const b = await login(BOB, 'Bob')
    expect((await post('/v1/friends/request', { name: 'Alice' }, b)).body.status).toBe('friends')
  })

  it('unread messages, removing friends and declining requests', async () => {
    const a = await login(ALICE, 'Alice')
    const b = await login(BOB, 'Bob')
    const state = async (t: string) => (await (await fetch(base + '/v1/state', { headers: { ...PROBE, Authorization: `Bearer ${t}` } })).json()) as { friends: { uuid: string; unread: number }[]; incoming: unknown[]; outgoing: unknown[] }
    expect((await state(b)).friends).toMatchObject([{ uuid: ALICE, unread: 1 }])
    await post('/v1/messages/read', { with: ALICE }, b)
    expect((await state(b)).friends).toMatchObject([{ uuid: ALICE, unread: 0 }])
    await post('/v1/friends/remove', { uuid: ALICE }, b)
    expect((await state(a)).friends).toEqual([])
    await post('/v1/friends/request', { name: 'Bob', profile: profileOf(BOB, 'Bob') }, a)
    expect((await state(b)).incoming).toHaveLength(1)
    await post('/v1/friends/decline', { uuid: ALICE }, b)
    expect((await state(a)).outgoing).toEqual([])
    expect((await state(b)).incoming).toEqual([])
  })

  it('join codes: host, look up, pass the handshake both ways, stop', async () => {
    const a = await login(ALICE, 'Alice')
    const b = await login(BOB, 'Bob')
    const ea = listen(a)
    const eb = listen(b)
    await until(() => ea.events.length > 0 && eb.events.length > 0)
    const code = (await post('/v1/p2p/host', { name: 'My server', version: '1.21.11' }, a)).body.code as string
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/)
    expect((await post('/v1/p2p/lookup', { code: code.toLowerCase() }, b)).body).toEqual({ name: 'My server', version: '1.21.11', host: 'Alice' })
    const sid = 'session-0001'
    await post('/v1/p2p/signal', { code, sid, data: { sdp: 'offer' } }, b)
    await until(() => ea.events.some((e) => e.ev === 'p2p' && e.data.from === BOB && e.data.sid === sid))
    await post('/v1/p2p/signal', { sid, data: { sdp: 'answer' } }, a)
    await until(() => eb.events.some((e) => e.ev === 'p2p' && (e.data.data as { sdp: string }).sdp === 'answer'))
    await post('/v1/p2p/unhost', {}, a)
    expect((await post('/v1/p2p/lookup', { code }, b)).status).toBe(404)
    ea.close()
    eb.close()
  })

  it('port check answers with the caller address, in-game heartbeats count as online, bad input is refused', async () => {
    const pc = (await (await fetch(base + '/v1/portcheck?port=25565', { headers: PROBE })).json()) as { ip: string; open: boolean | null }
    expect(typeof pc.ip).toBe('string')
    expect((await fetch(base + '/v1/portcheck?port=22', { headers: PROBE })).status).toBe(400)
    const a = await login(ALICE, 'Alice')
    await until(() => true)
    await post('/v1/status', { heartbeat: true, state: 'playing', game: 'Java 1.21.11' }, a)
    expect((await post('/v1/vanta-players', { uuids: [ALICE] })).body.vanta).toEqual([ALICE])
    const r = await fetch(base + '/v1/auth/verify', { method: 'POST', headers: PROBE, body: '{nope' })
    expect(r.status).toBe(400)
  })

  it('a stranger cannot take over a join, fill the database or hold endless connections', async () => {
    const CARL = '44444444-4444-4444-4444-444444444444'
    const a = await login(ALICE, 'Alice')
    const b = await login(BOB, 'Bob')
    const c = await login(CARL, 'Carl')
    const ea = listen(a)
    await new Promise((r) => setTimeout(r, 200))
    const code = (await post('/v1/p2p/host', { name: 'World', version: '1.21.11' }, a)).body.code as string
    const sid = 'a'.repeat(32)
    expect((await post('/v1/p2p/signal', { sid, code, data: { sdp: 'offer' } }, b)).status).toBe(200)
    expect((await post('/v1/p2p/signal', { sid, code, data: { sdp: 'mine now' } }, c)).status).toBe(404)
    const nobody = '99999999-9999-9999-9999-999999999999'
    expect((await post('/v1/friends/decline', { uuid: nobody }, c)).status).toBe(400)
    expect((await post('/v1/friends/remove', { uuid: nobody }, c)).status).toBe(400)
    // a seventh connection ends the oldest one; the player stays online
    const many = Array.from({ length: 7 }, () => listen(c))
    await new Promise((r) => setTimeout(r, 400))
    const before = many.map((m) => m.events.length)
    const got = () => many.filter((m, i) => m.events.length > before[i]).length
    await post('/v1/friends/request', { name: 'Alice' }, c)
    await post('/v1/friends/request', { name: 'Alice' }, b)
    await post('/v1/friends/decline', { uuid: CARL }, a)
    await until(() => got() >= 6)
    await new Promise((r) => setTimeout(r, 200))
    expect(got()).toBe(6)
    expect((await post('/v1/vanta-players', { uuids: [CARL] })).body.vanta).toEqual([CARL])
    ;[ea, ...many].forEach((m) => m.close())
  })

  // last, because both players start from nothing afterwards
  it('deletes everything about a player who asks for it, and nothing comes back', async () => {
    const a = await login(ALICE, 'Alice')
    const b = await login(BOB, 'Bob')
    await post('/v1/friends/request', { name: 'Bob', profile: profileOf(BOB, 'Bob') }, a)
    await post('/v1/friends/accept', { uuid: ALICE }, b)
    await post('/v1/messages/send', { to: ALICE, text: 'remember me' }, b)
    const ea = listen(a)
    const eb = listen(b)
    await until(() => ea.events.some((e) => e.ev === 'state') && eb.events.some((e) => e.ev === 'state'))
    eb.events.length = 0

    expect((await post('/v1/account/delete', { confirm: true })).status).toBe(401)
    expect((await post('/v1/account/delete', {}, a)).status).toBe(400)
    expect((await post('/v1/account/delete', { confirm: true }, a)).body).toEqual({ ok: true })
    // the friend sees it at once, and the old sign-in is worth nothing
    await until(() => eb.events.some((e) => e.ev === 'state' && !(e.data.friends as { uuid: string }[]).some((f) => f.uuid === ALICE)))
    expect((await post('/v1/status', { state: 'online' }, a)).status).toBe(401)
    expect((await post('/v1/vanta-players', { uuids: [ALICE] })).body.vanta).toEqual([])
    await new Promise((r) => setTimeout(r, 300)) // the closed stream must not write the player back
    if (!RUNNING) {
      const { readFileSync, readdirSync } = await import('fs')
      const dir = process.env.DATA_DIR!
      const left = JSON.parse(readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => readFileSync(join(dir, f), 'utf8'))[0])
      expect(JSON.stringify(left)).not.toContain(ALICE)
      expect(JSON.stringify(left)).not.toContain('remember me')
    }
    // coming back is a fresh start: no friends, and the chat is gone
    tokens.delete(ALICE)
    const again = await login(ALICE, 'Alice')
    await post('/v1/friends/request', { name: 'Bob', profile: profileOf(BOB, 'Bob') }, again)
    expect((await post('/v1/friends/accept', { uuid: ALICE }, b)).body.status).toBe('friends')
    expect((await post('/v1/messages/history', { with: BOB }, again)).body.messages).toEqual([])
    ea.close()
    eb.close()
  })
})
