// Minimal stand-in for the electron module so main-process code can be unit-tested in Node.
import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

export const testRoot = mkdtempSync(join(tmpdir(), 'vanta-test-'))
export const trashed: string[] = []

export const electronMock = {
  ipcMain: { on: () => undefined, handle: () => undefined },
  app: { getPath: () => testRoot, getVersion: () => '0.0.0-test', isPackaged: false },
  BrowserWindow: { getAllWindows: () => [] },
  shell: {
    trashItem: async (p: string) => {
      trashed.push(p)
      const { rmSync } = await import('fs')
      rmSync(p, { recursive: true, force: true })
    },
    openPath: async () => '',
    showItemInFolder: () => {}
  },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (s: string) => Buffer.from('enc:' + Buffer.from(s).toString('base64')),
    decryptString: (b: Buffer) => Buffer.from(b.toString().slice(4), 'base64').toString()
  },
  powerMonitor: { getSystemIdleTime: () => 0 },
  nativeImage: {},
  clipboard: {},
  ClipboardItem: class {}
}
