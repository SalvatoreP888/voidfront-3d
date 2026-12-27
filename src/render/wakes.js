// Render-only, bounded history of nearby fighter exhaust. Curved records
// come from the actual nozzle positions. A scrub, cut or jump into view
// starts a fresh trail instead of drawing a line across the battlefield.
const samples = 14
const slots = 384
export class Wakes {
  constructor() {
    this.track = new Float32Array(slots * samples * 4)
    this.id = new Int32Array(slots).fill(-1)
    this.head = new Uint8Array(slots)
    this.count = new Uint8Array(slots)
  }
  draw(beams, id, time, rgb, x, y, z, px, speed) {
    const slot = id % slots
    const path = this.track
    const start = slot * samples
    const head = this.head[slot]
    const last = start + head
    const dt = time - path[last * 4 + 3]
    if (this.id[slot] !== id || dt < -0.0001 || dt > 0.16) {
      this.id[slot] = id
      this.count[slot] = 0
    }
    let X = x,
      Y = y,
      Z = z
    // Limit the trail in both world and apparent distance. A close
    // camera sees a short transparent wisp behind each wingman.
    const extent = Math.min(116, Math.max(8, 630 / px))
    const strength = Math.min(1, speed / 165, px / 14)
    let remaining = extent
    for (let j = 0; j < this.count[slot]; j++) {
      const offset = 4 * (start + ((head + samples - j) % samples))
      const age = time - path[offset + 3]
      if (age > 0.71) break
      const a = path[offset],
        b = path[offset + 1],
        c = path[offset + 2]
      const length = Math.sqrt((X - a) ** 2 + (Y - b) ** 2 + (Z - c) ** 2)
      if (length < 0.003) continue
      const f = Math.min(1, remaining / length)
      const fade = (remaining - length * f * 0.5) / extent
      const bright = 0.28 * strength * fade ** 1.6 * (1 - age / 0.72)
      if (bright < 0.006) break
      beams.add(
        X + (a - X) * f,
        Y + (b - Y) * f,
        Z + (c - Z) * f,
        X,
        Y,
        Z,
        Math.min(0.55, 6 / px) * (0.46 + 0.54 * fade),
        rgb,
        bright,
        true,
      )
      remaining -= length
      if (remaining <= 0) break
      X = a
      Y = b
      Z = c
    }
    if (this.count[slot] && dt < 0.031) return
    this.head[slot] = (head + 1) % samples
    const p = (start + this.head[slot]) * 4
    path[p] = x
    path[p + 1] = y
    path[p + 2] = z
    path[p + 3] = time
    this.count[slot] = Math.min(samples, this.count[slot] + 1)
  }
}
