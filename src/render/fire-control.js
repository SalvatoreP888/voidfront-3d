// Screen-space level of detail for war projectiles. The physics queue always
// resolves every shot. A projected tile can show at most one round per team,
// with a stable tie-breaker for the whole flight, regardless of fleet size.
export class FireControl {
  constructor() {
    this.rank = new Float32Array(0)
    this.indices = new Int32Array(0)
    this.count = 0
  }
  select(war, view, matrix, now) {
    this.count = 0
    if (view.trails === 2 || view.distance > 24000 || !war.cast.length) return
    const sparse = view.trails === 1
    const pitch = sparse ? 145 : 82
    const cols = Math.ceil(view.width / pitch),
      rows = Math.ceil(view.height / pitch)
    const slots = cols * rows * 2
    if (this.rank.length < slots) {
      this.rank = new Float32Array(slots)
      this.indices = new Int32Array(slots)
    }
    this.rank.fill(0, 0, slots)
    const a = war.a,
      e = matrix.elements
    const hero = ['Chase', 'Follow'].includes(view.mode) ? view.follow : view.subject
    const selection = view.selected[0]
    const reach = Math.max(2450, view.distance * 1.75 + 1150)
    const shot = view.missile?.p
    for (let i = 0; i < war.cast.length; i++) {
      const p = war.cast[i]
      if (shot && shot.t === p.t && shot.i === p.i && shot.j === p.j) continue
      const beam = p.k === 'beam' || p.k === 'arc'
      if (now > p.at + (beam ? 4 : 1)) continue
      const track = p.k === 'missile' || p.k === 'lens'
      const t = beam ? 0.5 : Math.min(1, (now - p.t) / (p.at - p.t))
      const x = p.x + ((track ? a.x[p.j] : p.tx) - p.x) * t
      const y = p.z + ((track ? a.z[p.j] : p.tz) - p.z) * t
      const z = p.y + ((track ? a.y[p.j] : p.ty) - p.y) * t
      const w = e[3] * x + e[7] * y + e[11] * z + e[15]
      if (w < 16 || w > reach) continue
      const u = e[0] * x + e[4] * y + e[8] * z + e[12]
      if (Math.abs(u) >= w) continue
      const v = e[1] * x + e[5] * y + e[9] * z + e[13]
      if (Math.abs(v) >= w) continue
      const bin =
        (Math.floor((1 + v / w) * rows * 0.5) * cols + Math.floor((1 + u / w) * cols * 0.5)) * 2 +
        a.side[p.i]
      const key =
        ((Math.imul(p.i + 7, 0x9e3779b1) ^ Math.imul(p.t + 1, 0x85ebca77)) >>> 0) / 4294967296
      const own = p.i === hero || p.i === selection,
        incoming = p.j === hero || p.j === selection
      if (!own && !incoming && key > (sparse ? 0.31 : 0.78)) continue
      const rank =
        (own ? 12 : incoming ? 7 : 0) +
        ((0.33 + key) * (beam || track || p.k === 'rail' ? 1.2 : 1)) / (1 + (w / reach) * 2)
      if (rank > this.rank[bin]) {
        this.rank[bin] = rank
        this.indices[bin] = i
      }
    }
    for (let j = 0; j < slots; j++) if (this.rank[j]) this.indices[this.count++] = this.indices[j]
  }
}

// Trails are a short part of a projectile's flight. Cap their apparent length
// as a round passes the camera so one fast turn cannot stripe the entire frame.
export function tailFraction(p, distance, depth, focal) {
  const rail = p.k === 'rail'
  const rocket = p.k === 'missile' || p.k === 'lens'
  const maxPixels = rail ? 74 : rocket ? 57 : 34
  const length = rail ? 144 : rocket ? 103 : 58
  return Math.min(0.28, Math.min(length, (maxPixels * depth) / focal) / Math.max(distance, 1))
}
