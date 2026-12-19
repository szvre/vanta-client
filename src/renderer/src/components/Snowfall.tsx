import { useEffect, useRef } from 'react'

/**
 * Gentle snowfall for the Christmas theme. One canvas, about 90 flakes in three depths, drawn at
 * up to 30 frames a second and paused while the window is hidden, so it costs next to nothing.
 */
export function Snowfall() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const ctx = cv.getContext('2d')
    if (!ctx) return
    let w = 0
    let h = 0
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const resize = () => {
      w = window.innerWidth
      h = window.innerHeight
      cv.width = w * dpr
      cv.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    window.addEventListener('resize', resize)
    const flakes = Array.from({ length: 90 }, () => {
      const z = Math.random()
      return { x: Math.random() * w, y: Math.random() * h, r: 0.8 + z * 2.2, s: 12 + z * 38, drift: Math.random() * Math.PI * 2, a: 0.25 + z * 0.55 }
    })
    let raf = 0
    let last = performance.now()
    let acc = 0
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min(0.1, (t - last) / 1000)
      last = t
      acc += dt
      if (acc < 1 / 30) return
      const step = acc
      acc = 0
      if (document.hidden) return
      ctx.clearRect(0, 0, w, h)
      for (const f of flakes) {
        f.y += f.s * step
        f.drift += step * 0.8
        f.x += Math.sin(f.drift) * 10 * step
        if (f.y > h + 4) {
          f.y = -4
          f.x = Math.random() * w
        }
        ctx.globalAlpha = f.a
        ctx.fillStyle = '#ffffff'
        ctx.beginPath()
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
    }
  }, [])
  return <canvas ref={ref} className="snowfall" aria-hidden />
}
