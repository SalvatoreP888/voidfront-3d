import binary from './kernel.js'
import { sectorAt } from './fronts.js'
import { DEAD, gateX, homeGate, systemNames } from './theater.js'

// Compile once, instantiate per war. No fetch or worker URL is needed, even
// when the player double-clicks the standalone HTML with the network off.
let compiled
const types = { f32: Float32Array, i32: Int32Array, u8: Uint8Array, u16: Uint16Array }
const weapons = ['gun', 'rail', 'missile', 'beam', 'ion', 'plasma', 'lens', 'acid', 'arc', 'flak']
const visuals = ['impact', 'shield', 'blast']
const lanes = 128
const words = 13
const fields = ['x', 'y', 'z', 'tx', 'ty', 'tz', 'amount']
function encode(shots) {
  const list = new Uint32Array(shots.length * words)
  const f = new Float32Array(list.buffer)
  let offset = 0
  for (const p of shots) {
    list.set([p.i, p.j, weapons.indexOf(p.k), p.focus, p.t, p.at], offset)
    for (let i = 0; i < fields.length; i++) f[offset + 6 + i] = p[fields[i]]
    offset += words
  }
  return list
}

function unpack(list, out, pool) {
  if (!list.length) return
  const f = new Float32Array(list.buffer, list.byteOffset, list.length)
  for (let i = 0; i < list.length; i += words) {
    const p = pool.pop() || {}
    p.i = list[i]
    p.j = list[i + 1]
    p.k = weapons[list[i + 2]]
    p.focus = list[i + 3]
    p.t = list[i + 4]
    p.at = list[i + 5]
    p.x = f[i + 6]
    p.y = f[i + 7]
    p.z = f[i + 8]
    p.tx = f[i + 9]
    p.ty = f[i + 10]
    p.tz = f[i + 11]
    p.amount = f[i + 12]
    out.push(p)
  }
  return out
}

export class Engine {
  constructor(war, cruise) {
    compiled ??= new WebAssembly.Module(Uint8Array.from(atob(binary), (s) => s.charCodeAt(0)))
    const m = (this.m = new WebAssembly.Instance(compiled).exports)
    this.size = war.capacity
    const wings = Math.max(512, Math.ceil(this.size / 24))
    this.wings = wings
    const id = (this.id = m.world(this.size, wings, war.span, war.height, war.depth, cruise))
    for (const d of war.templates) {
      m.model(id, d.bp.kind, d.hull, d.range, d.thrust)
      for (const [key, list] of d.priority.entries())
        for (const idx of list) m.component(id, key, idx, d.parts[idx])
      for (const g of d.battery)
        m.battery(id, g.i, weapons.indexOf(g.key), g.damage, g.delay, g.range, g.speed)
    }
    if (m.shot_bytes() !== words * 4) throw new Error('Physics module version mismatch')
    const schema = new TextDecoder().decode(
      new Uint8Array(m.memory.buffer, m.schema(), m.schema_bytes()),
    )
    this.layout = schema.split('\n').map((row) => {
      const [kind, field] = row.split(' ')
      return { Type: types[kind], key: field === 'kind' ? 'type' : field }
    })
    this.a = {}
    this.bind()
    this.a = { ...this.a }
    this.a.struckBy.fill(-1)
  }
  // Growing the flight queue may grow WebAssembly memory. Refresh the views
  // together, preserving the object held by the renderer, inspector and AI.
  bind() {
    const { m, id } = this
    const buffer = m.memory.buffer
    if (buffer === this.buffer) return
    this.buffer = buffer
    const ptr = new Uint32Array(buffer, m.addresses(id), this.layout.length)
    for (const [i, { Type, key }] of this.layout.entries())
      this.a[key] = new Type(buffer, ptr[i], this.size * (key === 'hp' ? 135 : 1))
    this.goals = new Float32Array(buffer, m.destinations(id), 8 * this.wings)
    this.boxes = new Uint32Array(buffer, m.boxes(id), this.size)
  }
  // Camera data shares the current heap, with no message passing or
  // allocation per frame. The simulation never reads these output columns.
  frame() {
    if (this.projection?.points.buffer === this.buffer) return this.projection
    const { m, id, size } = this
    const ptr = m.camera(id)
    this.bind()
    const buffer = this.buffer
    return (this.projection = {
      matrix: new Float64Array(buffer, ptr, 16),
      screen: new Float32Array(buffer, m.frame_data(id, 0), 4 * size),
      visible: new Uint32Array(buffer, m.frame_data(id, 1), size),
      nearby: new Uint32Array(buffer, m.frame_data(id, 2), size),
      points: new Float32Array(buffer, m.frame_data(id, 3), 5 * size),
    })
  }
  project(n, cam, lead, e, scale, hero, minimum) {
    const { m, id } = this
    const f = this.frame()
    f.matrix.set(e)
    const area = cam.width * cam.height
    const density = Math.min(1, Math.max(0.19, area / (Math.max(n, 1) * 6)))
    f.detail = m.project(
      id,
      n,
      cam.system,
      lead,
      cam.width,
      cam.height,
      scale,
      cam.distance,
      hero,
      cam.selected[0] ?? -1,
      cam.mode === 'Director',
      minimum,
      density,
    )
    f.count = m.point_count(id)
    return f
  }
  positions(war) {
    const goals = this.goals
    if (war.wings.length > this.wings) throw new Error('Too many flight groups')
    let p = 0
    for (const g of war.wings) {
      goals[p++] = g.gx
      goals[p++] = g.gy
      goals[p++] = g.gz
      goals[p++] = g.drift
      goals[p++] = g.sweep
      goals[p++] = g.strike ?? -1
      goals[p++] = g.pinned || g.operation || (g.spearhead && war.objective[g.side] >= 0) ? 1 : 0
      goals[p++] = g.cruise ?? 1
    }
  }
  list(k) {
    const { m, id } = this
    return new Uint32Array(this.buffer, m.data(id, k), m.entries(id, k) * (k <= lanes ? words : 1))
  }
  queued() {
    return Array.from({ length: lanes }, (_, k) => unpack(this.list(k), [], []) || [])
  }
  scaleShots(xy, z) {
    for (let k = 0; k < lanes; k++) {
      const data = this.list(k)
      const f = new Float32Array(data.buffer, data.byteOffset, data.length)
      for (let i = 0; i < data.length; i += words) {
        f[i + 6] *= xy
        f[i + 7] *= xy
        f[i + 8] *= z
        f[i + 9] *= xy
        f[i + 10] *= xy
        f[i + 11] *= z
      }
    }
  }
  snapshot(n) {
    // Never structured-clone views of an entire WebAssembly heap. Only
    // deployed columns, active rounds and the last scan are persistent.
    const a = {}
    for (const key of Object.keys(this.a))
      a[key] = this.a[key].slice(0, n * (key === 'hp' ? 135 : 1))
    return {
      a,
      boxes: this.boxes.slice(0, n),
      queue: Array.from({ length: lanes }, (_, k) => this.list(k).slice()),
    }
  }
  restore(war, { a, boxes, queue }) {
    const { m, id } = this
    for (const [k, list] of queue.entries()) {
      if (!list.length) continue
      const data = Array.isArray(list) ? encode(list) : list
      const ptr = m.resize(id, k, data.length / words)
      new Uint32Array(m.memory.buffer, ptr, data.length).set(data)
    }
    this.bind()
    for (const [key, view] of Object.entries(a)) this.a[key]?.set(view)
    if (boxes) {
      this.boxes.set(boxes)
      m.reindex(id, war.n)
    } else m.scan(id, war.n)
    this.positions(war)
  }
  transit(w, start, end) {
    const ptr = this.m.transit(this.id, start, end, w.tick, homeGate, gateX)
    const delta = new Int32Array(this.buffer, ptr, 8)
    for (const side of [0, 1]) {
      for (let k = 0; k < 4; k++) w.traffic[side][k] += delta[4 * side + k]
      if (!w.keys[side] && delta[side * 4 + 3] > 0) {
        w.keys[side] = true
        w.record(systemNames[side * 2] + ' → Alpha Centauri · first jump', side)
      }
      if (w.firstArrival[side] < 0 && delta[side * 4 + 1] > 0) {
        w.firstArrival[side] = w.tick
        w.record('Arrival at ' + (side ? 'East' : 'West') + ' Gate', side)
      }
    }
  }
  physics(w, n, single = -1, scan = false, until = Infinity) {
    const { m, id, a } = this
    // Keep all fire involving the followed or selected vessel. A stable
    // subset of distant fire feeds the existing screen-space tracer budget.
    const sample =
      this.pending?.sample ??
      (w.effects === false ? 0 : Math.ceil((w.count[0] + w.count[1]) / 24000))
    if (!this.pending)
      m.begin(
        id,
        w.tick,
        w.seed,
        w.stance[0],
        w.stance[1],
        sample,
        w.subject ?? -1,
        w.selected ?? -1,
      )
    if (this.pending || Number.isFinite(until)) {
      const job = (this.pending ??= { n, sample, next: 0 })
      let seed
      do {
        const end = Math.min(job.next + 24576, job.n)
        seed = m.batch(id, job.next, end, job.n)
        job.next = end
      } while (job.next < job.n && performance.now() < until)
      this.bind()
      if (job.next < job.n) return false
      this.pending = null
      w.seed = seed >>> 0
    } else {
      w.seed = (single < 0 ? m.integrate(id, n) : m.steer(id, single, scan)) >>> 0
      this.bind()
    }
    for (let side = 0; side < 2; side++) {
      const lost = m.losses(id, side)
      w.damage[side] += m.damage(id, side)
      if (!lost) continue
      w.count[side] -= lost
      w.traffic[side][1] -= lost
      const flags = w.flagships[side]
      for (const flag of flags.length ? flags : [w.flag[side]]) {
        if (a.phase[flag] !== DEAD || a.hitAt[flag] !== w.tick) continue
        const report = w.record(
          'Command ship lost · ' + w.name(flag),
          side,
          sectorAt(a.x[flag], a.y[flag], a.z[flag]),
        )
        report.priority = !w.priorityTargets.includes(flag)
        report.camera = { kind: 'Loss', hero: flag }
      }
    }
    const firing = this.list(129)
    if (firing.length && w.contact < 0) {
      w.contact = w.tick
      w.record('Alpha Centauri · weapons free')
    }
    for (let k = 0; k < firing.length; k++) {
      const i = firing[k]
      const node = w.nodes[sectorAt(a.x[i], a.y[i], a.z[i])]
      if (node.first < 0) {
        node.first = w.tick
        w.record(node.name + ' · first contact', undefined, node.id)
      }
      node.last = w.tick
      node.volleys++
      // Report a strike on a flagship only when a bomber actually fires.
      // The visual tracer sample can omit the round at high fleet sizes.
      const side = a.side[i]
      if (
        !node.strikeReported[side] &&
        a.r[a.target[i]] > 245 &&
        w.templates[a.type[i]].bp.kind === 1 &&
        w.templates[a.type[i]].battery[a.gun[i] - 1]?.key === 'missile'
      ) {
        const mark = a.target[i]
        if (a.order[i] === 3 || w.wings[a.group[i]].strike === mark) {
          node.strikeReported[side] = true
          const report = w.record('Torpedo run on ' + w.name(mark), side, node.id)
          report.camera = { kind: 'Strike', hero: i, enemy: mark }
        }
      }
    }
    if (!sample) return
    unpack(this.list(128), w.cast, w.salvoPool)
    const hits = this.list(130)
    for (let k = 0; k < hits.length; k++) {
      const j = hits[k] >>> 2
      const hit = w.hitPool.pop() || {}
      hit.t = w.tick
      hit.type = visuals[hits[k] & 3]
      hit.x = a.x[j]
      hit.y = a.y[j]
      hit.z = a.z[j]
      hit.side = a.side[j]
      hit.id = j
      hit.size = a.r[j]
      hit.vx = a.vx[j]
      hit.vy = a.vy[j]
      hit.vz = a.vz[j]
      w.fx.push(hit)
    }
  }
}
