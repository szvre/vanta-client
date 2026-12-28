/** What the last failed start or crash of each instance looked like, for the check that explains and fixes it. */
export interface Crash {
  tail: string[]
  /** the short explanation that is shown on Home */
  problem?: string
  kind?: 'mods' | 'java' | 'memory' | 'gpu' | 'login' | 'files' | 'opengl'
  report?: string
  /** how long the game ran */
  seconds: number
  /** files in the mods folder at that moment: the log is only about these */
  mods: string[]
}

const crashes = new Map<string, Crash>()
export const lastCrash = (id: string): Crash | undefined => crashes.get(id)
export const setCrash = (id: string, c: Crash | undefined): void => void (c ? crashes.set(id, c) : crashes.delete(id))
