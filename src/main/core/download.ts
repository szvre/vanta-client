import { createHash } from 'crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from 'fs'
import { dirname } from 'path'
import { Readable } from 'stream'
import { pipeline } from 'stream/promises'
import { HttpError, isTrustedUrl, request } from './http'
import { getSettings } from '../settings'

/** A connection that sends nothing for this long is given up and tried again. */
const STALL_MS = 45000

export interface DownloadItem {
  url: string
  dest: string
  sha1?: string
  sha512?: string
  size?: number
  /** extra hosts allowed for this item (e.g. .mrpack hosts) */
  allowHosts?: string[]
}

export class IntegrityError extends Error {
  constructor(file: string, expected: string, got: string) {
    super(`File failed its integrity check (${file}): expected ${expected.slice(0, 12)}…, got ${got.slice(0, 12)}…`)
    this.name = 'IntegrityError'
  }
}

export async function hashFile(file: string, algo: 'sha1' | 'sha512' | 'sha256' = 'sha1'): Promise<string> {
  const h = createHash(algo)
  await pipeline(createReadStream(file), h)
  return h.digest('hex')
}

/**
 * Is the file already there and good? `deep` re-hashes it; otherwise the size check is enough
 * (files are only ever moved into place after their hash was verified).
 */
export async function isValid(item: DownloadItem, deep = false): Promise<boolean> {
  if (!existsSync(item.dest)) return false
  try {
    const st = statSync(item.dest)
    if (!st.isFile()) return false
    if (item.size !== undefined && st.size !== item.size) return false
    if (!deep && (item.size !== undefined || (!item.sha1 && !item.sha512))) return true
    if (item.sha1) return (await hashFile(item.dest, 'sha1')) === item.sha1.toLowerCase()
    if (item.sha512) return (await hashFile(item.dest, 'sha512')) === item.sha512.toLowerCase()
    return true
  } catch {
    return false
  }
}

/** Downloads one file to a temp name, verifies it, then moves it into place. */
export async function downloadFile(item: DownloadItem, signal?: AbortSignal, onBytes?: (n: number) => void): Promise<void> {
  if (!isTrustedUrl(item.url, item.allowHosts)) throw new Error(`Refused to download from an untrusted host: ${item.url}`)
  mkdirSync(dirname(item.dest), { recursive: true })
  const tmp = `${item.dest}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.part`
  let lastErr: unknown
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await request(item.url, { signal, timeoutMs: 60000, retries: 2 })
      if (!res.ok || !res.body) throw new HttpError(res.status, item.url, '')
      const sha1 = createHash('sha1')
      const sha512 = item.sha512 ? createHash('sha512') : undefined
      const body = Readable.fromWeb(res.body as never)
      let stall = setTimeout(() => undefined, 0)
      const alive = (): void => {
        clearTimeout(stall)
        stall = setTimeout(() => body.destroy(new Error('The download stopped. Check your internet connection.')), STALL_MS)
      }
      alive()
      body.on('data', (chunk: Buffer) => {
        alive()
        sha1.update(chunk)
        sha512?.update(chunk)
        onBytes?.(chunk.length)
      })
      await pipeline(body, createWriteStream(tmp), { signal }).finally(() => clearTimeout(stall))
      const got1 = sha1.digest('hex')
      if (item.sha1 && got1 !== item.sha1.toLowerCase()) throw new IntegrityError(item.dest, item.sha1, got1)
      if (sha512 && item.sha512) {
        const got = sha512.digest('hex')
        if (got !== item.sha512.toLowerCase()) throw new IntegrityError(item.dest, item.sha512, got)
      }
      if (item.size !== undefined && statSync(tmp).size !== item.size) {
        throw new Error(`Size mismatch for ${item.dest}`)
      }
      if (existsSync(item.dest)) unlinkSync(item.dest)
      renameSync(tmp, item.dest)
      return
    } catch (e) {
      lastErr = e
      try {
        if (existsSync(tmp)) unlinkSync(tmp)
      } catch {
        /* ignore */
      }
      if (signal?.aborted) throw signal.reason ?? e
      if (e instanceof HttpError && e.status === 404) break
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr))
}

export interface BatchProgress {
  done: number
  total: number
}

/**
 * Downloads many files with limited concurrency. Files that are already present and valid are
 * skipped. Throws the first error after in-flight downloads settle.
 */
export async function downloadAll(
  items: DownloadItem[],
  opts: { concurrency?: number; signal?: AbortSignal; deep?: boolean; onProgress?: (p: BatchProgress) => void } = {}
): Promise<void> {
  // de-duplicate by destination
  const unique = new Map<string, DownloadItem>()
  for (const it of items) unique.set(it.dest.toLowerCase(), it)
  const list = [...unique.values()]
  const total = list.length
  let done = 0
  let index = 0
  let failed: unknown
  const report = () => opts.onProgress?.({ done, total })
  report()
  const worker = async () => {
    while (index < list.length && !failed) {
      if (opts.signal?.aborted) throw opts.signal.reason ?? new Error('Cancelled')
      const item = list[index++]
      try {
        if (!(await isValid(item, opts.deep))) await downloadFile(item, opts.signal)
      } catch (e) {
        failed = failed ?? e
        return
      }
      done++
      report()
    }
  }
  const n = Math.max(1, Math.min(opts.concurrency ?? getSettings().maxConcurrentDownloads, list.length))
  await Promise.all(Array.from({ length: n }, worker))
  if (failed) throw failed
}
