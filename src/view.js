import * as T from 'three'
import { CanvasRenderer } from './render/canvas.js'
import { Lens } from './render/lens.js'
import { CameraRig, cap } from './render/camera.js'
import { FleetRenderer } from './render/fleet.js'
import { Space, discardMaps } from './render/space.js'
import { assetsReady } from './assets.js'
import { studioRenderer } from './render/models.js'

function softwareRenderer(gl) {
  const ext = gl?.getExtension('WEBGL_debug_renderer_info')
  return /swiftshader|llvmpipe|software/i.test(
    ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '',
  )
}

export { preview } from './render/models.js'
export { cap }

export class View extends CameraRig {
  constructor(canvas) {
    super()
    this.canvas = canvas
    this.reduced = matchMedia('(prefers-reduced-motion:reduce)').matches
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      this.lost = true
      this.onLoss?.(true)
    })
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false
      this.still = null
      this.onLoss?.(false)
    })
  }
  async load(b, quality = 0) {
    await assetsReady
    if (!this.renderer) {
      // Multisampling is a context creation option. Keep CPU-only WebGL light on Automatic.
      const antialias = quality === 2 || (!quality && !softwareRenderer(studioRenderer().gl))
      const options = { alpha: true, antialias, powerPreference: 'high-performance' }
      const gl = this.canvas.getContext('webgl2', options)
      this.fallback = !gl
      this.software = !gl || softwareRenderer(gl)
      if (!gl) {
        this.renderer = new CanvasRenderer(this.canvas)
      } else {
        this.lens = new Lens()
        this.renderer = new T.WebGLRenderer({ canvas: this.canvas, context: gl, ...options })
        this.renderer.autoClear = false
        this.renderer.info.autoReset = false
        this.renderer.setClearColor(0x050b14, 1)
      }
    }
    await this.configure(b, quality)
    this.battle = b
    this.reset()
  }
  async configure(b, quality) {
    const soft = this.fallback || quality === 1 || (!quality && this.software)
    const space = !this.space || this.space.soft !== soft ? new Space() : this.space
    const fleet = new FleetRenderer()
    await Promise.all([space === this.space ? null : space.init(soft), fleet.init(b, soft)])
    if (space !== this.space) {
      if (this.mode === 'Orbit')
        this.body = space.groups.get(this.system).items.find((obj) => obj.name === this.body.name)
      this.space?.dispose()
    }
    this.fleet?.dispose()
    this.space = space
    this.fleet = fleet
    this.quality = quality
    this.soft = soft
    this.scale = soft ? 0.79 : 1
    this.needsResize = true
    this.still = null
    this.sampleTime = 0
    this.samples = 0
  }
  clearAssets() {
    this.space?.dispose()
    this.space = null
    this.fleet?.dispose()
    this.fleet = null
    this.battle = null
    discardMaps()
  }
  pick(b, x, y) {
    return this.fleet?.pick(b, x, y)
  }
  resolution(still = false) {
    const ratio = Math.min(devicePixelRatio || 1, this.quality === 2 ? 1.65 : 1.2)
    const area = innerWidth * innerHeight
    const factor = still
      ? Math.min(ratio, Math.sqrt(2920000 / area))
      : Math.min(ratio, this.soft ? Math.sqrt(820000 / area) : ratio) * this.scale
    this.resize(innerWidth, innerHeight)
    this.w = Math.round(innerWidth * factor)
    this.h = Math.round(innerHeight * factor)
    this.renderer.setSize(this.w, this.h, false)
  }
  draw(b, dt, lead = 0, paused = false) {
    if (!b || b !== this.battle || this.lost) return
    const resized = this.needsResize || this.width !== innerWidth || this.height !== innerHeight
    if (resized) this.resize(innerWidth, innerHeight)
    this.updateCamera(b, dt, lead)
    // Once the paused camera settles, resolve a single sharp frame. Source
    // coordinates and labels stay available without driving a motionless GPU.
    const calm =
      paused &&
      !this.transition &&
      !this.destination &&
      !this.keys.size &&
      Math.abs(this.distance / this.radius - 1) < 0.001 &&
      Math.abs(this.pitch - this.altitude) < 0.001 &&
      Math.abs(Math.sin((this.yaw - this.azimuth) * 0.5)) < 0.0005 &&
      this.focus.distanceToSquared(this.goal) < (this.distance * 0.001) ** 2
    const key = calm
      ? [
          b.tick,
          b.n,
          this.mode,
          this.follow,
          this.subject,
          this.system,
          this.film,
          this.mounted,
          this.guides,
          this.selected[0],
          this.goal.x,
          this.goal.y,
          this.goal.z,
          this.radius,
          this.azimuth,
          this.altitude,
        ].join('|')
      : null
    if (!resized && calm && this.still === key) return
    if (resized || !!this.still !== calm) this.resolution(calm)
    this.needsResize = false
    this.still = key
    this.paint(b, dt, lead, calm)
    if (dt > 0 && !paused && this.quality === 0) {
      // Measure frame throughput over time. Waiting for a fixed number of
      // frames delayed adaptation through the opening clash on slower GPUs.
      this.sampleTime += dt
      this.samples++
      if (this.sampleTime >= 0.85) {
        const fps = this.samples / this.sampleTime
        this.sampleTime = this.samples = 0
        const change = fps < 14 ? -0.12 : fps < 26 ? -0.08 : fps > 49 ? 0.04 : 0
        const scale = cap(this.scale + change, this.soft ? 0.57 : 0.68, 1)
        this.fleet.detailBudget = cap(this.fleet.detailBudget + change * 1.5, 0.57, 1)
        if (change !== 0 && scale !== this.scale) {
          this.scale = scale
          this.needsResize = true
        }
      }
    }
  }

  paint(b, dt, lead, calm, clean = this.film) {
    const renderer = this.renderer
    if (!this.fallback) renderer.info.reset()
    const paths = !clean && (this.guides || (b.war && this.system !== 1 && this.mode === 'Fleet'))
    this.space.update(this.system, b.tick / 60 + lead, paths, b.war)
    const detail = this.fleet.detailBudget
    if (calm) this.fleet.detailBudget = 1
    try {
      this.fleet.draw(b, this, lead, dt, this.w, this.h, clean)
    } finally {
      this.fleet.detailBudget = detail
    }
    if (this.fallback) return renderer.draw(this)
    renderer.clear()
    this.space.render(renderer, this.camera, this.w, this.h, calm)
    if (!b.war) renderer.clearDepth()
    renderer.render(this.fleet.scene, this.camera)
    this.lens.render(renderer, this, b.tick / 60 + lead)
  }
  // Re-render the current camera once at print resolution. Copy the WebGL
  // pixels before returning to the browser so no preserved buffer is needed.
  photo(b, crop = 0) {
    if (this.lost || !b || b !== this.battle || !this.w || !this.h)
      throw Error('No frame available')
    const { w, h, width, height } = this
    const scale = Math.min(
      (this.soft ? 2400 : 3200) / Math.max(width, height),
      Math.sqrt(5400000 / (width * height)),
    )
    const lead = this.fleet.lead || 0
    const output = document.createElement('canvas')
    const shake = this.shake
    try {
      this.w = this.width = Math.round(width * scale)
      this.h = this.height = Math.round(height * scale)
      this.renderer.setSize(this.w, this.h, false)
      this.paint(b, 0, lead, true, true)
      const cut = cap(Math.round(crop * scale), 0, (this.h - 1) >> 1)
      output.width = this.w
      output.height = this.h - 2 * cut
      output.getContext('2d', { alpha: false }).drawImage(this.canvas, 0, -cut)
    } finally {
      this.width = width
      this.height = height
      this.w = w
      this.h = h
      this.renderer.setSize(w, h, false)
      this.paint(b, 0, lead, !!this.still)
      this.shake = shake
    }
    return new Promise((resolve, reject) =>
      output.toBlob(
        (blob) => (blob ? resolve(blob) : reject(Error('Cannot encode this frame'))),
        'image/png',
      ),
    )
  }
}
