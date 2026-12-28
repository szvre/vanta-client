import type { Instance } from '@shared/types'
import * as api from '../modrinth/api'
import { emit } from '../core/events'
import { errorText, logger } from '../core/log'
import { getInstance, saveInstance } from '../instances/store'
import { executePlan, listInstalled, planInstall } from '../modrinth/mods'
import { getSettings } from '../settings'
import { recommendations } from './recommend'

const log = logger('default-mods')
const DAY = 24 * 60 * 60 * 1000
const MOD_MENU = 'mOgUt4GM'
const busy = new Map<string, Promise<void>>()

/**
 * Every modded instance gets the speed mods (Sodium, Lithium...) without being asked, when it is
 * made and, for older instances, at the next start. Each mod is handled once per instance and then
 * remembered, so one the player deletes or switches off stays that way. A mod that has no version
 * for this Minecraft yet, or that clashes with one already there, is tried again once a day.
 */
export function ensureDefaultMods(id: string, say: (line: string) => void = () => {}, stopped: () => void = () => {}, step: (title: string, n: number, total: number) => void = () => {}): Promise<void> {
  const running = busy.get(id)
  if (running) return running
  const p = run(id, say, stopped, step).finally(() => busy.delete(id))
  busy.set(id, p)
  return p
}

const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const patch = (id: string, p: Partial<Instance>) => saveInstance({ ...getInstance(id), ...p })

async function run(id: string, say: (line: string) => void, stopped: () => void, step: (title: string, n: number, total: number) => void): Promise<void> {
  const inst = getInstance(id)
  if (inst.loader === 'vanilla') return

  if (inst.vantaMod && inst.loader === 'fabric' && !inst.modMenuOffered) {
    try {
      const has = (await listInstalled(id, 'mod')).some((m) => m.projectId === MOD_MENU || /^modmenu-/i.test(m.fileName))
      if (!has) {
        const plan = await planInstall(id, MOD_MENU, undefined, 'mod')
        if (!plan.problems.length && !plan.conflicts.length) {
          await executePlan(id, plan, 'mod')
          say('Installed Mod Menu (opens from the Vanta menu)')
        }
      }
      patch(id, { modMenuOffered: true })
    } catch (e) {
      say(`Mod Menu not installed: ${errorText(e)}`)
    }
  }

  if (!getSettings().autoPerfMods) return
  const now = Date.now()
  const cur = getInstance(id)
  if (cur.defaultModsNext && now < cur.defaultModsNext) return
  try {
    await api.projects(['sodium']) // offline: throws here, and the next start tries again
    const recs = await recommendations(id)
    if (recs.length === 0) return
    // a mod can be there without Modrinth knowing the file (a patched build): never add a second copy
    const files = (await listInstalled(id, 'mod')).map((m) => ({ file: flat(m.fileName), name: flat(m.name) }))
    for (const r of recs) if (files.some((f) => f.name === flat(r.title) || f.file.startsWith(flat(r.slug)))) r.installed = true
    const done = new Set(cur.defaultMods ?? [])
    const have = recs.filter((r) => r.installed)
    // an instance an older Vanta filled: what is missing there now was taken out by the player
    if (!cur.defaultMods && cur.perfModsOffered && have.length >= 3) for (const r of recs) done.add(r.projectId)
    for (const r of have) done.add(r.projectId)
    const added: string[] = []
    let later = false // something to look at again tomorrow
    let failed = false // something that went wrong now: try again at the next start
    for (const [n, r] of recs.entries()) {
      if (done.has(r.projectId)) continue
      stopped()
      if (!r.available) {
        later = true
        continue
      }
      step(r.title, n, recs.length)
      try {
        const plan = await planInstall(id, r.projectId, undefined, 'mod')
        if (plan.problems.length || plan.conflicts.length) {
          later = true
          say(`${r.title} left out: ${plan.problems[0] ?? plan.conflicts[0]}`)
          continue
        }
        await executePlan(id, plan, 'mod')
        done.add(r.projectId)
        added.push(r.title)
      } catch (e) {
        failed = true
        say(`${r.title} not installed: ${errorText(e)}`)
      }
    }
    patch(id, { defaultMods: [...done], perfModsOffered: true, defaultModsNext: failed ? undefined : later ? now + DAY : undefined })
    if (added.length) {
      say(`Added speed mods: ${added.join(', ')}`)
      log.info(`${id}: added ${added.join(', ')}`)
    }
    emit('mods', { instanceId: id })
  } catch (e) {
    say(`Speed mods not added: ${errorText(e)}`)
    log.warn(`${id}: ${errorText(e)}`)
  }
}
