import { nativeImage } from 'electron'
import { randomUUID } from 'crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, watch, writeFileSync } from 'fs'
import { join } from 'path'
import type { SkinPreset } from '@shared/types'
import { paths } from '../core/paths'
import { request, HttpError } from '../core/http'
import { getSession, refreshProfile } from '../auth/accounts'
import { gameDir, listInstances } from '../instances/store'
import { emit } from '../core/events'
import { pushToGames } from '../bridge/events'

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
/** Re-reads the account after a change here and shows it in Vanta and in running games at once. */
async function changed(accountId: string) {
  const a = await refreshProfile(accountId)
  emit('accounts', null)
  pushToGames({ type: 'skin', uuid: a.id, name: a.name, skinUrl: a.skinUrl, slim: a.skinVariant === 'slim', capeUrl: a.capes?.find((c) => c.active)?.url })
  return a
}

let watching = false
/** The game's Wardrobe saves into the same folder: both sides show the same list. */
export function watchPresets(): void {
  if (watching) return
  watching = true
  let t: ReturnType<typeof setTimeout> | undefined
  try {
    watch(paths.skins(), (_e, file) => {
      if (file && String(file) !== 'presets.json') return
      clearTimeout(t)
      t = setTimeout(() => {
        emit('skins', null)
        pushToGames({ type: 'presets' })
      }, 250)
    }).on('error', () => undefined)
  } catch {
    /* only live updates are lost */
  }
}

const presetsFile = () => join(paths.skins(), 'presets.json')

function readPresets(): SkinPreset[] {
  try {
    return JSON.parse(readFileSync(presetsFile(), 'utf8')) as SkinPreset[]
  } catch {
    return []
  }
}

function writePresets(list: SkinPreset[]): void {
  // whole file at once: the game may be reading it
  writeFileSync(`${presetsFile()}.tmp`, JSON.stringify(list, null, 2))
  renameSync(`${presetsFile()}.tmp`, presetsFile())
}

export function listPresets(): SkinPreset[] {
  return readPresets()
}

/** Checks a skin file: real PNG, 64x64 (or classic 64x32), at most 24 KB like Mojang requires. */
export function validateSkin(buf: Buffer): { width: number; height: number } {
  if (buf.length > 24 * 1024) throw new Error('Skin files must be 24 KB or smaller')
  if (!buf.subarray(0, 8).equals(PNG_MAGIC)) throw new Error('Skins must be PNG images')
  const img = nativeImage.createFromBuffer(buf)
  const { width, height } = img.getSize()
  if (!(width === 64 && (height === 64 || height === 32))) throw new Error(`Skins must be 64×64 or 64×32 pixels (this one is ${width}×${height})`)
  return { width, height }
}

/** The same skin, whatever way its PNG was packed (Minecraft's servers pack uploads again). */
export function sameSkin(a: Buffer, b: Buffer): boolean {
  if (a.equals(b)) return true
  const x = nativeImage.createFromBuffer(a)
  const y = nativeImage.createFromBuffer(b)
  if (x.getSize().width !== 64 || y.getSize().width !== 64 || x.getSize().height !== y.getSize().height) return false
  return x.toBitmap().equals(y.toBitmap())
}

export function validateCape(buf: Buffer): void {
  if (buf.length > 512 * 1024) throw new Error('Cape images must be 512 KB or smaller')
  if (!buf.subarray(0, 8).equals(PNG_MAGIC)) throw new Error('Capes must be PNG images')
  const { width, height } = nativeImage.createFromBuffer(buf).getSize()
  if (width < 22 || width !== height * 2 || width > 2048) throw new Error(`Cape images must be twice as wide as tall, e.g. 64×32 (this one is ${width}×${height})`)
}

export function addPreset(name: string, variant: 'classic' | 'slim', skinPath: string, capePath?: string): SkinPreset {
  const skin = readFileSync(skinPath)
  validateSkin(skin)
  const id = randomUUID()
  const skinFile = `${id}.png`
  writeFileSync(join(paths.skins(), skinFile), skin)
  let capeFile: string | undefined
  if (capePath) {
    const cape = readFileSync(capePath)
    validateCape(cape)
    capeFile = `${id}-cape.png`
    writeFileSync(join(paths.skins(), capeFile), cape)
  }
  const preset: SkinPreset = { id, name: name.trim().slice(0, 40) || 'Skin', variant, skinFile, capeFile, created: Date.now() }
  writePresets([preset, ...readPresets()])
  return preset
}

export function updatePreset(id: string, patch: { name?: string; variant?: 'classic' | 'slim' }): SkinPreset {
  const list = readPresets()
  const p = list.find((x) => x.id === id)
  if (!p) throw new Error('Preset not found')
  if (patch.name !== undefined) p.name = patch.name.trim().slice(0, 40) || p.name
  if (patch.variant) p.variant = patch.variant
  writePresets(list)
  return p
}

export function deletePreset(id: string): void {
  const list = readPresets()
  const p = list.find((x) => x.id === id)
  if (!p) return
  for (const f of [p.skinFile, p.capeFile]) if (f && existsSync(join(paths.skins(), f))) unlinkSync(join(paths.skins(), f))
  writePresets(list.filter((x) => x.id !== id))
}

export function presetDataUrl(file: string): string {
  if (!/^[0-9a-f-]+(-cape)?\.png$/.test(file)) throw new Error('Bad file')
  return `data:image/png;base64,${readFileSync(join(paths.skins(), file)).toString('base64')}`
}

/** Fetches a skin or cape from Mojang's texture server (renderer WebGL needs same-origin data). */
export async function textureDataUrl(url: string): Promise<string> {
  const u = new URL(url.replace(/^http:/, 'https:'))
  if (u.hostname !== 'textures.minecraft.net') throw new Error('Only Minecraft texture URLs are allowed')
  // the address is the picture's own checksum, so a saved copy never goes out of date
  const hash = /^\/texture\/([0-9a-f]{20,80})$/.exec(u.pathname)?.[1]
  const file = hash && join(paths.textures(), `${hash}.png`)
  if (file) {
    try {
      const saved = readFileSync(file)
      if (saved.subarray(0, 8).equals(PNG_MAGIC)) return pngUrl(saved)
    } catch {
      /* not saved yet */
    }
  }
  let job = fetching.get(u.toString())
  if (!job) {
    job = (async () => {
      const res = await request(u.toString(), { timeoutMs: 10000 })
      if (!res.ok) throw new HttpError(res.status, u.toString(), '')
      const png = Buffer.from(await res.arrayBuffer())
      if (file && png.subarray(0, 8).equals(PNG_MAGIC)) {
        try {
          writeFileSync(`${file}.tmp`, png)
          renameSync(`${file}.tmp`, file)
        } catch {
          /* only the copy is missing */
        }
      }
      return pngUrl(png)
    })().finally(() => fetching.delete(u.toString()))
    fetching.set(u.toString(), job)
  }
  return job
}
const pngUrl = (b: Buffer): string => `data:image/png;base64,${b.toString('base64')}`
const fetching = new Map<string, Promise<string>>()

/** Uploads a preset's skin to the Minecraft account (official Minecraft services API). */
export async function applySkin(accountId: string, presetId: string) {
  const p = readPresets().find((x) => x.id === presetId)
  if (!p) throw new Error('Preset not found')
  const sess = await getSession(accountId)
  const buf = readFileSync(join(paths.skins(), p.skinFile))
  validateSkin(buf)
  const form = new FormData()
  form.append('variant', p.variant)
  form.append('file', new Blob([new Uint8Array(buf)], { type: 'image/png' }), 'skin.png')
  const res = await request('https://api.minecraftservices.com/minecraft/profile/skins', {
    method: 'POST',
    headers: { Authorization: `Bearer ${sess.accessToken}` },
    body: form,
    retries: 0
  })
  if (!res.ok) {
    const body = await res.text()
    if (res.status === 429) throw new Error('Minecraft limits how often you can change skins. Wait a minute and try again.')
    throw new Error(`Minecraft refused the skin (HTTP ${res.status})${body ? `: ${body.slice(0, 160)}` : ''}`)
  }
  return changed(accountId)
}

export async function resetSkin(accountId: string) {
  const sess = await getSession(accountId)
  const res = await request('https://api.minecraftservices.com/minecraft/profile/skins/active', {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${sess.accessToken}` },
    retries: 0
  })
  if (!res.ok) throw new Error(`Could not reset the skin (HTTP ${res.status})`)
  return changed(accountId)
}

/** Shows one of the account's official capes (or hides capes with null). */
export async function setOfficialCape(accountId: string, capeId: string | null) {
  const sess = await getSession(accountId)
  const res = await request('https://api.minecraftservices.com/minecraft/profile/capes/active', {
    method: capeId ? 'PUT' : 'DELETE',
    headers: { Authorization: `Bearer ${sess.accessToken}`, ...(capeId ? { 'Content-Type': 'application/json' } : {}) },
    body: capeId ? JSON.stringify({ capeId }) : undefined,
    retries: 0
  })
  if (!res.ok) throw new Error(`Could not change the cape (HTTP ${res.status})`)
  return changed(accountId)
}

/** Saves the account's current skin as a local preset (so it can be restored later). */
export async function saveCurrentSkin(accountId: string, url: string, variant: 'classic' | 'slim', name: string): Promise<SkinPreset> {
  const data = await textureDataUrl(url)
  const png = Buffer.from(data.split(',')[1], 'base64')
  const saved = readPresets().find((p) => existsSync(join(paths.skins(), p.skinFile)) && sameSkin(readFileSync(join(paths.skins(), p.skinFile)), png))
  if (saved) throw new Error(`This skin is already saved as "${saved.name}"`)
  const tmp = join(paths.temp(), `skin-${Date.now()}.png`)
  writeFileSync(tmp, png)
  try {
    return addPreset(name, variant, tmp)
  } finally {
    unlinkSync(tmp)
  }
}

/**
 * Local-only cape: the Vanta in-game client draws it on your own player, on your screen only.
 * Other players never see it (vanilla Minecraft only shows official capes).
 */
export function setLocalCape(presetId: string | null): void {
  const target = join(paths.skins(), 'local-cape.png')
  if (!presetId) {
    if (existsSync(target)) unlinkSync(target)
  } else {
    const p = readPresets().find((x) => x.id === presetId)
    if (!p?.capeFile) throw new Error('That preset has no cape image')
    copyFileSync(join(paths.skins(), p.capeFile), target)
  }
  // copy into every instance's Vanta config so the mod finds it
  for (const inst of listInstances()) {
    const dir = join(gameDir(inst), 'config', 'vanta')
    const f = join(dir, 'local-cape.png')
    if (presetId) {
      mkdirSync(dir, { recursive: true })
      copyFileSync(target, f)
    } else if (existsSync(f)) unlinkSync(f)
  }
}

export function localCapePreset(): boolean {
  return existsSync(join(paths.skins(), 'local-cape.png'))
}
