import { app } from 'electron'
import { logger } from './log'

const log = logger('http')

export function userAgent(): string {
  let v = '0.1.0'
  try {
    v = app.getVersion()
  } catch {
    /* tests */
  }
  return `VantaClient/${v} (Minecraft launcher)`
}

/**
 * Hosts Vanta downloads game files, libraries and mods from. A download from any other host is
 * refused, so a tampered version JSON or modpack cannot make the launcher fetch code elsewhere.
 */
export const TRUSTED_HOSTS = [
  'piston-meta.mojang.com',
  'piston-data.mojang.com',
  'launchermeta.mojang.com',
  'launcher.mojang.com',
  'libraries.minecraft.net',
  'resources.download.minecraft.net',
  'maven.fabricmc.net',
  'meta.fabricmc.net',
  'maven.minecraftforge.net',
  'files.minecraftforge.net',
  'maven.neoforged.net',
  'api.modrinth.com',
  'cdn.modrinth.com',
  'textures.minecraft.net',
  'api.minecraftservices.com',
  'fill.papermc.io',
  'fill-data.papermc.io'
]

/** Extra hosts the Modrinth pack format allows for pack files (per the .mrpack spec). */
export const MRPACK_HOSTS = ['cdn.modrinth.com', 'github.com', 'raw.githubusercontent.com', 'gitlab.com']

export function isTrustedUrl(url: string, extra: string[] = []): boolean {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return false
  }
  if (u.protocol !== 'https:') return false
  const host = u.hostname.toLowerCase()
  return [...TRUSTED_HOSTS, ...extra].some((h) => host === h)
}

export class HttpError extends Error {
  constructor(
    public status: number,
    public url: string,
    public body: string
  ) {
    super(`HTTP ${status} from ${new URL(url).hostname}${body ? `: ${body.slice(0, 200)}` : ''}`)
    this.name = 'HttpError'
  }
}

export interface FetchOpts {
  method?: string
  headers?: Record<string, string>
  body?: BodyInit
  signal?: AbortSignal
  retries?: number
  timeoutMs?: number
}

export async function request(url: string, opts: FetchOpts = {}): Promise<Response> {
  const retries = opts.retries ?? 3
  let lastErr: unknown
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(new Error('Request timed out')), opts.timeoutMs ?? 30000)
    const onAbort = () => ctrl.abort(opts.signal?.reason)
    opts.signal?.addEventListener('abort', onAbort, { once: true })
    try {
      const res = await fetch(url, {
        method: opts.method ?? 'GET',
        headers: { 'User-Agent': userAgent(), ...(opts.headers ?? {}) },
        body: opts.body,
        signal: ctrl.signal,
        redirect: 'follow'
      })
      if (res.status === 429 || res.status >= 500) {
        const body = await res.text().catch(() => '')
        lastErr = new HttpError(res.status, url, body)
        const wait = Number(res.headers.get('retry-after')) * 1000 || 800 * 2 ** attempt
        if (attempt < retries) {
          await sleep(Math.min(wait, 10000))
          continue
        }
        throw lastErr
      }
      return res
    } catch (e) {
      if (opts.signal?.aborted) throw opts.signal.reason ?? e
      lastErr = e
      if (e instanceof HttpError) throw e
      if (attempt < retries) {
        await sleep(600 * 2 ** attempt)
        continue
      }
    } finally {
      clearTimeout(timer)
      opts.signal?.removeEventListener('abort', onAbort)
    }
  }
  log.warn(`request failed: ${url}`)
  if (lastErr instanceof TypeError) throw new Error(`Could not reach ${new URL(url).hostname}. Check your internet connection.`, { cause: lastErr })
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr))
}

export async function getJson<T>(url: string, opts: FetchOpts = {}): Promise<T> {
  const res = await request(url, { ...opts, headers: { Accept: 'application/json', ...(opts.headers ?? {}) } })
  if (!res.ok) throw new HttpError(res.status, url, await res.text().catch(() => ''))
  return (await res.json()) as T
}

export async function getText(url: string, opts: FetchOpts = {}): Promise<string> {
  const res = await request(url, opts)
  if (!res.ok) throw new HttpError(res.status, url, await res.text().catch(() => ''))
  return await res.text()
}

export async function postJson<T>(url: string, body: unknown, opts: FetchOpts = {}): Promise<T> {
  const res = await request(url, {
    ...opts,
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(opts.headers ?? {}) },
    body: JSON.stringify(body)
  })
  if (!res.ok) throw new HttpError(res.status, url, await res.text().catch(() => ''))
  const text = await res.text()
  return (text ? JSON.parse(text) : {}) as T
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}
