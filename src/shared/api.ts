import type {
  Account,
  AddedFiles,
  ServerFilesAdded,
  AccountsState,
  AimSource,
  AppInfo,
  BedrockAccount,
  Checkup,
  UpgradePlan,
  UpgradeResult,
  UpgradeTarget,
  ModUndo,
  UpdateAllResult,
  BedrockGraphics,
  BedrockRunning,
  BedrockStatus,
  CreateInstanceRequest,
  GameSession,
  InstallPlan,
  InstalledMod,
  Instance,
  JavaInstall,
  Loader,
  LoaderVersion,
  McVersion,
  ModrinthProject,
  ModrinthSearchRequest,
  ModrinthSearchResult,
  ModrinthTeamMember,
  ModrinthVersion,
  PerformanceRecommendation,
  Screenshot,
  ServerEntry,
  ServerStatus,
  BedrockHudStats,
  P2PState,
  CreateServerRequest,
  HostedFile,
  HostedServer,
  HostedState,
  ServerSoftware,
  Settings,
  SocialChatMessage,
  SocialState,
  SkinPreset,
  SystemStats,
  TaskProgress,
  WifiModeStatus
} from './types'

export type ContentType = 'mod' | 'resourcepack' | 'shader'

export interface PackPreview {
  name: string
  version: string
  mcVersion: string
  loader: Loader
  loaderVersion?: string
  fileCount: number
  summary?: string
}

/**
 * Everything the renderer can ask the main process to do. One method = one IPC channel.
 * The main process implements this interface exactly (src/main/ipc.ts).
 */
export interface VantaApi {
  // app
  appInfo(): Promise<AppInfo>
  openExternal(url: string): Promise<void>
  pickFile(kind: 'image' | 'mrpack' | 'java' | 'png'): Promise<string | undefined>
  /** Home card picture: copy an image in (undefined removes it) / read it back as a data URL */
  setHeroImage(path?: string): Promise<void>
  getHeroImage(): Promise<string | undefined>
  pickFolder(): Promise<string | undefined>
  openFolder(kind: 'data' | 'logs' | 'instance' | 'mods' | 'screenshots' | 'gamedir', instanceId?: string): Promise<void>
  windowControl(action: 'minimize' | 'maximize' | 'close'): Promise<void>
  tasks(): Promise<TaskProgress[]>
  cancelTask(id: string): Promise<void>
  clearCache(): Promise<{ freedMb: number }>
  moveDataDir(dir: string): Promise<void>

  // settings
  getSettings(): Promise<Settings>
  updateSettings(patch: Partial<Settings>): Promise<Settings>

  // versions & loaders
  listMinecraftVersions(): Promise<{ latest: { release: string; snapshot: string }; versions: McVersion[] }>
  loaderGameVersions(loader: Loader): Promise<string[] | null>
  listLoaderVersions(loader: Loader, mc: string): Promise<LoaderVersion[]>
  detectJava(): Promise<JavaInstall[]>
  probeJava(path: string): Promise<JavaInstall | null>

  // instances
  listInstances(): Promise<Instance[]>
  aimSources(): Promise<AimSource[]>
  createInstance(req: CreateInstanceRequest): Promise<Instance>
  updateInstance(id: string, patch: Partial<Instance>): Promise<Instance>
  setInstanceIcon(id: string, file: string): Promise<Instance>
  duplicateInstance(id: string): Promise<Instance>
  deleteInstance(id: string): Promise<void>
  repairInstance(id: string): Promise<void>
  /** everything that keeps this instance from starting, with what would solve it */
  checkInstance(id: string): Promise<Checkup>
  /** does what the last checkInstance worked out, then checks again */
  fixInstance(id: string): Promise<Checkup>
  updateAllContent(id: string, type: ContentType): Promise<UpdateAllResult>
  modUndo(id: string, type: ContentType): Promise<ModUndo | null>
  undoMods(id: string, type: ContentType): Promise<void>
  /** newer Minecraft versions for an instance, newest first */
  upgradeTargets(id: string): Promise<UpgradeTarget[]>
  planUpgrade(id: string, mc: string): Promise<UpgradePlan>
  upgradeInstance(id: string, mc: string, copy: boolean): Promise<UpgradeResult>
  instanceIcon(id: string): Promise<string | null>
  /** server: "host" or "host:port" to join once the game has loaded */
  launch(id: string, server?: string): Promise<void>
  stopGame(id: string): Promise<void>
  gameSessions(): Promise<GameSession[]>
  clearGameSession(id: string): Promise<void>
  openCrashReport(path: string): Promise<void>
  vantaModSupport(loader: Loader, mc: string): Promise<boolean>
  servers(instanceId: string): Promise<ServerEntry[]>
  hideServer(instanceId: string, address: string, hide: boolean): Promise<void>
  /** Out of Minecraft's own server list too. */
  deleteServer(instanceId: string, address: string): Promise<void>
  pingServer(address: string): Promise<ServerStatus>
  // hosting a server on this PC
  hostList(): Promise<{ servers: HostedServer[]; states: HostedState[] }>
  hostVersions(software: ServerSoftware): Promise<string[]>
  hostCreate(req: CreateServerRequest): Promise<HostedServer>
  hostDelete(id: string): Promise<void>
  hostUpdate(id: string, patch: Partial<Pick<HostedServer, 'name' | 'memoryMb' | 'port'>>): Promise<HostedServer>
  hostStart(id: string): Promise<void>
  hostStop(id: string): Promise<void>
  hostRestart(id: string): Promise<void>
  /** plugins or mods dragged onto the server */
  hostAddFiles(id: string, files: string[]): Promise<ServerFilesAdded>
  hostCommand(id: string, cmd: string): Promise<void>
  hostConsole(id: string): Promise<string[]>
  hostShare(id: string, on: boolean): Promise<void>
  bedrockHudStats(): Promise<BedrockHudStats>
  closeBedrockHudEditor(): Promise<void>
  /** one UAC prompt: lets the Bedrock FPS counter read Windows' graphics events */
  allowBedrockFps(): Promise<string>
  // join codes
  p2pState(): Promise<P2PState>
  hostJoinCode(id: string, on: boolean): Promise<void>
  hostPlayit(id: string, on: boolean): Promise<void>
  playitLinked(): Promise<boolean>
  playitLink(serverId?: string): Promise<void>
  playitUnlink(): Promise<void>
  p2pStopHost(): Promise<void>
  p2pLookup(code: string): Promise<{ name: string; version: string; host: string }>
  /** connects; launches the instance straight into the server when one is given; returns the local address */
  /** joins the server behind a code; without an instance Vanta makes one for the server's version */
  p2pJoin(code: string, instanceId?: string): Promise<string>
  p2pLeave(): Promise<void>
  hostAllowFirewall(id: string): Promise<void>
  hostProperties(id: string): Promise<Record<string, string>>
  hostSetProperties(id: string, patch: Record<string, string>): Promise<void>
  hostFiles(id: string, rel: string): Promise<HostedFile[]>
  hostReadFile(id: string, rel: string): Promise<string>
  hostWriteFile(id: string, rel: string, text: string): Promise<void>
  hostDeleteFile(id: string, rel: string): Promise<void>
  hostOpenFolder(id: string, rel: string): Promise<void>

  // modpacks
  previewPack(file: string): Promise<PackPreview>
  importPack(file: string, name?: string): Promise<Instance>
  installModrinthPack(projectId: string, versionId?: string): Promise<Instance>

  // modrinth
  search(req: ModrinthSearchRequest): Promise<ModrinthSearchResult>
  project(id: string): Promise<ModrinthProject>
  projectMembers(id: string): Promise<ModrinthTeamMember[]>
  projectVersions(id: string, loaders?: string[], gameVersions?: string[]): Promise<ModrinthVersion[]>
  dependencyProjects(ids: string[]): Promise<ModrinthProject[]>
  planInstall(instanceId: string, projectId: string, versionId: string | undefined, type: ContentType): Promise<InstallPlan>
  executeInstall(instanceId: string, plan: InstallPlan, type: ContentType, replaceFile?: string): Promise<void>
  /** checkUpdates: ask Modrinth again now instead of using an answer from the last 10 minutes; quick: only what this PC already knows, without reading new files or asking Modrinth */
  listContent(instanceId: string, type: ContentType, checkUpdates: boolean, quick?: boolean): Promise<InstalledMod[]>
  /** files dragged into the window */
  addFiles(instanceId: string, files: string[]): Promise<AddedFiles>
  setContentEnabled(instanceId: string, fileName: string, enabled: boolean, type: ContentType): Promise<void>
  removeContent(instanceId: string, fileName: string, type: ContentType): Promise<void>
  dependents(instanceId: string, projectId: string): Promise<string[]>

  // accounts
  accounts(): Promise<AccountsState>
  beginSignIn(): Promise<{ userCode: string; verificationUri: string; expiresIn: number; message: string }>
  cancelSignIn(): Promise<void>
  /** Microsoft's sign-in page in a Vanta window (main flow). */
  signIn(selectAccount: boolean): Promise<Account>
  /** Clears the Microsoft accounts remembered by the sign-in window. */
  forgetMicrosoftAccounts(): Promise<void>
  setActiveAccount(id: string): Promise<void>
  removeAccount(id: string): Promise<void>
  refreshAccount(id: string): Promise<Account>

  // skins
  skinPresets(): Promise<SkinPreset[]>
  addSkinPreset(name: string, variant: 'classic' | 'slim', skinPath: string, capePath?: string): Promise<SkinPreset>
  updateSkinPreset(id: string, patch: { name?: string; variant?: 'classic' | 'slim' }): Promise<SkinPreset>
  deleteSkinPreset(id: string): Promise<void>
  skinFileData(file: string): Promise<string>
  textureData(url: string): Promise<string>
  applySkin(accountId: string, presetId: string): Promise<Account>
  resetSkin(accountId: string): Promise<Account>
  setOfficialCape(accountId: string, capeId: string | null): Promise<Account>
  saveCurrentSkin(accountId: string, name: string): Promise<SkinPreset>
  setLocalCape(presetId: string | null): Promise<void>
  localCapeActive(): Promise<boolean>

  // screenshots
  screenshots(): Promise<Screenshot[]>
  screenshotThumb(path: string): Promise<string>
  screenshotFull(path: string): Promise<string>
  screenshotAction(action: 'copyImage' | 'copyFile' | 'reveal' | 'open' | 'delete', path: string): Promise<void>

  // wifi mode
  wifiStatus(): Promise<WifiModeStatus & { needsUpdate: boolean; bundledVersion: string }>
  installWifiHelper(removeLegacy: boolean): Promise<WifiModeStatus>
  uninstallWifiHelper(): Promise<WifiModeStatus>
  restoreWifi(): Promise<void>
  networkDiagnostics(): Promise<{ target: string; samples: number[]; lossPercent: number }[]>

  // bedrock
  bedrockStatus(): Promise<BedrockStatus>
  bedrockAccount(): Promise<BedrockAccount>
  openXboxApp(): Promise<void>
  launchBedrock(edition: 'release' | 'preview'): Promise<void>
  bedrockGraphics(): Promise<BedrockGraphics | null>
  setBedrockGraphics(g: BedrockGraphics): Promise<BedrockGraphics | null>
  bedrockPreset(name: 'performance' | 'balanced' | 'quality'): Promise<BedrockGraphics | null>
  openBedrockStore(): Promise<void>
  bedrockRunning(): Promise<BedrockRunning>
  stopBedrock(): Promise<void>

  // friends (Vanta online service)
  socialState(): Promise<SocialState>
  socialReconnect(): Promise<void>
  addFriend(name: string): Promise<{ status: string }>
  respondFriend(uuid: string, accept: boolean): Promise<void>
  removeFriend(uuid: string): Promise<void>
  sendMessage(to: string, text: string): Promise<SocialChatMessage>
  chatHistory(withUuid: string): Promise<SocialChatMessage[]>
  closeChat(): Promise<void>
  markRead(withUuid: string): Promise<void>
  /** deletes everything the online service has stored about the active account, and switches the service off */
  deleteOnlineData(): Promise<void>
  socialSettings(patch: { badge?: boolean; shareServer?: boolean }): Promise<void>

  // performance
  perfRecommendations(instanceId: string): Promise<PerformanceRecommendation[]>
  systemStats(): Promise<SystemStats>
}

export type EventName = 'task' | 'game' | 'console' | 'toast' | 'instances' | 'accounts' | 'wifi' | 'screenshots' | 'mods' | 'authProgress' | 'social' | 'socialMessage' | 'hosted' | 'hostedConsole' | 'bedrockHud' | 'bedrockKeys' | 'p2p' | 'skins' | 'closed'
