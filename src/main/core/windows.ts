import type { BrowserWindow } from 'electron'

/** The launcher's main window (other windows, like the Bedrock HUD overlay, are never it). */
let main: BrowserWindow | undefined

export function setMainWindow(w: BrowserWindow): void {
  main = w
}

export function mainWindow(): BrowserWindow | undefined {
  return main && !main.isDestroyed() ? main : undefined
}
