import { shell } from 'electron'
import { spawn, execFile, type ChildProcessWithoutNullStreams } from 'child_process'
import { createHash, randomBytes } from 'crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { join } from 'path'
import { promisify } from 'util'
import { paths } from '../core/paths'
import { downloadFile } from '../core/download'
import { logger, errorText } from '../core/log'

/**
 * playit.gg: a free tunnel that gives a hosted server a normal address (like abc.joinmc.link)
 * that anyone can join, with no router setup. Vanta links the player's own (free) playit.gg
 * account once, creates a "Minecraft Java" tunnel for the server's port, and runs playit's
 * official agent (playitd, signed by Developed Methods LLC) only while the server runs.
 */
const log = logger('playit')
const run = promisify(execFile)

const API = 'https://api.playit.gg'
const AGENT_VERSION = 'v2.1.1'
const AGENT_FILE = 'playitd-windows-x86_64-signed.exe'
const AGENT_SHA256 = '7b39d362b045b929e93c52a389172bfc0f323c4e0578255854391a9478d0b636'
const AGENT_SIGNER = 'Developed Methods LLC'

const dir = (): string => join(paths.root(), 'playit')
const secretFile = (): string => join(dir(), 'playit.toml')
const agentExe = (): string => join(dir(), `playitd-${AGENT_VERSION}.exe`)

// ---------------------------------------------------------------- API

interface ApiResult<T> {
  status: 'success' | 'fail' | 'error'
  data: T
}

async function api<T>(path: string, body: unknown, secret?: string): Promise<T> {
  const res = await fetch(API + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(secret ? { Authorization: `Agent-Key ${secret}` } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000)
  })
  if (res.status === 429) throw new Error('playit.gg is busy. Try again in a minute.')
  const j = (await res.json().catch(() => undefined)) as ApiResult<T> | undefined
  if (!j) throw new Error(`playit.gg answered ${res.status}`)
  if (j.status !== 'success') throw new Error(`playit.gg: ${typeof j.data === 'string' ? j.data : JSON.stringify(j.data)}`)
  return j.data
}

// ---------------------------------------------------------------- the account link

export function linked(): boolean {
  return !!readSecret()
}

function readSecret(): string | undefined {
  try {
    const m = /secret_key\s*=\s*"([0-9a-f]+)"/i.exec(readFileSync(secretFile(), 'utf8'))
    return m?.[1]
  } catch {
    return undefined
  }
}

let linking: { code: string; cancelled: boolean } | undefined

/**
 * Links the player's playit.gg account: opens playit's page in the browser, where they sign in
 * (or make a free account) and press Approve, then saves the agent key it gives back.
 */
export async function link(onUrl: (url: string) => void): Promise<void> {
  if (linking) linking.cancelled = true
  const code = randomBytes(5).toString('hex')
  const me = { code, cancelled: false }
  linking = me
  const url = `https://playit.gg/claim/${code}`
  onUrl(url)
  await shell.openExternal(url)
  const deadline = Date.now() + 10 * 60000
  for (;;) {
    if (me.cancelled) throw new Error('Cancelled')
    if (Date.now() > deadline) throw new Error('The playit.gg link expired. Try again.')
    const st = await api<string>('/claim/setup', { code, agent_type: 'self-managed', version: 'Vanta Client' }).catch((e) => {
      log.warn(errorText(e))
      return 'WaitingForUserVisit'
    })
    if (st === 'UserRejected') throw new Error('The link was declined on playit.gg.')
    if (st === 'UserAccepted') break
    await new Promise((r) => setTimeout(r, 2000))
  }
  const { secret_key } = await api<{ secret_key: string }>('/claim/exchange', { code })
  if (!/^[0-9a-f]+$/i.test(secret_key)) throw new Error('playit.gg sent back an unexpected key')
  mkdirSync(dir(), { recursive: true })
  writeFileSync(secretFile(), `secret_key = "${secret_key}"\n`, { mode: 0o600 })
  linking = undefined
  log.info('playit.gg account linked')
}

export function unlink(): void {
  if (linking) linking.cancelled = true
  stopAgent()
  rmSync(secretFile(), { force: true })
}

// ---------------------------------------------------------------- the agent program

async function ensureAgent(): Promise<string> {
  const exe = agentExe()
  if (existsSync(exe) && sha256(exe) === AGENT_SHA256) return exe
  mkdirSync(dir(), { recursive: true })
  log.info(`downloading ${AGENT_FILE} ${AGENT_VERSION}`)
  await downloadFile({
    url: `https://github.com/playit-cloud/playit-agent/releases/download/${AGENT_VERSION}/${AGENT_FILE}`,
    dest: exe,
    allowHosts: ['github.com']
  })
  if (sha256(exe) !== AGENT_SHA256) {
    rmSync(exe, { force: true })
    throw new Error("playit's program didn't match its published checksum, so Vanta deleted it.")
  }
  const { stdout } = await run(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', `$s = Get-AuthenticodeSignature -LiteralPath '${exe.replace(/'/g, "''")}'; "$($s.Status)|$($s.SignerCertificate.Subject)"`],
    { windowsHide: true, timeout: 30000 }
  )
  const [status, subject] = stdout.trim().split('|')
  if (status !== 'Valid' || !subject?.includes(`CN=${AGENT_SIGNER}`)) {
    rmSync(exe, { force: true })
    throw new Error("playit's program isn't signed by playit, so Vanta deleted it.")
  }
  return exe
}

function sha256(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

let agent: ChildProcessWithoutNullStreams | undefined
let agentFor = 0

function stopAgent(): void {
  if (!agent) return
  agent.stdin.end() // playitd --ipc stdio stops when its stdin closes
  const a = agent
  setTimeout(() => a.exitCode === null && a.kill(), 3000)
  agent = undefined
  agentFor = 0
}

// ---------------------------------------------------------------- tunnels

interface RunData {
  agent_id: string
  tunnels: { id: string; name?: string; local_port: number; proto: string; assigned_domain: string; custom_domain?: string; port: { from: number }; tunnel_type?: string; disabled?: unknown }[]
  pending: { id: string; name?: string }[]
}

/**
 * Starts playit for a server on this port; resolves with the public address once the tunnel
 * exists. The agent stops with stop() (the server stopping) or when Vanta quits.
 */
export async function start(port: number, name: string): Promise<string> {
  const secret = readSecret()
  if (!secret) throw new Error('Link your playit.gg account first.')
  const exe = await ensureAgent()
  let rd = await api<RunData>('/agents/rundata', {}, secret)
  let t = rd.tunnels.find((x) => x.local_port === port && x.proto === 'tcp')
  if (!t) {
    await api('/tunnels/create', {
      name: `Vanta: ${name}`.slice(0, 40),
      tunnel_type: 'minecraft-java',
      port_type: 'tcp',
      port_count: 1,
      origin: { type: 'agent', data: { agent_id: rd.agent_id, local_ip: '127.0.0.1', local_port: port } },
      enabled: true,
      alloc: null,
      firewall_id: null,
      proxy_protocol: null
    }, secret)
    for (let i = 0; i < 30 && !t; i++) {
      await new Promise((r) => setTimeout(r, 2000))
      rd = await api<RunData>('/agents/rundata', {}, secret)
      t = rd.tunnels.find((x) => x.local_port === port && x.proto === 'tcp')
    }
    if (!t) throw new Error('playit.gg is still setting up the tunnel. Try again in a minute.')
  }
  if (!agent || agentFor !== port) {
    stopAgent()
    const p = spawn(exe, ['--secret-path', secretFile(), '--ipc', 'stdio', '--log-path', join(dir(), 'playitd.log')], { windowsHide: true })
    p.stdin.on('error', () => {}) // it ended by itself just before Vanta stopped it
    p.on('error', (e) => {
      log.warn(`playitd: ${e.message}`)
      if (agent === p) agent = undefined
    })
    p.stdout.on('data', () => undefined) // stdio IPC messages; Vanta only needs it running
    p.stderr.on('data', (b: Buffer) => log.info(b.toString('utf8').trim().slice(0, 300)))
    p.on('exit', (code) => {
      log.info(`playitd exited (${code})`)
      if (agent === p) agent = undefined
    })
    agent = p
    agentFor = port
  }
  const domain = t.custom_domain || t.assigned_domain
  // Minecraft Java tunnels come with an SRV record, so the name alone works in the game
  return t.tunnel_type === 'minecraft-java' || t.port.from === 25565 ? domain : `${domain}:${t.port.from}`
}

export function stop(): void {
  stopAgent()
}
