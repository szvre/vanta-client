import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'fs'
import { basename, dirname, join, resolve } from 'path'
import { shell } from 'electron'
import type { ServerFilesAdded, ServerSoftware } from '@shared/types'
import { errorText, logger } from '../core/log'
import { downloadFile } from '../core/download'
import { safeJoin } from '../core/safepath'
import { forEachEntry } from '../core/zip'
import { projectVersions } from '../modrinth/api'

/** Plugins (Paper) and mods (Fabric) dragged onto a server go into the folder the server loads them from. */
const log = logger('server-files')
const FABRIC_API = 'P7dR8mSH'

export interface ServerJar {
  plugin?: string
  mod?: string
  /** a Fabric mod's title */
  title?: string
  clientOnly?: boolean
  other?: string
  needs: string[]
}

/** What a jar is for a server, from the description inside it. */
export async function lookIntoJar(file: string): Promise<ServerJar> {
  const out: ServerJar = { needs: [] }
  await forEachEntry(file, async (e, read) => {
    const n = e.fileName
    if (n === 'paper-plugin.yml' || n === 'plugin.yml') {
      const name = /^name\s*:\s*["']?([^"'#\r\n]+?)["']?\s*(?:#.*)?$/m.exec((await read()).toString('utf8'))?.[1]
      out.plugin ??= name ?? basename(file).replace(/\.jar$/i, '')
    } else if (n === 'fabric.mod.json') {
      try {
        const j = JSON.parse((await read()).toString('utf8').replace(/^\uFEFF/, '').replace(/[\n\r\t]+/g, ' ')) as { id?: string; name?: string; environment?: string; depends?: Record<string, unknown> }
        out.mod = j.id
        out.title = j.name
        out.clientOnly = j.environment === 'client'
        out.needs = Object.keys(j.depends ?? {})
      } catch {
        out.mod = basename(file)
      }
    } else if (n === 'bungee.yml' || n === 'velocity-plugin.json') out.other = n === 'bungee.yml' ? 'BungeeCord' : 'Velocity'
    else if (n === 'META-INF/neoforge.mods.toml' || n === 'META-INF/mods.toml') out.other = 'NeoForge or Forge'
  })
  return out
}

/** Why this file can't run on this server, or nothing. */
export function unfitForServer(j: ServerJar, software: ServerSoftware): string | undefined {
  if (software === 'vanilla') return "a Vanilla server can't load plugins or mods. Make a Paper server for plugins or a Fabric server for mods"
  if (software === 'paper') {
    if (j.plugin) return undefined
    if (j.mod || j.other === 'NeoForge or Forge') return 'this is a mod, and a Paper server only loads plugins'
    return j.other ? `this plugin is made for ${j.other}, not for Paper` : 'this is not a plugin'
  }
  if (j.mod) return j.clientOnly ? 'this mod only works in the game, not on a server' : undefined
  if (j.plugin) return 'this is a plugin, and a Fabric server only loads mods'
  return j.other ? `this is made for ${j.other}, not for Fabric` : 'this is not a mod'
}

export async function addToServer(dir: string, s: { name: string; software: ServerSoftware; mcVersion: string }, running: boolean, files: string[]): Promise<ServerFilesAdded> {
  const out: ServerFilesAdded = { added: [], failed: [], restart: false }
  const folder = join(dir, s.software === 'paper' ? 'plugins' : 'mods')
  const what = async (f: string): Promise<ServerJar | undefined> => lookIntoJar(f).catch(() => undefined)
  for (const path of files) {
    const file = basename(path)
    const fail = (why: string): void => void out.failed.push({ file, why })
    try {
      if (!/\.jar$/i.test(file) || !statSync(path).isFile()) {
        fail('only .jar files can be added')
        continue
      }
      const jar = await what(path)
      if (!jar) {
        fail('the file is damaged or not finished downloading')
        continue
      }
      const why = unfitForServer(jar, s.software)
      if (why) {
        fail(why)
        continue
      }
      if (resolve(dirname(path)).toLowerCase() === resolve(folder).toLowerCase()) {
        fail('it is already on this server')
        continue
      }
      mkdirSync(folder, { recursive: true })
      const name = jar.plugin ?? jar.title ?? jar.mod ?? file
      // an older file of the same plugin or mod: two of them would clash
      const old: string[] = []
      for (const n of readdirSync(folder)) {
        if (!/\.jar$/i.test(n)) continue
        const has = n.toLowerCase() === file.toLowerCase() ? jar : await what(join(folder, n))
        if (has && (jar.plugin ? has.plugin === jar.plugin : has.mod === jar.mod)) old.push(n)
      }
      if (old.length && running) {
        // Windows keeps the files of a running server. Paper swaps a plugin for the one in "update" when it starts
        if (s.software !== 'paper') {
          fail('the server is using the version it has: stop the server first')
          continue
        }
        mkdirSync(join(folder, 'update'), { recursive: true })
        copyFileSync(path, safeJoin(join(folder, 'update'), old[0]))
      } else {
        const dest = safeJoin(folder, file)
        const temp = `${dest}.vanta-new`
        copyFileSync(path, temp)
        try {
          for (const n of old) await shell.trashItem(join(folder, n))
          if (existsSync(dest)) await shell.trashItem(dest)
          renameSync(temp, dest)
        } finally {
          rmSync(temp, { force: true })
        }
      }
      out.added.push({ name, file, replaced: old.length > 0 })
      out.restart ||= running
      log.info(`${file} added to the server ${s.name}${old.length ? `, in place of ${old.join(', ')}` : ''}`)
      if (s.software === 'fabric' && jar.needs.some((n) => n === 'fabric' || n.startsWith('fabric-api')) && !(await hasFabricApi(folder))) {
        try {
          const v = (await projectVersions(FABRIC_API, ['fabric'], [s.mcVersion]))[0]
          const f = v?.files.find((x) => x.primary) ?? v?.files[0]
          if (f) {
            await downloadFile({ url: f.url, dest: safeJoin(folder, f.filename), sha1: f.hashes.sha1, size: f.size })
            out.added.push({ name: 'Fabric API', file: f.filename, replaced: false })
          }
        } catch (e) {
          log.warn(`Fabric API for the server: ${errorText(e)}`)
        }
      }
    } catch (e) {
      fail(/EBUSY|EPERM|EACCES/.test(errorText(e)) ? 'the file is in use: stop the server first' : errorText(e))
    }
  }
  return out
}

async function hasFabricApi(folder: string): Promise<boolean> {
  for (const n of readdirSync(folder)) if (/\.jar$/i.test(n) && (await lookIntoJar(join(folder, n)).catch(() => undefined))?.mod === 'fabric-api') return true
  return false
}
