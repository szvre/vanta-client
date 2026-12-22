/**
 * Messages from the launcher to running games (the game keeps one request open and gets them the
 * moment they happen): a skin or cape changed, the saved skins changed, join this server now.
 */
export type GameEvent =
  | { type: 'skin'; uuid: string; name: string; skinUrl?: string; slim: boolean; capeUrl?: string }
  | { type: 'presets' }
  | { type: 'join'; instance: string; address: string; name: string }

interface Entry {
  id: number
  at: number
  event: GameEvent
}

let next = 2 // ids start above 1, so "since 1" already means "from now on"
const recent: Entry[] = []
const waiting = new Set<() => void>()
/** instance id -> when its game last asked for events */
const listening = new Map<string, number>()

export function pushToGames(event: GameEvent): void {
  recent.push({ id: next++, at: Date.now(), event })
  if (recent.length > 50) recent.shift()
  for (const w of [...waiting]) w()
}

/** Is the Vanta mod of this instance's running game listening right now? */
export function gameListens(instance: string): boolean {
  return Date.now() - (listening.get(instance) ?? 0) < 40000
}

/** Events after `since` (waits up to 25 s for one). `since` 0 = only what happens from now on. */
export async function gameEvents(instance: string, since: number): Promise<{ last: number; events: GameEvent[] }> {
  listening.set(instance, Date.now())
  const last = (): number => next - 1
  // a new game (or one that knew an earlier launcher run) starts from now
  if (since <= 0 || since > last()) return { last: last(), events: [] }
  const take = (): GameEvent[] => recent.filter((e) => e.id > since && Date.now() - e.at < 60000).map((e) => e.event)
  let events = take()
  if (!events.length) {
    await new Promise<void>((resolve) => {
      const done = (): void => {
        clearTimeout(t)
        waiting.delete(done)
        resolve()
      }
      const t = setTimeout(done, 25000)
      waiting.add(done)
    })
    listening.set(instance, Date.now())
    events = take()
  }
  return { last: last(), events }
}
