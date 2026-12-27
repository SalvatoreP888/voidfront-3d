import * as T from 'three'

// Sample the existing asset library at a bounded resolution. Decode each
// image once, and let discarded asset overrides fall out of the cache.
const photos = new WeakMap()
function pixels(image) {
  if (!image?.width) return
  if (photos.has(image)) return photos.get(image)
  const canvas = document.createElement('canvas')
  const w = (canvas.width = Math.min(1024, image.width))
  const h = (canvas.height = Math.round((w * image.height) / image.width))
  const context = canvas.getContext('2d')
  context.drawImage(image, 0, 0, w, h)
  const bitmap = context.getImageData(0, 0, w, h)
  photos.set(image, bitmap)
  return bitmap
}
const toView = new T.Matrix4(),
  local = new T.Matrix4(),
  light = new T.Vector3()
const center = new T.Vector3()
const tau = Math.PI * 2
const scratch = (n) => {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = n
  const ctx = canvas.getContext('2d')
  return { canvas, ctx, image: ctx.createImageData(n, n) }
}
export class CanvasSky {
  constructor() {
    this.background = scratch(256)
    this.disks = [32, 96, 240, 448].map(scratch)
  }
  draw(renderer, space) {
    const { ctx, w, h, camera, matrix } = renderer
    const sky = space.sky.material.uniforms
    const cube = space.cube.image.map(pixels)
    const { canvas, ctx: surface, image } = this.background
    const tone = sky.tone.value
    const extent = image.width,
      out = image.data
    const m = toView
      .extractRotation(camera.matrixWorld)
      .multiply(camera.projectionMatrixInverse).elements
    // Transform eye rays without translating the sky. Each ray samples
    // the dominant axis of the same six cube faces as the GL skybox.
    for (let j = 0, k = 0; j < extent; j++) {
      const v = 1 - ((j + 0.5) * 2) / extent
      for (let i = 0; i < extent; i++, k += 4) {
        const u = ((i + 0.5) * 2) / extent - 1
        const x = u * m[0] + v * m[4] + m[12] - m[8],
          y = u * m[1] + v * m[5] + m[13] - m[9],
          z = u * m[2] + v * m[6] + m[14] - m[10]
        const ax = Math.abs(x),
          ay = Math.abs(y),
          az = Math.abs(z)
        let face, s, t
        if (ax >= ay && ax >= az) {
          face = x > 0 ? 0 : 1
          s = -z / x
          t = -y / ax
        } else if (ay > az) {
          face = y > 0 ? 2 : 3
          s = x / ay
          t = z / y
        } else {
          face = z > 0 ? 4 : 5
          s = x / z
          t = -y / az
        }
        const img = cube[face],
          n = img.width
        const idx = 4 * ((((0.5 + s * 0.49999) * n) | 0) + n * (((0.5 + t * 0.49999) * n) | 0))
        const p = img.data
        const cloud = p[idx] * 0.25 + p[idx + 1] * 0.57 + p[idx + 2] * 0.21
        const warp = sky.warp.value
          ? 0.5 + 0.35 * Math.sin(18 * Math.atan2(y, z) + sky.clock.value * 1.8)
          : 0
        out[k] = p[idx] * 0.36 + tone.x * (cloud + warp * 29) + 3
        out[k + 1] = p[idx + 1] * 0.36 + tone.y * (cloud + warp * 40) + 5
        out[k + 2] = p[idx + 2] * 0.36 + tone.z * (cloud + warp * 65) + 11
        out[k + 3] = 255
      }
    }
    surface.putImageData(image, 0, 0)
    ctx.drawImage(canvas, 0, 0, w, h)
    if (!space.stars.visible) return
    const { position, lum } = space.stars.geometry.attributes
    const p = position.array,
      e = matrix.elements
    ctx.fillStyle = '#c2ddff'
    for (let i = 0; i < position.count; i++) {
      const x = p[i * 3],
        y = p[i * 3 + 1],
        z = p[i * 3 + 2]
      const d = e[3] * x + e[7] * y + e[11] * z
      if (d <= 0) continue
      const X = (e[0] * x + e[4] * y + e[8] * z) / d,
        Y = (e[1] * x + e[5] * y + e[9] * z) / d
      if (Math.abs(X) > 1 || Math.abs(Y) > 1) continue
      const brightness = lum.array[i * 2]
      ctx.globalAlpha = brightness
      ctx.fillRect((1 + X) * w * 0.5, (1 - Y) * h * 0.5, 0.75 + brightness, 0.75 + brightness)
    }
    ctx.globalAlpha = 1
    space.current.group.updateMatrixWorld()
    const sorted = space.current.items.slice()
    for (const item of sorted) {
      item.mesh.getWorldPosition(center)
      item.mesh.userData.depth = center.distanceTo(camera.position)
      if (item.path?.visible) renderer.line(item.path)
    }
    sorted.sort((a, b) => b.mesh.userData.depth - a.mesh.userData.depth)
    for (const body of sorted) this.planet(renderer, body.mesh)
  }
  planet(renderer, mesh) {
    const { ctx, w, h, camera } = renderer
    const { uniforms, defines } = mesh.material
    const ground = pixels(uniforms.ground.value.image)
    if (!ground) return
    mesh.getWorldPosition(center)
    if (!renderer.project(center.x, center.y, center.z)) return
    const { x, y, d } = renderer
    const r =
      (mesh.geometry.parameters.radius * mesh.matrixWorld.getMaxScaleOnAxis() * renderer.focal) / d
    if (r < 0.5 || x + r * 2 < 0 || x - r * 2 > w || y + r * 2 < 0 || y - r * 2 > h) return
    const tint = uniforms.tint.value,
      star = defines.STAR
    if (star) renderer.glow(x, y, r * 4.5, tint.getStyle(), 0.47)
    const ring = mesh.children.find((child) => child.geometry?.type === 'RingGeometry')
    if (ring) {
      ctx.beginPath()
      ctx.ellipse(x, y, r * 1.65, r * 0.31, -0.19, 0, tau)
      ctx.lineWidth = r * 0.18
      ctx.strokeStyle = '#' + ring.material.uniforms.dustTint.value.getHexString() + 'bb'
      ctx.stroke()
    }
    const {
      canvas,
      ctx: surface,
      image,
    } = this.disks.find(({ canvas }) => canvas.width >= r * 1.5) || this.disks.at(-1)
    const n = image.width,
      out = image.data,
      sample = ground.data
    const m = local
      .extractRotation(mesh.matrixWorld)
      .invert()
      .multiply(toView.extractRotation(camera.matrixWorld)).elements
    light.copy(uniforms.lightDir.value).transformDirection(camera.matrixWorldInverse)
    const cities = pixels(uniforms.cities.value?.image)
    const clouds = pixels(uniforms.clouds.value?.image)
    for (let row = 0, k = 0; row < n; row++) {
      const b = 1 - ((row + 0.5) * 2) / n
      for (let col = 0; col < n; col++, k += 4) {
        const a = ((col + 0.5) * 2) / n - 1
        const c2 = 1 - a * a - b * b
        if (c2 <= 0) continue
        const c = Math.sqrt(c2)
        const u =
          (1 + Math.atan2(m[2] * a + m[6] * b + m[10] * c, -m[0] * a - m[4] * b - m[8] * c) / tau) %
          1
        const v =
          0.5 - Math.asin(Math.max(-1, Math.min(1, m[1] * a + m[5] * b + m[9] * c))) / Math.PI
        const j = 4 * (((u * ground.width) | 0) + ((v * ground.height) | 0) * ground.width)
        if (star) {
          const s = (sample[j + 1] * 0.59 + 106) * (0.8 + c * 0.2)
          out[k] = 249
          out[k + 1] = s * (0.36 + Math.sqrt(tint.g))
          out[k + 2] = s * (0.1 + Math.sqrt(tint.b))
        } else {
          const day = a * light.x + b * light.y + c * light.z
          const night = 1 - Math.min(1, Math.max(0, day * 4 + 0.6))
          const cloud = clouds
            ? clouds.data[
                4 * (((u * clouds.width) | 0) + ((v * clouds.height) | 0) * clouds.width)
              ] * 0.59
            : 0
          const city = cities
            ? cities.data[
                4 * (((u * cities.width) | 0) + ((v * cities.height) | 0) * cities.width)
              ] * night
            : 0
          const lava = defines.ALIEN ? Math.max(0, (sample[j] - 176) / 110) * night : 0
          const lit = 0.065 + (1 - night) * (0.2 + 1.11 * Math.sqrt(Math.max(0, day))) + lava
          const rim = (0.04 + (1 - c) ** 2) * (0.35 + 0.65 * (1 - night)) * 255
          out[k] = (sample[j] + cloud) * lit + city + Math.sqrt(tint.r) * rim
          out[k + 1] = (sample[j + 1] + cloud) * lit + city * 0.8 + Math.sqrt(tint.g) * rim
          out[k + 2] = (sample[j + 2] + cloud) * lit + city * 0.46 + Math.sqrt(tint.b) * rim
        }
        out[k + 3] = 255
      }
    }
    surface.putImageData(image, 0, 0)
    ctx.drawImage(canvas, x - r, y - r, r * 2, r * 2)
  }
}
