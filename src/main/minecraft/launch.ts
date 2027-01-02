import { execFile, spawn, type ChildProcess } from 'child_process'
import { app } from 'electron'
import { copyFileSync, existsSync, readdirSync, readFileSync, statSync } from 'fs'
import { join } from 'path'
import { constants, cpus, freemem, setPriority, totalmem } from 'os'
import type { GameSession, Instance } from '@shared/types'
import { emit, runningTasks, Task, toast } from '../core/events'
import { logger, redact, errorText } from '../core/log'
import { paths, resourcePath } from '../core/paths'
import { gameDir, getInstance, saveInstance } from '../instances/store'
import { installGame } from '../loaders'
import { resolveVersion } from './manifest'
import { activeLibraries, clientJarPath, libraryArtifact, nativesDir, prepareLegacyAssets } from './install'
import { buildArgs, loggingArgument, splitArgs } from './args'
import { javaComponent, requiredJavaMajor } from './versionjson'
import { Log4jParser } from './log4j'
import { ensureRuntime, probeJava } from '../java/runtime'
import { getAccounts, getSession, msaClientId, profilesFresh, refreshProfile } from '../auth/accounts'
import { getSettings, menuFile } from '../settings'
import { compilerArgs, startMemory, profileJvmArgs, profileUsesHighPriority } from '../performance/profiles'
import { setBackgroundQuiet, setHeavyQuiet, setLauncherQuiet } from '../performance/quiet'
import { ensureVantaMod, removeVantaMod } from '../vanta/mod'
import { ensureDefaultMods } from '../performance/defaults'
import { fitIfChanged, fitMods } from '../modrinth/fit'
import { modFiles } from '../modrinth/doctor'
import { setCrash, type Crash } from './crash'
import { firstStartOptions } from '../instances/firststart'
import { mainWindow } from '../core/windows'
import { gameStarted, gameStopped } from '../network/wifimode'
import { onGameSession, serviceUrl } from '../social'
import { gameClosed } from '../p2p'
import { bridgeEnv } from '../bridge'
import { gameListens, pushToGames } from '../bridge/events'

const log = logger('launch')

interface Running {
  session: GameSession
  proc?: ChildProcess
  tail: string[]
  stopRequested: boolean
  /** the friend's server it was started for can't be reached */
  unreachable?: Error
  /** Minecraft logged that it is closing: it is saving the world now */
  closing?: boolean
  /** a server this game was asked to join, until it is in (or could not get in) */
  joining?: { address: string; name: string; connecting: boolean; pushed: boolean }
}

const running = new Map<string, Running>()

export function gameSessions(): GameSession[] {
  return [...running.values()].map((r) => r.session)
}

function update(r: Running, patch: Partial<GameSession>): void {
  r.session = { ...r.session, ...patch }
  emit('game', r.session)
  onGameSession(r.session)
  setLauncherQuiet([...running.values()].some((x) => x.session.status === 'launching' || x.session.status === 'running'))
  const playing = [...running.values()].some((x) => x.session.status === 'running')
  void setBackgroundQuiet(playing, getSettings().quietBackground ?? false)
  void setHeavyQuiet(playing, getSettings().quietHeavy !== false)
  if (patch.status === 'exited' || patch.status === 'crashed') gameClosed(r.session.instanceId)
}

function consoleLine(instanceId: string, stream: 'out' | 'err' | 'vanta', text: string): void {
  emit('console', { instanceId, stream, text: redact(text), time: Date.now() })
}

const installs = new Map<string, Promise<Instance>>()

/** The install that is running for this instance, if any. */
export const installOf = (id: string): Promise<Instance> | undefined => installs.get(id)

/** Downloads/repairs everything an instance needs. `deep` re-hashes every file. One at a time per instance. */
export function installInstance(id: string, deep = false): Promise<Instance> {
  const now = installs.get(id)
  if (now && !deep) return now
  const p: Promise<Instance> = (now ? now.catch(() => undefined).then(() => install(id, deep)) : install(id, deep)).finally(() => installs.get(id) === p && installs.delete(id))
  installs.set(id, p)
  return p
}

async function install(id: string, deep: boolean): Promise<Instance> {
  const inst = getInstance(id)
  const task = new Task(`${deep ? 'Repairing' : 'Installing'} ${inst.name}`, { instanceId: id })
  try {
    const launchId = await installGame(inst.loader, inst.mcVersion, inst.loaderVersion, task, deep)
    const fresh = getInstance(id)
    fresh.launchId = launchId
    if (!fresh.loaderVersion && inst.loader !== 'vanilla') {
      fresh.loaderVersion = loaderVersionFromId(inst.loader, launchId, inst.mcVersion)
    }
    fresh.installed = true
    saveInstance(fresh)
    // one task from beginning to end: with a gap between the game and each mod, Home jumped between Play and Installing
    const say = (line: string) => consoleLine(id, 'vanta', line)
    task.stage('Looking for speed mods')
    await ensureDefaultMods(id, say, () => task.throwIfCancelled(), (title, n, total) => task.stage(`Adding ${title}`, n, total))
    task.throwIfCancelled()
    task.stage('Checking the mods')
    await fitMods(id, say)
    task.finish()
    return getInstance(id)
  } catch (e) {
    task.fail(e)
    throw e
  }
}

function loaderVersionFromId(loader: Instance['loader'], id: string, mc: string): string | undefined {
  if (loader === 'fabric') return /^fabric-loader-(.+)-[^-]+$/.exec(id)?.[1]
  if (loader === 'neoforge') return id.replace(/^neoforge-/, '')
  if (loader === 'forge') return `${mc}-${id.split('-forge-')[1] ?? ''}`
  return undefined
}

/** `ready`: something that may still be under way while the game is prepared, such as the connection to a friend's server */
export async function launchInstance(id: string, opts: { server?: string; serverName?: string; ready?: Promise<unknown> } = {}): Promise<void> {
  // the game is already open: join from there instead of starting a second one
  const open = running.get(id)
  if (opts.server && open && open.session.status === 'running') {
    await opts.ready
    if (!gameListens(id)) throw new Error(`Minecraft is already open. In the game, go to Multiplayer > Direct Connection and join ${opts.server}`)
    open.joining = { address: opts.server, name: opts.serverName ?? opts.server, connecting: false, pushed: true }
    pushToGames({ type: 'join', instance: id, address: opts.server, name: opts.serverName ?? 'Server' })
    if (open.proc?.pid) bringGameToFront(open.proc.pid)
    return
  }
  if (running.has(id) && ['preparing', 'launching', 'running', 'stopping'].includes(running.get(id)!.session.status)) {
    throw new Error('This instance is already running')
  }
  const r: Running = { session: { instanceId: id, status: 'preparing', startedAt: Date.now() }, tail: [], stopRequested: false, joining: opts.server ? { address: opts.server, name: opts.serverName ?? opts.server, connecting: false, pushed: false } : undefined }
  running.set(id, r)
  emit('game', r.session)
  try {
    await prepareAndSpawn(id, r, opts)
  } catch (e) {
    if (r.stopRequested) {
      update(r, { status: 'exited', problem: undefined })
      consoleLine(id, 'vanta', 'Launch stopped')
      return
    }
    if (r.unreachable && e === r.unreachable) {
      // nothing is wrong with the instance: the message about the server is enough
      update(r, { status: 'exited', problem: undefined })
      consoleLine(id, 'vanta', errorText(e))
      throw e
    }
    update(r, { status: 'crashed', problem: errorText(e) })
    consoleLine(id, 'vanta', `Launch failed: ${errorText(e)}`)
    log.error(`launch of ${id} failed`, e)
    throw e
  }
}

/**
 * Watches the game's log while it joins a server Vanta sent it to: says so when it could not get
 * in, and asks the game again (through the Vanta mod) if it reached the title screen without joining.
 */
function followJoin(id: string, r: Running, line: string): void {
  const j = r.joining
  if (!j) return
  if (/Connecting to \S+, \d+/.test(line)) j.connecting = true
  const refused = /Couldn't connect to server|disconnected with reason: (.+)$/.exec(line)
  if (j.connecting && refused) {
    r.joining = undefined
    const why = (refused[1] ?? 'The server did not answer.').trim()
    toast('error', `Couldn't join ${j.name}`, /outdated|incompatible/i.test(why) ? `${why}. Use an instance with the server's Minecraft version.` : why)
    return
  }
  if (j.connecting && /Loaded \d+ advancements|\[CHAT\]/.test(line)) {
    r.joining = undefined
    log.info(`${id} is in ${j.name}`)
    return
  }
  if (!j.connecting && !j.pushed && /Sound engine started|Vanta: title screen ready/.test(line)) {
    j.pushed = true
    setTimeout(() => {
      if (r.joining !== j || j.connecting || r.session.status !== 'running') return
      log.info(`${id} did not start joining ${j.name} by itself: asking it to`)
      if (gameListens(id)) pushToGames({ type: 'join', instance: id, address: j.address, name: j.name })
      else toast('info', 'Minecraft is open but not in the server', `Go to Multiplayer > Direct Connection and join ${j.address}`)
    }, 12000)
  }
}

function checkStop(r: Running): void {
  if (r.stopRequested) throw new Error('Launch stopped')
}

/** Finds classes faster while Fabric starts (start/), on the Java versions it is made for. */
const startJar = (javaMajor: number): string | undefined => {
  const jar = resourcePath('start', 'vanta-start.jar')
  return javaMajor >= 17 && existsSync(jar) ? jar : undefined
}

async function prepareAndSpawn(id: string, r: Running, opts: { server?: string; ready?: Promise<unknown> }): Promise<void> {
  const began = Date.now()
  const times: string[] = []
  const took = (what: string): void => void times.push(`${what} ${Date.now() - began}`)
  // a friend's server that can't be reached: no point in going on
  opts.ready?.catch((e) => (r.unreachable = e instanceof Error ? e : new Error(errorText(e))))
  let inst = getInstance(id)
  const settings = getSettings()
  setCrash(id, undefined)

  // 1. account (refresh before anything slow so a sign-in problem shows at once)
  const accounts = getAccounts()
  const accountId = accounts.activeId
  if (!accountId) throw new Error('Add a Microsoft account first (right sidebar → Add account).')
  consoleLine(id, 'vanta', 'Checking your Minecraft session')
  // everything below runs beside each other: signing in, looking at the files, at Java and at the mods
  const signedIn = getSession(accountId).then(() => took('sign-in'))
  signedIn.catch(() => undefined) // told below
  // the newest username and skin, when they weren't read just now (two seconds at most; the saved ones when Mojang is slow)
  const newest = profilesFresh(10 * 60 * 1000) ? undefined : Promise.race([refreshProfile(accountId).then(() => emit('accounts', null)).catch(() => undefined), new Promise((res) => setTimeout(res, 2000))])
  if (!inst.installed || !inst.launchId) await signedIn // a sign-in problem shows before a long download
  checkStop(r)

  // 2. game files
  const checked = inst.installed && inst.launchId
  if (!checked) inst = await installInstance(id)
  const files = async (): Promise<void> => {
    if (!checked) return
    // quick verification pass (sizes only); downloads anything missing
    const task = new Task(`Checking ${inst.name}`, { instanceId: id })
    try {
      const v = await resolveVersion(inst.launchId!, task.signal)
      const { installVersionFiles } = await import('./install')
      await installVersionFiles(v, task)
      task.finish()
      took('files')
    } catch (e) {
      task.fail(e)
      throw e
    }
  }
  const gdir = gameDir(inst)

  // 3. Java
  let java = ''
  const filesDone = files()
  filesDone.catch(() => undefined)
  const v = await resolveVersion(inst.launchId!)
  const needed = requiredJavaMajor(v)
  const custom = inst.javaPath || settings.defaultJavaPath
  let javaMajor = needed
  if (custom) {
    const info = await probeJava(custom)
    if (!info) throw new Error(`The Java at ${custom} does not work. Pick another one in the instance settings.`)
    if (info.major < needed) throw new Error(`Minecraft ${inst.mcVersion} needs Java ${needed}, but the chosen Java is ${info.major}.`)
    java = custom
    javaMajor = info.major
  } else {
    const task = new Task(`Preparing Java ${needed}`, { instanceId: id })
    try {
      java = await ensureRuntime(javaComponent(v), { signal: task.signal, onProgress: (d, t) => task.progress(d, t) })
      took('Java')
      task.finish()
    } catch (e) {
      task.fail(e)
      throw e
    }
  }

  if (r.unreachable) throw r.unreachable
  checkStop(r)

  // 4. Vanta in-game client (switched off: take our jar out so the game runs without it)
  if (!inst.vantaMod) {
    try {
      removeVantaMod(gdir)
    } catch (e) {
      consoleLine(id, 'vanta', `Could not remove the Vanta client: ${errorText(e)}`)
    }
  }
  if (inst.vantaMod) {
    const res = ensureVantaMod(inst, gdir)
    consoleLine(id, 'vanta', res.message)
  }

  if (firstStartOptions(gdir)) consoleLine(id, 'vanta', 'First start: sound at 60 %, music at 20 %')

  // 4b. Mod Menu and the speed mods (new instances already have them; this catches older ones)
  await ensureDefaultMods(inst.id, (line) => consoleLine(id, 'vanta', line), () => checkStop(r))
  // 4c. versions of mods that would keep the game from starting
  await fitIfChanged(inst.id, (line) => consoleLine(id, 'vanta', line))
  took('mods')
  await filesDone
  checkStop(r)

  // 5. classpath: libraries + the client jar under the launched version's name
  const classpath: string[] = []
  for (const lib of activeLibraries(v)) {
    const a = libraryArtifact(lib)
    if (a) classpath.push(a.path)
  }
  const launchJar = clientJarPath(inst.launchId!)
  const rootJar = clientJarPath(v.jar ?? inst.mcVersion)
  if (launchJar !== rootJar && (!existsSync(launchJar) || statSync(launchJar).size !== statSync(rootJar).size)) copyFileSync(rootJar, launchJar)
  classpath.push(launchJar)

  const res = inst.resolution ?? settings.defaultResolution
  const profile = inst.performanceProfile ?? settings.performanceProfile
  // the launch mode also picks the in-game Performance mode (read by the Vanta mod at start)
  const gameMode = profile === 'competitive' || profile === 'high-fps' ? 'high' : profile === 'balanced' ? 'latency' : ''
  const extraJvm = [...profileJvmArgs(profile, javaMajor), ...(gameMode ? [`-Dvanta.perfMode=${gameMode}`] : []), ...splitArgs(settings.defaultJvmArgs), ...splitArgs(inst.jvmArgs)]
  extraJvm.unshift(...compilerArgs(cpus().length, extraJvm))
  extraJvm.push(`-Dvanta.launcher=${app.getVersion()}`, `-Dvanta.instance=${inst.id}`, `-Dvanta.skins=${paths.skins()}`, `-Dvanta.menu=${menuFile()}`)
  const service = serviceUrl()
  if (service) extraJvm.push(`-Dvanta.service=${service}`)
  if (!settings.online) extraJvm.push('-Dvanta.online=off')
  const bridge = bridgeEnv()
  if (bridge.url) extraJvm.push(`-Dvanta.bridge=${bridge.url}`)
  if (settings.hudConfigScope === 'global') extraJvm.push(`-Dvanta.config=${join(paths.root(), 'hud-global.json')}`)

  await signedIn
  await newest
  took('name and skin')
  const auth = await getSession(accountId)
  const memoryMb = inst.memoryMb ?? settings.defaultMemoryMb
  const startMb = profile === 'high-fps' || profile === 'competitive' ? startMemory(memoryMb, totalmem() / 1048576, freemem() / 1048576) : undefined
  const args = buildArgs(v, {
    versionName: inst.launchId!,
    gameDir: gdir,
    assetsRoot: paths.assets(),
    gameAssets: prepareLegacyAssets(v, gdir),
    nativesDir: nativesDir(v.id),
    librariesDir: paths.libraries(),
    classpath,
    auth: { name: auth.name, uuid: auth.uuid, accessToken: auth.accessToken, xuid: auth.xuid, userType: 'msa' },
    memoryMb,
    startMb,
    extraJvm,
    resolution: res,
    launcherName: 'vanta-client',
    launcherVersion: app.getVersion(),
    loggingArg: loggingArgument(v, paths.assets()),
    clientId: msaClientId(),
    quickPlayServer: opts.server,
    startJar: startJar(javaMajor)
  })
  if (opts.ready) {
    consoleLine(id, 'vanta', 'Connecting to the server')
    await opts.ready
  }
  checkStop(r)
  if (opts.server) consoleLine(id, 'vanta', `Joining ${opts.server} when the game has loaded`)

  // 6. spawn
  preferFastGpu(java)
  update(r, { status: 'launching' })
  consoleLine(id, 'vanta', `Starting Minecraft ${inst.mcVersion}${inst.loader !== 'vanilla' ? ` (${inst.loader} ${inst.loaderVersion ?? ''})` : ''} with ${java}`)
  log.info(`${id} was ready to start after ${Date.now() - began} ms (${times.join(', ')})`)
  log.info(`launch ${id}: ${redact([java, ...args].join(' ')).slice(0, 4000)}`)
  const proc = spawn(java, args, { cwd: gdir, windowsHide: false, detached: false, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, VANTA_BRIDGE_TOKEN: bridge.token } })
  r.proc = proc
  const startedAt = Date.now()
  const started = modFiles(id)

  const parsers = { out: new Log4jParser(), err: new Log4jParser() }
  const partial = { out: '', err: '' }
  const onData = (stream: 'out' | 'err') => (buf: Buffer) => {
    const lines = (partial[stream] + buf.toString('utf8')).split(/\r?\n/)
    partial[stream] = lines.pop() ?? ''
    for (const raw of lines) {
      if (!raw) continue
      for (const { text, level } of parsers[stream].push(raw)) {
        r.tail.push(text)
        if (r.tail.length > 600) r.tail.shift()
        consoleLine(id, level === 'ERROR' || level === 'FATAL' || stream === 'err' ? 'err' : 'out', text)
        const conn = /Connecting to ([^,\s]+), (\d+)/.exec(text)
        if (conn) onGameSession(r.session, conn[2] === '25565' ? conn[1] : `${conn[1]}:${conn[2]}`)
        if (r.joining) followJoin(id, r, text)
        if (r.session.status === 'launching' && /Sound engine started|Connecting to \S+, \d+|Vanta: title screen ready/.test(text)) {
          update(r, { status: 'running' })
        }
        // Minecraft logs "Stopping!" when it starts to quit (Quit Game, window X, or Vanta's Stop)
        if (/\bStopping!$/.test(text.trim())) {
          r.closing = true
          if (r.session.status === 'running') update(r, { status: 'stopping' })
        }
      }
    }
  }
  proc.stdout?.on('data', onData('out'))
  proc.stderr?.on('data', onData('err'))

  proc.once('spawn', () => {
    update(r, { pid: proc.pid, status: 'launching', startedAt })
    if (proc.pid && getSettings().closeOnLaunch === 'keep') bringGameToFront(proc.pid)
    if (proc.pid && profileUsesHighPriority(profile)) {
      try {
        setPriority(proc.pid, constants.priority.PRIORITY_ABOVE_NORMAL)
      } catch (e) {
        log.warn(`could not raise priority: ${errorText(e)}`)
      }
    }
    if (proc.pid) gameStarted(proc.pid, inst.id)
    const fresh = getInstance(id)
    fresh.lastPlayed = Date.now()
    saveInstance(fresh)
    afterLaunchWindow()
    // fall back to "running" after a while even if no recognisable line was printed
    setTimeout(() => r.session.status === 'launching' && update(r, { status: 'running' }), 180000)
  })

  proc.once('error', (e) => {
    update(r, { status: 'crashed', problem: `Could not start Java: ${e.message}` })
  })

  proc.once('exit', (code) => {
    if (proc.pid) gameStopped(proc.pid)
    const fresh = (() => {
      try {
        return getInstance(id)
      } catch {
        return undefined
      }
    })()
    if (fresh) {
      fresh.playTime = (fresh.playTime ?? 0) + Math.round((Date.now() - startedAt) / 1000)
      saveInstance(fresh)
    }
    const failed = !r.stopRequested && code !== 0 && code !== null
    const diagnosis = failed ? diagnose(r.tail, gdir, startedAt, proc.pid) : undefined
    const crashed = failed && !diagnosis?.closing
    if (crashed) setCrash(id, { tail: r.tail, problem: diagnosis?.problem, kind: diagnosis?.kind, report: diagnosis?.report, seconds: (Date.now() - startedAt) / 1000, mods: started })
    update(r, {
      status: crashed ? 'crashed' : 'exited',
      exitCode: code,
      problem: crashed ? diagnosis?.problem : undefined,
      crashReport: crashed ? diagnosis?.report : undefined
    })
    consoleLine(id, 'vanta', crashed ? `Minecraft crashed (exit code ${code}). ${diagnosis?.problem ?? ''}` : diagnosis?.closing ? diagnosis.problem : `Minecraft closed (exit code ${code ?? 'killed'})`)
    restoreWindow(crashed)
    if (crashed) toast('error', `${fresh?.name ?? 'Minecraft'} crashed`, diagnosis?.problem)
  })
}

/**
 * Stops an instance. While it is still preparing (downloads, Java), the launch is cancelled.
 * A running game is asked to close its window first, which lets Minecraft save the world;
 * a game that doesn't react within 10 seconds (or is still loading) is ended. One that is closing gets
 * a full minute: ending it while it saves would damage the world.
 */
export function stopGame(id: string): void {
  const r = running.get(id)
  if (!r) return
  r.stopRequested = true
  if (!r.proc) {
    for (const t of runningTasks()) if (t.snapshot().instanceId === id) t.cancel()
    return
  }
  const proc = r.proc
  if (proc.exitCode !== null || !proc.pid) return
  if (r.session.status === 'running') update(r, { status: 'stopping' })
  const kill = () => {
    if (proc.exitCode !== null) return
    if (process.platform === 'win32') spawn('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { windowsHide: true }).once('error', () => proc.kill())
    else proc.kill('SIGKILL')
  }
  if (!['running', 'stopping'].includes(r.session.status) || process.platform !== 'win32') {
    if (process.platform === 'win32') kill()
    else proc.kill()
    setTimeout(kill, 8000)
    return
  }
  // graceful: close the game window like clicking X (Minecraft saves and quits)
  const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `$p = Get-Process -Id ${proc.pid} -ErrorAction SilentlyContinue; if ($p) { [void]$p.CloseMainWindow() }`], { windowsHide: true })
  ps.once('error', kill)
  const asked = Date.now()
  const watch = setInterval(() => {
    if (proc.exitCode !== null || proc.signalCode !== null) return clearInterval(watch)
    if (Date.now() - asked < (r.closing ? 60000 : 10000)) return
    clearInterval(watch)
    kill()
  }, 500)
}

export function clearSession(id: string): void {
  const r = running.get(id)
  if (r && !['preparing', 'launching', 'running', 'stopping'].includes(r.session.status)) {
    running.delete(id)
    emit('game', { ...r.session, status: 'exited', problem: undefined })
  }
}

/** Explains a crash from the log tail, crash reports and JVM error logs. */
export function diagnose(tail: string[], gdir: string, startedAt: number, pid?: number): { problem: string; kind?: Crash['kind']; report?: string; closing?: boolean } {
  const text = tail.join('\n')
  let report: string | undefined
  try {
    const dir = join(gdir, 'crash-reports')
    if (existsSync(dir)) {
      const newest = readdirSync(dir)
        .map((f) => join(dir, f))
        .filter((f) => statSync(f).mtimeMs >= startedAt - 1000)
        .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0]
      if (newest) report = newest
    }
    if (!report && pid) {
      const hs = join(gdir, `hs_err_pid${pid}.log`)
      if (existsSync(hs)) report = hs
    }
  } catch {
    /* ignore */
  }
  const reportText = report ? readFileSync(report, 'utf8').slice(0, 20000) : ''
  const all = text + '\n' + reportText
  // you closed the game and something (often Voxy) didn't stop in time: Minecraft files that as a crash, but nothing was lost
  if (/^Description: Client shutdown/m.test(reportText)) {
    const mod = /^\tat (?:knot\/\/)?(?!java|net\.minecraft|com\.mojang)([\w.]+)\./m.exec(reportText)?.[1]?.split('.').slice(0, 4).join('.')
    return { problem: `Minecraft took too long to close${mod ? ` (waiting for ${mod})` : ''}, so it was ended. This isn't a crash while playing.`, report, closing: true }
  }
  const rules: [RegExp, string, Crash['kind']][] = [
    [/UnsupportedClassVersionError|has been compiled by a more recent version of the Java Runtime/, 'A mod or the game needs a newer Java than the one used. Remove the custom Java path or pick a newer Java.', 'java'],
    [/Incompatible mods found|Incompatible mod set|requires .* of .*, but only the wrong version is present|Mod resolution failed/i, 'Some of your mods don\'t fit together or don\'t fit this Minecraft version.', 'mods'],
    [/Missing or unsupported mandatory dependencies|ModLoadingException|Mod loading has failed|LoadingFailedException/, 'A mod failed to load: something it needs is missing or has the wrong version.', 'mods'],
    [/OutOfMemoryError|Could not reserve enough space for object heap/, 'Minecraft ran out of memory. Lower or raise the RAM setting (very high values can also fail on 32-bit Java).', 'memory'],
    [/EXCEPTION_ACCESS_VIOLATION|atio6axx|nvoglv64|ig\d+icd64/, 'The graphics driver crashed. Update your GPU driver; shader or rendering mods can also trigger this.', 'gpu'],
    [/Failed to verify username|Invalid session|401 Unauthorized/, 'Your Minecraft session was rejected. Sign in again from the account switcher.', 'login'],
    [/ClassNotFoundException|NoClassDefFoundError/, 'Game files are missing or a mod is for another loader version. Click Fix it to find out which.', 'files'],
    [/Pixel format not accelerated|GLFW error 65542|WGL: The driver does not appear to support OpenGL/, 'OpenGL is not available. Install your GPU driver (not the Windows basic display driver).', 'opengl']
  ]
  for (const [re, msg, kind] of rules) if (re.test(all)) return { problem: msg, kind, report }
  return { problem: report ? 'See the crash report for details.' : 'Check the console output for the cause.', report }
}

/**
 * Brings the game window in front of Vanta once it opens. Windows often refuses the first try while the game is
 * loading, and mods can open a new window, so this looks again for some seconds, but only while Vanta is still in
 * front: whoever has gone on to another program in the meantime is left alone. Waits up to 3 minutes for the window.
 */
export function bringGameToFront(pid: number): void {
  if (process.platform !== 'win32' || !pid) return
  const ps = `
$ErrorActionPreference = 'SilentlyContinue'
(Get-Process -Id $PID).PriorityClass = 'AboveNormal'
Add-Type -Namespace V -Name W -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int t, uint f);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
[DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
'@
$until = (Get-Date).AddMinutes(3)
$seen = $false
while ((Get-Date) -lt $until) {
  $p = Get-Process -Id ${pid}
  if (-not $p) { exit }
  $h = $p.MainWindowHandle
  if ($h -ne [IntPtr]::Zero) {
    if (-not $seen) { $seen = $true; $until = (Get-Date).AddSeconds(8) }
    [uint32]$front = 0
    [V.W]::GetWindowThreadProcessId([V.W]::GetForegroundWindow(), [ref]$front) | Out-Null
    if ($front -eq ${process.pid} -or $front -eq 0) {
      if ([V.W]::IsIconic($h)) { [V.W]::ShowWindow($h, 9) | Out-Null }
      [V.W]::SetWindowPos($h, [IntPtr](-1), 0, 0, 0, 0, 0x13) | Out-Null
      [V.W]::SetWindowPos($h, [IntPtr](-2), 0, 0, 0, 0, 0x13) | Out-Null
      [V.W]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [V.W]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
      [V.W]::SetForegroundWindow($h) | Out-Null
    } elseif ($front -ne ${pid}) { exit }
  }
  Start-Sleep -Milliseconds 300
}`
  try {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps], { windowsHide: true, stdio: 'ignore' })
    child.on('error', () => {})
    child.unref()
  } catch {
    // only a convenience
  }
}

function afterLaunchWindow(): void {
  const mode = getSettings().closeOnLaunch
  const win = mainWindow()
  if (!win) return
  if (mode === 'minimize') win.minimize()
  else if (mode === 'tray') win.hide()
}

function restoreWindow(force: boolean): void {
  const win = mainWindow()
  if (!win) return
  const anyRunning = [...running.values()].some((r) => ['launching', 'running', 'stopping'].includes(r.session.status))
  if (anyRunning && !force) return
  if (!win.isVisible() || win.isMinimized()) {
    if (force || getSettings().closeOnLaunch !== 'keep') {
      win.show()
      win.restore()
    }
  }
}

/**
 * Asks Windows to run this Java on the high-performance GPU (what Settings > Display > Graphics
 * does). Matters on laptops with a built-in and a dedicated GPU; changes nothing on one-GPU PCs.
 */
function preferFastGpu(java: string): void {
  if (process.platform !== 'win32' || !/^[A-Za-z]:\\[^"]+\.exe$/i.test(java)) return
  execFile('reg', ['add', 'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences', '/v', java, '/t', 'REG_SZ', '/d', 'GpuPreference=2;', '/f'], { windowsHide: true }, (err) => {
    if (err) log.warn(`gpu preference: ${err.message}`)
  })
}
