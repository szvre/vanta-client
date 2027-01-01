import { useEffect, useLayoutEffect, useState } from 'react'
import type { InstalledMod } from '@shared/types'
import { api } from './api'

type ContentType = 'mod' | 'resourcepack' | 'shader'

/**
 * What each instance has installed, as last seen. Pages show this at once and correct it when the
 * launcher has looked again. The quick look only reads the folder and what is known about its files;
 * the full one also asks Modrinth, which can take seconds.
 */
const lists = new Map<string, InstalledMod[]>()
const key = (id: string, type: ContentType): string => `${id} ${type}`

/** The file name without the ending of a switched off mod: stays the same when it is switched. */
export const bareName = (f: string): string => f.replace(/\.disabled$/, '')

export const knownList = (id: string, type: ContentType): InstalledMod[] | undefined => lists.get(key(id, type))
export const rememberList = (id: string, type: ContentType, l: InstalledMod[]): void => void lists.set(key(id, type), l)

/** A quick look knows nothing about updates: those found before stay for files that are still the same. */
export function keepUpdates(now: InstalledMod[], before?: InstalledMod[]): InstalledMod[] {
  if (!before) return now
  const old = new Map(before.map((m) => [bareName(m.fileName), m]))
  return now.map((m) => {
    const o = old.get(bareName(m.fileName))
    return o?.updateAvailable && o.sha1 === m.sha1 ? { ...m, updateAvailable: o.updateAvailable } : m
  })
}

export async function quickLook(id: string, type: ContentType): Promise<InstalledMod[]> {
  return keepUpdates(await api.listContent(id, type, false, true), knownList(id, type))
}

/** Looks ahead for an instance, so its pages open with everything in place. */
export async function warmLists(id: string): Promise<void> {
  for (const type of ['mod', 'resourcepack', 'shader'] as const) {
    const l = await quickLook(id, type).catch(() => undefined)
    if (l) rememberList(id, type, l)
  }
}

/** What an instance has, for "Installed" marks. `sure` is false while there are files nobody has looked at yet. */
export function useInstalled(id: string, type: ContentType, tick: number): { list?: InstalledMod[]; sure: boolean } {
  const k = key(id, type)
  const now = (): { k: string; list?: InstalledMod[]; sure: boolean } => {
    const list = knownList(id, type)
    return { k, list, sure: !!list?.every((m) => m.sha1) }
  }
  const [state, setState] = useState(now)
  const shown = state.k === k ? state : now()
  useLayoutEffect(() => setState((s) => (s.k === k ? s : now())), [k])
  useEffect(() => {
    let dead = false
    void (async () => {
      const quick = await quickLook(id, type).catch(() => undefined)
      if (dead) return
      const sure = !!quick?.every((m) => m.sha1)
      if (quick) setState({ k, list: quick, sure })
      if (sure) return
      const full = await api.listContent(id, type, false).catch(() => undefined)
      if (!dead) setState((s) => ({ k, list: full ?? (s.k === k ? s.list : undefined) ?? [], sure: true }))
    })()
    return () => {
      dead = true
    }
  }, [k, tick])
  return shown
}
