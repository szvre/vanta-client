import { BrowserWindow } from 'electron'
import { randomUUID } from 'crypto'
import type { ConsoleLine, GameSession, HostedState, P2PState, TaskProgress, ToastMessage, SocialChatMessage, SocialState } from '@shared/types'

/** Events pushed from the main process to the renderer. */
export interface EventMap {
  task: TaskProgress
  game: GameSession
  console: ConsoleLine
  toast: ToastMessage
  instances: null
  accounts: null
  wifi: null
  /** the user closed the window while a game keeps Vanta running in the tray */
  closed: null
  screenshots: null
  mods: { instanceId: string }
  authProgress: { stage: string; message: string }
  social: SocialState
  socialMessage: SocialChatMessage
  hosted: HostedState
  hostedConsole: { id: string; line: string }
  bedrockHud: { editing: boolean }
  bedrockKeys: { keys: number; left: number; right: number }
  p2p: P2PState
  skins: null
}

export function emit<K extends keyof EventMap>(name: K, payload: EventMap[K]): void {
  if (typeof BrowserWindow?.getAllWindows !== 'function') return // unit tests run outside Electron
  for (const w of BrowserWindow.getAllWindows()) {
    try {
      if (!w.isDestroyed() && !w.webContents.isDestroyed()) w.webContents.send('vanta:event', name, payload)
    } catch {
      // the window closed while sending
    }
  }
}

export function toast(kind: ToastMessage['kind'], title: string, body?: string): void {
  emit('toast', { kind, title, body })
}

// ---------------- tasks ----------------

export class CancelledError extends Error {
  constructor() {
    super('Cancelled')
    this.name = 'CancelledError'
  }
}

export class Task {
  readonly id = randomUUID()
  readonly controller = new AbortController()
  private state: TaskProgress
  private lastEmit = 0
  private pending: ReturnType<typeof setTimeout> | undefined

  constructor(title: string, opts: { instanceId?: string; cancellable?: boolean } = {}) {
    this.state = {
      id: this.id,
      title,
      stage: 'Starting',
      done: 0,
      total: 0,
      status: 'running',
      instanceId: opts.instanceId,
      cancellable: opts.cancellable ?? true
    }
    tasks.set(this.id, this)
    this.flush()
  }

  snapshot(): TaskProgress {
    return this.state
  }

  get signal(): AbortSignal {
    return this.controller.signal
  }

  stage(stage: string, done = 0, total = 0): void {
    this.state = { ...this.state, stage, done, total }
    this.flush()
  }

  progress(done: number, total: number): void {
    this.state = { ...this.state, done, total }
    this.throttled()
  }

  throwIfCancelled(): void {
    if (this.signal.aborted) throw new CancelledError()
  }

  finish(): void {
    this.state = { ...this.state, status: 'done', stage: 'Done', done: this.state.total || 1, total: this.state.total || 1 }
    this.flush()
    tasks.delete(this.id)
  }

  fail(e: unknown): void {
    const cancelled = this.signal.aborted || e instanceof CancelledError
    this.state = {
      ...this.state,
      status: cancelled ? 'cancelled' : 'error',
      error: cancelled ? undefined : e instanceof Error ? e.message : String(e)
    }
    this.flush()
    tasks.delete(this.id)
  }

  cancel(): void {
    if (this.state.cancellable) this.controller.abort(new CancelledError())
  }

  private throttled(): void {
    const now = Date.now()
    if (now - this.lastEmit > 120) this.flush()
    else if (!this.pending) this.pending = setTimeout(() => this.flush(), 120)
  }

  private flush(): void {
    if (this.pending) clearTimeout(this.pending)
    this.pending = undefined
    this.lastEmit = Date.now()
    emit('task', this.state)
  }
}

const tasks = new Map<string, Task>()

export function cancelTask(id: string): void {
  tasks.get(id)?.cancel()
}

export function runningTasks(): Task[] {
  return [...tasks.values()]
}
