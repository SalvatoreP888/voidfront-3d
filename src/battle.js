import {
  stock,
  stats,
  roster,
  total,
  factions,
  weapons,
  connected,
  center,
  GW,
  validConfig,
} from './catalog.js'

export const DT = 1 / 60
const TAU = Math.PI * 2
const sq = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + ((a.z || 0) - (b.z || 0)) ** 2
const clamp = (x, min, max) => Math.min(max, Math.max(min, x))
const turn = (a, b, rate) => a + clamp(Math.atan2(Math.sin(b - a), Math.cos(b - a)), -rate, rate)
const bucket = (x, y) => Math.floor(x / 144) + Math.floor(y / 144) * 2048

export const fronts = ['West', 'Concord', 'East']
export function point(ship, index) {
  const x = ((index % GW) - 7) * ship.d.scale,
    y = (Math.floor(index / GW) - 4) * ship.d.scale
  return {
    z: ship.z,
    x: ship.x + x * Math.cos(ship.angle) - y * Math.sin(ship.angle),
    y: ship.y + x * Math.sin(ship.angle) + y * Math.cos(ship.angle),
  }
}
export function systems(s) {
  let drives = 0,
    cores = 0,
    bays = 0,
    repair = 0,
    shield = 0
  for (const i of s.d.items)
    if (s.hp[i] > 0) {
      switch (s.bp.grid[i]) {
        case 'drive':
          drives++
          break
        case 'core':
          cores++
          break
        case 'shield':
          shield++
          break
        case 'repair':
          repair++
          break
        case 'bay':
          bays++
      }
    }
  s.power = cores / s.d.cores
  s.engine = drives / s.d.drives
  s.bays = bays
  s.repair = repair
  s.maxShield = s.d.shield ? shield * (s.perk === 'Shield' ? 132 : 94) : 0
  s.shield = Math.min(s.shield, s.maxShield)
}
export class Battle {
  constructor(config) {
    if (!validConfig(config) || config.mode === 3)
      throw Error('Choose between 1 and 512 ships per side and a valid seed.')
    this.config = structuredClone(config)
    this.seed = config.seed
    this.tick = 0
    this.ships = []
    this.shots = []
    this.fx = []
    this.log = []
    this.orders = []
    this.result = null
    this.count = [0, 0]
    this.deployed = [0, 0]
    this.damage = [0, 0]
    this.score = [0, 0]
    this.flag = [null, null]
    this.stance = config.fleets.map((f) => f.stance)
    this.reserves = config.fleets.map((f) => f.waves)
    this.nodes = []
    this.cells = new Map()
    this.templates = []
    this.wide = config.mode === 1
    const size = Math.max(...config.fleets.map(total))
    this.span = this.wide ? 1320 : Math.max(800, Math.sqrt(size) * 77)
    this.height = this.wide ? 660 : Math.max(480, this.span * 0.76)
    if (this.wide)
      for (let j = 0; j < 21; j++)
        this.nodes.push({
          name: fronts[Math.floor(j / 7)] + ' ' + (1 + (j % 7)),
          x: ((j % 7) - 3) * 350,
          y: (Math.floor(j / 7) - 1) * 395,
          control: j % 7 === 0 ? -1 : j % 7 === 6 ? 1 : 0,
        })
    this.wings = []
    for (const [side, f] of config.fleets.entries()) {
      const list = roster(f).map(({ bp, count }) => ({ type: this.design(bp), count }))
      this.wings.push(this.design(stock(f.faction, 0)))
      list.sort((a, b) => this.templates[b.type].cost - this.templates[a.type].cost)
      let n = 0
      const ranks = Math.min(5, Math.ceil(total(f) / 122) + 1)
      const rankSize = Math.ceil(total(f) / ranks)
      const cols = Math.ceil(Math.sqrt(rankSize * 2.4))
      const pitch = Math.min(156, (this.height * 1.74) / cols)
      const decks = Math.ceil(rankSize / cols)
      for (const { type, count } of list)
        for (let j = 0; j < count; j++) {
          const rank = Math.floor(n / rankSize)
          const row = Math.floor((n % rankSize) / cols)
          const file = (n % rankSize) % cols
          const width = Math.min(cols, Math.min(rankSize, total(f) - rank * rankSize) - row * cols)
          const sign = side ? -1 : 1
          const dist = this.wide ? 1050 : this.span * 0.72
          let y = (file - (width - 1) * 0.5) * pitch
          let x = -dist + rank * pitch * 0.76
          if (f.formation === 0) x -= Math.abs(y) * 0.18
          if (f.formation === 2) y = y * 0.64 + (y > 0 ? 1 : -1) * this.height * 0.31
          const ship = this.spawn(
            side,
            type,
            x * sign + (this.rand() - 0.5) * 14,
            y + (this.rand() - 0.5) * 18,
          )
          ship.z = ship.laneZ =
            (row - (decks - 1) * 0.5 + ((rank % 2) - 0.5) * 0.42) * pitch + ship.z * 0.18
          if (n++ === 0) this.flag[side] = ship.id
        }
    }
    this.record('Fleets deployed')
  }
  design(bp) {
    const d = stats(bp)
    this.templates.push({
      ...d,
      bp,
      reach: d.guns.reduce((sum, i) => sum + weapons[bp.grid[i]][3], 0) / d.guns.length,
    })
    return this.templates.length - 1
  }
  rand() {
    this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0
    return this.seed / 4294967296
  }
  spawn(side, type, x, y) {
    const d = this.templates[type],
      bp = d.bp,
      ang = side ? Math.PI : 0
    const s = {
      type,
      id: this.ships.length,
      side,
      x,
      y,
      z: Math.sin(this.ships.length * 7.43) * Math.min(168, this.height * 0.21),
      vz: 0,
      az: 0,
      vx: 0,
      vy: 0,
      ax: 0,
      ay: 0,
      angle: ang,
      desired: ang,
      name: bp.name + ' ' + String(++this.deployed[side]).padStart(2, '0'),
      perk: factions[bp.faction].perk,
      hp: d.hp.map((v) => v),
      hull: d.hull,
      shield: d.shield,
      energy: 100,
      cd: d.guns.map(() => this.rand() * 1.4),
      phase: this.rand() * TAU,
      aim: null,
      retarget: 0,
      order: null,
      decision: 'Deploying',
      kills: 0,
      damage: 0,
      reserve: d.bays * 3,
      launch: this.tick + 480,
      fire: 0,
      hitAt: -500,
      born: this.tick,
      jumpReady: 0,
      dead: null,
      nextMount: 0,
      mount: 0,
      revision: 0,
    }
    // Blueprint references are shared and derived. Snapshots store their index only.
    s.laneY = y
    s.laneZ = s.z
    this.attach(s)
    systems(s)
    this.ships.push(s)
    this.count[side]++
    return s
  }
  attach(s) {
    const d = this.templates[s.type]
    Object.defineProperties(s, { d: { value: d }, bp: { value: d.bp } })
  }
  record(text, side) {
    this.log.unshift({ tick: this.tick, text, side })
    if (this.log.length > 100) this.log.pop()
  }
  effect(type, p, size, side, end) {
    if (this.effects === false) return
    this.fx.push({
      type,
      t: this.tick,
      x: p.x,
      y: p.y,
      z: p.z || 0,
      vx: p.vx || 0,
      vy: p.vy || 0,
      vz: p.vz || 0,
      id: p.id,
      size,
      side,
      end: end && { x: end.x, y: end.y, z: end.z || 0 },
    })
  }
  command(action, remember = true) {
    const { side, kind, value, ids } = action
    if (this.result) return
    if (remember) this.orders.push({ tick: this.tick, action: structuredClone(action) })
    if (kind === 'stance') {
      this.stance[side] = value
      return
    }
    if (kind === 'reserve') {
      this.reinforce(side)
      return
    }
    let slot = 0
    for (const id of ids) {
      const s = this.ships[id]
      if (!s || s.dead !== null) continue
      if (kind === 'jump') {
        if (!this.canJump(s) || this.nodes[value]?.control !== (s.side ? 1 : -1)) continue
        s.energy -= 35
        s.jumpReady = this.tick + 900
        s.order = { kind, value, arrive: this.tick + 120 }
        this.effect('warp', s, s.d.r * 1.5, s.side)
      } else if (kind === 'move' && ids.length > 1) {
        const cols = Math.ceil(Math.cbrt(ids.length * 2))
        const rows = Math.ceil(ids.length / (cols * cols))
        const width = Math.min(cols, ids.length)
        const levels = Math.min(cols, Math.ceil(ids.length / cols))
        const pitch = Math.min(128, (this.height * 0.92) / levels)
        const place = (v, n, index, bound) => {
          const edge = bound - ((n - 1) * pitch) / 2
          return clamp(v, -edge, edge) + (index - (n - 1) / 2) * pitch
        }
        s.order = {
          kind,
          value: {
            x: place(value.x, rows, Math.floor(slot / (cols * cols)), this.span),
            y: place(value.y, width, slot % cols, this.height),
            z: place(value.z || 0, levels, Math.floor(slot / cols) % cols, this.height * 0.55),
          },
        }
        slot++
      } else s.order = kind === 'auto' ? null : { kind, value }
      s.aim = null
      s.retarget = 0
    }
  }
  canJump(s) {
    return (
      this.wide &&
      s.dead === null &&
      s.energy >= 35 &&
      s.engine > 0 &&
      s.power > 0 &&
      this.tick >= s.jumpReady
    )
  }
  reinforce(side) {
    if (!this.reserves[side]) return
    this.reserves[side]--
    const sign = side ? -1 : 1
    const base = this.nodes
      .filter((n) => n.control * sign <= -1)
      .sort((a, b) => sign * (b.x - a.x))[0]
    const incoming = this.ships.filter((s) => s.side === side && s.born === 0).reverse()
    const count = Math.ceil(incoming.length * 0.3)
    for (let i = 0; i < count; i++) {
      const s = this.spawn(
        side,
        incoming[i].type,
        base?.x ?? -sign * this.span * 0.86,
        (base?.y || 0) + Math.sin(i * 4) * 160,
      )
      this.effect('warp', s, 30, side)
    }
    this.record(count + ' reinforcements arrived', side)
  }
  // Spatial index is rebuilt from the current tick, including after restore.
  index() {
    for (const a of this.cells.values()) a.length = 0
    for (const s of this.ships)
      if (s.dead === null) {
        const k = bucket(s.x, s.y)
        if (!this.cells.has(k)) this.cells.set(k, [])
        this.cells.get(k).push(s)
      }
  }
  // A broad-phase pair belongs to the lower ID. Apply one normal impulse
  // per contact and distribute overlap according to each surviving hull mass.
  contacts() {
    for (const s of this.ships) {
      if (s.dead !== null) continue
      const k = bucket(s.x, s.y)
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          const list = this.cells.get(k + i + j * 2048)
          if (!list) continue
          for (const o of list) {
            if (o.id <= s.id || o.dead !== null) continue
            const r = 0.67 * (s.d.r + o.d.r)
            let dx = s.x - o.x,
              dy = s.y - o.y,
              dz = s.z - o.z
            if (dx * dx + dy * dy + dz * dz >= r * r) continue
            if (dx === 0 && dy === 0 && dz === 0) dx = 0.01
            const d = Math.hypot(dx, dy, dz),
              share = o.hull / (s.hull + o.hull)
            dx /= d
            dy /= d
            dz /= d
            const closing = Math.min(
              0,
              (s.vx - o.vx) * dx + (s.vy - o.vy) * dy + (s.vz - o.vz) * dz,
            )
            const impulse = -1.18 * closing,
              overlap = (r - d) * 0.54
            s.vx += dx * impulse * share
            s.vy += dy * impulse * share
            o.vx -= dx * impulse * (1 - share)
            o.vy -= dy * impulse * (1 - share)
            s.x += dx * overlap * share
            s.y += dy * overlap * share
            o.x -= dx * overlap * (1 - share)
            o.y -= dy * overlap * (1 - share)
            s.vz += dz * impulse * share
            o.vz -= dz * impulse * (1 - share)
            s.z += dz * overlap * share
            o.z -= dz * overlap * (1 - share)
            if (closing < -130 && s.side !== o.side) this.effect('impact', s, 15, s.side)
          }
        }
    }
  }
  acquire(s) {
    let best = null,
      score = Infinity
    const at = bucket(s.x, s.y)
    const consider = (t) => {
      if (t.side === s.side || t.dead !== null) return
      let weight = sq(s, t) * (1 + (t.hull / t.d.hull) * 0.23)
      if (s.bp.kind === 1 && t.d.r > 30) weight *= 0.48
      if (this.config.mode === 2 && t.id === this.flag[t.side]) weight *= 0.36
      if (weight < score) {
        best = t
        score = weight
      }
    }
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++) {
        const list = this.cells.get(at + i + 2048 * j)
        if (list) for (const t of list) consider(t)
      }
    if (!best) for (const t of this.ships) consider(t)
    s.aim = best?.id ?? null
    s.retarget = this.tick + 80 + Math.floor(this.rand() * 35)
  }
  pilot(s, t) {
    const stance = this.stance[s.side]
    const sign = s.side ? -1 : 1
    const light = s.bp.kind < 2
    const fighter = s.bp.kind === 0
    const time = this.tick / 60
    const manual = s.order
    const range = s.d.reach * (fighter ? 0.67 : 0.83) * [1, 0.83, 1.1][stance]
    const speed = s.d.speed * (0.25 + 0.75 * s.power) * s.engine * (stance === 1 ? 1.1 : 1)
    const gap = Math.sqrt(sq(s, t))
    const ordered = manual?.kind === 'move' || manual?.kind === 'hold'
    let mark = null
    if (this.wide && !manual) {
      let best = Infinity
      for (const n of this.nodes) {
        if (n.control === -sign) continue
        const distance = sq(s, n) * (1 + 0.4 * Math.sin(s.phase + n.y))
        if (distance < best) {
          best = distance
          mark = n
        }
      }
      // Let the screen claim the station while the heavy guns cover it.
      if (!light && gap < s.d.range + 75 && this.count[s.side] > 3) mark = null
    }
    let x, y, z
    if (ordered) {
      const p = manual.value
      x = p.x
      y = p.y
      z = p.z || 0
      s.decision = manual.kind === 'hold' ? 'Holding position' : 'Moving to waypoint'
      if (manual.kind === 'move' && sq(s, p) < 24 ** 2) {
        s.laneY = y
        s.laneZ = z
        s.order = null
      }
    } else if (mark) {
      const angle = s.phase + time * 0.044
      x = mark.x - sign * (62 + Math.cos(angle) * 27)
      y = mark.y + Math.sin(angle) * 72
      z = Math.sin(s.phase * 7) * 42
      s.decision = 'Capturing ' + mark.name
    } else {
      const withdraw = !manual && s.hull < s.d.hull * [0.25, 0.1, 0.43][stance]
      const run = Math.sin(time * 0.45 + Math.floor(s.id / 5) * 2.3)
      const stand = withdraw ? range + 172 : range + (fighter ? run * 40 : 0)
      const tack = time * 0.147
      // Keep the original file, yielding laterally if the opposite line
      // breaks up. A surviving detachment can still close the final gap.
      const width = Math.max(44, stand * 0.46)
      const breakaway = fighter ? 57 * Math.cos(tack * 3.8 + s.phase) : 0
      const lane = s.laneY + sign * Math.sin(tack) * 142 + breakaway
      x = t.x - sign * stand * 0.93
      y = clamp(lane, t.y - width, t.y + width)
      z = clamp(s.laneZ + run * (fighter ? 44 : 8), t.z - width * 0.6, t.z + width * 0.6)
      s.decision = manual
        ? 'Focus fire'
        : withdraw
          ? 'Withdrawing'
          : gap > s.d.range
            ? 'Closing to range'
            : fighter
              ? 'Screening'
              : 'Firing broadside'
    }
    const dx = x - s.x,
      dy = y - s.y,
      dz = z - s.z
    const d = Math.hypot(dx, dy, dz)
    const throttle = ordered || mark ? 1 : 0.52 + 0.48 * clamp((d - 100) / 220, 0, 1)
    const gain = Math.min(
      ordered ? 1.28 : light ? 0.86 : 0.62,
      (speed * throttle) / Math.max(0.01, d),
    )
    let vx = dx * gain,
      vy = dy * gain,
      vz = dz * gain
    // Avoid a predicted close pass early, with the smaller ship giving way.
    const k = bucket(s.x, s.y)
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const list = this.cells.get(k + i + j * 2048)
        if (!list) continue
        for (const o of list) {
          if (s === o || o.dead !== null) continue
          const px = s.x - o.x + (s.vx - o.vx) * 0.5,
            py = s.y - o.y + (s.vy - o.vy) * 0.5,
            pz = s.z - o.z + (s.vz - o.vz) * 0.5
          const dd = px * px + py * py + pz * pz
          const hulls = s.d.r + o.d.r
          const clearance = hulls * 1.12 + (mark ? 53 : 91)
          if (dd >= clearance * clearance) continue
          const len = Math.sqrt(dd) || 0.01,
            push = ((clearance - len) * o.d.r * 1.72) / (hulls * len)
          vx += px * push
          vy += py * push
          vz += pz * push
        }
      }
    const limit = Math.min(1, speed / (Math.hypot(vx, vy, vz) || 1))
    s.ax = vx * limit
    s.ay = vy * limit
    s.az = vz * limit
    if (Math.abs(vx) + Math.abs(vy) > 6) s.desired = Math.atan2(vy, vx)
  }
  fire(s, t, gun, k, distance) {
    const type = s.bp.grid[gun],
      [, power, delay, range, speed] = weapons[type]
    if (distance > range + t.d.r || s.energy < delay * 4) return
    const from = point(s, gun)
    const damage = power * (s.perk === 'Gunnery' ? 1.18 : 1) * (s.d.scale === 4 ? 0.48 : 1)
    // Heavy mounts take longer to re-lay on a crossing fighter. Dedicated
    // scatterguns retain their close-defense cadence.
    const track = t.bp.kind === 0 && s.d.r > 24 && type !== 'flak' ? 1.52 : 1
    s.nextMount = this.tick + Math.round(track * 11)
    s.mount = (k + 1) % s.d.guns.length
    s.cd[k] = delay * track * (1.58 + 0.26 * this.rand())
    s.energy -= delay * 4
    if (type === 'rail' || type === 'gun') {
      const kick = (damage * 40) / s.hull
      s.vx -= ((t.x - s.x) * kick) / (distance || 1)
      s.vy -= ((t.y - s.y) * kick) / (distance || 1)
      s.vz -= ((t.z - s.z) * kick) / (distance || 1)
    }
    if (!speed) {
      this.effect('beam', from, 2, s.side, t)
      this.hit(t, s, damage, type, from)
      if (type === 'arc') {
        const next = this.ships.find(
          (o) => o.side !== s.side && o !== t && o.dead === null && sq(o, t) < 140 ** 2,
        )
        if (next) {
          this.hit(next, s, damage * 0.62, type, t)
          this.effect('beam', t, 1, s.side, next)
        }
      }
      return
    }
    const lead = Math.min(1, distance / speed)
    const dir = Math.atan2(t.y - from.y + t.vy * lead, t.x - from.x + t.vx * lead)
    this.effect('flash', from, 5, s.side)
    const burst = type === 'flak' ? 3 : 1
    for (let i = 0; i < burst; i++) {
      const angle = dir + (this.rand() - 0.5) * (burst === 3 ? 0.18 : 0.036)
      this.shots.push({
        x: from.x,
        y: from.y,
        z: from.z,
        slope: (t.z - s.z + t.vz * lead) / Math.max(1, distance),
        angle,
        speed,
        life: (range + 80) / speed,
        type,
        owner: s.id,
        target: t.id,
        damage,
      })
    }
  }
  updateShip(s) {
    if (this.tick % 30 === s.id % 30) {
      if (!s.power) {
        this.hit(s, null, 9, 'failure', s)
        if (s.dead !== null) return
      }
      if (s.fire > 0) {
        s.fire--
        this.hit(s, null, 4, 'failure', s)
        if (s.dead !== null) return
      }
      if (s.repair && s.power && s.energy > 15) {
        const i = s.d.items.find((i) => s.hp[i] > 0 && s.hp[i] < s.d.hp[i])
        if (i !== undefined) {
          const n = Math.min(3 * s.repair, s.d.hp[i] - s.hp[i])
          s.hp[i] += n
          s.hull += n
          s.energy -= n
        }
      }
    }
    if (s.order?.kind === 'jump') {
      const n = this.nodes[s.order.value]
      if (!s.power || !s.engine || n.control !== (s.side ? 1 : -1)) {
        s.order = null
        this.record(s.name + ' jump interrupted', s.side)
      } else if (this.tick < s.order.arrive) {
        s.decision = 'Charging jump to ' + n.name
        s.vx *= 0.96
        s.vy *= 0.96
        s.vz *= 0.96
        s.z += s.vz * DT
        s.x += s.vx * DT
        s.y += s.vy * DT
        return
      } else {
        this.effect('warp', s, s.d.r * 2, s.side)
        s.x = n.x + Math.cos(s.phase) * 60
        s.y = n.y + Math.sin(s.phase) * 60
        s.laneY = s.y
        s.laneZ = 0
        s.vx = s.vy = s.ax = s.ay = s.vz = s.az = s.z = 0
        s.aim = null
        this.effect('warp', s, Math.max(35, s.d.r * 2), s.side)
        this.record(s.name + ' arrived at ' + n.name, s.side)
        s.order = null
        return
      }
    }
    if (s.reserve && s.bays && s.power && s.launch <= this.tick && s.energy >= 15) {
      s.reserve--
      s.energy -= 15
      s.launch = this.tick + Math.ceil(540 / s.bays)
      const wing = this.spawn(s.side, this.wings[s.side], s.x, s.y)
      const beam = s.reserve % 2 ? 1 : -1
      wing.z = s.z - s.d.r
      wing.laneY = s.laneY + beam * (113 + (s.reserve % 3) * 89)
      wing.laneZ = s.laneZ - 86
      wing.vy = beam * 76
      this.effect('warp', wing, 24, s.side)
    }
    s.energy = Math.min(
      100,
      s.energy + DT * (s.perk === 'Power' ? 1.4 : 1) * s.power * (7 + 4 * s.d.cores),
    )
    if (this.tick - s.hitAt > 250 && s.shield < s.maxShield && s.energy > 10) {
      const amount = Math.min(s.maxShield - s.shield, s.maxShield * 0.029 * DT * s.power)
      s.shield += amount
      s.energy -= amount * 0.3
    }
    if (s.order?.kind === 'attack') {
      const focus = this.ships[s.order.value.id]
      if (focus && focus.dead === null) s.aim = focus.id
      else {
        s.order = null
        s.aim = null
      }
    }
    if (
      s.aim === null ||
      this.ships[s.aim].dead !== null ||
      (s.retarget <= this.tick && s.order?.kind !== 'attack')
    )
      this.acquire(s)
    const t = this.ships[s.aim]
    if (!t) return
    if ((this.tick + s.id) % 6 === 0 || this.tick === 1) this.pilot(s, t)
    const response = Math.min(0.095, (DT * 76) / (s.d.r + 12))
    s.vx += (s.ax - s.vx) * response
    s.vy += (s.ay - s.vy) * response
    s.vz += (s.az - s.vz) * response
    s.z = clamp(s.z + s.vz * DT, -this.height * 0.55, this.height * 0.55)
    s.x = clamp(s.x + s.vx * DT, -this.span, this.span)
    s.y = clamp(s.y + s.vy * DT, -this.height, this.height)
    s.angle = turn(s.angle, s.desired, DT * (0.4 + 56 / s.d.r) * s.engine)
    const distance = Math.sqrt(sq(s, t))
    const guns = s.d.guns
    for (let k = 0; k < guns.length; k++) if (s.cd[k] > 0) s.cd[k] -= DT
    if (this.tick < s.nextMount || t.dead !== null) return
    for (let i = 0; i < guns.length && this.tick >= s.nextMount; i++) {
      const k = (s.mount + i) % guns.length
      if (s.hp[guns[k]] > 0 && s.cd[k] <= 0) this.fire(s, t, guns[k], k, distance)
    }
  }
  projectile(p) {
    const s = this.ships[p.owner],
      t = this.ships[p.target]
    if ((p.type === 'missile' || p.type === 'lens') && t.dead === null) {
      p.slope += clamp((t.z - p.z) / Math.max(1, Math.sqrt(sq(t, p))) - p.slope, -0.044, 0.044)
      p.angle = turn(p.angle, Math.atan2(t.y - p.y, t.x - p.x), DT * (p.type === 'lens' ? 4 : 2))
    }
    const horizontal = Math.sqrt(Math.max(0, 1 - p.slope ** 2))
    const vx = Math.cos(p.angle) * p.speed * horizontal * DT,
      vy = Math.sin(p.angle) * p.speed * horizontal * DT,
      vz = clamp(p.slope, -1, 1) * p.speed * DT
    // Sweep the entire segment so fast slugs cannot skip a small fighter.
    const at = bucket(p.x, p.y)
    let first,
      along = Infinity
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const list = this.cells.get(at + i + j * 2048)
        if (!list) continue
        for (const o of list) {
          if (o.side === s.side || o.dead !== null) continue
          const dx = o.x - p.x,
            dy = o.y - p.y,
            dz = o.z - p.z,
            r = o.d.r * (o.shield > 0 ? 1 : 0.79)
          if (Math.abs(dx) > r + 16 || Math.abs(dy) > r + 16) continue
          const a = clamp((dx * vx + dy * vy + dz * vz) / (vx * vx + vy * vy + vz * vz), 0, 1)
          if (a < along && (dx - a * vx) ** 2 + (dy - a * vy) ** 2 + (dz - a * vz) ** 2 <= r * r) {
            first = o
            along = a
          }
        }
      }
    if (first) {
      this.hit(first, s, p.damage, p.type, p)
      return false
    }
    p.x += vx
    p.y += vy
    p.z += vz
    p.life -= DT
    return p.life > 0
  }
  hit(t, s, amount, type, from) {
    if (t.dead !== null) return
    const harm = (n) => {
      if (s) {
        s.damage += n
        this.damage[s.side] += n
      }
    }
    t.hitAt = this.tick
    if (t.shield > 0 && type !== 'failure') {
      const factor = type === 'ion' ? 3 : 1,
        take = Math.min(t.shield, amount * factor)
      t.shield -= take
      amount -= take / factor
      harm(take)
      this.effect('shield', t, t.d.r, t.side)
      if (amount <= 0.001) return
    }
    const priority = s?.order?.value?.system
    const dir = Math.atan2(from.y - t.y, from.x - t.x) - t.angle
    const x = 7 + (Math.cos(dir) * t.d.r) / t.d.scale,
      y = 4 + (Math.sin(dir) * t.d.r) / t.d.scale
    let target = center,
      best = Infinity
    for (const i of t.d.items)
      if (t.hp[i] > 0) {
        const key = t.bp.grid[i]
        const weight =
          (x - (i % GW)) ** 2 +
          (y - Math.floor(i / GW)) ** 2 +
          this.rand() * 2 -
          (priority && (priority === key || (priority === 'guns' && weapons[key])) ? 18 : 0)
        if (weight < best) {
          best = weight
          target = i
        }
      }
    if (type === 'plasma' || type === 'acid') t.fire = Math.max(t.fire, type === 'acid' ? 5 : 3)
    const p = point(t, target)
    this.effect('impact', p, 6, t.side)
    const lost = Math.min(t.hp[target], amount)
    harm(lost)
    t.hp[target] -= lost
    t.hull -= lost
    if (t.hp[target] <= 0) {
      t.revision++
      const attached = connected(t.bp.grid, t.hp)
      for (const i of t.d.items)
        if (t.hp[i] > 0 && !attached.has(i)) {
          t.hull -= t.hp[i]
          harm(t.hp[i])
          t.hp[i] = 0
          this.effect('debris', point(t, i), 8, t.side)
        }
      systems(t)
      if (amount > lost && target !== center) {
        const internal = Math.min(t.hp[center], (amount - lost) * (type === 'rail' ? 1 : 0.5))
        t.hp[center] -= internal
        t.hull -= internal
        harm(internal)
      }
      if (t.hp[center] <= 0 || t.hull < t.d.hull * 0.13) {
        t.dead = this.tick
        this.count[t.side]--
        if (s) s.kills++
        this.effect('blast', t, t.d.r, t.side)
        this.record(t.name + (s ? ' destroyed by ' + s.name : ' lost to internal damage'), t.side)
      }
    }
  }
  strategic() {
    for (const n of this.nodes) {
      let balance = 0
      for (const s of this.ships)
        if (s.dead === null && sq(n, s) < 122 ** 2) balance += s.side ? 1 : -1
      const before = n.control
      n.control = clamp(n.control + clamp(balance, -3, 3) * 0.11, -1, 1)
      if (Math.abs(n.control) === 1) {
        const side = Number(n.control > 0)
        if (n.control !== before) this.record(n.name + ' secured', side)
        this.score[side]++
      }
    }
  }
  finish(winner, reason) {
    this.result = { winner, reason, tick: this.tick }
    this.record(reason, winner)
  }
  step() {
    if (this.result) return
    this.tick++
    this.index()
    this.contacts()
    let jumped = false
    for (const s of this.ships)
      if (s.dead === null) {
        if (s.order?.arrive === this.tick) jumped = true
        this.updateShip(s)
      }
    if (jumped) this.index()
    let n = 0
    for (const p of this.shots) if (this.projectile(p)) this.shots[n++] = p
    this.shots.length = n
    if (this.effects !== false) this.fx = this.fx.filter((e) => this.tick - e.t < 90)
    if (this.tick % 60 === 0) this.strategic()
    const dead = [false, false]
    for (const side of [0, 1]) {
      if (this.reserves[side] && (!this.count[side] || this.tick % 1800 === 0)) this.reinforce(side)
      dead[side] =
        this.config.mode === 2 ? this.ships[this.flag[side]].dead !== null : !this.count[side]
    }
    if (dead[0] || dead[1])
      this.finish(
        dead[0] === dead[1] ? null : Number(dead[0]),
        this.config.mode === 2 ? 'Flagship destroyed' : 'Fleet eliminated',
      )
    else if (Math.max(...this.score) >= 850 || this.tick >= 60 * 180) {
      const scores = this.wide ? this.score : [0, 0]
      if (!this.wide)
        for (const s of this.ships)
          if (s.dead === null) scores[s.side] += Math.round(s.hull + s.shield)
      this.finish(
        scores[0] === scores[1] ? null : Number(scores[1] > scores[0]),
        this.wide ? 'Territory score' : 'Time limit · surviving strength',
      )
    }
  }
  snapshot() {
    const { templates, cells, fx, ...state } = this
    return structuredClone(state)
  }
  static restore(data) {
    const battle = new Battle(data.config)
    Object.assign(battle, structuredClone(data))
    for (const s of battle.ships) {
      s.z ??= 0
      s.vz ??= 0
      s.az ??= 0
      s.nextMount ??= 0
      s.mount ??= 0
      s.laneY ??= s.y
      s.laneZ ??= s.z
      battle.attach(s)
    }
    for (const shot of battle.shots) {
      shot.z ??= 0
      shot.slope ??= 0
    }
    return battle
  }
}
