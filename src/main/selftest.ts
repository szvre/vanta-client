/**
 * Developer self-test, run with:  electron . --selftest=<suite> [--selftest-data=<dir>]
 * Exercises the real install / launch code paths against the real Mojang, Fabric, Forge,
 * NeoForge and Modrinth services in a scratch data folder. Not reachable from the UI.
 *
 * Suites:
 *   install:<loader>:<mc>[:<loaderVersion>]   create + install an instance
 *   boot:<loader>:<mc>                       install, then start the game with a throwaway
 *                                            offline identity and wait for the title screen
 *   modrinth                                 search + plan + install (Sodium into a Fabric instance)
 *   mrpack:<projectSlug>                     install a Modrinth modpack
 */
import { app } from 'electron'
import { bridgeEnv, startBridge } from './bridge'
import { menuFile, writeMenuDesign } from './settings'
import { gameListens, pushToGames } from './bridge/events'
import { startSocial } from './social'
import { spawn } from 'child_process'
import { appendFileSync, existsSync, readdirSync, renameSync, rmSync } from 'fs'
import { constants, setPriority, totalmem } from 'os'
import { setBackgroundQuiet, setHeavyQuiet } from './performance/quiet'
import type { PerformanceProfileId } from '@shared/types'
import { profileJvmArgs, profileUsesHighPriority, startMemory } from './performance/profiles'
import { join } from 'path'
import { overrideDataRoot, paths, resourcePath } from './core/paths'
import { initLog } from './core/log'
import type { Loader } from '@shared/types'
import { createInstanceRecord, gameDir, getInstance, listInstances } from './instances/store'
import { installInstance } from './minecraft/launch'
import { resolveVersion } from './minecraft/manifest'
import { activeLibraries, clientJarPath, libraryArtifact, nativesDir, prepareLegacyAssets } from './minecraft/install'
import { buildArgs, loggingArgument } from './minecraft/args'
import { ensureRuntime } from './java/runtime'
import { javaComponent } from './minecraft/versionjson'
import { copyFileSync } from 'fs'
import * as mods from './modrinth/mods'
import * as mr from './modrinth/api'
import { installModrinthPack } from './modrinth/mrpack'
import { ensureVantaMod, removeVantaMod, vantaSupported } from './vanta/mod'
import { fitMods } from './modrinth/fit'
import { ensureDefaultMods } from './performance/defaults'
import { firstStartOptions } from './instances/firststart'
import { deleteInstance, saveInstance } from './instances/store'

let out = ''
/** Counted from "Vanta selftest: PROBLEM" lines; any of them fails the suite. */
let gameProblems = 0
function say(m: string): void {
  const line = `[selftest] ${m}`
  console.log(line)
  if (out) appendFileSync(out, line + '\n')
}

async function install(loader: Loader, mc: string, lv?: string) {
  const name = process.env['VANTA_SELFTEST_INSTANCE'] ?? `selftest ${loader} ${mc}`
  const existing = listInstances().find((i) => i.name === name)
  const inst = existing ?? createInstanceRecord({ name, mcVersion: mc, loader, loaderVersion: lv, vantaMod: true })
  const t0 = Date.now()
  const done = await installInstance(inst.id)
  say(`installed ${name} -> ${done.launchId} (loader ${done.loaderVersion ?? '-'}) in ${((Date.now() - t0) / 1000).toFixed(1)} s`)
  return done
}

async function boot(loader: Loader, mc: string, ingame = false) {
  const inst = await install(loader, mc)
  const v = await resolveVersion(inst.launchId!)
  const java = await ensureRuntime(javaComponent(v))
  const gdir = gameDir(inst)
  if (inst.vantaMod) say(ensureVantaMod(inst, gdir).message)
  if (!vantaSupported(inst)) say(`first start options written: ${firstStartOptions(gdir)}`) // with the mod, the mod does it
  const classpath: string[] = []
  for (const lib of activeLibraries(v)) {
    const a = libraryArtifact(lib)
    if (a) classpath.push(a.path)
  }
  // the in-game test also exercises the launcher <-> game bridge (friends use a local dev service when one is set)
  if (ingame) {
    await startBridge()
    if (process.env['VANTA_SERVICE_URL']) startSocial()
  }
  writeMenuDesign()
  const bridge = bridgeEnv()
  const launchJar = clientJarPath(inst.launchId!)
  if (!existsSync(launchJar)) copyFileSync(clientJarPath(v.jar ?? mc), launchJar)
  classpath.push(launchJar)
  const args = buildArgs(v, {
    versionName: inst.launchId!,
    gameDir: gdir,
    assetsRoot: paths.assets(),
    gameAssets: prepareLegacyAssets(v, gdir),
    nativesDir: nativesDir(v.id),
    librariesDir: paths.libraries(),
    classpath,
    // throwaway offline identity: only for this boot test, never used by the UI
    auth: { name: process.env['VANTA_SELFTEST_NAME'] ?? 'VantaSelfTest', uuid: process.env['VANTA_SELFTEST_UUID'] ?? '00000000000000000000000000000000', accessToken: '0', userType: 'msa' },
    memoryMb: 3072,
    extraJvm: ingame
      ? [`-Dvanta.selftest=${process.env['VANTA_SELFTEST_MODE'] ?? 'screens'}`, ...(process.env['VANTA_SELFTEST_JVM'] ?? '').split(' ').filter(Boolean), ...(process.env['VANTA_SELFTEST_SERVER'] ? [`-Dvanta.selftest.server=${process.env['VANTA_SELFTEST_SERVER']}`] : []), ...((process.env['VANTA_SELFTEST_JVM'] ?? '').split(' ').filter(Boolean)), `-Dvanta.launcher=${app.getVersion()}`, `-Dvanta.skins=${paths.skins()}`, `-Dvanta.menu=${menuFile()}`, ...(process.env['VANTA_SELFTEST_BRIDGE'] ?? bridge.url ? [`-Dvanta.bridge=${process.env['VANTA_SELFTEST_BRIDGE'] ?? bridge.url}`] : [])]
      : ['-Dvanta.selftest=true'],
    resolution: process.env['VANTA_SELFTEST_MODE'] === 'menus' ? { width: 1920, height: 1080, fullscreen: false } : { width: 960, height: 540, fullscreen: false },
    launcherName: 'vanta-client',
    launcherVersion: app.getVersion(),
    loggingArg: loggingArgument(v, paths.assets()),
    startJar: (v.javaVersion?.majorVersion ?? 21) >= 17 ? resourcePath('start', 'vanta-start.jar') : undefined
  })
  say(`starting ${inst.launchId} with ${java}`)
  const proc = spawn(java, args, { cwd: gdir, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, VANTA_BRIDGE_TOKEN: bridge.token } })
  const result = await new Promise<string>((resolve) => {
    let buf = ''
    const limit = ingame ? 480000 : 240000
    const timer = setTimeout(() => resolve(ingame ? 'TIMEOUT (in-game test did not finish in 480 s)' : 'TIMEOUT (no title screen in 240 s)'), limit)
    const onLine = (d: Buffer) => {
      buf += d.toString()
      const lines = buf.split(/\r?\n/)
      buf = lines.pop() ?? ''
      for (const l of lines) {
        if (/Vanta|vanta/.test(l)) say(`  game: ${l.slice(0, 200)}`)
        if (/Exception|ERROR/.test(l) && !/Failed to verify|Realms|authlib|YggdrasilUserApiService|Failed to fetch user properties|profile public key/i.test(l)) say(`  game: ${l.slice(0, 240)}`)
        if (ingame) {
          if (/Vanta selftest: PROBLEM/.test(l)) gameProblems++
          if (/Vanta selftest: DONE/.test(l)) { clearTimeout(timer); resolve('BOOTED and in-game test finished') }
          continue
        }
        if (/Sound engine started|Created: \d+x\d+x\d+ minecraft:textures\/atlas|Backend library:/.test(l)) {
          clearTimeout(timer)
          setTimeout(() => resolve(`BOOTED (${l.trim().slice(0, 120)})`), 8000)
        }
      }
    }
    proc.stdout.on('data', onLine)
    proc.stderr.on('data', onLine)
    proc.on('exit', (code) => {
      clearTimeout(timer)
      resolve(`EXITED early with code ${code}`)
    })
  })
  say(`boot ${loader} ${mc}: ${result}`)
  if (ingame) {
    const shots = join(gdir, 'screenshots')
    const files = existsSync(shots) ? readdirSync(shots).filter((f) => f.startsWith('vanta-selftest-')) : []
    say(`screenshots: ${files.map((f) => join(shots, f)).join(', ') || 'none'}`)
    await new Promise((r) => setTimeout(r, 4000))
    if (files.length < 3 && process.env['VANTA_SELFTEST_MODE'] !== 'stress') return false
  }
  // screenshot folder check for the screenshots module
  say(`game dir: ${gdir} (mods: ${existsSync(join(gdir, 'mods')) ? readdirSync(join(gdir, 'mods')).join(', ') : 'none'})`)
  proc.kill()
  return result.startsWith('BOOTED')
}

/** The speed mods arrive on their own, and stay away once the player has removed or switched them off. */
async function defaults(loader: Loader, mc: string) {
  let ok = true
  const check = (name: string, pass: boolean, more = '') => {
    if (!pass) ok = false
    say(`${pass ? 'PASS' : 'FAIL'} ${name}${more ? `: ${more}` : ''}`)
  }
  const names = async (id: string) => (await mods.listInstalled(id, 'mod')).map((m) => m.fileName)
  const fresh = createInstanceRecord({ name: `defaults ${loader} ${mc} ${Date.now()}`, mcVersion: mc, loader, vantaMod: true })
  await installInstance(fresh.id)
  const first = await names(fresh.id)
  check('new instance has the speed mods', loader === 'vanilla' ? first.length === 0 : first.length >= 3, first.join(', '))
  if (loader !== 'vanilla') {
    const dir = join(gameDir(getInstance(fresh.id)), 'mods')
    const gone = first.find((f) => /^(lithium|ferritecore)/i.test(f))!
    const off = first.find((f) => /^(entityculling|modernfix)/i.test(f))!
    rmSync(join(dir, gone))
    renameSync(join(dir, off), join(dir, off + '.disabled'))
    await ensureDefaultMods(fresh.id)
    const again = readdirSync(dir)
    check('a deleted mod stays deleted', !again.some((f) => f.startsWith(gone.slice(0, 7))), gone)
    check('a switched-off mod stays off', again.includes(off + '.disabled') && !again.includes(off), off)
    // an instance from before: installed, no mods, nothing remembered
    for (const f of readdirSync(dir)) rmSync(join(dir, f))
    saveInstance({ ...getInstance(fresh.id), defaultMods: undefined, defaultModsNext: undefined, perfModsOffered: true })
    await ensureDefaultMods(fresh.id)
    check('an older instance without mods gets them', (await names(fresh.id)).length >= 3)
  }
  await deleteInstance(fresh.id)
  return ok
}

/** Adds a mod the way a player does and looks at what became of the others:  --selftest=fit:voxy,nvidium */
async function fit(projects: string[]) {
  let ok = true
  for (const p of projects) {
    const name = `compat ${p}`
    for (const old of listInstances().filter((i) => i.name === name)) await deleteInstance(old.id)
    const inst = createInstanceRecord({ name, mcVersion: '1.21.11', loader: 'fabric', vantaMod: true })
    await installInstance(inst.id)
    const show = async () => (await mods.listInstalled(inst.id, 'mod')).map((m) => m.fileName).join(', ')
    say(`${p} before: ${await show()}`)
    const plan = await mods.planInstall(inst.id, p, undefined, 'mod')
    say(`  plan problems=${JSON.stringify(plan.problems)} conflicts=${JSON.stringify(plan.conflicts)}`)
    await mods.executePlan(inst.id, plan, 'mod')
    const said: string[] = []
    await fitMods(inst.id, (l) => { said.push(l); say(`  ${l}`) })
    say(`${p} after: ${await show()}`)
    const after = said.length
    await fitMods(inst.id, (l) => { said.push(l); say(`  second time: ${l}`) })
    if (said.length !== after) ok = false
    if (process.env['VANTA_FIT_REMOVE']) {
      mods.removeContent(inst.id, plan.items[0].fileName, 'mod')
      await fitMods(inst.id, (l) => say(`  removed again: ${l}`))
      say(`${p} removed: ${await show()}`)
    }
  }
  return ok
}

async function modrinth() {
  const inst = await install('fabric', '1.21.11')
  const res = await mr.search({ query: 'sodium', projectType: 'mod', sort: 'relevance', offset: 0, limit: 5, gameVersions: ['1.21.11'], loaders: ['fabric'] })
  say(`search 'sodium': ${res.total_hits} hits, first = ${res.hits[0]?.title}`)
  const plan = await mods.planInstall(inst.id, res.hits[0].project_id, undefined, 'mod')
  say(`plan: ${JSON.stringify(plan.items.map((i) => `${i.title} ${i.versionNumber} (${i.reason})`))} problems=${JSON.stringify(plan.problems)}`)
  await mods.executePlan(inst.id, plan, 'mod')
  // something with a required dependency: Mod Menu has none; use "Iris" (depends on Sodium)
  const iris = await mods.planInstall(inst.id, 'iris', undefined, 'mod')
  say(`plan iris: ${JSON.stringify(iris.items.map((i) => `${i.title} (${i.reason})`))} already=${JSON.stringify(iris.alreadyInstalled)} problems=${JSON.stringify(iris.problems)}`)
  await mods.executePlan(inst.id, iris, 'mod')
  const list = await mods.listInstalled(inst.id, 'mod', true)
  say(`installed: ${list.map((m) => `${m.name} ${m.version} enabled=${m.enabled}`).join('; ')}`)
  // incompatible request: a Forge-only version should be refused for Fabric
  const bad = await mods.planInstall(inst.id, 'create', undefined, 'mod')
  say(`plan create (forge/neoforge mod) on fabric: problems=${JSON.stringify(bad.problems)}`)
  return list.length >= 2
}

/**
 * Frame-time benchmark of an existing instance (dev only):  --selftest=bench:<instance name>
 * Env: VANTA_BENCH_JAR (the vantabench mod jar), VANTA_BENCH_OUT (result json), VANTA_BENCH_VANTA=on|off,
 * VANTA_BENCH_PROFILE=none|balanced|high-fps|competitive (the launcher's JVM flags + priority),
 * VANTA_BENCH_HUD=none|<module ids> (Vanta only), VANTA_BENCH_MEM (MB), VANTA_BENCH_LABEL.
 */
async function bench(name: string) {
  const env = process.env
  const found = listInstances().find((i) => i.name === name)
  if (!found) throw new Error(`no instance named ${name}`)
  const inst = await installInstance(found.id)
  const v = await resolveVersion(inst.launchId!)
  const java = await ensureRuntime(javaComponent(v))
  const gdir = gameDir(inst)
  const modsDir = join(gdir, 'mods')
  // the benchmark mod (and nothing else of ours) is added for the run
  for (const f of readdirSync(modsDir)) if (/^vantabench-.*\.jar$/.test(f)) rmSync(join(modsDir, f))
  // VANTA_BENCH_JOIN=<address>: no benchmark; the open game is asked to join that server, the way "Join" in the launcher does
  const joinTo = env['VANTA_BENCH_JOIN']
  if (joinTo) await startBridge()
  else copyFileSync(env['VANTA_BENCH_JAR']!, join(modsDir, 'vantabench-bench.jar'))
  if (env['VANTA_BENCH_VANTA'] === 'off') removeVantaMod(gdir)
  else say(ensureVantaMod({ ...inst, vantaMod: true }, gdir).message)
  const classpath: string[] = []
  for (const lib of activeLibraries(v)) {
    const a = libraryArtifact(lib)
    if (a) classpath.push(a.path)
  }
  const launchJar = clientJarPath(inst.launchId!)
  if (!existsSync(launchJar)) copyFileSync(clientJarPath(v.jar ?? v.id), launchJar)
  classpath.push(launchJar)
  if (env['VANTA_BENCH_CP']) classpath.push(...env['VANTA_BENCH_CP'].split(';').filter(Boolean))
  const profile = (env['VANTA_BENCH_PROFILE'] ?? 'none') as PerformanceProfileId | 'none'
  const javaMajor = v.javaVersion?.majorVersion ?? 21
  const extra = [
    ...(profile === 'none' ? [] : profileJvmArgs(profile, javaMajor)),
    `-Dvantabench.out=${env['VANTA_BENCH_OUT']}`,
    `-Dvantabench.label=${env['VANTA_BENCH_LABEL'] ?? ''}`,
    ...(env['VANTA_BENCH_HUD'] ? [`-Dvantabench.hud=${env['VANTA_BENCH_HUD']}`] : []),
    ...(env['VANTA_BENCH_SECONDS'] ? [`-Dvantabench.seconds=${env['VANTA_BENCH_SECONDS']}`] : []),
    ...(env['VANTA_BENCH_WARM'] ? [`-Dvantabench.warm=${env['VANTA_BENCH_WARM']}`] : []),
    ...(env['VANTA_BENCH_SERVER'] ? [`-Dvantabench.server=${env['VANTA_BENCH_SERVER']}`] : []),
    ...(env['VANTA_BENCH_JVM'] ? env['VANTA_BENCH_JVM'].split(' ').filter(Boolean) : []),
    ...(env['VANTA_BENCH_ENTITIES'] ? [`-Dvantabench.entities=${env['VANTA_BENCH_ENTITIES']}`] : []),
    ...(joinTo ? [`-Dvanta.instance=${inst.id}`, `-Dvanta.bridge=${bridgeEnv().url}`] : []),
    `-Dvanta.launcher=${app.getVersion()}`
  ]
  const args = buildArgs(v, {
    versionName: inst.launchId!,
    gameDir: gdir,
    assetsRoot: paths.assets(),
    gameAssets: prepareLegacyAssets(v, gdir),
    nativesDir: nativesDir(v.id),
    librariesDir: paths.libraries(),
    classpath,
    auth: { name: 'VantaBench', uuid: 'f3e16076c23a379ca03601bca2e2bddc', accessToken: '0', userType: 'msa' },
    memoryMb: Number(env['VANTA_BENCH_MEM'] ?? inst.memoryMb ?? 4096),
    startMb: profile === 'none' ? undefined : startMemory(Number(env['VANTA_BENCH_MEM'] ?? inst.memoryMb ?? 4096), totalmem() / 1048576),
    extraJvm: extra,
    resolution: { width: 1600, height: 900, fullscreen: false },
    launcherName: 'vanta-client',
    launcherVersion: app.getVersion(),
    loggingArg: loggingArgument(v, paths.assets()),
    quickPlayServer: env['VANTA_BENCH_QUICKPLAY'] || undefined,
    startJar: env['VANTA_BENCH_START'] === 'off' ? undefined : resourcePath('start', 'vanta-start.jar')
  })
  say(`bench ${name}: vanta ${env['VANTA_BENCH_VANTA'] ?? 'on'}, profile ${profile}, hud ${env['VANTA_BENCH_HUD'] ?? '(as saved)'}`)
  const proc = spawn(java, args, { cwd: gdir, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, VANTA_BRIDGE_TOKEN: bridgeEnv().token } })
  if (profile !== 'none' && proc.pid && profileUsesHighPriority(profile) && env['VANTA_BENCH_PRIO'] !== 'normal') {
    try {
      setPriority(proc.pid, constants.priority.PRIORITY_ABOVE_NORMAL)
    } catch {
      /* not fatal */
    }
  }
  // VANTA_BENCH_QUIET=1: other programs get a lower priority while it runs, as in a real launch
  const quiet = env['VANTA_BENCH_QUIET'] === '1'
  if (quiet) void setBackgroundQuiet(true, true)
  const heavy = env['VANTA_BENCH_HEAVY'] === '1'
  if (heavy) void setHeavyQuiet(true, true)
  const result = await new Promise<string>((resolve) => {
    let buf = ''
    const timer = setTimeout(() => resolve('TIMEOUT'), Number(env['VANTA_BENCH_LIMIT'] ?? 600) * 1000)
    const onLine = (d: Buffer) => {
      buf += d.toString()
      const lines = buf.split(/\r?\n/)
      buf = lines.pop() ?? ''
      for (const l of lines) {
        if (/Vanta bench|Exception in|FATAL|crash/i.test(l)) say(`  game: ${l.slice(0, 220)}`)
        if (joinTo && /Sound engine started/.test(l)) {
          setTimeout(() => {
            say(`  game at the title screen, listening: ${gameListens(inst.id)}; asking it to join ${joinTo}`)
            pushToGames({ type: 'join', instance: inst.id, address: joinTo, name: 'Join test' })
          }, 9000)
        }
        if (joinTo && /asked to join|Connecting to|disconnected with|Couldn't connect/.test(l)) say(`  game: ${l.slice(0, 200)}`)
        if (joinTo && /Loaded \d+ advancements|\[CHAT\]/.test(l)) { say(`  in the world: ${l.slice(0, 160)}`); clearTimeout(timer); resolve('DONE') }
        if (/Vanta bench: DONE/.test(l)) { clearTimeout(timer); resolve('DONE') }
      }
    }
    proc.stdout.on('data', onLine)
    proc.stderr.on('data', onLine)
    proc.on('exit', (code) => { clearTimeout(timer); resolve(`EXITED ${code}`) })
  })
  if (quiet) await setBackgroundQuiet(false, true)
  if (heavy) await setHeavyQuiet(false, true)
  await new Promise((r) => setTimeout(r, 6000))
  try { proc.kill() } catch { /* gone */ }
  for (const f of readdirSync(modsDir)) if (/^vantabench-.*\.jar$/.test(f)) rmSync(join(modsDir, f))
  say(`bench result: ${result}`)
  return result === 'DONE' || result === 'EXITED 0'
}

export async function runSelftest(spec: string, dataDir: string, outFile?: string): Promise<void> {
  out = outFile ?? ''
  overrideDataRoot(dataDir)
  initLog(paths.logs())
  say(`suite ${spec}, data ${dataDir}`)
  let ok = false
  try {
    const [kind, a, b, c] = spec.split(':')
    if (kind === 'ingame') ok = await boot(a as Loader, b, true)
    else if (kind === 'install') ok = !!(await install(a as Loader, b, c)).installed
    else if (kind === 'boot') ok = await boot(a as Loader, b)
    else if (kind === 'defaults') ok = await defaults(a as Loader, b)
    else if (kind === 'fit') ok = await fit(a.split(','))
    else if (kind === 'modrinth') ok = await modrinth()
    else if (kind === 'bench') ok = await bench(a)
    else if (kind === 'mrpack') {
      const inst = await installModrinthPack(a)
      say(`modpack installed as ${inst.name}: ${inst.launchId}, mods: ${readdirSync(join(gameDir(getInstance(inst.id)), 'mods')).length}`)
      ok = true
    } else say('unknown suite')
  } catch (e) {
    say(`FAILED: ${e instanceof Error ? e.stack : e}`)
  }
  if (gameProblems > 0) {
    say(`the game reported ${gameProblems} problem(s)`)
    ok = false
  }
  say(ok ? 'RESULT PASS' : 'RESULT FAIL')
  app.exit(ok ? 0 : 1)
}
