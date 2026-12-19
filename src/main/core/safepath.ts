import { isAbsolute, join, normalize, relative, resolve, sep } from 'path'

const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i

export class UnsafePathError extends Error {
  constructor(p: string) {
    super(`Refused an unsafe file path: ${JSON.stringify(p)}`)
    this.name = 'UnsafePathError'
  }
}

/**
 * Joins an untrusted relative path (from a modpack, a zip, an API) onto a base directory and
 * guarantees the result stays inside it. Rejects absolute paths, drive letters, UNC paths,
 * '..' segments, NUL bytes and Windows reserved device names.
 */
export function safeJoin(base: string, untrusted: string): string {
  if (typeof untrusted !== 'string' || untrusted.length === 0 || untrusted.length > 400) throw new UnsafePathError(untrusted)
  if (untrusted.includes('\0')) throw new UnsafePathError(untrusted)
  const unified = untrusted.replace(/\\/g, '/')
  if (unified.startsWith('/') || /^[a-zA-Z]:/.test(unified) || unified.startsWith('//') || isAbsolute(untrusted)) {
    throw new UnsafePathError(untrusted)
  }
  const parts = unified.split('/').filter((p) => p.length > 0)
  for (const part of parts) {
    if (part === '..' || part === '.' || RESERVED.test(part) || /[<>:"|?*]/.test(part) || part.endsWith(' ') || part.endsWith('.')) {
      throw new UnsafePathError(untrusted)
    }
  }
  if (parts.length === 0) throw new UnsafePathError(untrusted)
  const baseAbs = resolve(base)
  const out = resolve(join(baseAbs, ...parts))
  const rel = relative(baseAbs, out)
  if (rel.startsWith('..') || isAbsolute(rel) || rel === '') throw new UnsafePathError(untrusted)
  return out
}

/** True when `child` is inside `parent` (or equal). Both are resolved first. */
export function isInside(parent: string, child: string): boolean {
  const p = normalize(resolve(parent)).toLowerCase()
  const c = normalize(resolve(child)).toLowerCase()
  return c === p || c.startsWith(p.endsWith(sep) ? p : p + sep)
}

/** Makes a user-typed name safe to use as a folder name. */
export function toFolderName(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 48)
  if (!cleaned || RESERVED.test(cleaned)) return 'instance'
  return cleaned
}
