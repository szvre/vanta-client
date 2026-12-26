import { copyFileSync, existsSync, renameSync, rmSync, statSync } from 'fs'
import { basename, dirname, join, resolve } from 'path'
import { shell } from 'electron'
import type { AddedFiles, Instance } from '@shared/types'
import type { ContentType } from './mods'
import { emit } from '../core/events'
import { errorText, logger } from '../core/log'
import { safeJoin } from '../core/safepath'
import { forEachEntry } from '../core/zip'
import { getInstance } from '../instances/store'
import { contentDir, executePlan, listInstalled, planInstall } from './mods'

const log = logger('dropped')
const WHAT: Record<ContentType, string> = { mod: 'mod', resourcepack: 'resource pack', shader: 'shader pack' }

export interface Found {
  type?: ContentType
  /** the loaders a mod is made for; empty when the file doesn't say */
  loaders: string[]
  /** the id a mod gives itself: two files with the same id can't be loaded together */
  id?: string
  name?: string
}

const idOf = (toml: string): string | undefined => /^\s*modId\s*=\s*"([^"]+)"/m.exec(toml)?.[1]

/** What a file is, from what is inside it: the name alone can't tell a shader pack from a resource pack. */
export async function lookInside(file: string): Promise<Found> {
  const f: Found = { loaders: [] }
  let shaders = false
  let pack = false
  let library = false
  await forEachEntry(file, async (e, read) => {
    const n = e.fileName
    if (n === 'fabric.mod.json' || n === 'quilt.mod.json') {
      f.loaders.push('fabric')
      try {
        // some mods have line breaks inside their texts, which strict JSON does not allow
        const j = JSON.parse((await read()).toString('utf8').replace(/^\uFEFF/, '').replace(/[\n\r\t]+/g, ' ')) as { id?: string; name?: string; quilt_loader?: { id?: string; metadata?: { name?: string } } }
        f.id ??= j.id ?? j.quilt_loader?.id
        f.name ??= j.name ?? j.quilt_loader?.metadata?.name
      } catch {
        /* the loader will say what is wrong with it */
      }
    } else if (n === 'META-INF/neoforge.mods.toml' || n === 'META-INF/mods.toml') {
      f.loaders.push(n.includes('neoforge') ? 'neoforge' : 'forge')
      const t = (await read()).toString('utf8')
      f.id ??= idOf(t)
      f.name ??= /displayName\s*=\s*"([^"]+)"/.exec(t)?.[1]
    } else if (n === 'mcmod.info') f.loaders.push('forge')
    else if (n === 'META-INF/MANIFEST.MF') library = /^FMLModType:/m.test((await read()).toString('utf8'))
    else if (/^([^/]+\/)?shaders\/./.test(n)) shaders = true
    else if (n === 'pack.mcmeta') pack = true
  })
  if (/\.jar$/i.test(file)) f.type = f.loaders.length || library ? 'mod' : undefined
  else f.type = shaders ? 'shader' : pack ? 'resourcepack' : undefined
  return f
}

/** Why this mod can't go into this instance, or nothing. */
export function unfit(f: Found, inst: Pick<Instance, 'loader' | 'name'>): string | undefined {
  if (f.type !== 'mod') return undefined
  if (inst.loader === 'vanilla') return `${inst.name} is a vanilla instance, which can't load mods`
  if (f.id === 'vanta') return 'Vanta adds this mod by itself'
  const ok = inst.loader === 'neoforge' ? ['neoforge', 'forge'] : [inst.loader as string]
  if (f.loaders.length && !f.loaders.some((l) => ok.includes(l))) return `made for ${[...new Set(f.loaders)].join(' and ')}, this instance uses ${inst.loader}`
  return undefined
}

/** What a dragged-in mod can't start without, from Modrinth. Returns the names of what was added. */
export async function addMissing(instanceId: string, files: string[]): Promise<string[]> {
  const names: string[] = []
  const list = await listInstalled(instanceId, 'mod')
  const have = new Set(list.map((m) => m.projectId))
  for (const need of new Set(list.filter((m) => files.includes(m.fileName)).flatMap((m) => m.dependsOn ?? []))) {
    if (have.has(need)) continue
    const plan = await planInstall(instanceId, need, undefined, 'mod')
    if (plan.problems.length || !plan.items.length) continue
    await executePlan(instanceId, plan, 'mod')
    for (const i of plan.items) (have.add(i.projectId), names.push(i.title))
  }
  return names
}

/** Puts files the player dragged into the window into the instance, each in the folder it belongs in. */
export async function addFiles(instanceId: string, files: string[]): Promise<AddedFiles> {
  const inst = getInstance(instanceId)
  const out: AddedFiles = { added: [], failed: [] }
  for (const path of files) {
    const file = basename(path)
    const fail = (why: string): void => void out.failed.push({ file, why })
    try {
      if (/\.mrpack$/i.test(file)) {
        fail('this is a modpack: use Create instance to import it')
        continue
      }
      if (!/\.(jar|zip)$/i.test(file) || !statSync(path).isFile()) {
        fail('only .jar and .zip files can be added')
        continue
      }
      const found = await lookInside(path).catch(() => undefined)
      if (!found) {
        fail('the file is damaged or not finished downloading')
        continue
      }
      if (!found.type) {
        fail(/\.jar$/i.test(file) ? 'this is not a mod' : 'this is not a resource pack or shader pack')
        continue
      }
      const why = unfit(found, inst)
      if (why) {
        fail(why)
        continue
      }
      const dir = contentDir(inst, found.type)
      const dest = safeJoin(dir, file)
      if (resolve(dirname(path)).toLowerCase() === resolve(dir).toLowerCase()) {
        fail('it is already in this instance')
        continue
      }
      // another version of the same mod: the new file takes its place, two would stop the game from starting
      const old = new Set([file, `${file}.disabled`].filter((n) => existsSync(join(dir, n))))
      if (found.type === 'mod' && found.id)
        for (const m of await listInstalled(instanceId, 'mod', false, true)) {
          const has = await lookInside(join(dir, m.fileName)).catch(() => undefined)
          if (has?.id === found.id) old.add(m.fileName)
        }
      const temp = `${dest}.vanta-new`
      copyFileSync(path, temp)
      try {
        for (const n of old) {
          // a running game holds its files: find out before anything is moved
          renameSync(join(dir, n), join(dir, `${n}.vanta-old`))
          renameSync(join(dir, `${n}.vanta-old`), join(dir, n))
        }
        for (const n of old) await shell.trashItem(join(dir, n))
        renameSync(temp, dest)
      } catch (e) {
        rmSync(temp, { force: true })
        throw /EBUSY|EPERM|EACCES/.test(errorText(e)) ? new Error('the version you have is in use: close Minecraft first') : e
      }
      out.added.push({ name: found.name ?? file.replace(/\.(jar|zip)$/i, ''), type: found.type, file, replaced: old.size > 0 })
      log.info(`${file} added to ${inst.name} as a ${WHAT[found.type]}${old.size ? `, in place of ${[...old].join(', ')}` : ''}`)
    } catch (e) {
      fail(errorText(e))
    }
  }
  if (out.added.length) emit('mods', { instanceId })
  return out
}
