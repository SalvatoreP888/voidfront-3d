import * as T from 'three'

// A small, opaque triangle pass for browsers with WebGL disabled. It consumes
// the same Three geometry, instance transforms, paint and view as the GPU.
// Interpolating reciprocal depth keeps overlapping hulls and the deck camera
// usable without sorting objects by their origins.
const sunlight = new T.Vector3(0.45, 0.8, 0.6).normalize()
const byte = (c) => Math.min(255, Math.sqrt(Math.max(0, c)) * 255) | 0
const projected = new T.Matrix4(),
  world = new T.Matrix4(),
  instance = new T.Matrix4()
const bounds = new T.Sphere(),
  tint = new T.Color(),
  localLight = new T.Vector3()
const rotation = new T.Quaternion(),
  inverse = new T.Quaternion(),
  position = new T.Vector3(),
  scale = new T.Vector3()
const eye = new T.Vector3()

export class Raster {
  constructor() {
    this.surface = document.createElement('canvas')
    this.ctx = this.surface.getContext('2d')
    this.vertices = new Float32Array(0)
    this.frustum = new T.Frustum()
  }
  begin(w, h, camera, matrix) {
    if (!this.image || this.w !== w || this.h !== h) {
      this.surface.width = this.w = w
      this.surface.height = this.h = h
      this.image = this.ctx.createImageData(w, h)
      this.pixels = new Uint32Array(this.image.data.buffer)
      this.depth = new Float32Array(w * h)
    }
    this.depth.fill(0)
    this.pixels.fill(0)
    this.eye = camera.position
    this.matrix = matrix
    this.frustum.setFromProjectionMatrix(matrix)
  }
  finish(ctx) {
    this.ctx.putImageData(this.image, 0, 0)
    ctx.drawImage(this.surface, 0, 0)
  }
  mesh(obj) {
    const geometry = obj.geometry
    if (!geometry.boundingSphere) geometry.computeBoundingSphere()
    for (let i = 0; i < (obj.isInstancedMesh ? obj.count : 1); i++) {
      if (obj.isInstancedMesh) {
        obj.getMatrixAt(i, instance)
        world.multiplyMatrices(obj.matrixWorld, instance)
        if (obj.instanceColor) obj.getColorAt(i, tint)
        else tint.set(0xffffff)
      } else {
        world.copy(obj.matrixWorld)
        tint.set(obj.material.color || 0xa4c2d1)
      }
      bounds.copy(geometry.boundingSphere).applyMatrix4(world)
      if (!this.frustum.intersectsSphere(bounds)) continue
      this.hull(geometry, obj.material, i)
    }
  }
  hull(geometry, material, id) {
    const attr = geometry.attributes,
      count = attr.position.count
    if (!attr.normal) geometry.computeVertexNormals()
    const pos = attr.position.array,
      normal = attr.normal.array
    const color = attr.hullColor?.array || attr.color?.array
    const surface = attr.surface?.array,
      index = geometry.index?.array
    const pivot = attr.pivot?.array,
      age = attr.age?.array[id] || 0
    if (this.vertices.length < count * 3) this.vertices = new Float32Array(count * 3)
    const v = this.vertices,
      m = projected.multiplyMatrices(this.matrix, world).elements
    const w = this.w,
      h = this.h
    for (let i = 0; i < count * 3; i += 3) {
      let x = pos[i],
        y = pos[i + 1],
        z = pos[i + 2]
      if (pivot) {
        x += pivot[i] * age
        y += pivot[i + 1] * age * 0.72
        z += pivot[i + 2] * age * 2
      }
      const depth = m[3] * x + m[7] * y + m[11] * z + m[15]
      const inv = depth > 0.01 ? 1 / depth : 0
      v[i] = (1 + (m[0] * x + m[4] * y + m[8] * z + m[12]) * inv) * w * 0.5
      v[i + 1] = (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) * inv) * h * 0.5
      v[i + 2] = inv
    }
    world.decompose(position, rotation, scale)
    inverse.copy(rotation).invert()
    eye.copy(this.eye).sub(position).normalize().applyQuaternion(inverse)
    localLight.copy(material.uniforms?.sunDir?.value || sunlight).applyQuaternion(inverse)
    for (let k = 0; k < (index?.length ?? count); k += 3) {
      const a = (index ? index[k] : k) * 3,
        b = (index ? index[k + 1] : k + 1) * 3,
        c = (index ? index[k + 2] : k + 2) * 3
      if (!v[a + 2] || !v[b + 2] || !v[c + 2]) continue
      const x = v[a],
        y = v[a + 1],
        bx = v[b],
        by = v[b + 1],
        cx = v[c],
        cy = v[c + 1]
      const area = (cx - x) * (by - y) - (cy - y) * (bx - x)
      if (area < 0.025) continue
      const x0 = Math.max(0, Math.ceil(Math.min(x, bx, cx) - 0.5)),
        x1 = Math.min(w - 1, Math.floor(Math.max(x, bx, cx) - 0.5))
      const y0 = Math.max(0, Math.ceil(Math.min(y, by, cy) - 0.5)),
        y1 = Math.min(h - 1, Math.floor(Math.max(y, by, cy) - 0.5))
      if (x1 < x0 || y1 < y0) continue
      const nx = normal[a],
        ny = normal[a + 1],
        nz = normal[a + 2]
      const sun = Math.max(0, nx * localLight.x + ny * localLight.y + nz * localLight.z)
      const rim = Math.max(0, 1 - Math.abs(nx * eye.x + ny * eye.y + nz * eye.z)) ** 3
      const paint = surface ? surface[a] : 0
      const light = 0.31 + sun * 1.12 + (surface ? surface[a + 1] : 0)
      const base = color ? (1 - paint) * light : 0
      const dyed = color ? paint * light : light
      const r = byte((color ? color[a] * base : 0) + tint.r * dyed + rim * 0.044)
      const g = byte((color ? color[a + 1] * base : 0) + tint.g * dyed + rim * 0.063)
      const blue = byte((color ? color[a + 2] * base : 0) + tint.b * dyed + rim * 0.1)
      const packed = (255 << 24) | (blue << 16) | (g << 8) | r
      const ub = (y - cy) / area,
        vb = (cx - x) / area,
        uc = (by - y) / area,
        vc = (x - bx) / area
      const za = v[a + 2],
        zb = v[b + 2] - za,
        zc = v[c + 2] - za
      for (let row = y0; row <= y1; row++) {
        let B = (x0 + 0.5 - x) * ub + (row + 0.5 - y) * vb,
          C = (x0 + 0.5 - x) * uc + (row + 0.5 - y) * vc
        for (let j = row * w + x0, last = row * w + x1; j <= last; j++, B += ub, C += uc) {
          if (B < 0 || C < 0 || B + C > 1) continue
          const depth = za + zb * B + zc * C
          if (depth <= this.depth[j]) continue
          this.depth[j] = depth
          this.pixels[j] = packed
        }
      }
    }
  }
}
