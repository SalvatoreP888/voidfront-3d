import { dispatch, release, resetOperations, countMember, trackOperations } from './operations.js'
import { attackSlot, formRanks, wingSize } from './formation.js'
import { remember } from './journal.js'
import { Engine } from './engine.js'
import { factions, roster, stats, stock, total, validConfig, weapons } from '../catalog.js'
import {
  bases,
  cruiseSpeed,
  warBounds,
  DEAD,
  LIVE,
  MUSTER,
  phases,
  SPOOL,
  systemNames,
} from './theater.js'
import {
  fronts,
  supplyBlock,
  assignWing,
  post,
  plan,
  advance,
  survey,
  redeploy,
  redirect,
  priority,
  positions,
} from './fronts.js'

// A fixed 20 Hz physics clock. Both game modes use the same 60 Hz order timestamps.
const HZ = 20
export const WAR_DT = 1 / HZ
const stride = 60 / HZ
// Each bearing is occupied by one ship from the roster. Longitudinal,
// lateral and vertical offsets keep the command deck's approach clear.
const escortScreen = [
  [390, -250, -40],
  [280, -582, -230],
  [-550, -790, -260],
  [42, -400, 35],
  [640, -719, -33],
  [1050, -720, -300],
  [-760, -1230, 38],
  [780, -263, -159],
  [450, 280, 66],
  [194, -154, -70],
  [710, 130, -140],
  [1270, 75, 175],
  [-510, -370, -120],
  [-240, -516, -300],
  [612, 42, 83],
  [328, -320, 34],
]
function design(bp) {
  const d = stats(bp)
  const perk = factions[bp.faction].perk
  // Directors and larger mounts give the heavy line reach over its screen.
  const reach = [2.82, 3.24, 3.45, 3.6, 3.72, 3.84, 3.65, 3.84, 3.84, 3.76][bp.kind]
  const guns = d.guns.map((i) => {
    const key = bp.grid[i]
    const [, damage, delay, range, speed] = weapons[key]
    // A war salvo represents one whole burst. Spore pods rely on a heavier
    // payload and faster launch to reach a maneuvering target across the front.
    // They still travel more slowly and have less range than kinetic fire.
    const payload = key === 'flak' ? 3 : key === 'acid' ? 2.38 : 1
    return {
      i,
      key,
      damage: damage * (perk === 'Gunnery' ? 1.18 : 1) * payload,
      delay,
      range: range * reach * (key === 'acid' ? 1.07 : 1),
      speed: speed * 3.5 * (key === 'acid' ? 1.4 : 1),
    }
  })
  const recharge = d.cores * (perk === 'Power' ? 1.4 : 1)
  const parts = new Uint8Array(135)
  const priority = [[], d.guns, [], [], []]
  for (const i of d.items) {
    const k = bp.grid[i]
    const f = ['', '', 'drive', 'core', 'shield'].indexOf(k)
    if (f >= 2) priority[f].push(i)
    if (k !== 'bridge') priority[0].push(i)
    parts[i] = Math.round(d.hp[i] * 2)
  }
  // Hits enter through exposed panels. Batteries fail as their individual sockets burn out.
  const distance = (i) => ((i % 15) - 7) ** 2 + (Math.floor(i / 15) - 4) ** 2
  priority[0].sort((a, b) => distance(b) - distance(a))
  priority[0].push(67)
  return {
    ...d,
    bp,
    parts,
    recharge,
    priority,
    battery: guns,
    range: Math.max(...guns.map((g) => g.range), 0),
    thrust: d.speed * 2.28,
  }
}
export { WING_SIZE } from './formation.js'
export class War {
  constructor(config) {
    if (!validConfig(config) || config.mode !== 3) throw new Error('Invalid war roster')
    this.config = structuredClone(config)
    this.war = true
    this.flightVersion = 2
    this.stepSize = WAR_DT
    this.wide = false
    ;[this.span, this.height, this.depth] = warBounds
    this.seed = config.seed || 47001
    this.tick = 0
    this.n = 0
    this.deployed = [0, 0]
    this.count = [0, 0]
    this.damage = [0, 0]
    this.score = [0, 0]
    this.hold = [0, 0]
    this.traffic = [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]
    this.flag = [0, 0]
    this.reserves = config.fleets.map((f) => f.waves)
    this.stance = config.fleets.map((f) => f.stance)
    this.objective = [-1, -1]
    this.keys = [false, false]
    this.orders = []
    this.log = []
    this.events = []
    this.timeline = []
    this.fx = []
    this.contact = -1
    this.firstArrival = [-1, -1]
    this.result = null
    this.nodes = fronts()
    this.wings = []
    this.arriving = []
    this.wingCount = [0, 0]
    this.operations = []
    this.priorityTargets = []
    this.transfers = [0, 0]
    this.lastReport = [0, 0]
    this.templates = []
    this.types = config.fleets.map((f) =>
      roster(f).map(({ bp, count }) => ({ type: this.templates.push(design(bp)) - 1, count })),
    )
    this.fighter = config.fleets.map((f) => this.templates.push(design(stock(f.faction, 0))) - 1)
    this.strength = config.fleets.map((f) => total(f))
    this.waves = this.strength.map((n) => Math.ceil(n * 0.12))
    this.nextWave = [30 * 60, 30 * 60]
    const planned = this.strength.map((n, i) => n + this.reserves[i] * this.waves[i])
    // Bound carrier growth even for deliberately pathological all-carrier setups.
    this.bayLimit = planned.map((n) => Math.min(12500, Math.max(16, Math.ceil(n * 0.35))))
    this.capacity = planned[0] + planned[1] + this.bayLimit[0] + this.bayLimit[1]
    this.engine = new Engine(this, cruiseSpeed)
    this.a = this.engine.a
    this.origin = [0, 0]
    this.cast = []
    this.salvoPool = []
    this.hitPool = []
    this.deploy(0, true)
    this.deploy(1, true)
    this.census()
    remember(this)
  }
  get queue() {
    return this.engine.queued()
  }
  rand() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0
    return this.seed / 4294967296
  }
  record(text, side, sector) {
    const event = { tick: this.tick, text, side, sector }
    this.log.unshift(event)
    this.events.push(event)
    if (this.log.length > 120) this.log.pop()
    return event
  }
  create(side, type) {
    const i = this.n++,
      a = this.a,
      d = this.templates[type]
    a.side[i] = side
    a.type[i] = type
    a.system[i] = side * 2
    this.traffic[side][side * 2]++
    a.target[i] = -1
    a.energy[i] = 100
    a.r[i] = d.r
    a.speed[i] = d.thrust
    a.hull[i] = d.hull
    a.shield[i] = d.shield
    a.hitAt[i] = a.fireAt[i] = -10000
    a.nextBay[i] = d.bays * 3
    a.serial[i] = ++this.deployed[side]
    this.count[side]++
    return i
  }
  deploy(side, initial = false) {
    if (!initial && !this.reserves[side]) return
    const f = this.config.fleets[side],
      a = this.a,
      sign = 1 - 2 * side
    const types = this.types[side]
    let manifest = []
    if (initial) {
      for (const { type, count } of types) for (let i = 0; i < count; i++) manifest.push(type)
      const best = types.reduce((a, b) => {
        const weight = (o) =>
          this.templates[o.type].cost + (this.templates[o.type].bp.kind === 7 ? 10000 : 0)
        return weight(a) >= weight(b) ? a : b
      })
      const pos = manifest.indexOf(best.type)
      ;[manifest[0], manifest[pos]] = [manifest[pos], manifest[0]]
      this.flag[side] = this.n
    } else {
      this.reserves[side]--
      this.nextWave[side] = this.tick + 30 * 60
      for (let j = 0; j < this.waves[side]; j++) {
        let m = Math.floor(this.rand() * this.strength[side])
        for (const { type, count } of types) {
          m -= count
          if (m < 0) {
            manifest.push(type)
            break
          }
        }
      }
    }
    // Interleave classes and split them into real three-dimensional task groups.
    for (let i = manifest.length - 1; i > 1; i--) {
      const k = 1 + Math.floor(this.rand() * i)
      ;[manifest[i], manifest[k]] = [manifest[k], manifest[i]]
    }
    const depth = Math.max(2, Math.ceil(Math.cbrt(manifest.length) * 0.78))
    const rows = Math.max(2, Math.ceil(Math.sqrt((manifest.length / depth) * 3.6)))
    const decks = Math.ceil(manifest.length / (depth * rows))
    const pitch = Math.min(253, Math.max(132, 17100 / rows))
    const start = this.n
    const size = wingSize(this.strength[side])
    if (initial && size >= 26) {
      // A few larger hulls take picket duty in the first group. This only
      // permutes the manifest. No extra command escorts are spawned.
      for (const index of [2, 3, 6, 9, 11, 13, 15]) {
        const other = manifest.findIndex(
          (type, j) => j >= escortScreen.length + 1 && this.templates[type].bp.kind >= 4,
        )
        if (other < 0) break
        ;[manifest[index], manifest[other]] = [manifest[other], manifest[index]]
      }
    }
    const sites = plan(this, side, Math.ceil(manifest.length / size), initial)
    const groups = sites.map((id) => assignWing(this, side, id))
    const yards = bases[side * 2].filter(([name]) => !name.includes('Gate'))
    for (let j = 0; j < manifest.length; j++) {
      const i = this.create(side, manifest[j])
      const wing = Math.floor(j / size)
      const u = j % depth,
        v = Math.floor(j / depth) % rows,
        w = Math.floor(j / (depth * rows))
      const lateral = (v - (rows - 1) / 2) * pitch
      const vertical = (w - (decks - 1) / 2) * pitch
      const jitter = () => pitch * (this.rand() - 0.5) * 0.28
      const along =
        -u * pitch + (f.formation === 0 ? -0.35 : f.formation === 1 ? 0 : 0.32) * Math.abs(lateral)
      a.rallyX[i] = sign * (along + jitter())
      a.rallyY[i] = lateral + jitter()
      a.rallyZ[i] = vertical + jitter()
      a.group[i] = groups[wing]
      const yard = yards[wing % yards.length]
      a.x[i] = a.startX[i] = yard[1] + jitter() * 73
      a.y[i] = a.startY[i] = yard[2] + jitter() * 75
      a.z[i] = a.startZ[i] = yard[3] + jitter() * 51
      if (j === 0 && initial) {
        a.rallyX[i] = -sign * pitch * 2
        a.rallyY[i] = 0
        a.rallyZ[i] = decks * pitch * 0.5 + 295
        a.x[i] = a.startX[i] = sign * -62400
        a.y[i] = a.startY[i] = 16760
        a.z[i] = a.startZ[i] = 2040
      }
      a.vx[i] = sign * 125
      a.origin[i] = this.tick
      a.wing[i] = start + wing * size
      a.leave[i] =
        this.tick +
        Math.round(60 * ((initial ? 8.4 : 6.6) + this.rand() * 0.55 + (wing % 19) * 0.126))
      a.enter[i] = a.leave[i] + Math.round((3.8 + this.rand() * 0.85) * 60)
      a.ready[i] = a.enter[i] + 56 + Math.floor(this.rand() * 34)
      // A flight of actual escorts jumps with the command ship. Stagger
      // pairs behind the bridge and screen the bow at different altitudes.
      if (initial && size >= 26 && j < Math.min(size, 43)) {
        a.escort[i] = 1
        if (j === 0) continue
        const pair = (j - 1) >> 1
        const row = (pair % 7) + 1
        const tier = Math.floor(pair / 7)
        const mark = escortScreen[j - 1]
        const lateral = mark?.[1] ?? (j % 2 ? 1 : -1) * (125 + row * 116 + tier * 71)
        const along = sign * (mark?.[0] ?? (tier === 1 ? 1 : -1) * (145 + row * 161) - tier * 124)
        const vertical = mark?.[2] ?? (tier - 1) * (83 + row * 77) + Math.sin(j * 1.5) * 70
        a.x[i] = a.startX[i] = a.startX[start] + along + jitter()
        a.y[i] = a.startY[i] = a.startY[start] + lateral + jitter()
        a.z[i] = a.startZ[i] = a.startZ[start] + vertical + jitter()
        a.rallyX[i] = a.rallyX[start] + along * 0.81
        a.rallyY[i] = a.rallyY[start] + lateral * 0.94
        a.rallyZ[i] = a.rallyZ[start] + vertical * 0.83
        a.ready[i] += a.enter[start] - a.enter[i]
        a.leave[i] = a.leave[start]
        a.enter[i] = a.enter[start]
      }
    }
    for (let i = start; i < this.n; i += size) formRanks(this, i, Math.min(i + size, this.n))
    this.arriving.push({ start, end: this.n, until: this.tick + 21 * 60 })
    positions(this)
    this.origin[side] = this.tick
    this.record(
      systemNames[side * 2] +
        ' · ' +
        manifest.length.toLocaleString('en-US') +
        (initial ? ' ships assembling' : ' reinforcements mustering'),
      side,
    )
  }
  // Only living, emerged actors are searchable. Ships charging or crossing the
  // interstellar route cannot see targets, shoot, capture, or receive damage.
  spatial() {
    this.engine.m.scan(this.engine.id, this.n)
  }
  separate(step) {
    this.engine.m.separate(this.engine.id, this.n, step)
  }
  choose(i) {
    return this.engine.m.choose(this.engine.id, i, this.tick)
  }
  transfer(i, system) {
    const a = this.a,
      traffic = this.traffic[a.side[i]]
    traffic[Math.min(3, a.system[i])]--
    traffic[Math.min(3, system)]++
    a.system[i] = system
  }
  journey(i) {
    this.engine.transit(this, i, i + 1)
  }
  steer(i, takeScan) {
    this.engine.physics(this, this.n, i, takeScan)
  }
  systems(i, d, key) {
    const a = this.a
    let count = 0
    for (const j of d.items)
      if (d.bp.grid[j] === key && (!a.initialized[i] || a.hp[i * 135 + j])) count++
    return count
  }
  service(i) {
    const a = this.a,
      d = this.templates[a.type[i]],
      side = a.side[i]
    const reactor = a.initialized[i] ? this.systems(i, d, 'core') / d.cores : 1
    a.energy[i] = Math.min(100, a.energy[i] + reactor * d.recharge * 7)
    if (reactor && this.tick - a.hitAt[i] >= 240 && d.shield > 0) {
      const max = (d.shield * this.systems(i, d, 'shield')) / d.priority[4].length
      a.shield[i] = Math.min(max, a.shield[i] + d.shield * 0.04)
    }
    if (d.repair && a.initialized[i] && reactor && this.systems(i, d, 'repair')) {
      for (const k of d.items) {
        const index = i * 135 + k
        if (!a.hp[index] || a.hp[index] === d.parts[k]) continue
        const amount = Math.min(d.parts[k] - a.hp[index], d.repair * 7)
        a.hp[index] += amount
        a.hull[i] += amount / 2
        break
      }
    }
    if (
      a.nextBay[i] &&
      this.bayLimit[side] &&
      reactor &&
      this.tick - a.enter[i] > 360 &&
      (Math.floor(this.tick / 60) + i) % 3 === 0 &&
      this.systems(i, d, 'bay')
    ) {
      this.bayLimit[side]--
      a.nextBay[i]--
      const j = this.create(side, this.fighter[side])
      // Clear the hangar on alternating beams. Each launched flight has
      // its own picket station ahead of its parent, including later waves.
      const launch = d.bays * 3 - a.nextBay[i] - 1
      const beam = launch % 2 ? 1 : -1
      const tier = Math.floor(launch / 2)
      a.x[j] = a.x[i]
      a.y[j] = a.y[i] + beam * (a.r[i] + 24)
      a.z[j] = a.z[i] - a.r[i] * 0.6
      a.vx[j] = a.vx[i]
      a.vy[j] = a.vy[i] + beam * 115
      a.vz[j] = a.vz[i] - 72
      a.phase[j] = LIVE
      this.transfer(j, 1)
      a.wing[j] = a.wing[i]
      a.group[j] = a.group[i]
      a.slotX[j] = (1 - 2 * side) * (236 - (tier % 2) * 131)
      a.slotY[j] = a.slotY[i] + beam * (175 + (tier % 3) * 168)
      a.slotZ[j] = a.slotZ[i] - 184 + (tier % 4) * 136
      a.enter[j] = this.tick
    }
  }
  census(moveFront = false) {
    resetOperations(this)
    survey(this, countMember)
    trackOperations(this)
    if (moveFront) advance(this)
    positions(this)
  }
  strategic() {
    // A gate on the far bank is only claimable via a connected route through Concord.
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i]
      let pressure = (n.b - n.a) / Math.max(1, n.a + n.b)
      if (Math.abs(pressure) < 0.045) pressure = 0
      if (pressure && supplyBlock(this.nodes, Number(pressure > 0), i) >= 0) pressure = 0
      n.control = Math.max(-1, Math.min(1, n.control + pressure * 0.16))
      const owner = Math.abs(n.control) === 1 ? n.control : n.control * n.owner > 0 ? n.owner : 0
      if (owner !== n.owner) {
        n.owner = owner
        this.record(
          n.name + (owner ? ' secured' : ' contested'),
          owner ? (owner + 1) / 2 : undefined,
          n.id,
        )
      }
      if (owner) this.score[(owner + 1) / 2] += i === 1 ? 3 : 1
    }
    for (let s = 0; s < 2; s++) {
      this.hold[s] = this.nodes.slice(0, 3).every((n) => n.owner === 2 * s - 1)
        ? this.hold[s] + 1
        : 0
      if (this.hold[s] >= 10) {
        this.finish(s, 'All three Centauri strongholds held')
        return
      }
    }
    if (this.tick >= 60 * 210) {
      const margin = this.score[1] - this.score[0] || this.count[1] - this.count[0]
      this.finish(margin ? Number(margin > 0) : null, 'Centauri control at ceasefire')
    }
  }
  carrierCount(side, delta) {
    this.deployed[side] += delta
    this.count[side] += delta
    this.traffic[side][1] += delta
  }
  step(until = Infinity) {
    if (this.result) return
    this.tick += stride
    const a = this.a,
      step = this.tick / stride,
      second = step % HZ === 0
    // Only the flight pass can yield. Reserve launches, servicing, damage,
    // control and the journal run exactly once per tick, in their usual order.
    const arrived = this.firstArrival[0] >= 0 || this.firstArrival[1] >= 0
    const moves = this.n
    const seed = this.seed
    const job = this.engine.pending
    if (!job) {
      // Ships spend 0.9 seconds emerging before they are targetable.
      if (arrived && step % 3 === 0) {
        this.spatial()
        this.separate(step)
      }
      for (const group of this.arriving) this.engine.transit(this, group.start, group.end)
      while (this.arriving.length && this.arriving[0].until <= this.tick) this.arriving.shift()
      if (arrived)
        for (let i = step % HZ; i < moves; i += HZ) if (a.phase[i] === LIVE) this.service(i)
    }
    if (arrived && this.engine.physics(this, moves, -1, false, until) === false) {
      // Servicing can launch carrier fighters. Publish those actors and the
      // updated counters only with the corresponding completed flight frame.
      if (this.n > moves) {
        this.engine.pending.launched = this.n
        for (let i = moves; i < this.n; i++) this.carrierCount(a.side[i], -1)
        this.n = moves
      }
      this.seed = seed
      this.tick -= stride
      return false
    }
    if (job?.launched) {
      for (let i = moves; i < job.launched; i++) this.carrierCount(a.side[i], 1)
      this.n = job.launched
    }
    // Report only targets explicitly designated by a player. Consult live
    // state, not the renderer's distance-culled effects or the current camera.
    for (let k = this.priorityTargets.length - 1; k >= 0; k--) {
      const id = this.priorityTargets[k]
      if (a.phase[id] !== DEAD) continue
      this.priorityTargets.splice(k, 1)
      const report = this.record(
        'Priority target destroyed · ' + this.ship(id).name,
        1 - a.side[id],
        this.wings[a.group[id]].site,
      )
      report.priority = true
    }
    if (step % 5 === 0) {
      const now = this.tick
      let k = 0
      for (const shot of this.cast) {
        if (now <= shot.at + 6) this.cast[k++] = shot
        else this.salvoPool.push(shot)
      }
      this.cast.length = k
      k = 0
      for (const hit of this.fx) {
        if (now - hit.t < (hit.type === 'blast' ? 120 : 21)) this.fx[k++] = hit
        else this.hitPool.push(hit)
      }
      this.fx.length = k
    }
    for (let s = 0; s < 2; s++)
      if (this.reserves[s] && (!this.count[s] || this.tick >= this.nextWave[s])) this.deploy(s)
    if (step % 4 === 0) this.census(this.contact >= 0)
    if (step % 40 === 0) redeploy(this)
    if (!this.count[0] || !this.count[1]) {
      this.census()
      this.finish(
        this.count[0] === this.count[1] ? null : Number(!this.count[0]),
        'Opposing fleet destroyed',
      )
    } else if (second) this.strategic()
    if (second || this.result) remember(this)
    return true
  }
  finish(winner, reason) {
    this.result = { winner, reason, tick: this.tick }
    this.record(reason, winner)
  }
  ids(side, wing) {
    const ids = [],
      a = this.a
    for (let i = 0; i < this.n; i++)
      if (a.phase[i] !== DEAD && a.side[i] === side && (wing === undefined || a.wing[i] === wing))
        ids.push(i)
    return ids
  }
  command(action) {
    if (this.engine.pending) this.step()
    if (this.result) return
    const { kind, side, value } = action,
      a = this.a
    let operation
    if (kind === 'dispatch' || kind === 'recall') {
      operation = kind === 'dispatch' ? dispatch(this, side, value) : release(this, side, value)
      if (!operation) return
    } else if (kind === 'stance') this.stance[side] = value
    else if (kind === 'reserve') this.deploy(side)
    else if (kind === 'objective') {
      if (value !== -1 && !this.nodes[value]) return
      this.objective[side] = value
      priority(this, side, value)
      this.record('Objective · ' + (this.nodes[value]?.name || 'Automatic'), side)
    } else if (kind === 'reinforce') {
      if (value !== -1 && !this.nodes[value]) return
      const ids = (action.ids || this.ids(side, action.wing)).filter(
        (i) => i >= 0 && i < this.n && a.phase[i] !== DEAD,
      )
      if (!ids.length) return
      const count = redirect(this, ids, value)
      for (const id of ids) {
        a.order[id] = a.focus[id] = 0
        a.target[id] = -1
      }
      this.record(
        count +
          ' wing' +
          (count === 1 ? '' : 's') +
          ' · ' +
          (this.nodes[value]?.name || 'Automatic'),
        a.side[ids[0]],
      )
    } else if (kind === 'jumpNow') {
      for (let i = 0; i < this.n; i++)
        if (a.side[i] === side && a.phase[i] === MUSTER) {
          const delta = Math.max(0, a.leave[i] - this.tick - 110 - (i % 47))
          a.startX[i] = a.x[i]
          a.startY[i] = a.y[i]
          a.startZ[i] = a.z[i]
          a.origin[i] = this.tick
          a.leave[i] -= delta
          a.enter[i] -= delta
          a.ready[i] -= delta
        }
      this.record('Early jump ordered', side)
    } else {
      const ids = action.ids || this.ids(side, action.wing)
      if (!ids.length) return
      let assigned = 0
      const columns = Math.ceil(Math.cbrt(ids.length * 1.8))
      const decks = Math.ceil(ids.length / (columns * columns))
      for (const i of ids) {
        if (i < 0 || i >= this.n || a.phase[i] === DEAD) continue
        a.focus[i] = 0
        if (kind === 'hold' || kind === 'move') {
          if (kind === 'hold') {
            a.dx[i] = a.x[i]
            a.dy[i] = a.y[i]
            a.dz[i] = a.z[i]
          } else {
            // Every selected ship receives a distinct slot, even if a player
            // orders an entire side to reform at a single waypoint.
            const j = assigned++
            const width = Math.min(columns, ids.length)
            const rows = Math.min(columns, Math.ceil(ids.length / columns))
            const dx = (Math.floor(j / (columns * columns)) - (decks - 1) * 0.5) * 242
            const dy = ((j % columns) - (width - 1) * 0.5) * 240
            const dz = ((Math.floor(j / columns) % columns) - (rows - 1) * 0.5) * 226
            const place = (origin, delta, limit, pad) =>
              Math.min(limit - pad, Math.max(-limit + pad, origin)) + delta
            a.dx[i] = place(value.x, dx, this.span, (decks - 1) * 121)
            a.dy[i] = place(value.y, dy, this.height, (width - 1) * 120)
            a.dz[i] = place(value.z || 0, dz, this.depth, (rows - 1) * 113)
          }
          a.order[i] = kind === 'hold' ? (a.phase[i] === LIVE ? 1 : 4) : 2
        } else if (
          kind === 'attack' &&
          a.side[value.id] === 1 - a.side[i] &&
          a.phase[value.id] !== DEAD
        ) {
          a.target[i] = value.id
          a.order[i] = 3
          a.focus[i] = Math.max(0, ['', 'guns', 'drive', 'core', 'shield'].indexOf(value.system))
        } else {
          a.order[i] = 0
          a.target[i] = -1
        }
      }
      if (this.priorityTargets.length || kind === 'attack') this.formAttack()
      const label =
        kind === 'attack' && this.priorityTargets.includes(value.id)
          ? 'Target ' + this.ship(value.id).name
          : kind
      this.record(
        ids.length.toLocaleString('en-US') + (ids.length === 1 ? ' ship · ' : ' ships · ') + label,
        a.side[ids[0]],
      )
    }
    this.orders.push({ tick: this.tick, action: structuredClone(action) })
    this.census()
    return operation
  }
  // Orders issued to different wings on successive clicks must share one
  // firing arc. Rebuild only when new manual orders arrive, never per frame.
  formAttack() {
    const counts = new Map(),
      a = this.a
    for (let i = 0; i < this.n; i++) {
      if (
        a.order[i] !== 3 ||
        a.phase[i] === DEAD ||
        a.target[i] < 0 ||
        a.phase[a.target[i]] === DEAD
      )
        continue
      const target = a.target[i]
      const next = counts.get(target) || 0
      attackSlot(a, i, next)
      counts.set(target, next + 1)
    }
    this.priorityTargets = [...counts.keys()]
  }
  target(i) {
    const a = this.a
    const j = a.target[i]
    if (j < 0 || a.phase[j] !== LIVE) return null
    const range = Math.hypot(a.x[j] - a.x[i], a.y[j] - a.y[i], a.z[j] - a.z[i])
    const guns = this.templates[a.type[i]].battery
    const ready = guns.filter((g) => !a.initialized[i] || a.hp[i * 135 + g.i])
    return {
      id: j,
      name: this.templates[a.type[j]].bp.name + ' ' + String(a.serial[j]).padStart(2, '0'),
      range,
      working: ready.length,
      inRange: ready.filter((g) => range <= g.range).length,
      focused: a.order[i] === 3,
    }
  }
  activity(i) {
    const a = this.a
    if (a.phase[i] !== LIVE) return phases[a.phase[i]]
    if (a.order[i]) return ['', 'Holding', 'Moving', 'Focused fire', 'Hold on arrival'][a.order[i]]
    if (Math.hypot(a.vx[i], a.vy[i], a.vz[i]) > 1200) return 'Cruising'
    const design = this.templates[a.type[i]]
    if (this.tick - a.fireAt[i] < 18) return design.battery.length > 1 ? 'Firing salvo' : 'Firing'
    if (a.target[i] >= 0 && a.reload[i] > this.tick && a.ready[i] >= a.reload[i]) return 'Reloading'
    if (a.target[i] >= 0) return 'Tracking target'
    const g = this.wings[a.group[i]]
    if (g.pinned || g.guard) return 'Guarding station'
    return design.bp.kind === 0 ? 'Screening' : 'Forming line'
  }
  ship(id) {
    if (!Number.isInteger(id) || id < 0 || id >= this.n) return
    const a = this.a,
      d = this.templates[a.type[id]],
      phase = a.phase[id],
      side = a.side[id]
    const hp = a.initialized[id] ? a.hp.subarray(id * 135, id * 135 + 135) : d.parts
    return {
      id,
      side,
      d,
      bp: d.bp,
      x: a.x[id],
      y: a.y[id],
      z: a.z[id],
      vx: a.vx[id],
      vy: a.vy[id],
      vz: a.vz[id],
      system: a.system[id],
      phase,
      wing: a.wing[id],
      sector: this.wings[a.group[id]].site,
      dead: phase === DEAD ? a.hitAt[id] : null,
      name: d.bp.name + ' ' + String(a.serial[id]).padStart(2, '0'),
      decision: this.activity(id),
      hull: a.hull[id],
      shield: a.shield[id],
      energy: a.energy[id],
      maxShield: d.shield,
      damage: a.damage[id],
      power: this.systems(id, d, 'core') / d.cores,
      engine: a.speed[id] / d.thrust,
      kills: a.kills[id],
      hp: Array.from(hp, (n) => n / 2),
      r: a.r[id],
    }
  }
  star() {
    let id = 0
    for (let j = 1; j < this.n; j++) if (this.a.damage[j] > this.a.damage[id]) id = j
    return this.ship(id)
  }
  snapshot() {
    if (this.engine.pending) this.step()
    const { cast, fx, templates, salvoPool, hitPool, engine, a, subject, selected, ...state } = this
    return { ...state, ...engine.snapshot(this.n) }
  }
  // v0.2 wars still have their actors, equipment and queued fire. Adopt
  // those in place at Concord, then disperse the surviving wings. This is
  // intentionally different from resimulating a player's battle from seed.
  importCentral(snapshot) {
    const { a, index, span, height, depth, centers, nodes, boxes, queue, ...state } = snapshot
    Object.assign(this, state)
    for (let id = 0; id < 3; id++) {
      this.nodes[id].owner = nodes[id].owner
      this.nodes[id].control = nodes[id].control
    }
    if (this.contact >= 0) this.nodes[1].first = this.nodes[1].last = this.contact
    this.wingCount = [0, 0]
    this.wings = []
    const groups = [new Map(), new Map()]
    for (let i = 0; i < this.n; i++) groups[a.side[i]].set(a.wing[i], -1)
    for (const side of [0, 1]) {
      const sites = plan(this, side, groups[side].size, true)
      let seat = 0
      for (const key of groups[side].keys())
        groups[side].set(key, assignWing(this, side, sites[seat++]))
    }
    this.engine.restore(this, { a, queue })
    const cols = this.a
    for (let i = 0; i < this.n; i++) {
      cols.group[i] = groups[a.side[i]].get(a.wing[i])
      cols.rallyX[i] = a.slotX[i]
      cols.rallyY[i] = a.slotY[i]
      cols.rallyZ[i] = a.slotZ[i]
      if (a.phase[i] === MUSTER || a.phase[i] === SPOOL) {
        // Preserve the current point on the trip while changing the gate.
        cols.startX[i] = a.x[i]
        cols.startY[i] = a.y[i]
        cols.startZ[i] = a.z[i]
        cols.origin[i] = this.tick
      }
    }
    this.arriving = [{ start: 0, end: this.n, until: this.tick + 21 * 60 }]
    this.spatial()
    this.census()
    this.record('Legacy fleets reassigned to the expanded front')
  }
  // v0.3 used half the orbital distances. Migrate the exact ship and
  // component state, including orders, transfer phases and rounds in flight.
  importTheater(snapshot) {
    const { a, index, span, height, depth, nodes, queue, ...state } = snapshot
    Object.assign(this, state)
    const scale = this.span / span
    const z = (n) => Math.max(-this.depth, Math.min(this.depth, n * scale))
    this.nodes = nodes.map((n, i) => ({
      ...n,
      x: this.nodes[i].x,
      y: this.nodes[i].y,
      z: this.nodes[i].z,
      line: n.line * scale,
      velocity: n.velocity * scale,
      fireX: n.fireX * scale,
      fireY: n.fireY * scale,
      fireZ: z(n.fireZ),
    }))
    const shots = queue.map((list) =>
      list.map((p) => ({
        ...p,
        x: p.x * scale,
        y: p.y * scale,
        z: z(p.z),
        tx: p.tx * scale,
        ty: p.ty * scale,
        tz: z(p.tz),
      })),
    )
    this.engine.restore(this, { a, queue: shots })
    const cols = this.a
    for (const key of [
      'x',
      'y',
      'dx',
      'dy',
      'startX',
      'startY',
      'startZ',
      'rallyX',
      'rallyY',
      'rallyZ',
    ]) {
      const view = cols[key]
      for (let i = 0; i < this.n; i++) view[i] *= scale
    }
    for (let i = 0; i < this.n; i++) {
      cols.z[i] = z(cols.z[i])
      cols.dz[i] = z(cols.dz[i])
      cols.speed[i] *= 2.28 / 1.92
    }
    this.arriving = [{ start: 0, end: this.n, until: this.tick + 21 * 60 }]
    this.spatial()
    this.census()
    this.record('Orbital routes updated for the larger theater')
  }
  // Replace only the old rendezvous and firing sequence. Preserve positions,
  // velocities, manual orders, component damage and shots already in flight.
  importRanks() {
    this.legacy = true
    for (const g of this.wings) {
      const changed = g.changed
      post(this, g, g.site)
      g.changed = changed
    }
    const a = this.a
    for (let start = 0; start < this.n;) {
      let end = start + 1
      while (end < this.n && a.group[end] === a.group[start]) end++
      if (a.wing[start] === start) formRanks(this, start, end)
      start = end
    }
    for (let i = 0; i < this.n; i++) a.r[i] = this.templates[a.type[i]].r
    this.formAttack()
    a.gun.fill(0)
    this.census()
  }
  static restore(snapshot) {
    const war = new War(snapshot.config)
    if (!snapshot.a.group && snapshot.nodes.length === 3) war.importCentral(snapshot)
    else if (snapshot.span < war.span) war.importTheater(snapshot)
    else {
      const { a, boxes, index, queue, ...state } = snapshot
      Object.assign(war, state)
      war.engine.restore(war, { a, boxes, queue })
    }
    if (!snapshot.flightVersion || !snapshot.a.group || snapshot.span < war.span) war.importRanks()
    if (!snapshot.timeline) {
      war.timeline = []
      war.events = [...war.log].reverse()
      war.legacy = true
      remember(war)
    }
    war.cast = war.effects === false ? [] : war.queue.flat().sort((a, b) => a.t - b.t)
    return war
  }
}
