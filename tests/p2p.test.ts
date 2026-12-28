import { expect, it, vi } from 'vitest'

vi.mock('electron', async () => {
  class BrowserWindow {
    static getAllWindows = (): unknown[] => []
    webContents = { once: (_: string, f: () => void) => f(), send: () => undefined }
    loadFile = async (): Promise<void> => undefined
    loadURL = async (): Promise<void> => undefined
    on = (): void => undefined
    isDestroyed = (): boolean => false
    destroy = (): void => undefined
  }
  return { ...(await import('./electron-mock')).electronMock, BrowserWindow, ipcMain: { on: () => undefined, handle: () => undefined } }
})
vi.mock('../src/main/social', () => ({ p2pCall: async () => ({ code: 'ABC123' }), onP2PSignal: () => undefined, onSocialOnline: () => undefined }))
vi.mock('../src/main/performance/quiet', () => ({ setTunnelActive: () => undefined }))
vi.mock('../src/main/core/windows', () => ({ devServer: () => undefined, mainWindow: () => undefined }))

it('closes the connection when the game that uses it is closed', async () => {
  const p2p = await import('../src/main/p2p')
  await p2p.startHosting(25565, 'Mine', '1.21.11')
  await p2p.join('abc123')
  p2p.useFor('one')
  p2p.gameClosed('two') // another instance
  expect(p2p.p2pState().joined?.code).toBe('ABC123')
  p2p.gameClosed('one')
  expect(p2p.p2pState().joined).toBeUndefined()
  expect(p2p.p2pState().hosting?.code).toBe('ABC123')
})
