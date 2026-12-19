import type { EventName, VantaApi } from '@shared/api'

declare global {
  interface Window {
    vanta: {
      call(method: string, ...args: unknown[]): Promise<unknown>
      on(event: string, cb: (payload: unknown) => void): () => void
      pathForFile(file: File): string
      p2pSend(msg: unknown): void
      p2pOn(cb: (msg: unknown) => void): () => void
    }
  }
}

function cleanError(e: unknown): Error {
  const msg = e instanceof Error ? e.message : String(e)
  return new Error(msg.replace(/^Error invoking remote method 'vanta': (Error: )?/, ''))
}

/** Typed access to the launcher: `await api.listInstances()`. */
export const api = new Proxy({} as VantaApi, {
  get:
    (_t, method: string) =>
    async (...args: unknown[]) => {
      try {
        return await window.vanta.call(method, ...args)
      } catch (e) {
        throw cleanError(e)
      }
    }
})

export function on<T>(event: EventName, cb: (payload: T) => void): () => void {
  return window.vanta.on(event, cb as (p: unknown) => void)
}
