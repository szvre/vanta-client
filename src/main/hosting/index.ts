import { spawn, type ChildProcess } from 'child_process'
import { randomUUID } from 'crypto'
import { constants, setPriority } from 'os'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'fs'
import { join } from 'path'
import { shell } from 'electron'
import type { CreateServerRequest, HostedFile, HostedServer, HostedState, ServerFilesAdded, ServerSoftware } from '@shared/types'
import { paths } from '../core/paths'
import { getJson } from '../core/http'
import { downloadFile, hashFile } from '../core/download'
import { emit, toast } from '../core/events'
import { logger, errorText } from '../core/log'
import { safeJoin, toFolderName } from '../core/safepath'
import { ensureRuntime } from '../java/runtime'
import { ensureVanillaJson, getManifest } from '../minecraft/manifest'
import { javaComponent } from '../minecraft/versionjson'
import { closePort, isPrivateOrCgnat, localAddress, openPort, routerAddress, UpnpOffError } from './upnp'
import { serviceUrl } from '../social'
import * as p2p from '../p2p'
import * as playit from './playit'
import { addToServer } from './dropped'

/**
 * Hosts a Minecraft server on this PC: installs the official server (Mojang's vanilla jar, Paper
 * from PaperMC, or Fabric's server launcher), runs it with Mojang's Java runtime, and gives the
 * launcher a console, the player list, server.properties and the server's files. Friends outside
 * your network can join when the router forwards the port (UPnP, asked for only while it runs).
 */
const log = logger('hosting')

interface Running {
  proc: ChildProcess
  console: string[]
  stopRequested: boolean
  /** start again as soon as it has stopped */
  restart?: boolean
  forceTimer?: ReturnType<typeof setTimeout>
}

const running = new Map<string, Running>()
const states = new Map<string, HostedState>()
const logs = new Map<string, string[]>()

function root(): string {
  const d = join(paths.root(), 'servers')
  mkdirSync(d, { recursive: true })
  return d
}
const listFile = (): string => join(root(), 'servers.json')

export function serverDir(id: string): string {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error('Bad server id')
  const s = list().find((x) => x.id === id)
  if (!s) throw new Error('That server no longer exists')
  return join(root(), id)
}

export function list(): HostedServer[] {
  try {
    const arr = JSON.parse(readFileSync(listFile(), 'utf8')) as HostedServer[]
    return Array.isArray(arr) ? arr : []
  } catch {
    return []
  }
}

function saveList(all: HostedServer[]): void {
  writeFileSync(listFile() + '.tmp', JSON.stringify(all, null, 2))
  renameSync(listFile() + '.tmp', listFile())
}

function get(id: string): HostedServer {
  const s = list().find((x) => x.id === id)
  if (!s) throw new Error('That server no longer exists')
  return s
}

export function state(id: string): HostedState {
  return states.get(id) ?? { id, status: 'stopped', players: [], share: { state: 'off' } }
}

function setState(id: string, patch: Partial<HostedState>): void {
  const next = { ...state(id), ...patch, id }
  states.set(id, next)
  emit('hosted', next)
}

function consoleLine(id: string, line: string): void {
  const buf = logs.get(id) ?? []
  buf.push(line)
  if (buf.length > 1500) buf.splice(0, buf.length - 1500)
  logs.set(id, buf)
  emit('hostedConsole', { id, line })
}

export function consoleLog(id: string): string[] {
  return logs.get(id) ?? []
}

// ---------------------------------------------------------------- versions

export async function versions(software: ServerSoftware): Promise<string[]> {
  if (software === 'paper') {
    const p = await getJson<{ versions: Record<string, string[]> }>('https://fill.papermc.io/v3/projects/paper')
    // newest first, releases only
    return Object.values(p.versions)
      .flat()
      .filter((v) => /^\d+(\.\d+)+$/.test(v))
  }
  const m = await getManifest()
  const releases = m.versions.filter((v) => v.type === 'release').map((v) => v.id)
  if (software === 'fabric') {
    const games = await getJson<{ version: string; stable: boolean }[]>('https://meta.fabricmc.net/v2/versions/game')
    const ok = new Set(games.filter((g) => g.stable).map((g) => g.version))
    return releases.filter((v) => ok.has(v))
  }
  return releases
}

// ---------------------------------------------------------------- create / delete

export async function create(req: CreateServerRequest): Promise<HostedServer> {
  if (!req.eula) throw new Error('You need to agree to the Minecraft EULA to run a server.')
  const name = toFolderName(req.name || 'My server')
  if (!['paper', 'fabric', 'vanilla'].includes(req.software)) throw new Error('Unknown server type')
  if (!/^[0-9a-z.\-]+$/i.test(req.mcVersion)) throw new Error('Bad Minecraft version')
  const port = Math.round(req.port || 25565)
  if (port < 1024 || port > 65535) throw new Error('The port must be between 1024 and 65535.')
  const all = list()
  if (all.some((s) => s.port === port)) throw new Error(`Another Vanta server already uses port ${port}.`)
  const s: HostedServer = {
    id: randomUUID(),
    name,
    software: req.software,
    mcVersion: req.mcVersion,
    port,
    memoryMb: Math.min(32768, Math.max(1024, Math.round(req.memoryMb || 3072))),
    created: Date.now(),
    share: false,
    joinCode: true
  }
  const dir = join(root(), s.id)
  mkdirSync(dir, { recursive: true })
  // the player ticked "I agree" in the dialog; the server reads this file
  writeFileSync(join(dir, 'eula.txt'), `# Agreed in Vanta Client on ${new Date().toISOString()} (https://aka.ms/MinecraftEULA)\neula=true\n`)
  writeFileSync(
    join(dir, 'server.properties'),
    [`motd=${name} (hosted with Vanta)`, `server-port=${port}`, 'online-mode=true', 'max-players=10', 'view-distance=10', 'simulation-distance=8', 'enable-command-block=false', 'spawn-protection=0'].join('\n') + '\n'
  )
  saveList([...all, s])
  return s
}

export async function remove(id: string): Promise<void> {
  if (running.has(id) || ['installing', 'starting', 'stopping'].includes(state(id).status)) throw new Error('Stop the server first.')
  const dir = serverDir(id)
  saveList(list().filter((s) => s.id !== id))
  states.delete(id)
  logs.delete(id)
  rmSync(dir, { recursive: true, force: true })
}

/** Turns the join code on or off (it is only live while the server runs). */
let playitPort = 0

/** The account link for playit.gg (once per PC). */
export function playitLinked(): boolean {
  return playit.linked()
}
export async function playitLink(id?: string): Promise<void> {
  await playit.link((url) => id && setState(id, { playit: { state: 'linking', linkUrl: url, message: 'Sign in on playit.gg and press Approve.' } }))
  if (id && get(id).playit && state(id).status === 'running') await playitOn(id, true)
  else if (id) setState(id, { playit: { state: 'off', message: 'Linked. Starts with the server.' } })
}
export function playitUnlink(): void {
  playit.unlink()
  playitPort = 0
  for (const s of list()) if (s.playit) setState(s.id, { playit: { state: 'off' } })
}

/** A public address through playit.gg while the server runs. */
export async function playitOn(id: string, on: boolean): Promise<void> {
  const s = update(id, { playit: on })
  if (!on) {
    if (playitPort === s.port) {
      playit.stop()
      playitPort = 0
    }
    setState(id, { playit: { state: 'off' } })
    return
  }
  if (!playit.linked()) {
    setState(id, { playit: { state: 'needs-link' } })
    return
  }
  if (state(id).status !== 'running') {
    setState(id, { playit: { state: 'off', message: 'Starts with the server.' } })
    return
  }
  setState(id, { playit: { state: 'starting', message: 'Connecting to playit.gg…' } })
  try {
    const address = await playit.start(s.port, s.name)
    playitPort = s.port
    setState(id, { playit: { state: 'online', address } })
  } catch (e) {
    setState(id, { playit: { state: 'failed', message: errorText(e) } })
  }
}

export async function joinCode(id: string, on: boolean): Promise<void> {
  const s = update(id, { joinCode: on })
  setState(id, { codeError: undefined })
  if (!on) {
    if (p2p.isHostingPort(s.port)) await p2p.stopHosting()
    return
  }
  if (state(id).status !== 'running') return
  try {
    await p2p.startHosting(s.port, s.name, s.mcVersion)
  } catch (e) {
    setState(id, { codeError: errorText(e) })
  }
}

export function update(id: string, patch: Partial<Pick<HostedServer, 'name' | 'memoryMb' | 'port' | 'share' | 'joinCode' | 'playit'>>): HostedServer {
  const all = list()
  const i = all.findIndex((s) => s.id === id)
  if (i < 0) throw new Error('That server no longer exists')
  const next = { ...all[i] }
  if (patch.name !== undefined) next.name = toFolderName(patch.name)
  if (patch.memoryMb !== undefined) next.memoryMb = Math.min(32768, Math.max(1024, Math.round(patch.memoryMb)))
  if (patch.port !== undefined) {
    const port = Math.round(patch.port)
    if (port < 1024 || port > 65535) throw new Error('The port must be between 1024 and 65535.')
    if (all.some((s) => s.id !== id && s.port === port)) throw new Error(`Another Vanta server already uses port ${port}.`)
    next.port = port
    setProperties(id, { 'server-port': String(port) })
  }
  if (patch.share !== undefined) next.share = patch.share
  if (patch.joinCode !== undefined) next.joinCode = patch.joinCode
  if (patch.playit !== undefined) next.playit = patch.playit
  all[i] = next
  saveList(all)
  return next
}

// ---------------------------------------------------------------- install

async function install(s: HostedServer, dir: string): Promise<string> {
  const jar = join(dir, 'server.jar')
  const marker = join(dir, '.vanta-server')
  const want = `${s.software}:${s.mcVersion}`
  if (existsSync(jar) && existsSync(marker) && readFileSync(marker, 'utf8').trim().startsWith(want)) return jar
  if (s.software === 'vanilla') {
    const v = (await ensureVanillaJson(s.mcVersion)) as unknown as { downloads?: { server?: { url: string; sha1: string; size: number } } }
    const art = v.downloads?.server
    if (!art) throw new Error(`Mojang has no server download for ${s.mcVersion}.`)
    await downloadFile({ url: art.url, dest: jar, sha1: art.sha1, size: art.size })
  } else if (s.software === 'paper') {
    const b = await getJson<{ id: number; downloads: Record<string, { url: string; checksums: { sha256: string }; size: number }> }>(
      `https://fill.papermc.io/v3/projects/paper/versions/${encodeURIComponent(s.mcVersion)}/builds/latest`
    )
    const d = b.downloads['server:default']
    if (!d) throw new Error(`PaperMC has no build for ${s.mcVersion}.`)
    await downloadFile({ url: d.url, dest: jar, size: d.size })
    if ((await hashFile(jar, 'sha256')) !== d.checksums.sha256.toLowerCase()) {
      rmSync(jar, { force: true })
      throw new Error('The Paper download failed its checksum. Try again.')
    }
  } else {
    const loaders = await getJson<{ loader: { version: string; stable: boolean } }[]>(`https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(s.mcVersion)}`)
    const loader = (loaders.find((l) => l.loader.stable) ?? loaders[0])?.loader.version
    const installers = await getJson<{ version: string; stable: boolean }[]>('https://meta.fabricmc.net/v2/versions/installer')
    const inst = (installers.find((i) => i.stable) ?? installers[0])?.version
    if (!loader || !inst) throw new Error(`Fabric has no server for ${s.mcVersion}.`)
    await downloadFile({ url: `https://meta.fabricmc.net/v2/versions/loader/${s.mcVersion}/${loader}/${inst}/server/jar`, dest: jar })
  }
  writeFileSync(marker, `${want}\n`)
  return jar
}

// ---------------------------------------------------------------- run

export async function start(id: string): Promise<void> {
  if (running.has(id) || ['installing', 'starting'].includes(state(id).status)) return
  const s = get(id)
  const dir = serverDir(id)
  setState(id, { status: 'installing', stage: 'Getting Java', players: [], error: undefined })
  let java: string
  let jar: string
  try {
    const v = await ensureVanillaJson(s.mcVersion)
    java = (await ensureRuntime(javaComponent(v))).replace(/javaw\.exe$/i, 'java.exe')
    setState(id, { stage: `Downloading the ${s.software === 'paper' ? 'Paper' : s.software === 'fabric' ? 'Fabric' : 'Minecraft'} server` })
    jar = await install(s, dir)
  } catch (e) {
    setState(id, { status: 'crashed', stage: undefined, error: errorText(e) })
    throw e
  }
  logs.set(id, [])
  setState(id, { status: 'starting', stage: 'Starting', startedAt: Date.now(), lanAddress: `${localAddress() ?? 'localhost'}:${s.port}` })
  const args = [`-Xms${Math.min(1024, s.memoryMb)}M`, `-Xmx${s.memoryMb}M`, '-XX:+UseG1GC', '-XX:+ParallelRefProcEnabled', '-XX:MaxGCPauseMillis=200', '-jar', jar, 'nogui']
  const proc = spawn(java, args, { cwd: dir, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
  // started while a game runs it would get Vanta's own low priority, and mobs and blocks would lag behind
  if (proc.pid) {
    try {
      setPriority(proc.pid, constants.priority.PRIORITY_NORMAL)
    } catch {
      /* it ended at once: "exit" says so */
    }
  }
  proc.stdin.on('error', () => {}) // the server ended just as a command was sent
  const r: Running = { proc, console: [], stopRequested: false }
  running.set(id, r)
  saveList(list().map((x) => (x.id === id ? { ...x, lastStarted: Date.now() } : x)))

  let partial = ''
  const onData = (buf: Buffer): void => {
    const lines = (partial + buf.toString('utf8')).split(/\r?\n/)
    partial = lines.pop() ?? ''
    for (const line of lines) {
      if (!line) continue
      consoleLine(id, line)
      const st = state(id)
      if (st.status === 'starting' && /\]: Done \(/.test(line)) {
        setState(id, { status: 'running', stage: undefined })
        if (get(id).share) void share(id, true)
        if (get(id).joinCode !== false) void joinCode(id, true)
        if (get(id).playit) void playitOn(id, true)
      }
      const join_ = /\]: (\w{3,16}) joined the game/.exec(line)
      if (join_ && !st.players.includes(join_[1])) setState(id, { players: [...st.players, join_[1]] })
      const left = /\]: (\w{3,16}) left the game/.exec(line)
      if (left) setState(id, { players: st.players.filter((p) => p !== left[1]) })
      if (/FAILED TO BIND TO PORT|Address already in use/i.test(line)) setState(id, { error: `Port ${s.port} is already used by another program.` })
    }
  }
  proc.stdout?.on('data', onData)
  proc.stderr?.on('data', onData)
  proc.on('error', (e) => {
    consoleLine(id, `[Vanta] Could not start Java: ${e.message}`)
    if (proc.pid) return // it runs: this was about something else, and "exit" follows
    running.delete(id)
    setState(id, { status: 'crashed', stage: undefined, players: [], startedAt: undefined, error: `Could not start Java: ${e.message}` })
  })
  proc.on('exit', (code) => {
    if (r.forceTimer) clearTimeout(r.forceTimer)
    running.delete(id)
    const clean = r.stopRequested || code === 0
    consoleLine(id, `[Vanta] Server stopped${clean ? '' : ` (exit code ${code})`}`)
    void closePort(s.port)
    if (p2p.isHostingPort(s.port)) void p2p.stopHosting()
    if (playitPort === s.port) {
      playit.stop()
      playitPort = 0
    }
    setState(id, {
      playit: get(id).playit ? { state: 'off', message: 'Starts with the server.' } : { state: 'off' },
      status: clean ? 'stopped' : 'crashed',
      stage: undefined,
      players: [],
      startedAt: undefined,
      publicAddress: undefined,
      share: { state: 'off' },
      error: clean ? state(id).error : state(id).error ?? 'The server stopped unexpectedly. See the console.'
    })
    if (r.restart) void start(id).catch((e) => log.warn(`restart of ${s.name}: ${errorText(e)}`))
    else if (!clean) toast('error', `${s.name} stopped unexpectedly`, 'Open its console to see why.')
  })
}

export function command(id: string, cmd: string): void {
  const r = running.get(id)
  if (!r) throw new Error('The server is not running.')
  const line = cmd.replace(/^\//, '').replace(/[\r\n]/g, ' ').trim().slice(0, 1000)
  if (!line) return
  consoleLine(id, `> ${line}`)
  r.proc.stdin?.write(line + '\n')
}

/** Saves the world and stops (the "stop" command); forced after 45 s. */
export function stop(id: string): void {
  const r = running.get(id)
  if (r) r.restart = false
  if (!r || r.stopRequested) return
  r.stopRequested = true
  setState(id, { status: 'stopping' })
  r.proc.stdin?.write('stop\n')
  r.forceTimer = setTimeout(() => {
    if (running.has(id)) {
      consoleLine(id, '[Vanta] The server did not stop in 45 s, ending it.')
      r.proc.kill()
    }
  }, 45000)
}

/** Saves the world, stops, and starts again. */
export function restart(id: string): void {
  const r = running.get(id)
  if (!r) throw new Error('The server is not running.')
  if (r.stopRequested) return
  consoleLine(id, '[Vanta] Restarting the server')
  stop(id)
  r.restart = true
  setState(id, { status: 'stopping', stage: 'Restarting' })
}

/** Plugins or mods dragged onto the server. */
export function addFiles(id: string, files: string[]): Promise<ServerFilesAdded> {
  return addToServer(serverDir(id), get(id), running.has(id), files)
}

/** Stops every server (when Vanta quits). */
export function stopAll(): void {
  for (const id of running.keys()) stop(id)
}

export function anyRunning(): boolean {
  return running.size > 0
}

// ---------------------------------------------------------------- sharing (router port forward)

export async function share(id: string, on: boolean): Promise<void> {
  const s = update(id, { share: on })
  if (!on) {
    await closePort(s.port)
    setState(id, { share: { state: 'off' }, publicAddress: undefined })
    return
  }
  if (!running.has(id)) {
    setState(id, { share: { state: 'off', message: 'Opens when the server starts.' } })
    return
  }
  setState(id, { share: { state: 'opening', message: 'Asking your router to forward the port…' } })
  try {
    const res = await openPort(s.port, `Vanta server ${s.name}`)
    let publicIp = res.publicIp
    let reachable: boolean | undefined
    // ask the Vanta service what address the internet sees, and whether it can reach the port
    const svc = serviceUrl()
    if (svc) {
      try {
        const chk = await (await fetch(`${svc}/v1/portcheck?port=${s.port}`, { signal: AbortSignal.timeout(12000) })).json()
        if (typeof chk.ip === 'string') publicIp = chk.ip
        if (typeof chk.open === 'boolean') reachable = chk.open
      } catch {
        /* the check is only a hint */
      }
    }
    if (publicIp && isPrivateOrCgnat(publicIp)) {
      setState(id, {
        share: { state: 'failed', fix: 'cgnat', message: "Your internet provider puts you behind a shared address (CGNAT), so friends can't connect directly. Use a tunnel such as playit.gg, or ask your provider for a public IP." }
      })
      return
    }
    const addr = publicIp ? `${publicIp}${s.port === 25565 ? '' : `:${s.port}`}` : undefined
    setState(id, {
      publicAddress: addr,
      share: {
        state: 'open',
        reachable,
        fix: reachable === false ? 'firewall' : undefined,
        message:
          reachable === false
            ? 'Your router is forwarding the port, but Windows Firewall is blocking it. Press "Allow in Windows Firewall", then "Try again".'
            : 'Send this address to your friends. They add it in Multiplayer → Add Server.'
      }
    })
  } catch (e) {
    const router = e instanceof UpnpOffError ? e.router : await routerAddress()
    setState(id, {
      share: {
        state: 'failed',
        fix: 'router',
        routerUrl: router ? `http://${router}/` : undefined,
        message:
          e instanceof UpnpOffError
            ? 'Your router has automatic port forwarding (UPnP) switched off.'
            : "Your router didn't answer Vanta's request to open the port."
      }
    })
  }
}

// ---------------------------------------------------------------- server.properties

export function properties(id: string): Record<string, string> {
  const f = join(serverDir(id), 'server.properties')
  const out: Record<string, string> = {}
  if (!existsSync(f)) return out
  for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue
    const i = line.indexOf('=')
    if (i > 0) out[line.slice(0, i)] = line.slice(i + 1)
  }
  return out
}

export function setProperties(id: string, patch: Record<string, string>): void {
  const f = join(serverDir(id), 'server.properties')
  const lines = existsSync(f) ? readFileSync(f, 'utf8').split(/\r?\n/) : []
  const done = new Set<string>()
  const clean = (v: string): string => String(v).replace(/[\r\n]/g, ' ')
  const out = lines.map((line) => {
    const i = line.indexOf('=')
    if (line.startsWith('#') || i <= 0) return line
    const k = line.slice(0, i)
    if (k in patch) {
      done.add(k)
      return `${k}=${clean(patch[k])}`
    }
    return line
  })
  for (const [k, v] of Object.entries(patch)) if (!done.has(k) && /^[a-z0-9.\-]+$/i.test(k)) out.push(`${k}=${clean(v)}`)
  writeFileSync(f, out.join('\n').replace(/\n*$/, '\n'))
}

// ---------------------------------------------------------------- files

function filePath(id: string, rel: string): string {
  const dir = serverDir(id)
  return rel ? safeJoin(dir, rel) : dir
}

export function files(id: string, rel: string): HostedFile[] {
  const dir = filePath(id, rel)
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => !d.name.startsWith('.vanta'))
    .map((d) => {
      const st = statSync(join(dir, d.name))
      return { name: d.name, dir: d.isDirectory(), size: st.size, modified: st.mtimeMs }
    })
    .sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1))
}

const TEXT = /\.(properties|txt|json|json5|yml|yaml|toml|cfg|conf|ini|log|mcmeta|csv|md)$/i

export function readFile(id: string, rel: string): string {
  const f = filePath(id, rel)
  if (!TEXT.test(f)) throw new Error('Only text files can be opened here. Use "Open folder" for others.')
  if (statSync(f).size > 2 * 1024 * 1024) throw new Error('That file is too big to edit here.')
  return readFileSync(f, 'utf8')
}

export function writeFile(id: string, rel: string, text: string): void {
  const f = filePath(id, rel)
  if (!TEXT.test(f) || /\.log$/i.test(f)) throw new Error('Only settings files can be edited here.')
  writeFileSync(f, text)
}

export function deleteFile(id: string, rel: string): void {
  if (running.has(id)) throw new Error('Stop the server before deleting files.')
  const f = filePath(id, rel)
  if (f === serverDir(id)) throw new Error('Refusing to delete the whole server folder.')
  void shell.trashItem(f).catch((e) => log.warn(`trash ${f}: ${String(e)}`))
}

/** Opens a folder in Explorer; for a file, shows it in its folder (never runs it). */
export async function openFolder(id: string, rel: string): Promise<void> {
  const f = filePath(id, rel)
  if (statSync(f).isDirectory()) await shell.openPath(f)
  else shell.showItemInFolder(f)
}

export function snapshot(): { servers: HostedServer[]; states: HostedState[] } {
  const servers = list()
  return { servers, states: servers.map((s) => state(s.id)) }
}

/** Adds an inbound Windows Firewall rule for the server's Java (Windows asks for permission). */
export async function allowFirewall(id: string): Promise<void> {
  const s = get(id)
  const v = await ensureVanillaJson(s.mcVersion)
  const java = (await ensureRuntime(javaComponent(v))).replace(/javaw\.exe$/i, 'java.exe')
  if (!/^[A-Za-z]:\\[^"'`$]+$/.test(java)) throw new Error('Unexpected Java path')
  const rule = `netsh advfirewall firewall delete rule name="Vanta server (Java)" >nul 2>&1 & netsh advfirewall firewall add rule name="Vanta server (Java)" dir=in action=allow program="${java}" enable=yes profile=any`
  // one elevated cmd for both commands; Windows shows its own permission prompt
  await new Promise<void>((resolve, reject) => {
    const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `$p = Start-Process cmd.exe -ArgumentList '/c', '${rule.replace(/'/g, "''")}' -Verb RunAs -WindowStyle Hidden -Wait -PassThru; exit $p.ExitCode`], { windowsHide: true })
    ps.on('exit', (code) => (code === 0 ? resolve() : reject(new Error('Windows Firewall was not changed (the permission prompt was closed).'))))
    ps.on('error', reject)
  })
}
