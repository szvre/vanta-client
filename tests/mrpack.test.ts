import { describe, expect, it, vi } from 'vitest'
import { writeFileSync } from 'fs'
import { join } from 'path'
import { crc32 } from 'zlib'

vi.mock('electron', async () => (await import('./electron-mock')).electronMock)

/** Writes an uncompressed zip with the given entries (enough for these tests). */
function writeZip(file: string, entries: Record<string, string>) {
  const locals: Buffer[] = []
  const centrals: Buffer[] = []
  let offset = 0
  for (const [name, text] of Object.entries(entries)) {
    const data = Buffer.from(text)
    const n = Buffer.from(name)
    const crc = crc32(data)
    const lh = Buffer.alloc(30)
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt32LE(crc, 14)
    lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(n.length, 26)
    const ch = Buffer.alloc(46)
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt32LE(crc, 16)
    ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(offset, 42)
    locals.push(lh, n, data)
    centrals.push(ch, n)
    offset += 30 + n.length + data.length
  }
  const cd = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(centrals.length / 2, 8); end.writeUInt16LE(centrals.length / 2, 10)
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16)
  writeFileSync(file, Buffer.concat([...locals, cd, end]))
}

const index = (deps: Record<string, string>, extra: object = {}) =>
  JSON.stringify({ formatVersion: 1, game: 'minecraft', versionId: '1.0', name: 'Pack', files: [], dependencies: deps, ...extra })

describe('readPack', async () => {
  const { testRoot } = await import('./electron-mock')
  const { readPack } = await import('../src/main/modrinth/mrpack')
  const pack = (name: string, entries: Record<string, string>) => {
    const f = join(testRoot, name)
    writeZip(f, entries)
    return f
  }
  it('reads loader and versions', async () => {
    const r = await readPack(pack('ok.mrpack', { 'modrinth.index.json': index({ minecraft: '1.21.11', 'fabric-loader': '0.20.1' }) }))
    expect(r.info).toMatchObject({ mcVersion: '1.21.11', loader: 'fabric', loaderVersion: '0.20.1', fileCount: 0 })
    const f = await readPack(pack('forge.mrpack', { 'modrinth.index.json': index({ minecraft: '1.20.1', forge: '47.4.28' }) }))
    expect(f.info).toMatchObject({ loader: 'forge', loaderVersion: '1.20.1-47.4.28' })
  })
  it('rejects things that are not Minecraft modpacks', async () => {
    await expect(readPack(pack('none.mrpack', { 'readme.txt': 'hi' }))).rejects.toThrow(/not a Modrinth modpack/)
    await expect(readPack(pack('bad.mrpack', { 'modrinth.index.json': '{oops' }))).rejects.toThrow(/not valid JSON/)
    await expect(readPack(pack('v2.mrpack', { 'modrinth.index.json': index({ minecraft: '1.21.11' }, { formatVersion: 2 }) }))).rejects.toThrow(/format version/)
    await expect(readPack(pack('nomc.mrpack', { 'modrinth.index.json': index({}) }))).rejects.toThrow(/Minecraft version/)
  })
})
