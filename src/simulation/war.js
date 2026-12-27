import { dispatch, release, resetOperations, countMember, trackOperations } from './operations.js'
import {
  attackSlot,
  moveSlots,
  formRanks,
  wingSize,
  muster,
  fileFighter,
  sectionSize,
} from './formation.js'
import { remember } from './journal.js'
import { Engine } from './engine.js'
import { factions, roster, stats, stock, total, validConfig, weapons } from '../catalog.js'
import {
  bases,
  cruiseSpeed,
  warBounds,
  warDuration,
  waveInterval,
  depotFor,
  DEAD,
  DROP,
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
  convoyThrottle,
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
export const flightVersion = 4
export const WAR_DT = 1 / HZ
const stride = 60 / HZ
// Strategic hull dimensions, plating, shield charge and local maneuvering
// speed. Component designs remain editable at shipyard grid resolution.
const dimensions = [0.25, 0.48, 1.12, 1.32, 1.78, 2.55, 3.04, 4.55, 2.43, 1.88]
const plating = [0.14, 0.52, 1, 1.08, 1.16, 1.42, 1.46, 1.84, 1.57, 1.21]
const handling = [1.12, 0.91, 0.91, 0.81, 0.74, 0.62, 0.52, 0.48, 0.52, 0.79]
const commands = [
  [
    'Sovereign',
    'Resolute',
    'Aurora',
    'Valiant',
    'Odyssey',
    'Argonaut',
    'Eclipse',
    'Victory',
    'Tempest',
  ],
  [
    'Matriarch',
    'Leviathan',
    'Harbinger',
    'Wraith',
    'Devourer',
    'Nemesis',
    'Hydra',
    'Chimera',
    'Calamity',
  ],
]
function design(bp) {
  const d = stats(bp)
  const perk = factions[bp.faction].perk
  d.r *= dimensions[bp.kind]
  // Regenerative carapace makes up for the Hive's lighter armor grid.
  const shell = bp.faction === 8 ? (bp.kind < 2 ? 1.12 : 1.29) : 1
  d.hull = 0
  for (const cell of d.items) {
    const hp = Math.min(255, Math.max(1, Math.round(d.hp[cell] * plating[bp.kind] * shell * 2))) / 2
    d.hp[cell] = hp
    d.hull += hp
  }
  d.shield = Math.round(d.shield * (bp.kind === 7 ? 3.5 : plating[bp.kind]))

  // Directors and larger mounts give the heavy line reach over its screen.
  const reach = [1.48, 2.93, 3.45, 3.6, 3.72, 3.99, 3.95, 4.4, 4, 3.99][bp.kind]
  const guns = d.guns.map((i) => {
    const key = bp.grid[i]
    const [, damage, delay, range, speed] = weapons[key]
    // A war salvo represents one whole burst. Spore pods rely on a heavier
    // payload and faster launch to reach a maneuvering target across the front.
    // They still travel more slowly and have less range than kinetic fire.
    const payload =
      bp.kind === 0
        ? key === 'acid'
          ? 0.87
          : 0.59
        : key === 'flak'
          ? 3
          : key === 'acid'
            ? 2.78
            : 1
    return {
      i,
      key,
      damage:
        damage *
        (perk === 'Gunnery' ? 1.18 : 1) *
        payload *
        (bp.kind === 7 ? 1.8 : bp.kind === 5 ? 1.25 : 1),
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
    thrust: d.speed * 2.28 * handling[bp.kind],
  }
}
export { WING_SIZE } from './formation.js'
export class War {
  constructor(config) {
    if (!validConfig(config) || config.mode !== 3) throw new Error('Invalid war roster')
    this.config = structuredClone(config)
    this.war = true
    this.flightVersion = flightVersion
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
    this.gateRadius = [2100, 2100]
    this.flagships = [[], []]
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
    this.nextWave = [waveInterval * 60, waveInterval * 60]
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
    a.nextBay[i] = d.bays
    if (d.bp.kind === 7) this.flagships[side].push(i)
    a.serial[i] = ++this.deployed[side]
    this.count[side]++
    return i
  }
  deploy(side, initial = false) {
    if (!initial && !this.reserves[side]) return
    const a = this.a
    const types = this.types[side]
    const manifest = []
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
      this.nextWave[side] = this.tick + waveInterval * 60
      const reserves = types.filter(({ type }) => this.templates[type].bp.kind !== 7)
      if (!reserves.length) reserves.push(...types)
      const pool = reserves.reduce((sum, item) => sum + item.count, 0)
      for (let j = 0; j < this.waves[side]; j++) {
        let m = Math.floor(this.rand() * pool)
        for (const { type, count } of reserves) {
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
    const start = this.n
    const size = wingSize(this.strength[side])
    const sites = plan(this, side, Math.ceil(manifest.length / size), initial)
    const groups = sites.map((id) => assignWing(this, side, id))
    const yards = bases[side * 2].filter(([name]) => !name.includes('Gate'))
    // Give each theater commander a different assignment. The first wing
    // sails for Concord. Other flags lead the central flanks, then the rim.
    if (initial && this.templates[manifest[0]].bp.kind === 7) {
      const flags = manifest.filter((type) => this.templates[type].bp.kind === 7)
      const others = manifest.filter((type) => this.templates[type].bp.kind !== 7)
      const command = new Set([0])
      for (const site of [5, 8, 3, 10, 6, 7, 4, 9]) {
        const wing = sites.indexOf(site)
        if (wing >= 0 && command.size < flags.length) command.add(wing * size)
      }
      let f = 0,
        o = 0
      for (let j = 0; j < manifest.length; j++)
        manifest[j] = command.has(j) || o >= others.length ? flags[f++] : others[o++]
    }
    let until = this.tick
    for (let wing = 0; wing < groups.length; wing++) {
      const first = start + wing * size
      const end = Math.min(first + size, start + manifest.length)
      for (let i = first; i < end; i++) {
        this.create(side, manifest[i - start])
        a.group[i] = groups[wing]
      }
      formRanks(this, first, end)
      until = muster(this, first, end, wing, groups.length, yards[wing % yards.length], initial)
    }
    this.arriving.push({ start, end: this.n, until })
    this.coasting = false
    this.clearAt = Math.max(this.clearAt || 0, until + 23 * 60)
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
    // Most ships crossing the system are already at full charge.
    if (!a.initialized[i] && !a.nextBay[i] && a.energy[i] === 100 && a.shield[i] === d.shield)
      return
    const g = this.wings[a.group[i]]
    const supply = this.nodes[depotFor(side, this.nodes[g.site].y)].owner === side * 2 - 1 ? 1.2 : 1
    const reactor = a.initialized[i] ? this.systems(i, d, 'core') / d.cores : 1
    a.energy[i] = Math.min(100, a.energy[i] + reactor * d.recharge * 7 * supply)
    if (reactor && this.tick - a.hitAt[i] >= 240 && d.shield > 0) {
      const max = (d.shield * this.systems(i, d, 'shield')) / d.priority[4].length
      a.shield[i] = Math.min(max, a.shield[i] + d.shield * 0.04 * supply)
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
      !g.via &&
      this.bayLimit[side] &&
      reactor &&
      this.tick - a.enter[i] > 360 &&
      (Math.floor(this.tick / 60) + i) % 6 === 0 &&
      (g.gx - a.x[i]) ** 2 + (g.gy - a.y[i]) ** 2 + (g.gz - a.z[i]) ** 2 < 31000 ** 2 &&
      this.systems(i, d, 'bay')
    ) {
      // These ships are actually aboard a live carrier. Each occupied
      // hangar releases one flight from the hull on final approach.
      const first = this.n
      const count = Math.min(sectionSize, this.bayLimit[side])
      this.bayLimit[side] -= count
      const launch = d.bays - a.nextBay[i]--
      const beam = launch % 2 ? 1 : -1
      const tier = Math.floor(launch / 2)
      const hive = d.bp.faction === 8
      const deck = d.bp.kind === 6
      // The carrier's flight deck and the underside of the brood sacs
      // have different exit points. Save the launch bearing so a turning
      // ship cannot whip its newly released fighters around with it.
      const speed = Math.hypot(a.vx[i], a.vy[i], a.vz[i])
      const channel = beam * (hive ? (deck ? 0.29 : 0.54) : deck ? 0.47 : 0.36)
      const level = hive ? (deck ? -0.51 : -0.32) : deck ? 0.039 : -0.097
      const x = (1 - 2 * side) * (343 - (tier % 2) * 113)
      const y = a.slotY[i] + beam * (187 + (tier % 3) * 181)
      const z = a.slotZ[i] - 244 + (tier % 4) * 143
      for (let file = 0; file < count; file++) {
        const j = this.create(side, this.fighter[side])
        fileFighter(a, j, first, file, x, y, z)
        a.hangar[j] = i + 1
        a.startX[j] = speed > 1 ? a.vx[i] / speed : 1 - 2 * side
        a.startY[j] = speed > 1 ? a.vy[i] / speed : 0
        a.startZ[j] = speed > 1 ? a.vz[i] / speed : 0
        a.rallyX[j] = -0.31 - 0.13 * Math.floor(file / 2)
        a.rallyY[j] = channel + (file % 2 ? 0.043 : -0.043)
        a.rallyZ[j] = level
        a.phase[j] = LIVE
        this.transfer(j, 1)
        a.wing[j] = a.wing[i]
        a.group[j] = a.group[i]
        a.origin[j] = a.enter[j] = this.tick
        a.ready[j] = this.tick + 114 + file * 6
      }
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
      let pressure =
        (n.controlForce[1] - n.controlForce[0]) / Math.max(1, n.controlForce[0] + n.controlForce[1])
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
    if (this.tick >= 60 * warDuration) {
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
      // Helm corrections can be less frequent between stations. Never
      // omit a position step, an arrival, a launch, or a possible contact.
      const helm = step % (HZ / 2) === 1
      const { m, id } = this.engine
      if (helm)
        this.coasting =
          arrived &&
          this.contact < 0 &&
          this.tick >= this.clearAt &&
          !this.arriving.length &&
          !this.legacy &&
          !!m.open_space(id, moves)
      if (this.coasting) {
        if (helm) this.separate(step)
      } else if (arrived && step % 3 === 0) {
        this.spatial()
        this.separate(step)
      }
      for (const group of this.arriving) this.engine.transit(this, group.start, group.end)
      while (this.arriving.length && this.arriving[0].until <= this.tick) this.arriving.shift()
      if (arrived)
        for (let i = step % HZ; i < moves; i += HZ) if (a.phase[i] === LIVE) this.service(i)
    }
    if (this.coasting) {
      const { m, id } = this.engine
      m.sail(id, this.n, this.tick, this.stance[0], this.stance[1], step % (HZ / 2) === 1)
    } else if (arrived && this.engine.physics(this, this.n, -1, false, until) === false) {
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
    if (second || ((!this.coasting || this.operations.length) && step % 4 === 0))
      this.census(this.contact >= 0)
    if (step % 40 === 0) redeploy(this)
    if (!this.count[0] || !this.count[1]) {
      this.census()
      this.finish(
        this.count[0] === this.count[1] ? null : Number(!this.count[0]),
        'Opposing fleet destroyed',
      )
    } else if (second) this.strategic()
    // Sample tightly while the first wings leave. Later, retain the
    // arrival and first-fire windows and a regular trace of the long voyage.
    if (
      this.result ||
      (second &&
        (this.tick <= 120 * 60 ||
          this.tick % 480 === 0 ||
          this.arriving.length ||
          (this.contact >= 0 && this.tick - this.contact < 60 * 30)))
    )
      remember(this)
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
      // Advance a departure queue as a block. Repeated button presses
      // must not collapse its clearance intervals or move a ship in flight.
      for (const { start, end } of this.arriving) {
        if (a.side[start] !== side) continue
        const advance = Math.max(0, a.leave[start] - this.tick - 110)
        if (!advance) continue
        for (let i = start; i < end; i++) {
          if (a.phase[i] !== MUSTER) continue
          a.startX[i] = a.x[i]
          a.startY[i] = a.y[i]
          a.startZ[i] = a.z[i]
          a.origin[i] = this.tick
          a.leave[i] -= advance
          a.enter[i] -= advance
          a.ready[i] -= advance
        }
      }
      this.record('Early jump ordered', side)
    } else {
      const ids = action.ids || this.ids(side, action.wing)
      if (!ids.length) return
      if (kind === 'move')
        moveSlots(
          this,
          ids.filter((i) => i >= 0 && i < this.n && a.phase[i] !== DEAD),
          value,
        )
      for (const i of ids) {
        if (i < 0 || i >= this.n || a.phase[i] === DEAD) continue
        a.focus[i] = 0
        if (kind === 'hold' || kind === 'move') {
          if (kind === 'hold') {
            a.dx[i] = a.x[i]
            a.dy[i] = a.y[i]
            a.dz[i] = a.z[i]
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
    this.coasting = false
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
      if (!counts.has(target)) counts.set(target, { count: 0, flights: new Map() })
      attackSlot(a, i, counts.get(target))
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
      name: this.name(j),
      range,
      working: ready.length,
      inRange: ready.filter((g) => range <= g.range).length,
      focused: a.order[i] === 3,
    }
  }
  activity(i) {
    const a = this.a
    if (a.phase[i] !== LIVE) {
      const stage = phases[a.phase[i]]
      if (a.phase[i] === DEAD || !a.order[i]) return stage
      return stage + ' · ' + ['', 'Hold', 'Move', 'Attack', 'Hold'][a.order[i]] + ' on arrival'
    }
    if (a.hangar[i]) return 'Launching'
    if (a.order[i]) return ['', 'Holding', 'Moving', 'Focused fire', 'Hold on arrival'][a.order[i]]
    const design = this.templates[a.type[i]]
    const g = this.wings[a.group[i]]
    if (g.strike >= 0 && g.strike === a.target[i]) {
      if (design.bp.kind === 1) return 'Torpedo run'
      if (design.bp.kind === 5 || design.bp.kind === 7 || design.bp.kind === 8)
        return 'Covering bombers'
    }
    if (this.tick - a.fireAt[i] < 18) return design.battery.length > 1 ? 'Firing salvo' : 'Firing'
    if (a.target[i] >= 0 && a.reload[i] > this.tick && a.ready[i] >= a.reload[i]) return 'Reloading'
    if (a.target[i] >= 0) return 'Tracking target'
    if (a.leave[i] && this.tick - a.enter[i] < 23 * 60) return 'Clearing gate'
    if ((g.gx - a.x[i]) ** 2 + (g.gy - a.y[i]) ** 2 + (g.gz - a.z[i]) ** 2 > 3800 ** 2)
      return 'Normal space'
    if (g.pinned || g.guard) return 'Guarding station'
    return design.bp.kind === 0 ? 'Screening' : 'Forming line'
  }
  commandShip(side) {
    const ships = this.flagships[side]
    if (!ships.length) return this.flag[side]
    return ships.find((i) => this.a.phase[i] !== DEAD) ?? -1
  }
  name(id) {
    const a = this.a
    const { bp } = this.templates[a.type[id]]
    if (bp.kind === 7 && !bp.modular && (bp.faction === 0 || bp.faction === 8)) {
      const rank = this.flagships[a.side[id]].indexOf(id)
      const title = commands[Number(bp.faction === 8)][rank]
      if (title) return title
    }
    return bp.name + ' ' + String(a.serial[id]).padStart(2, '0')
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
      name: this.name(id),
      flight: a.flight[id] ? a.flight[id] - 1 : null,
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
  // Older saves used a shorter Centauri chart. Decode either format of the
  // ordnance queue through the physics engine before translating coordinates.
  // Home systems did not grow with the Centauri chart in version 0.6.
  importTheater(snapshot) {
    const { a, index, boxes, span, height, depth, nodes, queue, ...state } = snapshot
    Object.assign(this, state)
    const scale = this.span / span
    const home = Math.max(1, scale / 2)
    const z = (n) => Math.max(-this.depth, Math.min(this.depth, n * home))
    this.nodes = nodes.map((n, i) => ({
      ...this.nodes[i],
      ...n,
      x: this.nodes[i].x,
      y: this.nodes[i].y,
      z: this.nodes[i].z,
      line: n.line * scale,
      velocity: n.velocity,
      fireX: n.fireX * scale,
      fireY: n.fireY * scale,
      fireZ: z(n.fireZ),
    }))
    this.engine.restore(this, { a, queue })
    this.engine.scaleShots(scale, home)
    const cols = this.a
    for (let i = 0; i < this.n; i++) {
      const factor = cols.system[i] === 1 ? scale : home
      cols.x[i] *= factor
      cols.y[i] *= factor
      cols.z[i] = z(cols.z[i])
      cols.dx[i] *= scale
      cols.dy[i] *= scale
      cols.dz[i] = z(cols.dz[i])
      for (const key of ['startX', 'startY', 'startZ', 'rallyX', 'rallyY', 'rallyZ'])
        cols[key][i] *= home
      if (cols.phase[i] === LIVE) {
        const speed = Math.hypot(a.vx[i], a.vy[i], a.vz[i])
        if (speed > cruiseSpeed) {
          for (const key of ['vx', 'vy', 'vz']) cols[key][i] *= cruiseSpeed / speed
        }
      }
    }
    for (const op of this.operations) {
      for (const p of [op.origin, op.via, op.destination, op.center]) {
        if (!p) continue
        p[0] *= scale
        p[1] *= scale
        p[2] = z(p[2])
      }
      if (op.state === 'crossing')
        op.eta =
          this.tick +
          60 *
            Math.round(Math.hypot(...op.center.map((v, i) => v - op.destination[i])) / cruiseSpeed)
    }
    for (const g of this.wings)
      if (g.operation) {
        const op = this.operations[g.operation - 1]
        if (op && !op.passed) g.via = op.via
      }
    for (const frame of this.timeline) {
      for (let i = 0; i < frame.sectors.length; i += 9) frame.sectors[i] *= scale
    }
    this.arriving = [{ start: 0, end: this.n, until: this.tick + 30 * 60 }]
    this.spatial()
    this.record('Orbital routes updated for the larger theater')
  }
  // Keep damage proportional when adopting ship classes with new sizes.
  importHull() {
    const a = this.a
    this.flagships = [[], []]
    const previous = this.templates.map((d) => stats(d.bp))
    for (let i = 0; i < this.n; i++) {
      const d = this.templates[a.type[i]]
      const old = previous[a.type[i]]
      if (d.bp.kind === 7) this.flagships[a.side[i]].push(i)
      if (a.phase[i] === DEAD || Math.abs(a.r[i] - d.r) < 0.0001) continue
      a.nextBay[i] = Math.ceil(a.nextBay[i] / 3)
      a.shield[i] *= d.shield / Math.max(1, old.shield)
      let drives = 0
      a.hull[i] = d.hull
      if (a.initialized[i]) {
        for (const k of d.items) {
          const j = i * 135 + k
          const ratio = a.hp[j] / Math.round(old.hp[k] * 2)
          a.hp[j] = ratio ? Math.max(1, Math.round(d.parts[k] * Math.min(1, ratio))) : 0
          a.hull[i] -= (d.parts[k] - a.hp[j]) / 2
          if (!a.hp[j] && d.bp.grid[k] === 'drive') drives++
        }
      }
      a.speed[i] = d.drives ? d.thrust * (1 - drives / d.drives) : 0
    }
    this.flightVersion = flightVersion
  }
  // Replace only the old rendezvous and firing sequence. Preserve positions,
  // velocities, manual orders, component damage and shots already in flight.
  importRanks() {
    this.legacy = true
    for (const g of this.wings) {
      g.cruise ??= 1
      const changed = g.changed
      post(this, g, g.site)
      g.changed = changed
    }
    const a = this.a
    // The constructor populated the new roster before we read the old
    // columns. Previous releases have no flight IDs to overwrite them.
    for (const field of [a.flight, a.file, a.lead, a.hangar]) field.fill(0)
    for (let start = 0; start < this.n;) {
      let end = start + 1
      while (end < this.n && a.group[end] === a.group[start]) end++
      if (a.wing[start] === start) formRanks(this, start, end)
      else
        for (let i = start; i < end; i++) {
          if (!this.templates[a.type[i]].bp.kind)
            fileFighter(a, i, i, 0, a.slotX[i], a.slotY[i], a.slotZ[i])
        }
      start = end
    }
    for (let i = 0; i < this.n; i++) a.r[i] = this.templates[a.type[i]].r
    this.formAttack()
    a.gun.fill(0)
    this.census()
  }
  // Retire the old departure boost without rewinding ships to the gate
  // or regenerating live formations, damage, bay launches or player orders.
  importPassage() {
    this.legacy = true
    const a = this.a
    const count = [0, 0]
    for (const g of this.wings) g.cruise = convoyThrottle(count[g.side]++)
    for (let i = 0; i < this.n; i++) {
      if (a.leave[i]) a.rallyX[i] = 0
      if (a.phase[i] === DROP) {
        a.phase[i] = LIVE
        if (a.order[i] === 4) {
          a.order[i] = 1
          a.dx[i] = a.x[i]
          a.dy[i] = a.y[i]
          a.dz[i] = a.z[i]
        }
      }
      if (a.phase[i] !== LIVE || a.hangar[i]) continue
      const speed = Math.hypot(a.vx[i], a.vy[i], a.vz[i])
      // Preserve ordinary fighter maneuvers in existing combat saves.
      const limit = a.flight[i] ? Math.max(cruiseSpeed, a.speed[i] * 1.16) : cruiseSpeed
      if (speed > limit + 0.001) {
        const scale = limit / speed
        a.vx[i] *= scale
        a.vy[i] *= scale
        a.vz[i] *= scale
      }
    }
    for (const op of this.operations) {
      if (op.state !== 'crossing') continue
      const start = op.center || op.origin
      const gap = (a, b) => Math.hypot(...a.map((x, j) => x - b[j]))
      const d =
        !op.passed && op.via
          ? gap(start, op.via) + gap(op.via, op.destination)
          : gap(start, op.destination)
      op.eta = this.tick + Math.round((60 * Math.max(0, d - 11100)) / cruiseSpeed)
    }
    this.flightVersion = flightVersion
    this.engine.positions(this)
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
    if (!(snapshot.flightVersion >= 3) || !snapshot.a.group || snapshot.span < war.span) {
      if (snapshot.span < war.span) war.importHull()
      war.flightVersion = flightVersion
      war.importRanks()
    }
    if (snapshot.flightVersion !== flightVersion) war.importPassage()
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
