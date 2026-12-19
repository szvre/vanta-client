import yauzl from 'yauzl'
import { createWriteStream, mkdirSync } from 'fs'
import { dirname } from 'path'
import { pipeline } from 'stream/promises'
import { safeJoin } from './safepath'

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

export async function listEntries(file: string): Promise<string[]> {
  const names: string[] = []
  await forEachEntry(file, async (e) => {
    names.push(e.fileName)
  })
  return names
}

/**
 * Extracts entries into `dest`. `map` turns an entry name into a relative output path
 * (or undefined to skip it). Every output path goes through safeJoin (no zip-slip).
 */
export async function extract(file: string, dest: string, map: (name: string) => string | undefined = (n) => n): Promise<number> {
  let count = 0
  await forEachEntry(file, async (entry, _read, stream) => {
    if (entry.fileName.endsWith('/')) return
    const rel = map(entry.fileName)
    if (!rel) return
    const out = safeJoin(dest, rel)
    mkdirSync(dirname(out), { recursive: true })
    await pipeline(await stream(), createWriteStream(out))
    count++
  })
  return count
}
