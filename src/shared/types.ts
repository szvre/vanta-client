// Types shared by the Electron main process and the React renderer.

export type Loader = 'vanilla' | 'fabric' | 'forge' | 'neoforge'

export const LOADER_LABEL: Record<Loader, string> = {
  vanilla: 'Vanilla',
  fabric: 'Fabric',
  forge: 'Forge',
  neoforge: 'NeoForge'
}

export interface InstanceResolution {
  width: number
  height: number
  fullscreen: boolean
}

export interface Instance {
  id: string
  name: string
  mcVersion: string
  loader: Loader
  loaderVersion?: string
  /** 'builtin:<name>' or a file name inside the instance folder (icon.png) */
  icon?: string
  created: number
  lastPlayed?: number
  /** seconds */
  playTime: number
  /** absolute path to java(w).exe, overrides the automatic runtime */
  javaPath?: string
  memoryMb?: number
  jvmArgs?: string
  resolution?: InstanceResolution
  /** install the Vanta in-game client mod when supported */
  vantaMod: boolean
  /** Mod Menu was installed (or offered) once; a player who removes it keeps it removed */
  modMenuOffered?: boolean
  /** an older Vanta added its speed mods (or, by mistake, decided not to) */
  perfModsOffered?: boolean
  /** speed mods (Modrinth project ids) that were added or already there: never added a second time */
  defaultMods?: string[]
  /** mods Vanta switched off because another one can't run with them: file name -> id of that other mod */
  setAside?: Record<string, string>
  /** the mods folder as it was when the check before a start last found nothing to change */
  fitted?: string
  /** when to look again for speed mods that had no version for this Minecraft yet */
  defaultModsNext?: number
  /** version id that is launched (e.g. fabric-loader-0.20.1-1.21.11), set by the installer */
  launchId?: string
  /** true once the game, loader and files are installed */
  installed: boolean
  /** custom game directory (absolute). Defaults to <instance>/minecraft */
  gameDir?: string
  source?: { type: 'modrinth'; projectId?: string; versionId?: string; name?: string }
  performanceProfile?: PerformanceProfileId
}

export interface CreateInstanceRequest {
  name: string
  mcVersion: string
  loader: Loader
  loaderVersion?: string
  icon?: string
  /** path to an image file the user picked */
  iconFile?: string
  javaPath?: string
  memoryMb?: number
  gameDir?: string
  vantaMod?: boolean
}

export interface McVersion {
  id: string
  type: 'release' | 'snapshot' | 'old_beta' | 'old_alpha'
  releaseTime: string
}

export interface LoaderVersion {
  version: string
  stable: boolean
  /** recommended / latest markers where the loader provides them */
  tag?: 'recommended' | 'latest'
}

export type TaskStatus = 'running' | 'done' | 'error' | 'cancelled'

export interface TaskProgress {
  id: string
  title: string
  /** what is happening right now, e.g. "Downloading assets" */
  stage: string
  done: number
  total: number
  status: TaskStatus
  error?: string
  instanceId?: string
  cancellable: boolean
}

export type GameStatus = 'preparing' | 'launching' | 'running' | 'stopping' | 'exited' | 'crashed'

export interface GameSession {
  instanceId: string
  pid?: number
  status: GameStatus
  startedAt: number
  exitCode?: number | null
  /** short human explanation of a failure */
  problem?: string
  crashReport?: string
}

/** One thing that keeps an instance from starting, in plain words. */
export interface ModProblem {
  title: string
  text?: string
  iconUrl?: string | null
}

/** One thing Vanta does about it. */
export interface FixStep {
  kind: 'update' | 'older' | 'add' | 'on' | 'remove' | 'off' | 'again' | 'loader' | 'java' | 'files'
  name: string
  from?: string
  to?: string
  /** why a mod has to go, or what the step does */
  why?: string
  iconUrl?: string | null
}

/** Problems that belong together, and what solves all of them. */
export interface ProblemGroup {
  problems: ModProblem[]
  /** empty: nothing Vanta can do by itself, the text says what to do */
  steps: FixStep[]
}

export interface Checkup {
  instanceId: string
  groups: ProblemGroup[]
  /** Minecraft's or the loader's own words about it */
  exact: string[]
  /** Modrinth could not be reached: versions could not be looked up */
  offline?: boolean
}

/** The last bigger change to an instance's mods, which can be taken back (and then done again). */
export interface ModUndo {
  /** what the button would do now */
  next: 'undo' | 'redo'
  what: 'update' | 'fix'
  count: number
  time: number
}

export interface UpdateAllResult {
  updated: string[]
  /** left at the version they have, because another mod can't work with the new one */
  kept: string[]
  failed: string[]
  /** other mods that changed so that everything fits */
  also: string[]
}

export interface UpgradeTarget {
  id: string
  date: string
  /** mods that have a version for it */
  ready: number
  /** the Vanta in-game client is out for it */
  vanta?: boolean
  total: number
}

export interface UpgradeMod {
  name: string
  iconUrl?: string | null
  from?: string
  to?: string
  /** only a test version is out */
  test?: boolean
  /** not on Modrinth */
  unknown?: boolean
}

export interface UpgradePlan {
  mc: string
  /** what the copy would be called */
  name: string
  ready: UpgradeMod[]
  /** the installed file works on the new version too */
  same: UpgradeMod[]
  missing: UpgradeMod[]
  /** mods that are switched off now */
  off: number
  /** the Vanta in-game client is out for it */
  vanta: boolean
}

export interface UpgradeResult {
  instanceId: string
  name: string
  updated: number
  off: { name: string; iconUrl?: string | null; why: string }[]
}

export interface ConsoleLine {
  instanceId: string
  stream: 'out' | 'err' | 'vanta'
  text: string
  time: number
}

export interface Account {
  /** Minecraft profile UUID without dashes */
  id: string
  name: string
  type: 'msa'
  /** current skin texture URL from the profile */
  skinUrl?: string
  skinVariant?: 'classic' | 'slim'
  capes?: { id: string; alias: string; url: string; active: boolean }[]
  /** access token expired and refresh failed: the user must sign in again */
  needsReauth?: boolean
}

export interface AccountsState {
  accounts: Account[]
  activeId?: string
}

export interface DeviceCodePrompt {
  userCode: string
  verificationUri: string
  expiresIn: number
  message: string
}

export interface AuthProgress {
  stage: 'waiting' | 'xbox' | 'minecraft' | 'profile' | 'done' | 'error'
  message: string
}

// ---------- Modrinth ----------

export interface ModrinthSearchHit {
  project_id: string
  project_type: string
  slug: string
  title: string
  description: string
  author: string
  icon_url?: string | null
  downloads: number
  follows: number
  categories: string[]
  display_categories?: string[]
  versions: string[]
  latest_version?: string
  date_modified: string
  client_side?: string
  server_side?: string
  gallery?: string[]
  featured_gallery?: string | null
}

export interface ModrinthSearchResult {
  hits: ModrinthSearchHit[]
  offset: number
  limit: number
  total_hits: number
}

export type ModrinthSort = 'relevance' | 'downloads' | 'follows' | 'newest' | 'updated'

export interface ModrinthSearchRequest {
  query: string
  projectType: 'mod' | 'modpack' | 'resourcepack' | 'shader'
  sort: ModrinthSort
  offset: number
  limit: number
  gameVersions?: string[]
  loaders?: string[]
  categories?: string[]
  clientSide?: boolean
}

export interface ModrinthProject {
  id: string
  slug: string
  title: string
  description: string
  body: string
  icon_url?: string | null
  downloads: number
  followers: number
  categories: string[]
  loaders: string[]
  game_versions: string[]
  client_side: string
  server_side: string
  source_url?: string | null
  issues_url?: string | null
  wiki_url?: string | null
  discord_url?: string | null
  license?: { id: string; name: string }
  gallery: { url: string; featured: boolean; title?: string | null; description?: string | null }[]
  team: string
  published: string
  updated: string
  project_type: string
}

export interface ModrinthFile {
  url: string
  filename: string
  primary: boolean
  size: number
  hashes: { sha1: string; sha512: string }
}

export interface ModrinthDependency {
  version_id?: string | null
  project_id?: string | null
  file_name?: string | null
  dependency_type: 'required' | 'optional' | 'incompatible' | 'embedded'
}

export interface ModrinthVersion {
  id: string
  project_id: string
  name: string
  version_number: string
  changelog?: string | null
  game_versions: string[]
  loaders: string[]
  version_type: 'release' | 'beta' | 'alpha'
  date_published: string
  downloads: number
  files: ModrinthFile[]
  dependencies: ModrinthDependency[]
}

export interface ModrinthTeamMember {
  user: { username: string; avatar_url?: string }
  role: string
}

export interface InstalledMod {
  sha1?: string
  fileName: string
  enabled: boolean
  size: number
  name: string
  version?: string
  projectId?: string
  versionId?: string
  iconUrl?: string | null
  /** project ids this mod requires, from Modrinth metadata */
  dependsOn?: string[]
  updateAvailable?: { versionId: string; versionNumber: string }
}

/** What became of the files dragged into the window. */
export interface AddedFiles {
  added: { name: string; type: 'mod' | 'resourcepack' | 'shader'; file: string; replaced: boolean }[]
  failed: { file: string; why: string }[]
}

/** What became of the plugins and mods dragged onto a server. */
export interface ServerFilesAdded {
  added: { name: string; file: string; replaced: boolean }[]
  failed: { file: string; why: string }[]
  /** the server runs: they load at its next start */
  restart: boolean
}

export interface InstallPlanItem {
  projectId: string
  title: string
  versionId: string
  versionNumber: string
  fileName: string
  size: number
  reason: 'requested' | 'dependency'
}

export interface InstallPlan {
  items: InstallPlanItem[]
  alreadyInstalled: string[]
  /** human readable problems that block the install */
  problems: string[]
  /** installed mods the new ones declare as incompatible */
  conflicts: string[]
}

// ---------- Screenshots ----------

export interface Screenshot {
  /** absolute path */
  path: string
  fileName: string
  instanceId: string
  instanceName: string
  /** ms since epoch */
  time: number
  size: number
  source: 'java' | 'bedrock'
}

// ---------- Skins ----------

export interface SkinPreset {
  id: string
  name: string
  variant: 'classic' | 'slim'
  /** file name of the skin png in the presets folder */
  skinFile: string
  /** local-only cape image (shown in Vanta previews and to yourself in game with the Vanta mod) */
  capeFile?: string
  created: number
}

// ---------- Network / Wi-Fi mode ----------

export type WifiModeScope = 'vanta' | 'any'

export interface WifiModeStatus {
  supported: boolean
  /** adapters that look like Wi-Fi */
  wifiAdapters: string[]
  helperInstalled: boolean
  helperVersion?: string
  helperRunning: boolean
  /** the old standalone "Minecraft Wi-Fi auto mode" task from wifi-fix is installed */
  legacyTaskInstalled: boolean
  enabled: boolean
  scope: WifiModeScope
  /** live state reported by the helper */
  scansOff: boolean
  trackedPids: number[]
  lastEvent?: string
  log: string[]
}

// ---------- Java ----------

export interface JavaInstall {
  path: string
  version: string
  major: number
  arch: string
  source: 'mojang' | 'system' | 'modrinth' | 'custom'
}

// ---------- Bedrock ----------

export interface BedrockStatus {
  installed: boolean
  packageName?: string
  version?: string
  edition?: 'release' | 'preview'
  dataDir?: string
  running: boolean
  platformNote: string
}

/** Who Bedrock plays as (the PC's Xbox sign-in), next to the account picked in Vanta. */
export interface BedrockAccount {
  gamertag?: string
  vantaName?: string
  vantaGamertag?: string
  /** unknown when one of the two could not be read */
  same?: boolean
}

export interface BedrockGraphics {
  renderDistance?: number
  vsync?: boolean
  fancyGraphics?: boolean
  smoothLighting?: boolean
  fancyClouds?: boolean
  particleRenderDistance?: number
  maxFramerate?: number
}

// ---------- Performance ----------

export type PerformanceProfileId = 'balanced' | 'high-fps' | 'competitive' | 'custom'

export interface PerformanceRecommendation {
  projectId: string
  slug: string
  title: string
  description: string
  iconUrl?: string | null
  available: boolean
  installed: boolean
  reason?: string
}

export interface SystemStats {
  cpuPercent: number
  memUsedMb: number
  memTotalMb: number
  gameMemMb?: number
  gameCpuPercent?: number
}

// ---------- Settings ----------

/** Launcher colour themes: background, panels and borders (the accent is chosen separately). */
export const THEMES = [
  { id: 'dark', name: 'Charcoal', bg: '#0a0a0c', panel: '#131317', border: '#24242b' },
  { id: 'oled', name: 'Black', bg: '#000000', panel: '#09090b', border: '#1c1c22' },
  { id: 'graphite', name: 'Graphite', bg: '#151517', panel: '#1f1f23', border: '#323238' },
  { id: 'slate', name: 'Slate', bg: '#0e1116', panel: '#161b22', border: '#262d38' },
  { id: 'nord', name: 'Nord', bg: '#1b1f27', panel: '#242933', border: '#353c4a' },
  { id: 'ocean', name: 'Ocean', bg: '#04121f', panel: '#0a2036', border: '#143558' },
  { id: 'emerald', name: 'Emerald', bg: '#051a0f', panel: '#0a2b19', border: '#14472b' },
  { id: 'violet', name: 'Violet', bg: '#14082a', panel: '#220f42', border: '#381c6a' },
  // brighter, properly coloured themes
  { id: 'cyan', name: 'Cyan', bg: '#0a4656', panel: '#0f5a6d', border: '#1a7891' },
  { id: 'teal', name: 'Teal', bg: '#0b4640', panel: '#105b53', border: '#1b786e' },
  { id: 'gold', name: 'Gold', bg: '#5a4206', panel: '#6f5310', border: '#8f6d1c' },
  { id: 'sunset', name: 'Sunset', bg: '#6a2a16', panel: '#82361f', border: '#a3482b' },
  // seasonal: only offered from 1 December to 12 January
  { id: 'christmas', name: 'Christmas', bg: '#0c2a1a', panel: '#133b26', border: '#245a3b', seasonal: true },
  { id: 'christmas-red', name: 'Christmas Red', bg: '#3a0c12', panel: '#4e121a', border: '#6e1f28', seasonal: true }
] as const satisfies readonly { id: string; name: string; bg: string; panel: string; border: string; seasonal?: boolean }[]

/** The Christmas theme is offered from 1 December to 12 January. */
export function christmasSeason(d = new Date()): boolean {
  const m = d.getMonth()
  return m === 11 || (m === 0 && d.getDate() <= 12)
}
export type ThemeId = (typeof THEMES)[number]['id']

export interface Settings {
  accent: string
  theme: ThemeId
  language: 'en' | 'de'
  /** primary button colour (Play, Install...); empty = the accent colour */
  buttonColor?: string
  /** background of cards, tiles and ordinary buttons; empty = the theme's */
  buttonBg?: string
  /** sidebars and top bar; empty = the theme's background */
  frameColor?: string
  /** background of the big Home card */
  heroStyle?: 'classic' | 'glow' | 'gradient' | 'plain' | 'image'
  /** design of the in-game main menu (MENU_DESIGNS) */
  menuDesign: string
  /** the box on the Mods page that names mods costing a lot of FPS */
  fpsTips: boolean
  /** settings format version, for one-time migrations */
  settingsVersion?: number
  reduceMotion: boolean
  closeOnLaunch: 'keep' | 'minimize' | 'tray'
  /** add Sodium, Lithium, FerriteCore... to Fabric instances that have no mods of their own yet */
  autoPerfMods: boolean
  /** the Right Shift HUD drawn over Bedrock */
  bedrockHud?: BedrockHudConfig
  /** Bedrock on the high-performance GPU and at above-normal priority */
  bedrockBoost?: boolean
  /** While playing, lower the priority of other programs (chat/clipping apps and Windows itself excluded). Default off: it made the picture stand still for moments. */
  quietBackground?: boolean
  /** programs that keep the processor busy make way for the game (on unless switched off) */
  quietHeavy?: boolean
  openOnStartup: boolean
  notifications: boolean
  /** selected when Vanta opens; empty = the one selected last */
  defaultInstanceId?: string
  lastInstanceId?: string
  defaultMemoryMb: number
  defaultJvmArgs: string
  defaultResolution: InstanceResolution
  defaultJavaPath?: string
  showSnapshots: boolean
  maxConcurrentDownloads: number
  wifiMode: { enabled: boolean; scope: WifiModeScope }
  performanceProfile: PerformanceProfileId
  monitorEnabled: boolean
  hudConfigScope: 'instance' | 'global'
  msaClientId?: string
  /** Helper version Vanta last set up by itself (so a cancelled admin prompt is not asked again). */
  wifiHelperAutoAsked?: string
  /** Vanta online service URL override (friends, chat, tab badge) */
  serviceUrl?: string
  /** false: Vanta never contacts its online service (friends, chat, join codes, the logo in the tab list) */
  online: boolean
  /** sidebar shows icons only (names on hover) */
  sidebarCompact: boolean
  corners: 'square' | 'normal' | 'round'
  /** whole-interface size, percent */
  uiScale: number
  heroGrid: boolean
}

/** In-game main menus, with the ids the Vanta mod uses (MainMenu.STYLES). */
export const MENU_DESIGNS = [
  { id: 'rail', name: 'Side buttons' },
  { id: 'centred', name: 'Centred' },
  { id: 'cinematic', name: 'Cinematic' },
  { id: 'minecraft', name: 'Minecraft style' },
  { id: 'side', name: 'Side card' },
  { id: 'mono', name: 'Black and white' },
  { id: 'bar', name: 'Bottom bar' },
  { id: 'classic', name: 'Classic' },
  { id: 'original', name: 'Original Minecraft' }
] as const

export const DEFAULT_SETTINGS: Settings = {
  accent: '#7c8cff',
  theme: 'dark',
  language: 'en',
  menuDesign: 'rail',
  online: true,
  fpsTips: true,
  reduceMotion: false,
  closeOnLaunch: 'keep',
  autoPerfMods: true,
  openOnStartup: false,
  notifications: true,
  defaultMemoryMb: 4096,
  defaultJvmArgs: '',
  defaultResolution: { width: 1280, height: 720, fullscreen: false },
  showSnapshots: false,
  maxConcurrentDownloads: 12,
  wifiMode: { enabled: true, scope: 'vanta' },
  performanceProfile: 'competitive',
  monitorEnabled: false,
  hudConfigScope: 'instance',
  sidebarCompact: false,
  corners: 'normal',
  uiScale: 115,
  heroGrid: true,
  settingsVersion: 2
}

/** Mouse and view settings of one instance, for the aim trainer. */
export interface AimSource {
  instanceId: string
  name: string
  /** 0-1 as in options.txt; 0.5 is "100%" in the game */
  sensitivity: number
  fov: number
  invert: boolean
  raw: boolean
}

export interface AppInfo {
  version: string
  dataDir: string
  platform: string
  arch: string
  electron: string
  msaConfigured: boolean
  totalMemoryMb: number
  vantaModAvailable: { mcVersion: string; loader: Loader }[]
}

export interface ToastMessage {
  kind: 'info' | 'success' | 'error'
  title: string
  body?: string
}

/** A multiplayer server for an instance: saved in its server list, or joined recently. */
export interface ServerEntry {
  name: string
  /** as typed in Minecraft: host or host:port */
  address: string
  /** data: URL of the icon saved in servers.dat */
  icon?: string
  /** last time the game connected to it (from the instance's logs) */
  lastJoined?: number
  /** in the in-game server list */
  saved: boolean
  /** taken off the launcher's list; still in Minecraft */
  hidden?: boolean
  order: number
}

export interface ServerStatus {
  online: boolean
  motd?: string
  players?: number
  maxPlayers?: number
  version?: string
  latencyMs?: number
  favicon?: string
  error?: string
}

export interface BedrockRunning {
  running: boolean
  /** idle: not open; starting: opening (no window yet); running: window open; stopping: closing */
  state: 'idle' | 'starting' | 'running' | 'stopping'
  edition?: 'release' | 'preview'
}

// ---------------------------------------------------------------- friends (Vanta online service)

export interface SocialFriend {
  uuid: string
  name: string
  skinUrl?: string
  online: boolean
  lastSeen: number
  state: 'online' | 'playing' | 'away' | 'offline'
  /** e.g. "Ranked Optimized · Java 1.21.11" or "Bedrock Edition" */
  game?: string
  server?: string
  unread?: number
}

export interface SocialRequest {
  uuid: string
  name: string
  skinUrl?: string
}

export interface SocialState {
  connection: 'off' | 'disabled' | 'unconfigured' | 'no-account' | 'connecting' | 'online' | 'error'
  error?: string
  me?: { uuid: string; name: string; settings: { badge: boolean; shareServer: boolean } }
  friends: SocialFriend[]
  incoming: SocialRequest[]
  outgoing: SocialRequest[]
}

export interface SocialChatMessage {
  id: string
  from: string
  to: string
  text: string
  at: number
}

// ---------- Hosted servers (a Minecraft server on this PC) ----------

export type ServerSoftware = 'paper' | 'fabric' | 'vanilla'

export interface HostedServer {
  id: string
  name: string
  software: ServerSoftware
  mcVersion: string
  port: number
  memoryMb: number
  created: number
  lastStarted?: number
  /** open the port on the router (UPnP) whenever the server runs */
  share: boolean
  /** give out a join code (peer-to-peer, for players with Vanta) whenever the server runs */
  joinCode?: boolean
  /** a public address through playit.gg whenever the server runs */
  playit?: boolean
}

export type HostedStatus = 'stopped' | 'installing' | 'starting' | 'running' | 'stopping' | 'crashed'

export interface HostedState {
  id: string
  status: HostedStatus
  stage?: string
  players: string[]
  startedAt?: number
  lanAddress?: string
  publicAddress?: string
  /** why the join code couldn't be made (e.g. not signed in) */
  codeError?: string
  playit?: {
    state: 'off' | 'needs-link' | 'linking' | 'starting' | 'online' | 'failed'
    address?: string
    message?: string
    linkUrl?: string
  }
  share: {
    state: 'off' | 'opening' | 'open' | 'failed'
    message?: string
    reachable?: boolean
    /** what the player can do about a failure */
    fix?: 'router' | 'firewall' | 'cgnat'
    /** the router's admin page, for the "Open router settings" button */
    routerUrl?: string
  }
  error?: string
}

export interface HostedFile {
  name: string
  dir: boolean
  size: number
  modified: number
}

export interface CreateServerRequest {
  name: string
  software: ServerSoftware
  mcVersion: string
  memoryMb: number
  port: number
  /** the player agreed to the Minecraft EULA in the dialog */
  eula: boolean
}

// ---------- Bedrock HUD overlay ----------

export interface BedrockHudModule {
  on: boolean
  color?: string
  /** show the module name before the value */
  label?: boolean
  /** size of this module, times the HUD size */
  size?: number
  /** custom text module */
  text?: string
  /** stopwatch start time */
  since?: number
  /** position as a fraction of the game window (0..1) */
  x: number
  y: number
}

export interface BedrockHudConfig {
  enabled: boolean
  /** 'playing' (default): not on the home screen or in menus */
  show?: 'playing' | 'always'
  modules: Record<string, BedrockHudModule>
  pingAddress?: string
  scale?: number
  background?: boolean
  bgOpacity?: number
  radius?: number
  color?: string
}

export interface BedrockHudStats {
  editing: boolean
  cpuPercent: number
  memUsedMb: number
  memTotalMb: number
  bedrockMemMb: number
  pingMs?: number
  pingAddress?: string
  /** bits: W A S D Space LMB RMB */
  keys: number
  leftCps: number
  rightCps: number
  sessionStart?: number
  /** Bedrock's GPU use, from Windows' GPU counters */
  gpuPercent?: number
  /** Bedrock's frame rate, from Intel PresentMon */
  fps?: { state: 'off' | 'downloading' | 'starting' | 'running' | 'needs-permission' | 'needs-signout' | 'failed'; fps?: number; low?: number; message?: string }
}

// ---------- Join codes (peer-to-peer hosting) ----------

export interface P2PState {
  hosting?: { code: string; name: string; version: string }
  joined?: { code: string; address: string; state: string }
  /** open connections from joiners */
  players: number
}
