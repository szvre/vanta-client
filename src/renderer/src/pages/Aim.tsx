import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Circle, Crosshair, LogOut, MoveHorizontal, Pause, PersonStanding, Play, RefreshCw, RotateCcw, Shrink, Sparkles, Target, Trophy, Wind, X } from 'lucide-react'
import type { AimSource } from '@shared/types'
import { useStore } from '../lib/store'
import { api } from '../lib/api'
import { cls } from '../lib/format'
import { Seg, Slider, Toggle } from '../components/ui'
import { AIM_DEFAULTS, MOVING_SIZE, area, countsAsShot, degreesPerCount, recordKey, score, spawn, step, target, type AimConfig, type AimMove, type AimStats, type Orb } from '../lib/aim'
import { AimScene, type AimLook } from '../lib/aimscene'

const MOVES: { v: AimMove; label: string; d: string; icon: typeof Circle; track: boolean }[] = [
  { v: 'still', label: 'Still', d: 'Orbs stay where they are', icon: Target, track: false },
  { v: 'strafe', label: 'Strafe', d: 'Left and right, with soft turns', icon: MoveHorizontal, track: true },
  { v: 'player', label: 'Player', d: 'Strafes and jumps like in Minecraft', icon: PersonStanding, track: true },
  { v: 'bounce', label: 'Bounce', d: 'Straight on until it hits an edge', icon: RefreshCw, track: true },
  { v: 'circle', label: 'Circle', d: 'Round and round', icon: Circle, track: true },
  { v: 'fly', label: 'Fly', d: 'Wanders in smooth curves', icon: Wind, track: true },
  { v: 'shrink', label: 'Shrink', d: 'Gets smaller until it is gone', icon: Shrink, track: false }
]

const PRESETS: { name: string; c: Partial<AimConfig> }[] = [
  { name: 'Warm-up', c: {} },
  { name: 'Small orbs', c: { size: 0.14, count: 3 } },
  { name: 'PvP', c: { move: 'player', count: 1, size: 0.5, speed: 2, distance: 6 } },
  { name: 'Tracking', c: { mode: 'track', move: 'strafe', count: 1, size: 0.5, speed: 1.5, distance: 6 } },
  { name: 'Fast flicks', c: { move: 'shrink', count: 3, size: 0.42, speed: 2.5 } },
  { name: 'Hard', c: { move: 'player', count: 1, size: 0.4, speed: 5.6, distance: 6 } }
]
const COLORS = ['#ff8a1f', '#ff5a5f', '#ffd34d', '#4ade80', '#53b8ff', '#b58cff', '#ffffff']

interface Prefs {
  /** 2 = made with the slower orbs of 0.6 */
  v: number
  cfg: AimConfig
  look: AimLook
  color: string
  sound: boolean
  fullscreen: boolean
  /** instance whose mouse settings are used; '' = the one played last, 'custom' = the values below */
  source: string
  sensitivity: number
  fov: number
  best: Record<string, number>
}
const KEY = 'vanta.aim'
function load(): Prefs {
  const d: Prefs = { v: 2, cfg: AIM_DEFAULTS, look: 'dark', color: COLORS[0], sound: true, fullscreen: true, source: '', sensitivity: 0.5, fov: 70, best: {} }
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>
    const cfg = { ...d.cfg, ...s.cfg }
    if (s.cfg && s.v !== 2) Object.assign(cfg, { speed: d.cfg.speed }, cfg.move !== 'still' && { size: Math.max(cfg.size, MOVING_SIZE) })
    return { ...d, ...s, v: 2, cfg, best: { ...s.best } }
  } catch {
    return d
  }
}

const noStats = (): AimStats => ({ shots: 0, hits: 0, lost: 0, onTarget: 0, time: 0 })
const pct = (a: number, b: number): string => (b > 0 ? `${Math.round((a / b) * 100)}%` : '–')

/** A short click without a sound file: the page may not load media. */
let audio: AudioContext | undefined
function tick(hz: number, volume: number): void {
  audio ??= new AudioContext()
  const o = audio.createOscillator()
  const g = audio.createGain()
  o.type = 'triangle'
  o.frequency.setValueAtTime(hz, audio.currentTime)
  o.frequency.exponentialRampToValueAtTime(hz * 1.5, audio.currentTime + 0.05)
  g.gain.setValueAtTime(volume, audio.currentTime)
  g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.09)
  o.connect(g).connect(audio.destination)
  o.start()
  o.stop(audio.currentTime + 0.1)
}

/** The aim trainer, a part of Settings. */
export function Aim() {
  const { sessions, go } = useStore()
  const [p, setP] = useState(load)
  const [sources, setSources] = useState<AimSource[]>([])
  const [playing, setPlaying] = useState(false)
  const gameOpen = Object.values(sessions).some((g) => g.status === 'launching' || g.status === 'running')
  const save = useCallback((x: Partial<Prefs>) => setP((cur) => ({ ...cur, ...x })), [])
  const set = (x: Partial<AimConfig>): void => save({ cfg: { ...p.cfg, ...x } })
  useEffect(() => localStorage.setItem(KEY, JSON.stringify(p)), [p])
  useEffect(() => void api.aimSources().then(setSources).catch(() => undefined), [])

  const c = p.cfg
  const src = p.source === 'custom' ? undefined : (sources.find((s) => s.instanceId === p.source) ?? sources[0])
  const mouse = useMemo(() => (src ? src : { sensitivity: p.sensitivity, fov: p.fov, invert: false, raw: true }), [src, p.sensitivity, p.fov])
  const custom = (x: { sensitivity?: number; fov?: number }): void => save({ source: 'custom', sensitivity: mouse.sensitivity, fov: mouse.fov, ...x })
  const setMode = (mode: AimConfig['mode']): void => {
    const ok = MOVES.find((m) => m.v === c.move)!.track
    set({ mode, ...(mode === 'track' ? { count: 1, move: ok ? c.move : 'strafe', size: Math.max(c.size, MOVING_SIZE) } : {}) })
  }
  const best = p.best[recordKey(c)]

  return (
    <div className="aim">
      <div className="aim-head">
          <h2>Aim trainer</h2>
          <div className="sub">Practise with the same mouse feel and view as in your game.</div>
      </div>
      <div className="aim-presets">
        {PRESETS.map((x) => {
          const full = { ...AIM_DEFAULTS, ...x.c, seconds: c.seconds }
          return (
            <button key={x.name} className={cls('chip-btn', recordKey(full) === recordKey(c) && 'on')} onClick={() => set(full)}>
              {x.name}
            </button>
          )
        })}
      </div>
      <div className="aim-cols">
        <div className="aim-left">
          <div className="aim-stage">
            <div className="aim-view">
              <Preview p={p} still={gameOpen || playing} />
            </div>
            <div className="aim-start">
              <button className="btn primary lg" onClick={() => setPlaying(true)}>
                <Play size={17} /> Start
              </button>
              <span className="grow" />
              {best !== undefined && (
                <span className="aim-best">
                  <Trophy size={14} /> <span>Best</span> <b>{best}</b>
                </span>
              )}
            </div>
          </div>
          <div className="aim-moves" role="radiogroup" aria-label="Movement">
            {MOVES.filter((m) => c.mode === 'click' || m.track).map((m) => (
              <button key={m.v} role="radio" aria-checked={c.move === m.v} className={cls('aim-move', c.move === m.v && 'on')} onClick={() => set({ move: m.v, ...(m.v !== 'still' && { size: Math.max(c.size, MOVING_SIZE) }) })}>
                <m.icon size={18} />
                <span className="t">{m.label}</span>
                <span className="d">{m.d}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="card aim-options">
          <Opt t="Mode">
            <Seg
              value={c.mode}
              options={[
                { v: 'click', label: 'Click' },
                { v: 'track', label: 'Track' }
              ]}
              onChange={setMode}
            />
          </Opt>
          <Opt t="Time">
            <Seg value={String(c.seconds)} options={[30, 60, 120].map((s) => ({ v: String(s), label: `${s} s` }))} onChange={(v) => set({ seconds: Number(v) })} />
          </Opt>
          {c.mode === 'click' && <Range t="Orbs" v={c.count} min={1} max={10} onChange={(count) => set({ count })} />}
          <Range t="Size" v={c.size} min={0.08} max={0.6} step={0.02} show={`${Math.round(c.size * 200) / 100} m`} onChange={(size) => set({ size: Math.round(size * 100) / 100 })} />
          {c.move !== 'still' && <Range t="Speed" v={c.speed} min={0.5} max={12} step={0.1} show={`${c.speed.toFixed(1)} m/s`} onChange={(speed) => set({ speed: Math.round(speed * 10) / 10 })} />}
          <Range t="Distance" v={c.distance} min={3} max={20} show={`${c.distance} m`} onChange={(distance) => set({ distance })} />
          <div className="aim-line" />
          <div className="aim-opt col">
            <span className="t">Mouse and view</span>
            <select className="select" value={p.source === 'custom' || !src ? 'custom' : src.instanceId} onChange={(e) => (e.target.value === 'custom' ? custom({}) : save({ source: e.target.value }))}>
              {sources.map((s) => (
                <option key={s.instanceId} value={s.instanceId} className="no-translate">
                  {s.name}
                </option>
              ))}
              <option value="custom">My own values</option>
            </select>
          </div>
          <Range t="Sensitivity" v={Math.round(mouse.sensitivity * 200)} min={0} max={200} show={`${Math.round(mouse.sensitivity * 200)}%`} onChange={(v) => custom({ sensitivity: v / 200 })} />
          <Range t="Field of view" v={mouse.fov} min={30} max={110} onChange={(fov) => custom({ fov })} />
          <div className="aim-line" />
          <Opt t="Scene">
            <Seg
              value={p.look}
              options={[
                { v: 'dark', label: 'Dark' },
                { v: 'day', label: 'Day' }
              ]}
              onChange={(look) => save({ look })}
            />
          </Opt>
          <Opt t="Colour">
            <div className="aim-colors">
              {COLORS.map((x) => (
                <button key={x} aria-label={x} className={cls(p.color === x && 'on')} style={{ background: x }} onClick={() => save({ color: x })} />
              ))}
            </div>
          </Opt>
          <Opt t="Full screen">
            <Toggle on={p.fullscreen} onChange={(fullscreen) => save({ fullscreen })} />
          </Opt>
          <Opt t="Sound">
            <Toggle on={p.sound} onChange={(sound) => save({ sound })} />
          </Opt>
        </div>
      </div>
      {playing && createPortal(<Round p={p} mouse={mouse} onClose={() => setPlaying(false)} onLeave={() => go('home')} onResult={(n) => setP((cur) => ({ ...cur, best: { ...cur.best, [recordKey(cur.cfg)]: Math.max(n, cur.best[recordKey(cur.cfg)] ?? 0) } }))} />, document.body)}
    </div>
  )
}

function Opt({ t, children }: { t: string; children: React.ReactNode }) {
  return (
    <div className="aim-opt">
      <span className="t">{t}</span>
      {children}
    </div>
  )
}
function Range({ t, v, min, max, step: st, show, onChange }: { t: string; v: number; min: number; max: number; step?: number; show?: string; onChange: (v: number) => void }) {
  return (
    <div className="aim-opt col">
      <div className="row">
        <span className="t grow">{t}</span>
        <span className="v">{show ?? v}</span>
      </div>
      <Slider value={v} min={min} max={max} step={st} onChange={onChange} />
    </div>
  )
}

/** The scene above the Start button: the orbs move the way they will in the round. */
function Preview({ p, still }: { p: Prefs; still: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<AimScene | null>(null)
  const [broken, setBroken] = useState(false)
  useEffect(() => {
    try {
      scene.current = new AimScene(canvas.current!)
    } catch {
      setBroken(true)
    }
    return () => {
      scene.current?.dispose()
      scene.current = null
    }
  }, [])
  useEffect(() => {
    const s = scene.current
    if (!s) return
    // just wide enough for the whole wall
    const fov = (Math.atan((area(p.cfg.distance).w / 2 + 0.7) / (16 / 9) / p.cfg.distance) * 360) / Math.PI
    s.setup(p.cfg.distance, p.look, p.color, fov)
    let orbs: Orb[] = []
    for (let i = 0; i < p.cfg.count; i++) orbs.push(spawn(p.cfg, orbs))
    if (p.cfg.move === 'shrink') orbs.forEach((o, i) => step(o, p.cfg, 0.2 + i * 0.2))
    let raf = 0
    let last = performance.now()
    const draw = (now: number): void => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      orbs = orbs.map((o) => (step(o, p.cfg, dt) ? o : spawn(p.cfg, orbs)))
      s.render(orbs, 0, 0, dt)
      if (!still) raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [p.cfg, p.look, p.color, still])
  return broken ? <div className="aim-broken">3D graphics are not available on this PC.</div> : <canvas ref={canvas} />
}

type Phase = 'count' | 'run' | 'pause' | 'done'

function Round({ p, mouse, onClose, onLeave, onResult }: { p: Prefs; mouse: { sensitivity: number; fov: number; invert: boolean }; onClose: () => void; onLeave: () => void; onResult: (score: number) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [phase, setPhaseState] = useState<Phase>('count')
  const [count, setCount] = useState(3)
  const [hud, setHud] = useState({ score: 0, left: p.cfg.seconds, acc: '–' })
  const [result, setResult] = useState<{ s: AimStats; n: number; record: boolean }>()
  const [note, setNote] = useState('')
  const before = useRef(p.best[recordKey(p.cfg)])
  const g = useRef({ phase: 'count' as Phase, orbs: [] as Orb[], s: noStats(), yaw: 0, pitch: 0, wait: 2.4, run: 0 })
  const setPhase = useCallback((x: Phase) => {
    g.current.phase = x
    setPhaseState(x)
  }, [])

  /** Holds the mouse. Right after Esc the browser refuses for a moment, so try again for a while. */
  const grab = useCallback(async () => {
    const el = canvas.current
    if (!el) return
    // the mouse first: going full screen uses up the click that allows both
    const full = (): void => {
      if (p.fullscreen && !document.fullscreenElement) void box.current?.requestFullscreen().catch(() => undefined)
    }
    for (let i = 0; i < 12 && el.isConnected; i++) {
      if (document.pointerLockElement === el) return full()
      try {
        // raw counts from the mouse, without the Windows acceleration, like "Raw Input" in Minecraft
        await (el.requestPointerLock as (o?: { unadjustedMovement: boolean }) => Promise<void>).call(el, i % 3 === 2 ? undefined : { unadjustedMovement: true })
        return full()
      } catch {
        await new Promise((r) => setTimeout(r, 200))
      }
    }
    if (el.isConnected) {
      setNote('The mouse could not be locked. Click Resume to try again.')
      setPhase('pause')
    }
  }, [p.fullscreen, setPhase])

  const begin = useCallback(
    (fresh: boolean) => {
      const x = g.current
      if (fresh) {
        x.s = noStats()
        x.orbs = []
        x.yaw = x.pitch = 0
        for (let i = 0; i < p.cfg.count; i++) x.orbs.push(spawn(p.cfg, x.orbs))
        setResult(undefined)
        setHud({ score: 0, left: p.cfg.seconds, acc: '–' })
      }
      x.wait = 2.4
      setCount(3)
      setNote('')
      setPhase('count')
      void grab()
    },
    [grab, p.cfg, setPhase]
  )
  const close = useCallback(() => {
    if (document.pointerLockElement) document.exitPointerLock()
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    onClose()
  }, [onClose])
  /** Out of the aim trainer altogether, not back to its settings. */
  const leave = (): void => {
    close()
    onLeave()
  }

  useEffect(() => {
    let scene: AimScene
    try {
      scene = new AimScene(canvas.current!)
    } catch {
      onClose()
      return
    }
    scene.setup(p.cfg.distance, p.look, p.color, mouse.fov)
    const x = g.current
    const turn = degreesPerCount(mouse.sensitivity)
    begin(true)
    let raf = 0
    let last = performance.now()
    let shown = 0
    const finish = (): void => {
      const n = score(p.cfg.mode, x.s)
      setResult({ s: { ...x.s }, n, record: n > 0 && n > (before.current ?? 0) })
      before.current = Math.max(n, before.current ?? 0)
      if (n > 0) onResult(n)
      setPhase('done')
      if (document.pointerLockElement) document.exitPointerLock()
    }
    const frame = (now: number): void => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      let on: Orb | undefined
      if (x.phase === 'count') {
        x.wait -= dt
        setCount(Math.max(1, Math.ceil(x.wait / 0.8)))
        if (x.wait <= 0) setPhase('run')
      } else if (x.phase === 'run') {
        // small steps, so fast orbs turn round where they should even in a slow frame
        for (let left = dt; left > 0; left -= 0.01) {
          const d = Math.min(0.01, left)
          x.orbs = x.orbs.map((o) => {
            if (step(o, p.cfg, d)) return o
            x.s.lost++
            return spawn(p.cfg, x.orbs.filter((q) => q !== o))
          })
        }
        x.s.time += dt
        if (p.cfg.mode === 'track') {
          on = target(x.orbs, x.yaw, x.pitch)
          if (on) x.s.onTarget += dt
        }
        if (now - shown > 90) {
          shown = now
          setHud({ score: score(p.cfg.mode, x.s), left: Math.max(0, p.cfg.seconds - x.s.time), acc: p.cfg.mode === 'track' ? pct(x.s.onTarget, x.s.time) : pct(x.s.hits, x.s.shots) })
        }
        if (x.s.time >= p.cfg.seconds) finish()
      }
      scene.render(x.orbs, x.yaw, x.pitch, dt, on)
    }
    raf = requestAnimationFrame(frame)

    const move = (e: MouseEvent): void => {
      if (document.pointerLockElement !== canvas.current || x.phase === 'pause' || x.phase === 'done') return
      x.yaw = Math.max(-180, Math.min(180, x.yaw + e.movementX * turn))
      x.pitch = Math.max(-90, Math.min(90, x.pitch + e.movementY * turn * (mouse.invert ? -1 : 1)))
    }
    let pressed = -1e4
    let hit = -1e4
    const down = (e: MouseEvent): void => {
      if (e.button !== 0 || x.phase !== 'run' || p.cfg.mode !== 'click' || document.pointerLockElement !== canvas.current) return
      const o = target(x.orbs, x.yaw, x.pitch)
      const counts = countsAsShot(!!o, e.timeStamp - pressed, e.timeStamp - hit)
      pressed = e.timeStamp
      if (!counts) return
      x.s.shots++
      if (o) {
        hit = e.timeStamp
        x.s.hits++
        scene.pop(o)
        const rest = x.orbs.filter((q) => q !== o)
        // not again in the same place
        x.orbs = [...rest, spawn(p.cfg, [...rest, o])]
      }
      if (p.sound) tick(o ? 880 : 190, o ? 0.12 : 0.07)
    }
    const lock = (): void => {
      if (!document.pointerLockElement && (x.phase === 'run' || x.phase === 'count')) setPhase('pause')
    }
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && x.phase !== 'run' && x.phase !== 'count') close()
      if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey) begin(true)
    }
    document.addEventListener('mousemove', move)
    document.addEventListener('mousedown', down)
    document.addEventListener('pointerlockchange', lock)
    window.addEventListener('keydown', key)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('mousemove', move)
      document.removeEventListener('mousedown', down)
      document.removeEventListener('pointerlockchange', lock)
      window.removeEventListener('keydown', key)
      if (document.pointerLockElement) document.exitPointerLock()
      scene.dispose()
    }
    // a round keeps the settings it was started with
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const s = result?.s
  return (
    <div className="aim-play" ref={box}>
      <canvas ref={canvas} />
      {(phase === 'run' || phase === 'count') && (
        <>
          <div className="aim-cross" />
          <div className="aim-hud">
            <Stat t="Score" v={String(hud.score)} />
            <Stat t="Time left" v={hud.left.toFixed(1)} big />
            <Stat t={p.cfg.mode === 'track' ? 'On target' : 'Accuracy'} v={hud.acc} />
          </div>
          <div className="aim-keys">Esc: pause · R: restart</div>
        </>
      )}
      {phase === 'count' && <div className="aim-count">{count}</div>}
      {phase === 'pause' && (
        <div className="aim-shade">
          <div className="aim-panel">
            <h2>
              <Pause size={18} /> Paused
            </h2>
            {note && <div className="muted">{note}</div>}
            <div className="aim-actions">
              <button className="btn primary" onClick={() => begin(false)}>
                <Play size={15} /> Resume
              </button>
              <button className="btn" onClick={() => begin(true)}>
                <RotateCcw size={15} /> Restart
              </button>
              <button className="btn ghost" onClick={close}>
                <X size={15} /> Leave
              </button>
            </div>
          </div>
        </div>
      )}
      {phase === 'done' && s && result && (
        <div className="aim-shade">
          <div className="aim-panel">
            <div className="aim-score">
              <span className="t">Score</span>
              <b>{result.n}</b>
              {result.record ? (
                <span className="chip accent">
                  <Sparkles size={13} /> New best
                </span>
              ) : (
                !!before.current && (
                  <span className="aim-best">
                    <Trophy size={14} /> <span>Best</span> <b>{before.current}</b>
                  </span>
                )
              )}
            </div>
            <div className="aim-results">
              {p.cfg.mode === 'track' ? (
                <>
                  <Stat t="On target" v={pct(s.onTarget, s.time)} />
                  <Stat t="Seconds on target" v={s.onTarget.toFixed(1)} />
                </>
              ) : (
                <>
                  <Stat t="Hits" v={String(s.hits)} />
                  <Stat t="Accuracy" v={pct(s.hits, s.shots)} />
                  <Stat t="Time per hit" v={s.hits ? `${Math.round((s.time / s.hits) * 1000)} ms` : '–'} />
                  {p.cfg.move === 'shrink' ? <Stat t="Got away" v={String(s.lost)} /> : <Stat t="Misses" v={String(s.shots - s.hits)} />}
                </>
              )}
            </div>
            <div className="aim-actions">
              <button className="btn primary" onClick={() => begin(true)}>
                <RotateCcw size={15} /> Play again
              </button>
              <button className="btn" onClick={close}>
                <Crosshair size={15} /> Change settings
              </button>
              <button className="btn" title="Back to Home" onClick={leave}>
                <LogOut size={15} /> Leave
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function Stat({ t, v, big }: { t: string; v: string; big?: boolean }) {
  return (
    <div className={cls('aim-stat', big && 'big')}>
      <span className="t">{t}</span>
      <b>{v}</b>
    </div>
  )
}
