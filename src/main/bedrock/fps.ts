import { execFile, spawn, type ChildProcess } from 'child_process'
import { createHash } from 'crypto'
import { existsSync, mkdirSync, readFileSync, unlinkSync } from 'fs'
import { join } from 'path'
import { promisify } from 'util'
import { downloadFile } from '../core/download'
import { paths } from '../core/paths'
import { logger } from '../core/log'

/**
 * Bedrock FPS, measured the way Game Bar and MSI Afterburner do it: Intel's PresentMon reads
 * Windows' graphics events (ETW) and reports every frame Bedrock presents. Nothing inside the game
 * is touched. Reading those events needs administrator rights or membership of Windows' built-in
 * "Performance Log Users" group, which the user can grant once (one UAC prompt, then sign out/in).
 */
const log = logger('bedrock-fps')
const run = promisify(execFile)

const PM_VERSION = 'v2.6.1'
const PM_FILE = 'PresentMon-2.6.1-x64.exe'
const PM_SHA256 = '809c339627136cb618b1c702a330045614d90bed42a9a4c74f0d817d8142845a'
const PM_SIGNER = 'CN=Intel Corporation'
/** BUILTIN\Performance Log Users (the same SID in every Windows language) */
const PERF_LOG_USERS = 'S-1-5-32-559'

export type FpsState = 'off' | 'downloading' | 'starting' | 'running' | 'needs-permission' | 'needs-signout' | 'failed'

let state: FpsState = 'off'
let message: string | undefined
let proc: ChildProcess | undefined
let wanted = false
let failedAt = 0
/** recent frames: arrival time and the time since the previous present, in ms */
const frames: { at: number; ms: number; chain: string }[] = []

const dir = (): string => join(paths.meta(), 'tools')
const exePath = (): string => join(dir(), `presentmon-${PM_VERSION}.exe`)

export function fpsStatus(): { state: FpsState; fps?: number; low?: number; message?: string } {
  return { state, fps: state === 'running' ? currentFps() : undefined, low: state === 'running' ? lowFps() : undefined, message }
}

/** The FPS of the slowest 1 % of the last few hundred frames: what stutter feels like. */
const history: number[] = []
function lowFps(): number | undefined {
  if (history.length < 100) return undefined
  const s = [...history].sort((a, b) => b - a).slice(0, Math.max(1, Math.round(history.length / 100)))
  return Math.round((1000 * s.length) / s.reduce((a, b) => a + b, 0))
}

function currentFps(): number | undefined {
  const now = Date.now()
  while (frames.length && now - frames[0].at > 2500) frames.shift()
  if (!frames.length) return undefined
  // use the swap chain with the most frames (Bedrock's game view), newest frames adding up to ~1 s
  const count = new Map<string, number>()
  for (const f of frames) count.set(f.chain, (count.get(f.chain) ?? 0) + 1)
  const chain = [...count.entries()].sort((a, b) => b[1] - a[1])[0][0]
  let sum = 0
  let n = 0
  for (let i = frames.length - 1; i >= 0 && sum < 1000; i--) {
    const f = frames[i]
    if (f.chain !== chain || !(f.ms > 0)) continue
    sum += f.ms
    n++
  }
  return n && sum ? Math.round((n * 1000) / sum) : undefined
}

function sha256(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

/** Downloads PresentMon from Intel's GitHub release once; only a file with the known hash and Intel's signature is ever run. */
async function ensureTool(): Promise<string> {
  const exe = exePath()
  if (existsSync(exe) && sha256(exe) === PM_SHA256) return exe
  mkdirSync(dir(), { recursive: true })
  state = 'downloading'
  log.info(`downloading ${PM_FILE}`)
  await downloadFile({ url: `https://github.com/GameTechDev/PresentMon/releases/download/${PM_VERSION}/${PM_FILE}`, dest: exe, allowHosts: ['github.com'] })
  if (sha256(exe) !== PM_SHA256) {
    unlinkSync(exe)
    throw new Error('The downloaded PresentMon did not match the expected file, so it was deleted.')
  }
  const { stdout } = await run(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', `$s = Get-AuthenticodeSignature -LiteralPath '${exe.replace(/'/g, "''")}'; "$($s.Status)|$($s.SignerCertificate.Subject)"`],
    { windowsHide: true, timeout: 30000 }
  )
  const [status, subject] = stdout.trim().split('|')
  if (status !== 'Valid' || !subject?.includes(PM_SIGNER)) {
    unlinkSync(exe)
    throw new Error("PresentMon's signature isn't Intel's, so it was deleted.")
  }
  return exe
}

/** Starts counting Bedrock's frames (no-op if already running). */
export function startFps(): void {
  wanted = true
  if (proc || state === 'downloading' || state === 'starting' || state === 'needs-signout' || state === 'needs-permission') return
  // after an error, try again at most once a minute
  if (state === 'failed' && Date.now() - failedAt < 60000) return
  void (async () => {
    try {
      const exe = await ensureTool()
      if (!wanted) return
      state = 'starting'
      message = undefined
      const p = spawn(
        exe,
        ['--process_name', 'Minecraft.Windows.exe', '--output_stdout', '--no_console_stats', '--v1_metrics', '--session_name', 'VantaBedrockFPS', '--stop_existing_session', '--no_track_display', '--no_track_input', '--no_track_gpu'],
        { windowsHide: true }
      )
      proc = p
      let header: string[] | undefined
      let col = -1
      let chainCol = -1
      let partial = ''
      let errText = ''
      p.stdout?.on('data', (b: Buffer) => {
        const lines = (partial + b.toString('utf8')).split(/\r?\n/)
        partial = lines.pop() ?? ''
        for (const line of lines) {
          if (!line) continue
          const cells = line.split(',')
          if (!header) {
            if (!/MsBetweenPresents|FrameTime/.test(line)) {
              errText += line + '\n'
              continue
            }
            header = cells
            col = cells.indexOf('MsBetweenPresents')
            if (col < 0) col = cells.indexOf('FrameTime')
            chainCol = cells.indexOf('SwapChainAddress')
            state = 'running'
            log.info('counting Bedrock frames')
            continue
          }
          const ms = Number(cells[col])
          if (Number.isFinite(ms)) frames.push({ at: Date.now(), ms, chain: chainCol >= 0 ? cells[chainCol] : '' })
          if (ms > 0 && ms < 2000) history.push(ms)
          if (history.length > 3000) history.splice(0, history.length - 2000)
          if (frames.length > 4000) frames.splice(0, frames.length - 2000)
        }
      })
      p.stderr?.on('data', (b: Buffer) => (errText += b.toString('utf8')))
      p.on('error', (e) => {
        if (proc === p) proc = undefined
        state = 'failed'
        failedAt = Date.now()
        message = e.message
        log.warn(`PresentMon: ${e.message}`)
      })
      p.on('exit', (code) => {
        if (proc === p) proc = undefined
        frames.length = 0
        history.length = 0
        if (!wanted) {
          state = 'off'
          return
        }
        if (/Performance Log Users|administrat|access is denied|access denied/i.test(errText)) {
          state = 'needs-permission'
          message = 'Windows needs a one-time permission for the FPS counter.'
        } else {
          state = 'failed'
          failedAt = Date.now()
          message = errText.trim().split('\n').slice(-1)[0] || `PresentMon stopped (code ${code})`
        }
        log.warn(`PresentMon exited ${code}: ${errText.trim().slice(0, 300)}`)
      })
    } catch (e) {
      state = 'failed'
      failedAt = Date.now()
      message = (e as Error).message
      log.error('FPS counter failed', e)
    }
  })()
}

export function stopFps(): void {
  wanted = false
  frames.length = 0
  if (proc) {
    proc.kill()
    proc = undefined
  }
  if (state === 'running' || state === 'starting') state = 'off'
}

/**
 * Adds this Windows account to "Performance Log Users" (one UAC prompt), so PresentMon can read
 * graphics events without running as administrator. Takes effect after signing out and back in.
 */
export async function allowFps(): Promise<FpsState> {
  const { stdout } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[Security.Principal.WindowsIdentity]::GetCurrent().User.Value'], {
    windowsHide: true,
    timeout: 20000
  })
  const sid = stdout.trim()
  if (!/^S-1-5-21(-\d+)+$/.test(sid)) throw new Error('Could not identify your Windows account.')
  // already a member, and the sign-in has it: just restart the counter
  const groups = (await run('whoami', ['/groups'], { windowsHide: true, timeout: 20000 })).stdout
  if (groups.includes(PERF_LOG_USERS)) {
    state = 'off'
    if (wanted) startFps()
    return state
  }
  const result = join(paths.temp(), `fps-allow-${Date.now()}.txt`)
  mkdirSync(paths.temp(), { recursive: true })
  const inner = `try { Add-LocalGroupMember -SID '${PERF_LOG_USERS}' -Member '${sid}' -ErrorAction Stop; 'OK' } catch { if ($_.Exception.Message -match 'already') { 'OK' } else { 'FAILED ' + $_.Exception.Message } }`
  const elevated = `-NoProfile -WindowStyle Hidden -Command "& { ${inner.replace(/"/g, '\\"')} } | Out-File -Encoding utf8 '${result.replace(/'/g, "''")}'"`
  try {
    await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Start-Process -FilePath 'powershell.exe' -Verb RunAs -WindowStyle Hidden -Wait -ArgumentList '${elevated.replace(/'/g, "''")}'`], {
      windowsHide: true,
      timeout: 5 * 60 * 1000
    })
  } catch (e) {
    const msg = (e as { stderr?: string }).stderr ?? String(e)
    if (/cancel/i.test(msg)) throw new Error('The administrator prompt was cancelled, so nothing was changed.')
    throw new Error(`Could not ask Windows for permission: ${msg.split('\n')[0]}`)
  }
  const out = existsSync(result) ? readFileSync(result, 'utf8').replace(/^\uFEFF/, '').trim() : 'FAILED no result'
  try {
    unlinkSync(result)
  } catch {
    /* ignore */
  }
  if (!out.startsWith('OK')) throw new Error(out.replace(/^FAILED\s*/, ''))
  log.info('added this account to Performance Log Users')
  state = 'needs-signout'
  message = 'Done. Sign out of Windows and back in (or restart) once, then the FPS counter works.'
  return state
}
