// Offline ambient occlusion for the stock GLBs. All material sections
// participate in the same orthographic depth passes, so raised armour,
// antennae and turret bases shade the deck below them. Store one neutral
// vertex colour in the GLB instead of runtime shadow maps for each ship.
const size = 448
const depth = new Float32Array(size * size)
const clamp = (x) => Math.min(size - 1, Math.max(0, x))
function raster(x, y, z) {
  depth.fill(-Infinity)
  for (let i = 0; i < x.length; i += 3) {
    const ax = x[i],
      bx = x[i + 1],
      cx = x[i + 2]
    const ay = y[i],
      by = y[i + 1],
      cy = y[i + 2]
    const ux = bx - ax,
      vx = cx - ax,
      uy = by - ay,
      vy = cy - ay
    const area = ux * vy - uy * vx
    if (Math.abs(area) < 0.012) continue
    const l = clamp(Math.ceil(Math.min(ax, bx, cx)))
    const r = clamp(Math.floor(Math.max(ax, bx, cx)))
    const t = clamp(Math.ceil(Math.min(ay, by, cy)))
    const b = clamp(Math.floor(Math.max(ay, by, cy)))
    const du = vy / area,
      dv = -uy / area
    const az = z[i],
      uz = z[i + 1] - az,
      vz = z[i + 2] - az
    for (let row = t; row <= b; row++) {
      let u = ((l - ax) * vy - (row - ay) * vx) / area
      let v = ((row - ay) * ux - (l - ax) * uy) / area
      let at = row * size + l
      for (let col = l; col <= r; col++, at++, u += du, v += dv) {
        if (u < 0 || v < 0 || u + v > 1) continue
        const h = az + uz * u + vz * v
        if (h > depth[at]) depth[at] = h
      }
    }
  }
}
export function bake(parts, passes = 36) {
  const n = parts.reduce((sum, part) => sum + part.positions.length / 3, 0)
  const p = new Float32Array(n * 3),
    normal = new Float32Array(n * 3)
  let offset = 0
  for (const part of parts) {
    p.set(part.positions, offset)
    normal.set(part.normals, offset)
    offset += part.positions.length
  }
  const x = new Float32Array(n),
    y = new Float32Array(n),
    z = new Float32Array(n)
  const visible = new Float32Array(n),
    total = new Float32Array(n)
  let radius = 1
  for (let j = 0; j < p.length; j += 3)
    radius = Math.max(radius, Math.hypot(p[j], p[j + 1], p[j + 2]))
  const scale = (size / 2 - 3) / radius
  for (let k = 0; k < passes; k++) {
    const h = 1 - (2 * (k + 0.5)) / passes
    const r = Math.sqrt(1 - h * h)
    const a = k * 2.39996323,
      c = Math.cos(a),
      s = Math.sin(a)
    const dx = c * r,
      dy = h,
      dz = s * r
    for (let i = 0, j = 0; i < n; i++, j += 3) {
      const flat = p[j] * c + p[j + 2] * s
      x[i] = (p[j] * s - p[j + 2] * c) * scale + size / 2
      y[i] = (p[j + 1] * r - flat * h) * scale + size / 2
      z[i] = flat * r + p[j + 1] * h
    }
    raster(x, y, z)
    for (let i = 0, j = 0; i < n; i++, j += 3) {
      const nx = normal[j],
        ny = normal[j + 1],
        nz = normal[j + 2]
      const cos = nx * dx + ny * dy + nz * dz
      if (cos <= 0) continue
      const col = clamp(Math.round(x[i] + (nx * s - nz * c) * 0.86))
      const row = clamp(Math.round(y[i] + (ny * r - (nx * c + nz * s) * h) * 0.86))
      total[i] += cos
      if (z[i] + 0.005 + 0.012 * (1 - cos) >= depth[row * size + col]) visible[i] += cos
    }
  }
  offset = 0
  for (const part of parts) {
    const rgb = new Uint8Array(part.positions.length)
    for (let i = 0; i < rgb.length; i += 3, offset++) {
      const v = total[offset] > 0 ? visible[offset] / total[offset] : 1
      const ao = Math.round(255 * (0.21 + 0.79 * Math.min(1, v * 1.04)))
      rgb[i] = rgb[i + 1] = rgb[i + 2] = ao
    }
    part.occlusion = rgb
  }
}
