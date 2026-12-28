import { copyFileSync, existsSync, linkSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'fs'
import { join } from 'path'
import { shell } from 'electron'
import type { ModUndo } from '@shared/types'
import { emit } from '../core/events'
import { getInstance, instanceDir } from '../instances/store'
import { contentDir, type ContentType } from './mods'
import { activePacks, renamePack } from './packs'

/**
 * Keeps the files a bigger change replaces, so it can be taken back without a download (also for
 * files Modrinth doesn't have). Only the last change is kept.
 */
interface Saved {
  next: ModUndo['next']
  what: ModUndo['what']
  time: number
  /** files that were there before and are kept here */
  gone: string[]
  /** files that came in their place */
  came: string[]
  /** packs that are on and got a new file name: [before, after] */
  renamed?: [string, string][]
}

const root = (id: string, type: ContentType, sub = ''): string => join(instanceDir(id), '.vanta', `undo-${type}${sub}`)
const files = (dir: string): string[] => readdirSync(dir).filter((f) => statSync(join(dir, f)).isFile() && /\.(jar|zip)(\.disabled)?$/i.test(f))
const mark = (f: string): string => ((s) => `${s.size} ${Math.round(s.mtimeMs)}`)(statSync(f))

/** A second name for the same file where the disk can do that: no time and no space. */
function keep(from: string, to: string): void {
  try {
    linkSync(from, to)
  } catch {
    copyFileSync(from, to)
  }
}

function read(id: string, type: ContentType): Saved | undefined {
  try {
    return JSON.parse(readFileSync(join(root(id, type), 'undo.json'), 'utf8')) as Saved
  } catch {
    return undefined
  }
}

/** Runs a change of the mods folder and remembers how to take it back. */
export async function undoable<T>(id: string, type: ContentType, what: ModUndo['what'], change: () => Promise<T>, next: ModUndo['next'] = 'undo'): Promise<T> {
  const dir = contentDir(getInstance(id), type)
  const temp = root(id, type, '-new')
  rmSync(temp, { recursive: true, force: true })
  mkdirSync(temp, { recursive: true })
  const before = new Map(files(dir).map((f) => [f, mark(join(dir, f))]))
  for (const f of before.keys()) keep(join(dir, f), join(temp, f))
  const on = (): string[] => (type === 'mod' ? [] : activePacks(getInstance(id), type))
  const onBefore = on()
  try {
    return await change()
  } finally {
    const after = new Map(files(dir).map((f) => [f, mark(join(dir, f))]))
    const gone = [...before].filter(([f, m]) => after.get(f) !== m).map(([f]) => f)
    const came = [...after].filter(([f, m]) => before.get(f) !== m).map(([f]) => f)
    for (const f of before.keys()) if (!gone.includes(f)) rmSync(join(temp, f), { force: true })
    const onAfter = on()
    const renamed = onBefore.length === onAfter.length ? onBefore.map((f, i): [string, string] => [f, onAfter[i]]).filter(([a, b]) => a !== b && gone.includes(a) && came.includes(b)) : []
    if (gone.length || came.length) {
      writeFileSync(join(temp, 'undo.json'), JSON.stringify({ next, what, time: Date.now(), gone, came, renamed } satisfies Saved))
      await forget(id, type)
      renameSync(temp, root(id, type))
    } else rmSync(temp, { recursive: true, force: true })
    emit('mods', { instanceId: id })
  }
}

/** Makes room for a newer change. Mods that were taken out for good go to the Recycle Bin. */
async function forget(id: string, type: ContentType): Promise<void> {
  const old = root(id, type)
  const s = read(id, type)
  if (s?.what === 'fix' && s.next === 'undo' && s.gone.length > s.came.length)
    for (const f of s.gone) if (existsSync(join(old, f))) await shell.trashItem(join(old, f)).catch(() => undefined)
  rmSync(old, { recursive: true, force: true })
}

export function undoInfo(id: string, type: ContentType): ModUndo | null {
  const s = read(id, type)
  return s ? { next: s.next, what: s.what, count: Math.max(s.gone.length, s.came.length), time: s.time } : null
}

/** Takes the last change back. That is a change too, so pressing the button again does it once more. */
export async function undo(id: string, type: ContentType): Promise<void> {
  const s = read(id, type)
  if (!s) throw new Error('There is nothing to undo')
  const dir = contentDir(getInstance(id), type)
  const old = root(id, type)
  // it may have been switched on or off since
  const now = s.came.flatMap((f) => [f, `${f}.disabled`, f.replace(/\.disabled$/, '')]).filter((f, i, a) => a.indexOf(f) === i && existsSync(join(dir, f)))
  try {
    for (const f of now) {
      renameSync(join(dir, f), join(dir, `${f}.vanta-old`))
      renameSync(join(dir, `${f}.vanta-old`), join(dir, f))
    }
  } catch {
    throw new Error('Close Minecraft first: it is using these files.')
  }
  await undoable(
    id,
    type,
    s.what,
    async () => {
      for (const f of now) rmSync(join(dir, f), { force: true })
      for (const f of s.gone) if (existsSync(join(old, f)) && !existsSync(join(dir, f))) keep(join(old, f), join(dir, f))
      if (type !== 'mod') for (const [a, b] of s.renamed ?? []) renamePack(getInstance(id), type, b, a)
    },
    s.next === 'undo' ? 'redo' : 'undo'
  )
}
