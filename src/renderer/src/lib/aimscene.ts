import * as THREE from 'three'
import { area, type Orb } from './aim'

/** Draws the aim trainer: a wall with a grid under an open sky, and the orbs in front of it. */
export type AimLook = 'day' | 'dark'

const LOOKS = {
  day: { sky: ['#5f97e6', '#a9c8f3', '#dfeaf8'], wall: '#8f949c', line: '#6f747d', edge: '#5b6069', floor: '#7d828a', light: 1.5 },
  dark: { sky: ['#08080b', '#0f1016', '#171923'], wall: '#1b1c23', line: '#2c2e39', edge: '#3b3e4d', floor: '#131419', light: 1.35 }
}

/** The view for the test pictures and the preview has the same field of view as the game, so the trainer feels the same. */
export class AimScene {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(70, 1, 0.05, 200)
  private ball = new THREE.SphereGeometry(1, 36, 24)
  private orbs = new Map<number, THREE.Mesh>()
  private pops: { mesh: THREE.Mesh; age: number; r: number }[] = []
  private room = new THREE.Group()
  private body = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.05 })
  private lit = new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.05 })
  private hemi = new THREE.HemisphereLight('#ffffff', '#8a8a92', 1.6)
  private sun = new THREE.DirectionalLight('#ffffff', 2)
  private trash: { dispose(): void }[] = []
  private size = ''

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.sun.position.set(-4, 7, 6)
    this.scene.add(this.room, this.hemi, this.sun)
    this.camera.rotation.order = 'YXZ'
  }

  setup(distance: number, look: AimLook, color: string, fov: number): void {
    for (const t of this.trash) t.dispose()
    this.trash = []
    this.room.clear()
    this.clear()
    const c = LOOKS[look]
    this.hemi.intensity = c.light
    this.body.color.set(color)
    this.lit.color.set(color).lerp(new THREE.Color('#ffffff'), 0.55)
    this.lit.emissive.set(color)
    this.lit.emissiveIntensity = 0.35
    this.camera.fov = fov
    this.size = ''
    const { w, h } = area(distance)
    const keep = <T extends { dispose(): void }>(t: T): T => (this.trash.push(t), t)

    const sky = document.createElement('canvas')
    sky.width = 4
    sky.height = 256
    const g = sky.getContext('2d')!
    const grad = g.createLinearGradient(0, 0, 0, 256)
    c.sky.forEach((s, i) => grad.addColorStop([0.15, 0.42, 0.52][i], s))
    g.fillStyle = grad
    g.fillRect(0, 0, 4, 256)
    const skyTex = keep(new THREE.CanvasTexture(sky))
    skyTex.colorSpace = THREE.SRGBColorSpace
    const dome = new THREE.Mesh(keep(new THREE.SphereGeometry(120, 24, 16)), keep(new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide })))

    // the wall: one square of the grid is one block
    const tile = document.createElement('canvas')
    tile.width = tile.height = 128
    const t = tile.getContext('2d')!
    t.fillStyle = c.wall
    t.fillRect(0, 0, 128, 128)
    t.strokeStyle = c.line
    t.lineWidth = 5
    t.strokeRect(0, 0, 128, 128)
    const grid = keep(new THREE.CanvasTexture(tile))
    grid.colorSpace = THREE.SRGBColorSpace
    grid.wrapS = grid.wrapT = THREE.RepeatWrapping
    grid.repeat.set(w, h)
    grid.anisotropy = 8
    const wall = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, h)), keep(new THREE.MeshBasicMaterial({ map: grid })))
    wall.position.z = -distance
    const back = new THREE.Mesh(keep(new THREE.BoxGeometry(w + 0.24, h + 0.24, 0.3)), keep(new THREE.MeshBasicMaterial({ color: c.edge })))
    back.position.z = -distance - 0.16
    this.room.add(dome, wall, back)
  }

  /** {@param on} the orb the crosshair is on, drawn brighter (tracking) */
  render(orbs: Orb[], yaw: number, pitch: number, dt: number, on?: Orb): void {
    const box = this.canvas.getBoundingClientRect()
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const w = Math.max(1, Math.round(box.width * dpr))
    const h = Math.max(1, Math.round(box.height * dpr))
    if (this.size !== `${w}x${h}`) {
      this.size = `${w}x${h}`
      this.renderer.setSize(w, h, false)
      this.camera.aspect = w / h
      this.camera.updateProjectionMatrix()
    }
    const seen = new Set<number>()
    for (const o of orbs) {
      seen.add(o.id)
      let m = this.orbs.get(o.id)
      if (!m) {
        m = new THREE.Mesh(this.ball, this.body)
        this.orbs.set(o.id, m)
        this.scene.add(m)
      }
      m.material = o === on ? this.lit : this.body
      m.position.set(o.x, o.y, o.z)
      m.scale.setScalar(o.r * (o.age < 0.09 ? 0.5 + o.age / 0.18 : 1))
    }
    for (const [id, m] of this.orbs)
      if (!seen.has(id)) {
        this.scene.remove(m)
        this.orbs.delete(id)
      }
    this.pops = this.pops.filter((p) => {
      p.age += dt
      const k = p.age / 0.2
      p.mesh.scale.setScalar(p.r * (1 + k * 0.55))
      ;(p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - k)
      if (k < 1) return true
      this.scene.remove(p.mesh)
      ;(p.mesh.material as THREE.Material).dispose()
      return false
    })
    this.camera.rotation.set((-pitch * Math.PI) / 180, (-yaw * Math.PI) / 180, 0)
    this.renderer.render(this.scene, this.camera)
  }

  /** The orb was hit: a shell that grows and fades where it was. */
  pop(o: Orb): void {
    const mesh = new THREE.Mesh(this.ball, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false }))
    mesh.position.set(o.x, o.y, o.z)
    this.pops.push({ mesh, age: 0, r: o.r })
    this.scene.add(mesh)
  }

  clear(): void {
    for (const m of this.orbs.values()) this.scene.remove(m)
    this.orbs.clear()
    for (const p of this.pops) this.scene.remove(p.mesh)
    this.pops = []
  }

  dispose(): void {
    this.clear()
    for (const t of this.trash) t.dispose()
    this.ball.dispose()
    this.body.dispose()
    this.lit.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }
}
