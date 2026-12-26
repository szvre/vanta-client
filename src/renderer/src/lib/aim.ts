/**
 * The aim trainer without any drawing: Minecraft's mouse formula, how orbs move and what a shot hits.
 * Lengths are blocks, times are seconds, angles are degrees. The eye is at 0,0,0 and looks along -z.
 */
export type AimMode = 'click' | 'track'
export type AimMove = 'still' | 'strafe' | 'player' | 'bounce' | 'circle' | 'fly' | 'shrink'

export interface AimConfig {
  mode: AimMode
  move: AimMove
  count: number
  /** radius of an orb */
  size: number
  /** blocks per second */
  speed: number
  distance: number
  seconds: number
}

export interface Orb {
  id: number
  x: number
  y: number
  z: number
  r: number
  vx: number
  vy: number
  /** seconds until the next change of mind */
  timer: number
  age: number
  // circle: the middle, the radius and where on it; player: the height it stands on
  cx: number
  cy: number
  cr: number
  phase: number
}

export const AIM_DEFAULTS: AimConfig = { mode: 'click', move: 'still', count: 6, size: 0.28, speed: 1.5, distance: 8, seconds: 60 }

/** Degrees the view turns per mouse count, exactly like Minecraft. {@param sensitivity} 0-1 as in options.txt (0.5 = "100%"). */
export function degreesPerCount(sensitivity: number): number {
  const f = sensitivity * 0.6 + 0.2
  return f * f * f * 8 * 0.15
}

/** Moving orbs are at least this big when a movement is picked. */
export const MOVING_SIZE = 0.42

/** The wall the orbs stay in front of. */
export function area(distance: number): { w: number; h: number } {
  const w = Math.round(Math.min(16, Math.max(6, distance * 1.6)) / 2) * 2
  return { w, h: w / 2 }
}

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v))
type Rnd = () => number
const between = (rnd: Rnd, a: number, b: number): number => a + rnd() * (b - a)
const side = (rnd: Rnd): number => (rnd() < 0.5 ? -1 : 1)

// Minecraft's jump: 0.42 blocks per tick up, 0.08 per tick and tick down
const JUMP = 8.4
const GRAVITY = 28.2 // with the air drag left out this gives the same 1.25 blocks
/** how long a shrinking orb lives at 4 blocks per second */
const LIFE = 2.2

let nextId = 1
export function spawn(cfg: AimConfig, others: Orb[], rnd: Rnd = Math.random): Orb {
  const { w, h } = area(cfg.distance)
  const r = cfg.size
  const lx = w / 2 - r
  const ly = h / 2 - r
  const cr = Math.min(ly, between(rnd, 0.8, 1.8))
  let x = 0
  let y = 0
  // a free spot; with a full wall the last try has to do
  for (let i = 0; i < 60; i++) {
    x = between(rnd, -lx, lx)
    y = cfg.move === 'player' ? between(rnd, -ly, Math.max(-ly, ly - 1.3)) : between(rnd, -ly, ly)
    if (others.every((o) => Math.hypot(o.x - x, o.y - y) > o.r + r + 0.2)) break
  }
  const o: Orb = { id: nextId++, x, y, z: -(cfg.distance - r - 0.15), r, vx: 0, vy: 0, timer: 0, age: 0, cx: 0, cy: 0, cr, phase: rnd() * Math.PI * 2 }
  const a = rnd() * Math.PI * 2
  if (cfg.move === 'bounce' || cfg.move === 'fly') {
    o.vx = Math.cos(a) * cfg.speed
    o.vy = Math.sin(a) * cfg.speed
  } else if (cfg.move === 'strafe' || cfg.move === 'player') {
    o.vx = side(rnd) * cfg.speed
    o.timer = between(rnd, 1, 2.4)
    o.cy = y
    o.phase = Math.sign(o.vx)
  } else if (cfg.move === 'circle') {
    o.cx = clamp(x, -lx + cr, lx - cr)
    o.cy = clamp(y, -ly + cr, ly - cr)
    o.vx = side(rnd)
    o.x = o.cx + Math.cos(o.phase) * cr
    o.y = o.cy + Math.sin(o.phase) * cr
  } else if (cfg.move === 'shrink') o.r = 0.01
  return o
}

/** Moves an orb on. Returns false when it is gone (a shrinking orb nobody hit). */
export function step(o: Orb, cfg: AimConfig, dt: number, rnd: Rnd = Math.random): boolean {
  const { w, h } = area(cfg.distance)
  const lx = w / 2 - cfg.size
  const ly = h / 2 - cfg.size
  o.age += dt
  switch (cfg.move) {
    case 'still':
      return true
    case 'shrink': {
      const t = o.age / ((LIFE * 4) / Math.max(0.5, cfg.speed))
      o.r = Math.max(0.01, cfg.size * (t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85))
      return t < 1
    }
    case 'circle':
      o.phase += (o.vx * cfg.speed * dt) / o.cr
      o.x = o.cx + Math.cos(o.phase) * o.cr
      o.y = o.cy + Math.sin(o.phase) * o.cr
      return true
    case 'strafe':
    case 'player': {
      o.timer -= dt
      if (o.timer <= 0) {
        o.phase = -o.phase
        o.timer = between(rnd, 1, 2.4)
        if (cfg.move === 'player' && o.y <= o.cy && rnd() < 0.25) o.vy = JUMP
      }
      const edge = lx - Math.min(cfg.speed * 0.055, lx / 2) // room to slow down before the wall
      if ((o.x >= edge && o.phase > 0) || (o.x <= -edge && o.phase < 0)) o.phase = -o.phase
      // they slow down before they turn round, so a turn can be followed
      const want = o.phase * cfg.speed
      o.vx += (want - o.vx) * (1 - Math.exp(-dt * 6))
      if (cfg.move === 'player' && (o.vy !== 0 || o.y > o.cy)) {
        o.y += o.vy * dt - (GRAVITY * dt * dt) / 2
        o.vy -= GRAVITY * dt
        if (o.y <= o.cy) {
          o.y = o.cy
          o.vy = 0
        }
      }
      o.x = clamp(o.x + o.vx * dt, -lx, lx)
      return true
    }
    case 'fly': {
      // wanders in smooth curves and turns back towards the middle near the edge
      o.timer -= dt
      if (o.timer <= 0) {
        o.cr = between(rnd, -1.5, 1.5)
        o.timer = between(rnd, 0.7, 1.8)
      }
      let a = Math.atan2(o.vy, o.vx) + o.cr * dt
      const edge = Math.max(Math.abs(o.x) / lx, Math.abs(o.y) / ly)
      if (edge > 0.7) {
        const home = Math.atan2(-o.y, -o.x)
        const off = Math.atan2(Math.sin(home - a), Math.cos(home - a))
        a += off * Math.min(1, dt * 9 * (edge - 0.6))
      }
      o.vx = Math.cos(a) * cfg.speed
      o.vy = Math.sin(a) * cfg.speed
      break
    }
  }
  o.x += o.vx * dt
  o.y += o.vy * dt
  if (Math.abs(o.x) > lx) {
    o.x = clamp(o.x, -lx, lx)
    o.vx = -Math.sign(o.x) * Math.abs(o.vx)
  }
  if (Math.abs(o.y) > ly) {
    o.y = clamp(o.y, -ly, ly)
    o.vy = -Math.sign(o.y) * Math.abs(o.vy)
  }
  return true
}

/** The orb under the crosshair, the nearest one if there are several. */
export function target(orbs: Orb[], yaw: number, pitch: number): Orb | undefined {
  const ya = (yaw * Math.PI) / 180
  const pi = (pitch * Math.PI) / 180
  const dx = Math.sin(ya) * Math.cos(pi)
  const dy = -Math.sin(pi)
  const dz = -Math.cos(ya) * Math.cos(pi)
  let best: Orb | undefined
  let near = Infinity
  for (const o of orbs) {
    const t = o.x * dx + o.y * dy + o.z * dz
    if (t <= 0 || t >= near) continue
    if (o.x * o.x + o.y * o.y + o.z * o.z - t * t <= o.r * o.r) {
      best = o
      near = t
    }
  }
  return best
}

export interface AimStats {
  shots: number
  hits: number
  /** shrinking orbs that got away */
  lost: number
  /** seconds with the crosshair on an orb, and seconds played */
  onTarget: number
  time: number
}

/**
 * Does this press count as a shot? The second press of a double click lands where the orb just was,
 * which would make every hit cost a miss (always 50 %). So a miss right after a hit is not counted,
 * and neither is a press the mouse sends twice.
 */
export function countsAsShot(hit: boolean, sincePress: number, sinceHit: number): boolean {
  if (sincePress < 25) return false
  return hit || sinceHit > 180
}

export function score(mode: AimMode, s: AimStats): number {
  if (mode === 'track') return s.time > 0 ? Math.round((s.onTarget / s.time) * 1000) : 0
  return Math.max(0, s.hits * 100 - (s.shots - s.hits + s.lost) * 30)
}

/** Results only compare when everything that makes it easier or harder is the same ("2": the gentler movement since 0.6). */
export const recordKey = (c: AimConfig): string => [c.mode, c.move === 'still' ? c.move : `${c.move}2`, c.count, c.size, c.move === 'still' ? 0 : c.speed, c.distance, c.seconds].join('_')
