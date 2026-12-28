import { app, shell, type BrowserWindow } from 'electron'
import { join } from 'path'
import { pathToFileURL } from 'url'

/** The launcher's main window (other windows, like the Bedrock HUD overlay, are never it). */
let main: BrowserWindow | undefined

export function setMainWindow(w: BrowserWindow): void {
  main = w
}

export function mainWindow(): BrowserWindow | undefined {
  return main && !main.isDestroyed() ? main : undefined
}

/** The development server's address. An installed Vanta never loads its pages from anywhere else. */
export function devServer(): string | undefined {
  return app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL']
}

/** Whether this address is Vanta's own page: exactly the installed file, or the development server. */
export function isOwnPage(url: string): boolean {
  try {
    const u = new URL(url)
    const dev = devServer()
    if (dev && u.origin === new URL(dev).origin) return true
    u.hash = ''
    u.search = ''
    return u.href.toLowerCase() === pathToFileURL(join(__dirname, '../renderer/index.html')).href.toLowerCase()
  } catch {
    return false
  }
}

/**
 * Rules for every window, also ones added later: Vanta's own windows never leave Vanta's page, links open
 * in the system browser, and no page can embed another one. The Microsoft sign-in window has its own rules.
 */
export function guardWindows(): void {
  app.on('web-contents-created', (_e, wc) => {
    wc.on('will-attach-webview', (e) => e.preventDefault())
    const own = (): boolean => !wc.getURL() || isOwnPage(wc.getURL())
    wc.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//.test(url)) void shell.openExternal(url)
      return { action: 'deny' }
    })
    wc.on('will-navigate', (e, url) => {
      if (!own() || isOwnPage(url)) return
      e.preventDefault()
      if (/^https?:\/\//.test(url)) void shell.openExternal(url)
    })
    wc.on('will-redirect', (e, url) => {
      if (own() && wc.getURL() && !isOwnPage(url)) e.preventDefault()
    })
  })
}
