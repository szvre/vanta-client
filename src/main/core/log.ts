import { appendFileSync, existsSync, renameSync, statSync } from 'fs'
import { join } from 'path'

let logFile: string | undefined

// The program that started Vanta may close its end of the output ("write EPIPE"). Logging that error
// would write to the same closed output again, without end.
for (const out of [process.stdout, process.stderr]) out?.on?.('error', () => {})

export function initLog(dir: string): void {
  logFile = join(dir, 'launcher.log')
  try {
    if (existsSync(logFile) && statSync(logFile).size > 2 * 1024 * 1024) renameSync(logFile, logFile + '.old')
  } catch {
    /* ignore */
  }
}

/** Strips anything that looks like a bearer token or JWT before it reaches the log. */
export function redact(s: string): string {
  return s
    .replace(/(Bearer\s+)[A-Za-z0-9._\-]+/g, '$1<redacted>')
    .replace(/eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]+/g, '<jwt>')
    .replace(/(--accessToken\s+)\S+/g, '$1<redacted>')
    .replace(/("?(?:access_token|refresh_token|accessToken|refreshToken)"?\s*[:=]\s*"?)[^",\s]+/g, '$1<redacted>')
}

function write(level: string, scope: string, msg: string): void {
  const line = `${new Date().toISOString()} ${level} [${scope}] ${redact(msg)}`
  if (level === 'ERROR') console.error(line)
  else console.log(line)
  if (logFile) {
    try {
      appendFileSync(logFile, line + '\n')
    } catch {
      /* ignore */
    }
  }
}

export function logger(scope: string) {
  return {
    info: (m: string) => write('INFO', scope, m),
    warn: (m: string) => write('WARN', scope, m),
    error: (m: string, e?: unknown) => write('ERROR', scope, e ? `${m}: ${errorText(e)}` : m)
  }
}

export function errorText(e: unknown): string {
  if (e instanceof Error) return e.message
  return String(e)
}
