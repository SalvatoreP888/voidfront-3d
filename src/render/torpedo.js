import * as T from 'three'
import { LIVE } from '../simulation/theater.js'
import { sectorAt } from '../simulation/fronts.js'

// Take an actual guided round from the visible flight queue. Keep our own
// immutable launch coordinates because the renderer recycles spent salvos.
export function acquire(w, shot, pin) {
  const a = w.a,
    preferred = shot.front
  // Prefer a ship with enough shields or hull to live through the
  // approach. Several other rounds may already be closing on it.
  const incoming = new Map()
  for (const p of w.cast)
    if (p.at > w.tick && p.at - w.tick < 86) incoming.set(p.j, (incoming.get(p.j) || 0) + p.amount)
  let choice,
    best = 0
  for (const p of w.cast) {
    const left = p.at - w.tick,
      j = p.j
    if (shot.mark != null && shot.mark !== j) continue
    if (p.k !== 'missile' || left < 54 || left > 125 || a.phase[j] !== LIVE) continue
    const site = sectorAt(a.x[j], a.y[j], a.z[j])
    if (pin >= 0 && site !== pin) continue
    const x = a.x[j] - p.x,
      y = a.y[j] - p.y,
      z = a.z[j] - p.z
    const d = Math.hypot(x, y, z)
    const remaining = (d * left) / (p.at - p.t)
    const speed = Math.hypot(a.vx[j], a.vy[j], a.vz[j])
    if (remaining < 152 || remaining > 1050 || Math.abs(z) > d * 0.61 || speed > 235) continue
    const gap = remaining / Math.max(1, a.r[j])
    if (gap < (shot.mark != null ? 3.3 : 6.1)) continue
    const strength = Math.min(
      1.28,
      Math.max(0.05, (a.hull[j] + a.shield[j] - (incoming.get(j) || 0)) / 870),
    )
    const score =
      (a.r[j] * strength * (site === preferred ? 1.45 : 1)) /
      ((1 + speed / 220) * (1 + Math.abs(83 - left) / 70))
    if (score <= best) continue
    best = score
    choice = p
    shot.front = site
  }
  if (!choice) return false
  shot.hero = choice.j
  shot.sign = a.side[choice.i] ? -1 : 1
  shot.round = { ...choice, side: a.side[choice.i], start: w.tick }
  return true
}

// The camera starts behind the torpedo, then brakes at a safe stand-off
// while it continues on to the target. The camera and warhead use the
// same interpolation as the homing trail, including between physics ticks.
export function track(view, w, shot, t, size) {
  const a = w.a,
    p = shot.round,
    j = p.j
  const lead = Math.max(0, t - w.tick / 60)
  const now = t * 60
  const tx = a.x[j] + a.vx[j] * lead,
    ty = a.z[j] + a.vz[j] * lead,
    tz = a.y[j] + a.vy[j] * lead
  const x = tx - p.x,
    y = ty - p.z,
    z = tz - p.y
  const dist = Math.max(0.01, Math.hypot(x, y, z))
  const u = Math.min(1, Math.max(0, (now - p.t) / (p.at - p.t)))
  const left = dist * (1 - u)
  const elapsed = Math.max(0, now - p.start)
  const tilt = shot.sign
  const ratio = Math.max(1, 1.14 / view.camera.aspect)
  const gap = (16 + 4 * Math.sin(shot.u * Math.PI)) * ratio
  const near = left + gap,
    safe = size * (shot.mark != null ? 3.16 : 4.65)
  const d = 0.5 * (near + safe + Math.hypot(near - safe, 25))
  const sweep = Math.max(0, Math.min(1, (now - p.at + 16) / 65))
  const smooth = sweep * sweep * (3 - 2 * sweep)
  const rear = Math.atan2(-x, -z)
  view.azimuth = rear + tilt * (Math.atan2((gap * 0.335) / ratio ** 1.38, d) + 0.71 * smooth)
  view.altitude = Math.atan2(-y, Math.hypot(x, z)) + Math.atan2(gap * 0.16, d) + 0.13 * smooth
  view.radius = d
  view.tempo = 0.89 - 0.48 * Math.exp(-((now - p.at) ** 2) / 440)
  view.focal = 48 - 8 * shot.u
  view.bank = tilt * (0.106 - 0.17 * shot.u)
  view.offsetX = (-tilt * (0.15 - 0.19 * smooth)) / ratio
  view.offsetY = 0.075 - 0.14 * smooth
  if (now < p.at && a.phase[j] === LIVE && left > a.r[j] * 0.78) {
    view.missile = {
      p,
      x: tx - x * (1 - u),
      y: ty - y * (1 - u),
      z: tz - z * (1 - u),
      dx: x / dist,
      dy: y / dist,
      dz: z / dist,
      roll: elapsed * 0.007,
    }
  }
}

// Machined casing, segmented guidance collar, emissive throat and four fins.
// Local +X is the nose, in the same world units as the ship meshes.
export function torpedoGeometry() {
  const pos = [],
    hull = [],
    surface = []
  function face(A, B, C, metal, paint = 0, hot = 0) {
    pos.push(...A, ...B, ...C)
    for (let i = 0; i < 3; i++) {
      hull.push(metal * 0.85, metal * 0.9, metal)
      surface.push(paint, hot, 0)
    }
  }
  function turn([x, y, z], a) {
    return [x, y * Math.cos(a) - z * Math.sin(a), z * Math.cos(a) + y * Math.sin(a)]
  }
  function segment(from, to, r0, r1, metal, paint, heat) {
    const n = 20
    for (let i = 0; i < n; i++) {
      const u = (i * 2 * Math.PI) / n,
        v = ((i + 1) * 2 * Math.PI) / n
      const A = turn([from, r0, 0], u),
        B = turn([from, r0, 0], v)
      const C = turn([to, r1, 0], u),
        D = turn([to, r1, 0], v)
      face(A, B, C, metal, paint, heat)
      face(C, B, D, metal, paint, heat)
    }
  }
  segment(-3.56, -3.55, 0.46, 0, 0.24, 1, 1.35)
  segment(-3.56, -3.26, 0.46, 0.57, 0.16)
  segment(-3.26, -2.79, 0.57, 0.43, 0.072)
  segment(-2.79, -2.41, 0.43, 0.45, 0.24, 1, 0.53)
  segment(-2.41, -2.1, 0.45, 0.58, 0.18)
  segment(-2.1, 0.54, 0.58, 0.54, 0.46)
  segment(0.54, 0.81, 0.54, 0.54, 0.19, 1)
  segment(0.81, 1.33, 0.54, 0.58, 0.51)
  segment(1.33, 1.92, 0.58, 0.52, 0.18, 1)
  segment(1.92, 2.62, 0.52, 0.48, 0.23)
  segment(2.62, 3.65, 0.48, 0.05, 0.49)
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2
    for (const sign of [-1, 1]) {
      const [A, B, C, D] = [
        [-2.3, 0.46],
        [-2.72, 1.32],
        [-2.11, 1.21],
        [-0.68, 0.49],
      ].map(([x, r]) => turn([x, r, 0.035 * sign], a))
      if (sign === 1) {
        face(A, C, B, 0.33, 0.22)
        face(A, D, C, 0.21, 0.88)
      } else {
        face(A, B, C, 0.33, 0.22)
        face(A, C, D, 0.21, 0.88)
      }
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('hullColor', new T.Float32BufferAttribute(hull, 3))
  g.setAttribute('surface', new T.Float32BufferAttribute(surface, 3))
  g.computeVertexNormals()
  return g.scale(0.25, 0.25, 0.25)
}
