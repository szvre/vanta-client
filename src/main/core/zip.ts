import yauzl from 'yauzl'
import { createWriteStream, mkdirSync } from 'fs'
import { dirname } from 'path'
import { pipeline } from 'stream/promises'
import { safeJoin } from './safepath'

const MAX_READ = 256 * 1024 * 1024
/** More than any real modpack holds: stops a file made to fill the disk. */
const MAX_EXTRACT = 16 * 1024 * 1024 * 1024

function open(file: string): Promise<yauzl.ZipFile> {
  return new Promise((res, rej) =>
    yauzl.open(file, { lazyEntries: true, autoClose: false, strictFileNames: false, validateEntrySizes: true }, (err, zf) =>
      err || !zf ? rej(err ?? new Error('zip open failed')) : res(zf)
    )
  )
}

function streamOf(zf: yauzl.ZipFile, entry: yauzl.Entry): Promise<NodeJS.ReadableStream> {
  return new Promise((res, rej) => zf.openReadStream(entry, (err, s) => (err || !s ? rej(err ?? new Error('zip read failed')) : res(s))))
}

/** Calls `fn` for each entry; it may read the entry through the provided reader. */
export async function forEachEntry(
  file: string,
  fn: (entry: yauzl.Entry, read: () => Promise<Buffer>, stream: () => Promise<NodeJS.ReadableStream>) => Promise<void | 'stop'>
): Promise<void> {
  const zf = await open(file)
  try {
    await new Promise<void>((resolve, reject) => {
      zf.on('error', reject)
      zf.on('end', () => resolve())
      zf.on('entry', async (entry: yauzl.Entry) => {
        try {
          const read = async () => {
            // read whole into memory: only small files are ever asked for
            if (entry.uncompressedSize > MAX_READ) throw new Error(`${entry.fileName.slice(0, 80)} in this file is too big`)
            const s = await streamOf(zf, entry)
            const chunks: Buffer[] = []
            for await (const c of s) chunks.push(c as Buffer)
            return Buffer.concat(chunks)
          }
          const r = await fn(entry, read, () => streamOf(zf, entry))
          if (r === 'stop') resolve()
          else zf.readEntry()
        } catch (e) {
          reject(e)
        }
      })
      zf.readEntry()
    })
  } finally {
    zf.close()
  }
}

export async function readEntry(file: string, name: string): Promise<Buffer | undefined> {
  let out: Buffer | undefined
  await forEachEntry(file, async (e, read) => {
    if (e.fileName === name) {
      out = await read()
      return 'stop'
    }
  })
  return out
}

/**
 * Extracts entries into `dest`. `map` turns an entry name into a relative output path
 * (or undefined to skip it). Every output path goes through safeJoin (no zip-slip).
 */
export async function extract(file: string, dest: string, map: (name: string) => string | undefined = (n) => n): Promise<number> {
  let count = 0
  let bytes = 0
  await forEachEntry(file, async (entry, _read, stream) => {
    if (entry.fileName.endsWith('/')) return
    const rel = map(entry.fileName)
    if (!rel) return
    const out = safeJoin(dest, rel)
    if ((bytes += entry.uncompressedSize) > MAX_EXTRACT) throw new Error('This file unpacks to far more than a modpack should. It was stopped.')
    mkdirSync(dirname(out), { recursive: true })
    await pipeline(await stream(), createWriteStream(out))
    count++
  })
  return count
}
