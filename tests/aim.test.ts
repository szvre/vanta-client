import { describe, expect, it, vi } from 'vitest'
vi.mock('electron', () => import('./electron-mock'))
import { AIM_DEFAULTS, area, countsAsShot, degreesPerCount, recordKey, score, spawn, step, target, type AimConfig, type AimMove, type Orb } from '../src/renderer/src/lib/aim'
import { parseMouse } from '../src/main/instances/aim'

/** The same numbers every time. */
function rnd(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
}

describe('aim trainer', () => {
  it('turns the view like Minecraft', () => {
    // MouseHandler.turnPlayer: d = sens * 0.6 + 0.2; count * d^3 * 8, then Entity.turn: * 0.15
    expect(degreesPerCount(0.5)).toBeCloseTo(0.15, 6)
    expect(degreesPerCount(0)).toBeCloseTo(0.0096, 6)
    expect(degreesPerCount(1)).toBeCloseTo(0.6144, 6)
  })
  it('reads mouse settings from options.txt', () => {
    expect(parseMouse('fov:0.425\r\nmouseSensitivity:0.3362676056338028\r\ninvertYMouse:false\r\nrawMouseInput:true\r\n')).toEqual({ sensitivity: 0.3362676056338028, fov: 87, invert: false, raw: true })
    expect(parseMouse('')).toEqual({ sensitivity: 0.5, fov: 70, invert: false, raw: true })
    expect(parseMouse('mouseSensitivity:NaN\nfov:9').fov).toBe(110)
    expect(parseMouse('invertMouseY:true').invert).toBe(true)
  })
  for (const move of ['still', 'strafe', 'player', 'bounce', 'circle', 'fly', 'shrink'] as AimMove[])
    it(`${move}: stays on the wall, keeps its speed and never jumps away`, () => {
      const r = rnd(42)
      for (const speed of [1, 5.6, 12])
        for (const distance of [3, 8, 20]) {
          const cfg: AimConfig = { ...AIM_DEFAULTS, move, speed, distance, size: 0.4 }
          const { w, h } = area(distance)
          let o = spawn(cfg, [], r)
          let far = 0
          for (let i = 0; i < 6000; i++) {
            const { x, y, id } = o
            if (!step(o, cfg, 0.01, r)) o = spawn(cfg, [], r)
            expect(Number.isFinite(o.x + o.y + o.r)).toBe(true)
            expect(Math.abs(o.x)).toBeLessThanOrEqual(w / 2 - 0.4 + 1e-6)
            expect(o.y).toBeGreaterThanOrEqual(-h / 2 + 0.4 - 1e-6)
            if (move !== 'player') expect(o.y).toBeLessThanOrEqual(h / 2 - 0.4 + 1e-6)
            if (o.id === id) {
              const d = Math.hypot(o.x - x, o.y - y)
              expect(d).toBeLessThanOrEqual((move === 'player' ? speed + 12 : speed) * 0.01 + 1e-6)
              far += d
            }
          }
          if (move !== 'still' && move !== 'shrink') expect(far / 60).toBeGreaterThan(speed * 0.55) // soft turns cost some of it at 12 m/s
        }
    })
  it('a double click on an orb is one hit, not a hit and a miss', () => {
    let shots = 0
    let hits = 0
    let pressed = -1e4
    let hitAt = -1e4
    const press = (t: number, hit: boolean): void => {
      if (countsAsShot(hit, t - pressed, t - hitAt)) {
        shots++
        if (hit) {
          hits++
          hitAt = t
        }
      }
      pressed = t
    }
    for (const gap of [8, 60, 120]) for (let i = 0; i < 10; i++) {
      press(gap * 1e5 + i * 700, true)
      press(gap * 1e5 + i * 700 + gap, false)
    }
    expect([hits, shots]).toEqual([30, 30])
    press(5e7, false) // real misses still count
    press(5e7 + 300, false)
    press(5e7 + 400, false)
    expect([hits, shots]).toEqual([30, 33])
  })
  it('a player jumps as high as in the game', () => {
    const r = rnd(3)
    const cfg: AimConfig = { ...AIM_DEFAULTS, move: 'player', speed: 5.6 }
    const o = spawn(cfg, [], r)
    let top = 0
    for (let i = 0; i < 20000; i++) {
      step(o, cfg, 0.005, r)
      top = Math.max(top, o.y - o.cy)
    }
    expect(top).toBeGreaterThan(1.2)
    expect(top).toBeLessThan(1.3)
  })
  it('hits what is under the crosshair, the nearest first', () => {
    const cfg = { ...AIM_DEFAULTS }
    const o = { ...spawn(cfg, []), x: 2, y: 1, z: -8, r: 0.3 }
    const yaw = (Math.atan2(2, 8) * 180) / Math.PI
    const pitch = (-Math.atan2(1, Math.hypot(2, 8)) * 180) / Math.PI
    expect(target([o], yaw, pitch)).toBe(o)
    expect(target([o], yaw + 3, pitch)).toBeUndefined()
    expect(target([o], yaw + 180, -pitch)).toBeUndefined()
    const front = { ...o, id: 999, x: 1, y: 0.5, z: -4 }
    expect(target([o, front], yaw, pitch)).toBe(front)
  })
  it('orbs start apart from each other', () => {
    const r = rnd(9)
    const orbs: Orb[] = []
    for (let i = 0; i < 10; i++) orbs.push(spawn({ ...AIM_DEFAULTS, distance: 12 }, orbs, r))
    for (const a of orbs) for (const b of orbs) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r)
  })
  it('scores and keeps records apart', () => {
    expect(score('click', { shots: 12, hits: 10, lost: 1, onTarget: 0, time: 30 })).toBe(910)
    expect(score('click', { shots: 50, hits: 0, lost: 0, onTarget: 0, time: 30 })).toBe(0)
    expect(score('track', { shots: 0, hits: 0, lost: 0, onTarget: 15, time: 60 })).toBe(250)
    expect(recordKey(AIM_DEFAULTS)).not.toBe(recordKey({ ...AIM_DEFAULTS, size: 0.2 }))
    expect(recordKey(AIM_DEFAULTS)).toBe(recordKey({ ...AIM_DEFAULTS, speed: 9 }))
  })
})
