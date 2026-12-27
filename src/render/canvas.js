import * as T from 'three'
import { CanvasSky } from './canvas-sky.js'
import { Raster } from './raster.js'

const point = new T.Vector3()
const clamp = (a) => Math.min(1, Math.max(0, a))
const css = (a, off) =>
  'rgb(' +
  Math.round(255 * clamp(a[off])) +
  ',' +
  Math.round(255 * clamp(a[off + 1])) +
  ',' +
  Math.round(255 * clamp(a[off + 2])) +
  ')'

// Only instantiated on machines which cannot create a WebGL 2 context.
// Keep the actual Three scene, level-of-detail selection and picking. The
// CPU replaces the final drawing pass, never the battle or its camera.
export class CanvasRenderer {
  constructor(canvas) {
    this.domElement = canvas
    this.ctx = canvas.getContext('2d')
    if (!this.ctx) throw Error('Cannot start graphics. Allow canvas rendering and reload the game.')
    this.sky = new CanvasSky()
    this.matrix = new T.Matrix4()
    this.raster = new Raster()
    this.lights = [this.light(1), this.light(-1)]
  }
  setSize(w, h) {
    if (this.w === w && this.h === h) return
    this.domElement.width = this.w = w
    this.domElement.height = this.h = h
  }
  prepare(camera) {
    camera.updateMatrixWorld()
    this.camera = camera
    this.focal = camera.projectionMatrix.elements[5] * this.h * 0.5
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.raster.begin(this.w, this.h, camera, this.matrix)
  }
  project(x, y, z) {
    const m = this.matrix.elements
    const d = m[3] * x + m[7] * y + m[11] * z + m[15]
    if (d <= 0.01) return false
    this.x = (1 + (m[0] * x + m[4] * y + m[8] * z + m[12]) / d) * this.w * 0.5
    this.y = (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / d) * this.h * 0.5
    this.d = d
    return true
  }
  line(obj) {
    const { ctx } = this
    const { position } = obj.geometry.attributes
    ctx.beginPath()
    let next = false
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(obj.matrixWorld)
      if (!this.project(point.x, point.y, point.z)) {
        next = false
        continue
      }
      if (next) ctx.lineTo(this.x, this.y)
      else ctx.moveTo(this.x, this.y)
      next = !obj.isLineSegments || !(i % 2)
    }
    if (obj.isLineLoop) ctx.closePath()
    ctx.strokeStyle = obj.material.color.getStyle()
    ctx.globalAlpha = obj.material.opacity
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  glow(x, y, r, color, power) {
    if (r <= 0 || x + r < 0 || x - r > this.w || y + r < 0 || y - r > this.h) return
    const { ctx } = this
    ctx.globalAlpha = clamp(power)
    if (r < 2) {
      ctx.fillStyle = color
      const size = Math.max(0.75, r)
      ctx.fillRect(x - size / 2, y - size / 2, size, size)
    } else {
      const fill = ctx.createRadialGradient(x, y, 0, x, y, r)
      fill.addColorStop(0, 'white')
      fill.addColorStop(0.21, color)
      fill.addColorStop(1, 'transparent')
      ctx.fillStyle = fill
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r)
    }
    ctx.globalAlpha = 1
  }
  // Shipyard, tactical chart, and the workshop's editable module meshes.
  render(scene, camera) {
    this.prepare(camera)
    const ctx = this.ctx
    ctx.clearRect(0, 0, this.w, this.h)
    scene.updateMatrixWorld()
    const overlays = []
    scene.traverseVisible((obj) => {
      if (obj.isLine) {
        if (obj.renderOrder > 0) overlays.push(obj)
        else this.line(obj)
      } else if (obj.isMesh) {
        if (obj.parent === scene && obj.material.uniforms?.ground) this.sky.planet(this, obj)
        else if (!obj.material.transparent) this.raster.mesh(obj)
      }
    })
    this.raster.finish(ctx)
    for (const line of overlays) this.line(line)
  }
  light(side) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 16
    const ctx = canvas.getContext('2d')
    const grad = ctx.createRadialGradient(8, 8, 0, 8, 8, 8)
    grad.addColorStop(0, side > 0 ? '#b2f1ff' : '#ffd3a6')
    grad.addColorStop(0.45, side > 0 ? '#69ccf7cc' : '#ff854ecc')
    grad.addColorStop(1, side > 0 ? '#69ccf700' : '#ff854e00')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 16, 16)
    return canvas
  }
  contacts(dots) {
    const a = dots.buffer.array,
      end = dots.object.geometry.drawRange.count * 5
    const ctx = this.ctx
    // Two batches instead of switching fill styles per ship on the map.
    for (const side of [1, -1]) {
      const lamp = this.lights[side > 0 ? 0 : 1]
      ctx.fillStyle = side > 0 ? '#5ac8ee' : '#f67336'
      for (let i = 0; i < end; i += 5) {
        const light = side * a[i + 4]
        if (light <= 0 || !this.project(a[i], a[i + 1], a[i + 2])) continue
        const size = (a[i + 3] * this.focal) / this.d
        const r = Math.max(0.52, Math.min(1.64, size * 0.67))
        ctx.globalAlpha = clamp(light * (0.41 + 0.37 * clamp(size)))
        if (size < 0.78) ctx.fillRect(this.x - r, this.y - r, 2 * r, 2 * r)
        else ctx.drawImage(lamp, this.x - r * 1.36, this.y - r * 1.36, 2.72 * r, 2.72 * r)
      }
    }
    ctx.globalAlpha = 1
  }
  // Raster stores reciprocal camera depth. Keep glows that touch their
  // own hull, but never draw fire through an intervening capital ship.
  occluded(radius) {
    if (this.x < 0 || this.y < 0 || this.x >= this.w || this.y >= this.h) return false
    const depth = this.raster.depth[Math.floor(this.y) * this.w + Math.floor(this.x)]
    return (this.d - radius) * depth > 1
  }
  flashes(f) {
    const ctx = this.ctx
    ctx.globalCompositeOperation = 'lighter'
    const { tail, head, power, tint } = f.beams
    const count = f.beams.object.geometry.instanceCount
    for (let i = 0; i < count; i++) {
      if (!this.project(tail.getX(i), tail.getY(i), tail.getZ(i))) continue
      const x = this.x,
        y = this.y
      if (!this.project(head.getX(i), head.getY(i), head.getZ(i)) || this.occluded(power.getX(i)))
        continue
      if (
        Math.max(x, this.x) < 0 ||
        Math.min(x, this.x) > this.w ||
        Math.max(y, this.y) < 0 ||
        Math.min(y, this.y) > this.h
      )
        continue
      const width = Math.max(0.74, Math.min(11, (this.focal * power.getX(i) * 0.49) / this.d))
      const color = css(tint.array, i * 3)
      const dx = this.x - x,
        dy = this.y - y
      const len = Math.hypot(dx, dy)
      ctx.globalAlpha = clamp(power.getY(i) * 0.7)
      ctx.beginPath()
      if (len > 3 && width > 1.05) {
        // Taper both the width and intensity of the plume as it trails
        // away from the nozzle. The point light supplies its white core.
        const px = (dy * width * 0.5) / len,
          py = (-dx * width * 0.5) / len
        const glow = ctx.createLinearGradient(x, y, this.x, this.y)
        glow.addColorStop(0, 'transparent')
        glow.addColorStop(0.63, color)
        glow.addColorStop(1, 'white')
        ctx.fillStyle = glow
        ctx.moveTo(x, y)
        ctx.lineTo(this.x + px, this.y + py)
        ctx.lineTo(this.x - px, this.y - py)
        ctx.fill()
      } else {
        ctx.moveTo(x, y)
        ctx.lineTo(this.x, this.y)
        ctx.strokeStyle = color
        ctx.lineWidth = width
        ctx.stroke()
      }
    }
    ctx.globalAlpha = 1
    const sparks = f.particles
    for (let i = 0; i < sparks.object.geometry.drawRange.count; i++) {
      const xyz = sparks.position
      if (!this.project(xyz.getX(i), xyz.getY(i), xyz.getZ(i))) continue
      const radius = sparks.params.getX(i) * 0.5
      if (this.occluded(radius)) continue
      const r = Math.min(390, (radius * this.focal) / this.d)
      const burst = sparks.params.getZ(i) >= 1
      const color = burst ? '#ff7824' : css(sparks.tint.array, i * 3)
      this.glow(this.x, this.y, r, color, sparks.params.getY(i) * (burst ? 0.84 : 0.52))
    }
    const shield = f.shields
    for (let i = 0; i < shield.count; i++) {
      const m = shield.instanceMatrix.array,
        k = i * 16
      if (!this.project(m[k + 12], m[k + 13], m[k + 14])) continue
      const radius = Math.hypot(m[k], m[k + 1], m[k + 2])
      if (this.occluded(radius)) continue
      const r = (radius * this.focal) / this.d
      ctx.beginPath()
      ctx.arc(this.x, this.y, r, 0, Math.PI * 2)
      ctx.strokeStyle = css(shield.instanceColor.array, i * 3)
      ctx.globalAlpha = clamp(1 - f.life.getX(i))
      ctx.lineWidth = Math.min(6, 1 + r * 0.016)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
  }
  draw(view) {
    const { fleet, space, camera } = view
    this.prepare(camera)
    this.sky.draw(this, space)
    this.contacts(fleet.dots)
    for (const obj of fleet.groups) {
      if (!obj.count || obj === fleet.fields || obj === fleet.shields || obj === fleet.rings)
        continue
      this.raster.mesh(obj)
    }
    this.raster.finish(this.ctx)
    this.flashes(fleet)
    if (view.transition > 0) {
      this.ctx.fillStyle = 'rgba(145,202,255,' + view.transition * 0.22 + ')'
      this.ctx.fillRect(0, 0, this.w, this.h)
    }
  }
}
