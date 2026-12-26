import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'http'
import { randomBytes, timingSafeEqual } from 'crypto'
import type { AddressInfo } from 'net'
import { logger, errorText } from '../core/log'
import { emit } from '../core/events'
import * as accounts from '../auth/accounts'
import * as skins from '../skins'
import * as social from '../social'
import { gameEvents } from './events'

/**
 * A private HTTP endpoint on 127.0.0.1 that only games started by this launcher can use: the
 * port goes to the game as -Dvanta.bridge, the secret as the VANTA_BRIDGE_TOKEN environment
 * variable. It lets the in-game client switch accounts, change capes and use friends through
 * the launcher, which holds the sign-ins. Nothing listens on other interfaces.
 */
const log = logger('bridge')
const TOKEN = randomBytes(32).toString('hex')
let server: Server | undefined
let port = 0
/** the "Add account" of the game's account menu: Microsoft's page is open, or how it ended */
let signIn: { open: boolean; id?: string; error?: string } = { open: false }

export function bridgeEnv(): { url?: string; token: string } {
  return { url: port ? `http://127.0.0.1:${port}` : undefined, token: TOKEN }
}

function authorised(req: IncomingMessage): boolean {
  const t = String(req.headers['x-vanta-token'] ?? '')
  return t.length === TOKEN.length && timingSafeEqual(Buffer.from(t), Buffer.from(TOKEN))
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  let size = 0
  const chunks: Buffer[] = []
  for await (const c of req) {
    size += (c as Buffer).length
    if (size > 16 * 1024) throw new Error('Request too large')
    chunks.push(c as Buffer)
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}
}

function send(res: ServerResponse, code: number, body: unknown): void {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(body))
}

const str = (v: unknown, max = 200): string => (typeof v === 'string' ? v.slice(0, max) : '')

async function route(method: string, path: string, b: Record<string, unknown>): Promise<unknown> {
  switch (`${method} ${path}`) {
    case 'GET /accounts': {
      const s = accounts.getAccounts()
      return { activeId: s.activeId, accounts: s.accounts.map((a) => ({ id: a.id, name: a.name, skinUrl: a.skinUrl, needsReauth: !!a.needsReauth, capes: a.capes ?? [] })), signIn }
    }
    case 'POST /accounts/add': {
      if (signIn.open) return { ok: true }
      signIn = { open: true }
      // no parent window: the launcher may be minimised behind the game
      accounts
        .signInInteractive(undefined)
        .then((a) => {
          signIn = { open: false, id: a.id }
          emit('accounts', null)
          void social.reconnect(true)
        })
        .catch((e) => {
          const cancelled = (e as { code?: string }).code === 'cancelled'
          signIn = { open: false, error: cancelled ? undefined : errorText(e) }
          emit('authProgress', { stage: cancelled ? 'cancelled' : 'error', message: errorText(e) })
        })
      return { ok: true }
    }
    case 'POST /accounts/remove': {
      accounts.removeAccount(str(b.id, 64))
      emit('accounts', null)
      void social.reconnect(true)
      return { ok: true }
    }
    case 'POST /accounts/session': {
      // the game switches to this account: it needs a fresh Minecraft token, like a launch does.
      const id = str(b.id, 64)
      const sess = await accounts.getSession(id)
      accounts.setActive(id)
      emit('accounts', null)
      void social.reconnect(true)
      return { name: sess.name, uuid: sess.uuid, accessToken: sess.accessToken, xuid: sess.xuid ?? '' }
    }
    case 'POST /capes/set': {
      const id = str(b.account, 64) || accounts.getAccounts().activeId
      if (!id) throw new Error('No account')
      const cape = b.cape === null || b.cape === '' ? null : str(b.cape, 64)
      await skins.setOfficialCape(id, cape)
      await accounts.refreshProfile(id).catch(() => undefined)
      emit('accounts', null)
      return { ok: true }
    }
    case 'POST /skins/apply': {
      const id = accounts.getAccounts().activeId
      if (!id) throw new Error('No account')
      await skins.applySkin(id, str(b.preset, 64))
      await accounts.refreshProfile(id).catch(() => undefined)
      emit('accounts', null)
      return { ok: true }
    }
    case 'POST /events':
      return gameEvents(str(b.instance, 80), Number(b.since) || 0)
    case 'POST /skins/changed': {
      // the Wardrobe in the game changed the skin or cape: read the profile again so Vanta shows it
      const uuid = str(b.uuid, 40).replace(/-/g, '')
      const acc = accounts.getAccounts().accounts.find((a) => a.id.replace(/-/g, '') === uuid)
      if (acc) {
        await accounts.refreshProfile(acc.id)
        emit('accounts', null)
      }
      emit('skins', null)
      return { ok: true }
    }
    case 'GET /social':
      return social.socialState()
    case 'POST /social/add':
      return social.addFriend(str(b.name, 16))
    case 'POST /social/respond':
      await social.respondFriend(str(b.uuid, 40), !!b.accept)
      return { ok: true }
    case 'POST /social/remove':
      await social.removeFriend(str(b.uuid, 40))
      return { ok: true }
    case 'POST /social/reconnect':
      void social.reconnect(true)
      return { ok: true }
    case 'POST /social/send':
      return social.sendMessage(str(b.to, 40), str(b.text, 500))
    case 'POST /social/history':
      return { messages: await social.chatHistory(str(b.with, 40)) }
    case 'POST /social/close':
      social.closeChat()
      return { ok: true }
  }
  const e = new Error('Not found') as Error & { code?: number }
  e.code = 404
  throw e
}

export function startBridge(): Promise<void> {
  if (server) return Promise.resolve()
  server = createServer(async (req, res) => {
    if (!authorised(req)) return send(res, 401, { error: 'Unauthorised' })
    try {
      const path = (req.url ?? '/').split('?')[0]
      const body = req.method === 'POST' ? await readBody(req) : {}
      send(res, 200, await route(req.method ?? 'GET', path, body))
    } catch (e) {
      const code = (e as { code?: number }).code ?? 400
      send(res, code, { error: errorText(e) })
    }
  })
  return new Promise((resolve) => {
    server!.listen(0, '127.0.0.1', () => {
      port = (server!.address() as AddressInfo).port
      log.info(`game bridge on 127.0.0.1:${port}`)
      resolve()
    })
    server!.on('error', (e) => {
      log.warn(`bridge: ${errorText(e)}`)
      resolve()
    })
  })
}
