import { contextBridge, ipcRenderer, webUtils } from 'electron'

// every page listens to a few launcher events: more than Node's default of 10 is normal here
ipcRenderer.setMaxListeners(60)

const EVENTS = new Set(['task', 'game', 'console', 'toast', 'instances', 'accounts', 'wifi', 'screenshots', 'mods', 'authProgress', 'social', 'socialMessage', 'hosted', 'hostedConsole', 'bedrockHud', 'bedrockKeys', 'p2p', 'skins', 'closed'])

/**
 * The only bridge between the UI and the launcher. The UI cannot touch Node or the file system;
 * it can call the typed methods in src/shared/api.ts and listen to launcher events.
 */
contextBridge.exposeInMainWorld('vanta', {
  call: (method: string, ...args: unknown[]) => ipcRenderer.invoke('vanta', method, ...args),
  on: (event: string, cb: (payload: unknown) => void) => {
    if (!EVENTS.has(event)) throw new Error(`Unknown event ${event}`)
    const listener = (_e: unknown, name: string, payload: unknown) => {
      if (name === event) cb(payload)
    }
    ipcRenderer.on('vanta:event', listener)
    return () => ipcRenderer.removeListener('vanta:event', listener)
  },
  /** peer-to-peer worker window only: messages to and from the launcher (the launcher ignores other windows) */
  p2pSend: (msg: unknown) => ipcRenderer.send('vanta:p2p', msg),
  p2pOn: (cb: (msg: unknown) => void) => {
    const l = (_e: unknown, msg: unknown) => cb(msg)
    ipcRenderer.on('vanta:p2p', l)
    return () => ipcRenderer.removeListener('vanta:p2p', l)
  },
  /** absolute path of a file dropped onto the window */
  pathForFile: (file: File) => webUtils.getPathForFile(file)
})
