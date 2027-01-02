import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { fitMods, listWithUpdates } from './modrinth/fit'
import { check, fix, updateMods } from './modrinth/doctor'
import * as upgrade from './modrinth/upgrade'
import { undo, undoable, undoInfo } from './modrinth/undo'
import { addFiles, addMissing } from './modrinth/dropped'
import { aimSources } from './instances/aim'
import { execFile } from 'child_process'
import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs'
import { extname, join } from 'path'
import { promisify } from 'util'
import os from 'os'
import type { VantaApi } from '@shared/api'
import type { AppInfo, UpdateAllResult } from '@shared/types'
import { paths, setDataRoot } from './core/paths'
import { CancelledError, cancelTask, runningTasks } from './core/events'
import { logger, errorText } from './core/log'
import { isInside } from './core/safepath'
import { getSettings, updateSettings } from './settings'
import { listVersions } from './minecraft/manifest'
import { listLoaderVersions, loaderGameVersions } from './loaders'
import { detectJavas, probeJava } from './java/runtime'
import * as store from './instances/store'
import { clearSession, gameSessions, installInstance, installOf, launchInstance, stopGame } from './minecraft/launch'
import { importPack, installModrinthPack, readPack } from './modrinth/mrpack'
import * as mr from './modrinth/api'
import * as mods from './modrinth/mods'
import * as accounts from './auth/accounts'
import * as skins from './skins'
import * as shots from './screenshots'
import * as wifi from './network/wifimode'
import * as bedrock from './bedrock'
import { bedrockAccount, openXboxApp } from './bedrock/account'
import * as servers from './servers'
import * as hosting from './hosting'
import * as p2p from './p2p'
import { bedrockHudStats, closeBedrockHudEditor, syncBedrockHud } from './bedrock/overlay'
import { allowFps } from './bedrock/fps'
import * as social from './social'
import { recommendations, systemStats } from './performance/recommend'
import { availableBuilds, vantaSupported } from './vanta/mod'
import { emit, toast } from './core/events'
import { isOwnPage, mainWindow } from './core/windows'

const run = promisify(execFile)
const log = logger('ipc')

function iconDataUrl(file: string): string {
  const ext = extname(file).slice(1).toLowerCase().replace('jpg', 'jpeg')
  return `data:image/${ext};base64,${readFileSync(file).toString('base64')}`
}

async function ping(host: string): Promise<number[]> {
  try {
    const { stdout } = await run('ping', ['-n', '10', '-w', '1000', host], { windowsHide: true, timeout: 20000 })
    return stdout
      .split(/\r?\n/)
      .filter((l) => /TTL=/i.test(l))
      .map((l) => Number(/[=<](\d+)\s*ms/i.exec(l)?.[1] ?? NaN))
      .filter((n) => Number.isFinite(n))
  } catch (e) {
    const out = (e as { stdout?: string }).stdout ?? ''
    return out
      .split(/\r?\n/)
      .filter((l) => /TTL=/i.test(l))
      .map((l) => Number(/[=<](\d+)\s*ms/i.exec(l)?.[1] ?? NaN))
      .filter((n) => Number.isFinite(n))
  }
}

const playing = (id: string): boolean => gameSessions().some((s) => s.instanceId === id && ['launching', 'running', 'preparing', 'stopping'].includes(s.status))

const handlers: VantaApi = {
  async appInfo(): Promise<AppInfo> {
    return {
      version: app.getVersion(),
      dataDir: paths.root(),
      platform: process.platform,
      arch: process.arch,
      electron: process.versions.electron,
      msaConfigured: !!accounts.msaClientId(),
      totalMemoryMb: Math.round(os.totalmem() / 1048576),
      vantaModAvailable: availableBuilds().map((b) => ({ mcVersion: b.mcVersion, loader: b.loader }))
    }
  },
  async openExternal(url) {
    const u = new URL(url)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('Only web links can be opened')
    await shell.openExternal(u.toString())
  },
  async pickFile(kind) {
    const filters = {
      image: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }],
      png: [{ name: 'PNG image', extensions: ['png'] }],
      mrpack: [{ name: 'Modrinth modpack', extensions: ['mrpack', 'zip'] }],
      java: [{ name: 'Java', extensions: ['exe'] }]
    }[kind]
    const win = BrowserWindow.getFocusedWindow()
    const r = await dialog.showOpenDialog(win!, { properties: ['openFile'], filters })
    return r.canceled ? undefined : r.filePaths[0]
  },
  async setHeroImage(file) {
    const dest = join(paths.root(), 'home-background')
    if (!file) {
      rmSync(dest, { force: true })
      if (getSettings().heroStyle === 'image') updateSettings({ heroStyle: 'glow' })
      return
    }
    const st = statSync(file)
    if (!st.isFile() || st.size > 15 * 1024 * 1024) throw new Error('Pick an image file under 15 MB.')
    const buf = readFileSync(file)
    if (!imageMime(buf)) throw new Error('That file is not a PNG, JPEG, WebP or GIF image.')
    writeFileSync(dest, buf)
    updateSettings({ heroStyle: 'image' })
  },
  async getHeroImage() {
    const f = join(paths.root(), 'home-background')
    if (!existsSync(f)) return undefined
    const buf = readFileSync(f)
    const mime = imageMime(buf)
    return mime ? `data:${mime};base64,${buf.toString('base64')}` : undefined
  },
  async pickFolder() {
    const r = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow()!, { properties: ['openDirectory', 'createDirectory'] })
    return r.canceled ? undefined : r.filePaths[0]
  },
  async openFolder(kind, instanceId) {
    let dir: string
    if (kind === 'data') dir = paths.root()
    else if (kind === 'logs') dir = paths.logs()
    else {
      const inst = store.getInstance(instanceId!)
      const g = store.gameDir(inst)
      dir = kind === 'instance' ? store.instanceDir(inst.id) : kind === 'gamedir' ? g : join(g, kind === 'mods' ? 'mods' : 'screenshots')
    }
    const err = await shell.openPath(dir)
    if (err) throw new Error(err)
  },
  async windowControl(action) {
    const w = mainWindow() ?? BrowserWindow.getFocusedWindow()
    if (!w) return
    if (action === 'minimize') w.minimize()
    else if (action === 'maximize') (w.isMaximized() ? w.unmaximize() : w.maximize())
    else w.close()
  },
  async tasks() {
    return runningTasks().map((t) => t.snapshot())
  },
  async cancelTask(id) {
    cancelTask(id)
  },
  async clearCache() {
    let bytes = 0
    for (const d of [paths.thumbs(), paths.temp(), paths.installers()]) {
      for (const f of readdirSync(d)) {
        const p = join(d, f)
        try {
          const st = statSync(p)
          bytes += st.isFile() ? st.size : 0
          rmSync(p, { recursive: true, force: true })
        } catch {
          /* in use */
        }
      }
    }
    return { freedMb: Math.round(bytes / 1048576) }
  },
  async moveDataDir(dir) {
    if (!dir || dir.length < 4) throw new Error('Pick a folder')
    if (isInside(paths.root(), dir)) throw new Error('Pick a folder outside the current data folder')
    if (gameSessions().some((s) => ['preparing', 'launching', 'running', 'stopping'].includes(s.status))) throw new Error('Close Minecraft first')
    if (hosting.anyRunning()) throw new Error('Stop your server first')
    if (runningTasks().length) throw new Error('Wait until the downloads are finished')
    const { cpSync } = await import('fs')
    cpSync(paths.root(), dir, { recursive: true, filter: (p) => !p.endsWith('location.json') })
    setDataRoot(dir)
    app.relaunch()
    app.exit(0)
  },

  async getSettings() {
    return getSettings()
  },
  async updateSettings(patch) {
    if (patch.openOnStartup !== undefined) app.setLoginItemSettings({ openAtLogin: patch.openOnStartup })
    const next = updateSettings(patch)
    if (patch.bedrockHud !== undefined || patch.bedrockBoost !== undefined) syncBedrockHud()
    return next
  },

  listMinecraftVersions: () => listVersions(),
  async loaderGameVersions(loader) {
    return (await loaderGameVersions(loader)) ?? null
  },
  listLoaderVersions: (loader, mc) => listLoaderVersions(loader, mc),
  detectJava: () => detectJavas(),
  async probeJava(path) {
    return (await probeJava(path)) ?? null
  },

  async aimSources() {
    return aimSources()
  },
  async listInstances() {
    return store.listInstances()
  },
  async createInstance(req) {
    if (!req.mcVersion) throw new Error('Choose a Minecraft version')
    const inst = store.createInstanceRecord(req)
    // install in the background; progress shows as a task
    installInstance(inst.id).catch((e) => {
      if (e instanceof CancelledError || !store.listInstances().some((i) => i.id === inst.id)) return // cancelled or deleted meanwhile
      log.error(`install of ${inst.id} failed`, e)
      toast('error', `Installing ${inst.name} failed`, errorText(e))
    })
    return inst
  },
  async updateInstance(id, patch) {
    return store.updateInstance(id, patch)
  },
  async setInstanceIcon(id, file) {
    const inst = store.getInstance(id)
    inst.icon = store.setIconFile(id, file)
    return store.saveInstance(inst)
  },
  async duplicateInstance(id) {
    return store.duplicateInstance(id)
  },
  async deleteInstance(id) {
    if (gameSessions().some((s) => s.instanceId === id && ['launching', 'running', 'preparing', 'stopping'].includes(s.status))) throw new Error('Close the game first')
    // an install that is still going would put files back into the deleted folder
    for (let i = 0; i < 100 && installOf(id); i++) {
      for (const t of runningTasks()) if (t.snapshot().instanceId === id) t.cancel()
      await new Promise((r) => setTimeout(r, 100))
    }
    await store.deleteInstance(id)
  },
  async repairInstance(id) {
    await installInstance(id, true)
    toast('success', 'Repair finished', 'Every game file was checked.')
  },
  checkInstance: (id) => check(String(id)),
  async fixInstance(id) {
    if (playing(String(id))) throw new Error('Close Minecraft first, then try again.')
    const r = await fix(String(id), (deep) => installInstance(String(id), deep))
    if (!r.groups.length) clearSession(String(id))
    return r
  },
  async updateAllContent(id, type) {
    const list = (await listWithUpdates(String(id), type, false)).filter((m) => m.updateAvailable && m.projectId)
    if (type === 'mod' && store.getInstance(id).loader !== 'vanilla') return updateMods(String(id), list)
    const out: UpdateAllResult = { updated: [], kept: [], failed: [], also: [] }
    await undoable(String(id), type, 'update', async () => {
      for (const m of list)
        try {
          await mods.executePlan(id, await mods.planInstall(id, m.projectId!, m.updateAvailable!.versionId, type), type, m.fileName)
          out.updated.push(m.name)
        } catch (e) {
          log.warn(`${m.name}: ${errorText(e)}`)
          out.failed.push(m.name)
        }
    })
    return out
  },
  modUndo: async (id, type) => undoInfo(String(id), type),
  undoMods: (id, type) => undo(String(id), type),
  upgradeTargets: (id) => upgrade.targets(String(id)),
  planUpgrade: (id, mc) => upgrade.plan(String(id), String(mc)),
  async upgradeInstance(id, mc, copy) {
    if (playing(String(id))) throw new Error('Close Minecraft first, then try again.')
    return upgrade.upgrade(String(id), String(mc), !!copy, (x) => installInstance(x))
  },
  async instanceIcon(id) {
    const inst = store.getInstance(id)
    if (!inst.icon || inst.icon.startsWith('builtin:')) return null
    const f = join(store.instanceDir(id), inst.icon)
    if (!/^icon\.(png|jpe?g|webp|gif)$/.test(inst.icon) || !existsSync(f)) return null
    return iconDataUrl(f)
  },
  launch: (id, server) => launchInstance(id, { server: typeof server === 'string' && /^[A-Za-z0-9.\-:\[\]_]{1,255}$/.test(server) ? server : undefined }),
  servers: async (id) => servers.listServers(store.gameDir(store.getInstance(id)), servers.readMarks(store.instanceDir(String(id)))),
  async hideServer(id, address, hide) {
    servers.hideServer(store.instanceDir(store.getInstance(id).id), String(address), !!hide)
  },
  async deleteServer(id, address) {
    if (playing(String(id))) throw new Error('Close Minecraft first: it is using the server list.')
    const inst = store.getInstance(id)
    servers.deleteServer(store.gameDir(inst), store.instanceDir(inst.id), String(address))
  },
  pingServer: (address) => servers.pingServer(String(address)),
  hostList: async () => hosting.snapshot(),
  hostVersions: (sw) => hosting.versions(sw),
  hostCreate: (req) => hosting.create(req),
  hostDelete: (id) => hosting.remove(String(id)),
  hostUpdate: async (id, patch) => hosting.update(String(id), { name: patch?.name, memoryMb: patch?.memoryMb, port: patch?.port }),
  hostStart: (id) => hosting.start(String(id)),
  hostStop: async (id) => hosting.stop(String(id)),
  hostRestart: async (id) => hosting.restart(String(id)),
  hostAddFiles: (id, files) => hosting.addFiles(String(id), (Array.isArray(files) ? files : []).map(String)),
  hostCommand: async (id, cmd) => hosting.command(String(id), String(cmd)),
  hostConsole: async (id) => hosting.consoleLog(String(id)),
  hostShare: (id, on) => hosting.share(String(id), !!on),
  bedrockHudStats: async () => bedrockHudStats(),
  closeBedrockHudEditor: async () => closeBedrockHudEditor(),
  allowBedrockFps: async () => allowFps(),
  p2pState: async () => p2p.p2pState(),
  hostJoinCode: (id, on) => hosting.joinCode(String(id), !!on),
  hostPlayit: (id, on) => hosting.playitOn(String(id), !!on),
  playitLinked: async () => hosting.playitLinked(),
  playitLink: (id) => hosting.playitLink(id ? String(id) : undefined),
  playitUnlink: async () => hosting.playitUnlink(),
  p2pStopHost: () => p2p.stopHosting(),
  p2pLookup: (code) => p2p.lookup(String(code)),
  async p2pJoin(code, instanceId) {
    const host = await p2p.lookup(String(code))
    const { address, ready } = await p2p.join(String(code))
    ready.catch(() => undefined) // it is waited for below, and must not count as unhandled before that
    // no instance with the server's version: make one (Fabric, with the usual performance mods)
    let id = instanceId ? String(instanceId) : ''
    if (!id) id = store.createInstanceRecord({ name: `Minecraft ${host.version}`, mcVersion: host.version, loader: 'fabric' }).id
    emit('instances', null)
    p2p.useFor(id)
    try {
      await launchInstance(id, { server: address, serverName: host.name, ready }) // the game gets ready while the two PCs connect
    } catch (e) {
      await p2p.leave() // no game, so nothing needs the connection
      throw e
    }
    return address
  },
  p2pLeave: () => p2p.leave(),
  hostAllowFirewall: (id) => hosting.allowFirewall(String(id)),
  hostProperties: async (id) => hosting.properties(String(id)),
  hostSetProperties: async (id, patch) => hosting.setProperties(String(id), Object.fromEntries(Object.entries(patch ?? {}).map(([k, v]) => [String(k), String(v)]))),
  hostFiles: async (id, rel) => hosting.files(String(id), String(rel ?? '')),
  hostReadFile: async (id, rel) => hosting.readFile(String(id), String(rel)),
  hostWriteFile: async (id, rel, text) => hosting.writeFile(String(id), String(rel), String(text)),
  hostDeleteFile: async (id, rel) => hosting.deleteFile(String(id), String(rel)),
  hostOpenFolder: (id, rel) => hosting.openFolder(String(id), String(rel ?? '')),
  async stopGame(id) {
    stopGame(id)
  },
  async gameSessions() {
    return gameSessions()
  },
  async clearGameSession(id) {
    clearSession(id)
  },
  async openCrashReport(path) {
    const ok = store.listInstances().some((i) => isInside(store.gameDir(i), path))
    if (!ok || !/\.(txt|log)$/i.test(path)) throw new Error('Not a crash report')
    await shell.openPath(path)
  },
  async vantaModSupport(loader, mc) {
    return !!vantaSupported({ loader, mcVersion: mc })
  },

  async previewPack(file) {
    return (await readPack(file)).info
  },
  importPack: (file, name) => importPack(file, undefined, name),
  installModrinthPack: (projectId, versionId) => installModrinthPack(projectId, versionId),

  search: (req) => mr.search(req),
  project: (id) => mr.project(id),
  projectMembers: (id) => mr.members(id),
  projectVersions: (id, loaders, gv) => mr.projectVersions(id, loaders, gv),
  dependencyProjects: (ids) => mr.projects(ids),
  planInstall: (instanceId, projectId, versionId, type) => mods.planInstall(instanceId, projectId, versionId, type),
  async executeInstall(instanceId, plan, type, replaceFile) {
    await mods.executePlan(instanceId, plan, type, replaceFile)
    if (!type || type === 'mod') await fitMods(instanceId, (line) => toast('info', 'Mods', line))
  },
  listContent: (instanceId, type, checkUpdates, quick) => (quick ? mods.listInstalled(instanceId, type, false, true) : listWithUpdates(instanceId, type, checkUpdates)),
  async addFiles(instanceId, files) {
    const r = await addFiles(String(instanceId), (Array.isArray(files) ? files : []).map(String))
    const added = r.added.filter((a) => a.type === 'mod').map((a) => a.file)
    if (added.length) {
      const also = await addMissing(String(instanceId), added).catch(() => [])
      if (also.length) toast('info', `${also.join(', ')} added too`, 'The mod you added needs it.')
      await fitMods(String(instanceId), (line) => toast('info', 'Mods', line))
    }
    return r
  },
  async setContentEnabled(instanceId, fileName, enabled, type) {
    // the open game keeps its own list and would write it over ours when it saves
    if (type && type !== 'mod' && playing(String(instanceId))) throw new Error(`Minecraft is open. Switch ${type === 'shader' ? 'shaders' : 'resource packs'} in the game, or close it first.`)
    await mods.setEnabled(instanceId, fileName, enabled, type)
  },
  async removeContent(instanceId, fileName, type) {
    mods.removeContent(instanceId, fileName, type)
  },
  dependents: (instanceId, projectId) => mods.dependents(instanceId, projectId),

  async accounts() {
    return accounts.getAccounts()
  },
  beginSignIn: () =>
    accounts.beginSignIn((r) => {
      if (r.ok) toast('success', `Signed in as ${r.account.name}`)
      else if (!/cancel/i.test(r.error)) toast('error', 'Sign-in failed', r.error)
    }),
  async cancelSignIn() {
    accounts.cancelSignIn()
  },
  async signIn(selectAccount) {
    const parent = mainWindow() ?? BrowserWindow.getFocusedWindow() ?? undefined
    try {
      const acc = await accounts.signInInteractive(parent, selectAccount)
      toast('success', `Signed in as ${acc.name}`)
      void social.reconnect(true)
      return acc
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      emit('authProgress', { stage: /cancel|closed/i.test(msg) ? 'cancelled' : 'error', message: msg })
      throw e
    }
  },
  async forgetMicrosoftAccounts() {
    await accounts.forgetRememberedMicrosoftAccounts()
  },
  async setActiveAccount(id) {
    accounts.setActive(id)
    void social.reconnect(true)
  },
  async removeAccount(id) {
    accounts.removeAccount(id)
    void social.reconnect(true)
  },
  refreshAccount: (id) => accounts.refreshProfile(id),

  async skinPresets() {
    return skins.listPresets()
  },
  async addSkinPreset(name, variant, skinPath, capePath) {
    return skins.addPreset(name, variant, skinPath, capePath)
  },
  async updateSkinPreset(id, patch) {
    return skins.updatePreset(id, patch)
  },
  async deleteSkinPreset(id) {
    skins.deletePreset(id)
  },
  async skinFileData(file) {
    return skins.presetDataUrl(file)
  },
  textureData: (url) => skins.textureDataUrl(url),
  applySkin: (a, p) => skins.applySkin(a, p),
  resetSkin: (a) => skins.resetSkin(a),
  setOfficialCape: (a, c) => skins.setOfficialCape(a, c),
  async saveCurrentSkin(accountId, name) {
    const acc = accounts.getAccounts().accounts.find((a) => a.id === accountId)
    if (!acc?.skinUrl) throw new Error('This account has no skin to save')
    return skins.saveCurrentSkin(accountId, acc.skinUrl, acc.skinVariant ?? 'classic', name)
  },
  async setLocalCape(presetId) {
    skins.setLocalCape(presetId)
  },
  async localCapeActive() {
    return skins.localCapePreset()
  },

  async screenshots() {
    return shots.listScreenshots()
  },
  async screenshotThumb(path) {
    const f = await shots.thumbnail(path)
    return `data:image/jpeg;base64,${readFileSync(f).toString('base64')}`
  },
  async screenshotFull(path) {
    const p = shots.assertScreenshot(path)
    const ext = extname(p).slice(1).toLowerCase().replace('jpg', 'jpeg')
    return `data:image/${ext};base64,${readFileSync(p).toString('base64')}`
  },
  async screenshotAction(action, path) {
    if (action === 'copyImage') await shots.copyImage(path)
    else if (action === 'copyFile') await shots.copyFile(path)
    else if (action === 'reveal') shots.reveal(path)
    else if (action === 'open') await shots.openExternal(path)
    else if (action === 'delete') await shots.remove(path)
  },

  async wifiStatus() {
    const st = await wifi.wifiStatus()
    return { ...st, needsUpdate: wifi.helperNeedsUpdate(st), bundledVersion: wifi.BUNDLED_HELPER_VERSION }
  },
  installWifiHelper: (removeLegacy) => wifi.installHelper(removeLegacy),
  uninstallWifiHelper: () => wifi.uninstallHelper(),
  async restoreWifi() {
    wifi.restoreNow()
  },
  async networkDiagnostics() {
    let gateway = ''
    try {
      const { stdout } = await run(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', '(Get-NetRoute -DestinationPrefix 0.0.0.0/0 -ErrorAction SilentlyContinue | Sort-Object RouteMetric | Select-Object -First 1).NextHop'],
        { windowsHide: true, timeout: 10000 }
      )
      gateway = stdout.trim()
    } catch {
      /* ignore */
    }
    const targets = [...(/^\d+\.\d+\.\d+\.\d+$/.test(gateway) ? [gateway] : []), '1.1.1.1']
    const res = await Promise.all(targets.map(async (t) => ({ target: t === gateway ? `Router (${t})` : t, samples: await ping(t) })))
    return res.map((r) => ({ ...r, lossPercent: Math.round((1 - r.samples.length / 10) * 100) }))
  },

  bedrockStatus: () => bedrock.bedrockStatus(),
  bedrockAccount: () => bedrockAccount(),
  openXboxApp: () => openXboxApp(),
  launchBedrock: (e) => bedrock.launchBedrock(e),
  async bedrockGraphics() {
    return bedrock.readGraphics() ?? null
  },
  async setBedrockGraphics(g) {
    return (await bedrock.writeGraphics(g)) ?? null
  },
  async bedrockPreset(name) {
    return (await bedrock.writeGraphics(bedrock.BEDROCK_PRESETS[name])) ?? null
  },
  openBedrockStore: () => bedrock.openStorePage(),
  bedrockRunning: () => bedrock.bedrockRunning(),
  stopBedrock: () => bedrock.stopBedrock(),
  socialState: async () => social.socialState(),
  socialReconnect: async () => void social.reconnect(true), // it only returns when the connection ends
  addFriend: (name) => social.addFriend(String(name)),
  respondFriend: (uuid, accept) => social.respondFriend(String(uuid), !!accept),
  removeFriend: (uuid) => social.removeFriend(String(uuid)),
  sendMessage: (to, text) => social.sendMessage(String(to), String(text)),
  chatHistory: (w) => social.chatHistory(String(w)),
  closeChat: async () => social.closeChat(),
  markRead: (w) => social.markRead(String(w)),
  deleteOnlineData: () => social.deleteOnlineData(),
  socialSettings: (p) => social.socialSettings(p as { badge?: boolean; shareServer?: boolean }),

  perfRecommendations: (id) => recommendations(id),
  async systemStats() {
    return systemStats()
  }
}

export function registerIpc(): void {
  ipcMain.handle('vanta', async (event, method: keyof VantaApi, ...args: unknown[]) => {
    // only our own window may call in
    const url = event.senderFrame?.url ?? ''
    if (!isOwnPage(url)) throw new Error('Refused IPC from an unknown origin')
    const fn = (Object.hasOwn(handlers, method) ? handlers[method] : undefined) as ((...a: unknown[]) => Promise<unknown>) | undefined
    if (typeof fn !== 'function') throw new Error(`Unknown method ${String(method)}`)
    try {
      return await fn(...args)
    } catch (e) {
      if (e instanceof CancelledError || (e as { code?: string }).code === 'cancelled') log.info(`${String(method)} cancelled`)
      else log.error(`${String(method)} failed`, e)
      if (/^(EBUSY|EPERM|EACCES)\b/.test(errorText(e))) throw new Error('Windows says this file is in use. Close Minecraft (or the program using it) and try again.')
      throw new Error(errorText(e))
    }
  })
  emit('instances', null)
}

/** Image type from the file's first bytes (never trusts the extension). */
function imageMime(b: Buffer): string | undefined {
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png'
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  if (b.length > 6 && b.toString('ascii', 0, 3) === 'GIF') return 'image/gif'
  return undefined
}
