import { join } from 'path'
import { rulesAllow, type Arg, type Features, type VersionJson } from './versionjson'

export interface LaunchContext {
  versionName: string
  gameDir: string
  assetsRoot: string
  /** legacy virtual/resources dir for old versions */
  gameAssets?: string
  nativesDir: string
  librariesDir: string
  classpath: string[]
  auth: { name: string; uuid: string; accessToken: string; xuid?: string; userType: 'msa' }
  memoryMb: number
  extraJvm: string[]
  extraGame?: string[]
  resolution?: { width: number; height: number; fullscreen: boolean }
  launcherName: string
  launcherVersion: string
  loggingArg?: string
  clientId?: string
  /** memory taken at the start; Java grows from there */
  startMb?: number
  /** "host" or "host:port": join this server once the game has loaded */
  quickPlayServer?: string
  /** Vanta's start helper (vanta-start.jar), for Fabric */
  startJar?: string
}

/** Splits a user-typed argument string, honouring double quotes. */
export function splitArgs(s: string | undefined): string[] {
  if (!s) return []
  const out: string[] = []
  const re = /"([^"]*)"|(\S+)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(s))) out.push(m[1] ?? m[2])
  return out
}

function expand(args: Arg[], features: Features): string[] {
  const out: string[] = []
  for (const a of args) {
    if (typeof a === 'string') out.push(a)
    else if (rulesAllow(a.rules, features)) out.push(...(Array.isArray(a.value) ? a.value : [a.value]))
  }
  return out
}

/** Builds the full java command line (everything after the java executable). */
export function buildArgs(v: VersionJson, ctx: LaunchContext): string[] {
  const sep = process.platform === 'win32' ? ';' : ':'
  const helped = !!ctx.startJar && v.mainClass === 'net.fabricmc.loader.impl.launch.knot.KnotClient'
  const features: Features = { has_custom_resolution: !!ctx.resolution && !ctx.resolution.fullscreen, is_quick_play_multiplayer: !!ctx.quickPlayServer }
  const vars: Record<string, string> = {
    auth_player_name: ctx.auth.name,
    version_name: ctx.versionName,
    game_directory: ctx.gameDir,
    assets_root: ctx.assetsRoot,
    game_assets: ctx.gameAssets ?? ctx.assetsRoot,
    assets_index_name: v.assetIndex?.id ?? v.assets ?? 'legacy',
    auth_uuid: ctx.auth.uuid,
    auth_access_token: ctx.auth.accessToken,
    auth_session: `token:${ctx.auth.accessToken}:${ctx.auth.uuid}`,
    auth_xuid: ctx.auth.xuid ?? '0',
    clientid: ctx.clientId ?? '',
    user_type: ctx.auth.userType,
    user_properties: '{}',
    version_type: v.type ?? 'release',
    resolution_width: String(ctx.resolution?.width ?? 854),
    resolution_height: String(ctx.resolution?.height ?? 480),
    natives_directory: ctx.nativesDir,
    launcher_name: ctx.launcherName,
    launcher_version: ctx.launcherVersion,
    classpath: (helped ? [...ctx.classpath, ctx.startJar!] : ctx.classpath).join(sep),
    classpath_separator: sep,
    library_directory: ctx.librariesDir,
    primary_jar_name: `${ctx.versionName}.jar`,
    quickPlayMultiplayer: ctx.quickPlayServer ?? ''
  }
  const sub = (s: string) => s.replace(/\$\{([a-zA-Z_]+)\}/g, (m, k: string) => (k in vars ? vars[k] : m))

  const jvm: string[] = [`-Xmx${ctx.memoryMb}M`, `-Xms${ctx.startMb ?? Math.min(ctx.memoryMb, 1024)}M`, ...ctx.extraJvm]
  if (ctx.loggingArg) jvm.push(ctx.loggingArg)
  if (v.arguments?.jvm) jvm.push(...expand(v.arguments.jvm, features).map(sub))
  else jvm.push(sub('-Djava.library.path=${natives_directory}'), '-cp', vars.classpath)

  let game: string[]
  if (v.arguments?.game) game = expand(v.arguments.game, features).map(sub)
  else {
    game = (v.minecraftArguments ?? '').split(' ').filter(Boolean).map(sub)
    if (ctx.resolution && !ctx.resolution.fullscreen) game.push('--width', vars.resolution_width, '--height', vars.resolution_height)
  }
  // drop quick-play/demo leftovers whose placeholders were not filled
  game = game.filter((g, i, arr) => !/\$\{[a-zA-Z_]+\}/.test(g) && !(g.startsWith('--') && /\$\{/.test(arr[i + 1] ?? '')))
  if (ctx.quickPlayServer && !game.includes('--quickPlayMultiplayer')) {
    // versions before quick play (1.20) take --server/--port
    const m = /^(.+?)(?::(\d{1,5}))?$/.exec(ctx.quickPlayServer)!
    game.push('--server', m[1], '--port', m[2] ?? '25565')
  }
  if (ctx.resolution?.fullscreen) game.push('--fullscreen')
  if (ctx.extraGame) game.push(...ctx.extraGame)

  // the player's own memory limit replaces Vanta's, and the start size goes with it: Java refuses one above the limit
  const userXmx = ctx.extraJvm.some((a) => a.startsWith('-Xmx') || a.startsWith('-XX:MaxHeapSize='))
  // Java refuses two garbage collectors at once: the player's own choice wins
  const ownGc = ctx.extraJvm.some((a) => /^-XX:\+Use(Z|Shenandoah|Parallel|ParallelOld|Serial|ConcMarkSweep|Epsilon)GC$/.test(a))
  const finalJvm = jvm.filter((a, i) => !(userXmx && i < 2) && !(ownGc && a === '-XX:+UseG1GC'))
  return [...finalJvm, helped ? 'com.vantaclient.start.Main' : v.mainClass, ...game]
}

export function loggingArgument(v: VersionJson, assetsRoot: string): string | undefined {
  const lc = v.logging?.client
  if (!lc) return undefined
  return lc.argument.replace('${path}', join(assetsRoot, 'log_configs', lc.file.id))
}
