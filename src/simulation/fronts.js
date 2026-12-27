import { stations } from './formation.js'
import { bases, frontStep, frontOrder, gateX, LIVE, DEAD, depots, depotFor } from './theater.js'

// The line is a set of moving rendezvous in the ecliptic, one for each sector.
// The physical stations do not move with it. A wing may have to fall back tens
// of thousands of units from the station it is trying to retake.
export const captureRadius = 8200
export const maxPush = 74000
const weights = [0.055, 0.09, 0.105, 0.139, 0.222, 0.139, 0.105, 0.09, 0.055]
const clamp = (n, min, max) => (n < min ? min : n > max ? max : n)
export const fronts = () =>
  bases[1].map(([name, x, y, z], id) => {
    const supply = depots.includes(id)
    const owner = supply ? Math.sign(x) : id === 0 ? -1 : id === 2 ? 1 : 0
    return {
      name,
      supply,
      id,
      x,
      y,
      z,
      owner,
      control: owner,
      a: 0,
      b: 0,
      line: x,
      velocity: 0,
      weight: supply ? 0.024 : weights[frontOrder.indexOf(id)] || 0,
      presence: [0, 0],
      force: [0, 0],
      controlForce: [0, 0],
      command: [0, 0],
      escorts: [0, 0],
      capitals: [[], []],
      capitalCount: [0, 0],
      strikeReported: [false, false],
      assigned: [0, 0],
      firing: [0, 0],
      fireX: x,
      fireY: y,
      fireZ: z,
      first: -1,
      last: -10000,
      volleys: 0,
      // Nearby contacts for detached wings looking to close an empty patch.
      scouts: [[], []],
      centroid: [0, 0, 0, 0],
    }
  })
export function sectorAt(x, y, z = 0) {
  // Depots sit far above the ecliptic. A ship below one on the system
  // chart must still be part of the fight taking place beneath it.
  if (z > 11000 && Math.abs(x) > 49000) {
    const id = depotFor(Number(x > 0), y)
    const d = bases[1][id]
    if ((d[1] - x) ** 2 + (d[2] - y) ** 2 + (d[3] - z) ** 2 < 11100 ** 2) return id
  }
  if (Math.abs(x) > gateX - 13600 && Math.abs(y) < 13600) return x < 0 ? 0 : 2
  return frontOrder[clamp(Math.round(y / frontStep) + 4, 0, 8)]
}
export function advancingSide(n) {
  const side = n.velocity > 0 ? 0 : 1
  return !n.supply && Math.abs(n.velocity) > 7 && n.presence[side] ? side : -1
}
export function activeFronts(war) {
  return frontOrder.concat(depots, [0, 2]).filter((id) => war.tick - war.nodes[id].last < 120)
}
// Capturing Concord needs our home gate. Capturing the opposite gate
// then needs Concord. Sending a relief force is always allowed.
export function supplyBlock(nodes, side, to) {
  const required = to === 1 ? side * 2 : to === 2 - side * 2 ? 1 : -1
  return required >= 0 && nodes[required].owner !== side * 2 - 1 ? required : -1
}
export function closestFront(war, x, y, z) {
  let id = 1,
    best = Infinity
  for (const n of war.nodes) {
    const d2 = (n.fireX - x) ** 2 + (n.fireY - y) ** 2 + (n.fireZ - z) ** 2
    if (d2 < best) {
      best = d2
      id = n.id
    }
  }
  return id
}

// A weighted queue guarantees a main assault AND smaller flanking operations.
// Each commander prefers different routes, deterministically for this seed.
// Later waves route around current losses rather than copying the opening.
export function plan(war, side, count, initial) {
  const formation = war.config.fleets[side].formation
  const orders = frontOrder.map((id, order) => {
    const n = war.nodes[id]
    const wing = Math.abs(order - 4) / 4
    const bias = [1.15 - wing * 0.33, 1, 0.89 + wing * 0.35][formation]
    const flank =
      id === 1 ? 0 : Math.sin(((war.config.seed % 149) + 1) * (order + 5) * 0.413) * (side ? -1 : 1)
    const balance = (n.force[1 - side] - n.force[side]) / (1 + n.force[0] + n.force[1])
    const need = initial
      ? 1
      : clamp(1 + balance * 1.95 + (n.owner === 1 - 2 * side ? 0.55 : 0), 0.2, 3)
    return { id, weight: n.weight * bias * (1 + flank * 0.31) * need, sent: 0 }
  })
  if (initial && count >= 21) {
    for (const y of [-1, 1]) orders.push({ id: depotFor(side, y), weight: 0.026, sent: 0 })
  }
  if (!initial && war.nodes[side * 2].presence[1 - side]) {
    orders.push({ id: side * 2, weight: 0.48, sent: 0 })
  }
  const result = []
  for (let j = 0; j < count; j++) {
    let best = orders[0],
      priority = 0
    for (const o of orders) {
      const rank = o.weight / (o.sent + 0.48)
      if (rank > priority) {
        best = o
        priority = rank
      }
    }
    result.push(best.id)
    best.sent++
  }
  return result
}

// Berths stay with their wings. Fill a vacancy without sliding the rest of
// the line along every time a group is lost, detached or reinforced.
export function post(war, wing, id) {
  const { sites, width, height } = stations(war.strength)
  const taken = []
  for (const g of war.wings) {
    if (g !== wing && g.site === id && g.side === wing.side && g.crew !== 0 && g.berth != null)
      taken[g.berth] = true
  }
  let k = 0
  while (taken[k]) k++
  const { y, z } = sites[k % sites.length]
  const layer = Math.floor(k / sites.length)
  const phase = id * 1.431
  wing.site = id
  wing.berth = k
  wing.lateral = y + (layer % 2) * width * 0.38
  wing.height = z + (layer % 2) * height * 0.39
  // Cant both lines together instead of running their bows into each other.
  wing.depth =
    y * 0.18 * Math.cos(phase) + z * 0.22 * Math.sin(phase) - (1 - 2 * wing.side) * layer * 610
  wing.changed = war.tick
}
// Leave headroom under the normal drive limit for pilots to rejoin.
export const convoyThrottle = (wing) => 0.976 - ((wing * 7) % 13) * 0.0018

export function assignWing(war, side, site) {
  const index = war.wings.length
  const wing = {
    side,
    site,
    route: site,
    // Task groups hold common cruise speeds, with fast vanguards and
    // deliberate relief columns. Never let a smaller escort outrun its line.
    cruise: convoyThrottle(war.wingCount[side]),
    alive: 0,
    onStation: 0,
    pinned: false,
    operation: 0,
    via: null,
    guard: false,
    // An explicit fleet priority diverts the spearhead. The other two thirds
    // still screen the flanks. Manual ship orders take precedence over either.
    spearhead: war.wingCount[side]++ % 3 === 0,
    gx: 0,
    gy: 0,
    gz: 0,
    drift: 0,
  }
  war.wings.push(wing)
  post(war, wing, wing.spearhead && war.objective[side] >= 0 ? war.objective[side] : site)
  return index
}

export function priority(war, side, site) {
  for (const g of war.wings) {
    if (g.side !== side || !g.spearhead || g.pinned || g.operation) continue
    post(war, g, site < 0 ? g.route : site)
  }
  positions(war)
}

export function redirect(war, ids, site) {
  const groups = new Set(ids.map((i) => war.a.group[i]))
  let count = 0
  for (const index of groups) {
    const g = war.wings[index]
    if (!g) continue
    g.operation = 0
    g.via = null
    g.guard = false
    g.pinned = site >= 0
    post(
      war,
      g,
      g.pinned ? site : g.spearhead && war.objective[g.side] >= 0 ? war.objective[g.side] : g.route,
    )
    count++
  }
  positions(war)
  return count
}

export function survey(war, countMember) {
  const a = war.a
  for (const n of war.nodes) {
    n.a = n.b = 0
    n.presence.fill(0)
    n.force.fill(0)
    n.controlForce.fill(0)
    n.command.fill(0)
    n.escorts.fill(0)
    n.capitalCount.fill(0)
    n.capitals[0].length = n.capitals[1].length = 0
    n.assigned.fill(0)
    n.firing.fill(0)
    n.scouts[0].length = n.scouts[1].length = 0
    n.centroid.fill(0)
  }
  for (const g of war.wings) {
    g.crew = g.alive = g.onStation = 0
    g.leading = -300
  }
  for (let i = 0; i < war.n; i++) {
    if (a.phase[i] === DEAD) continue
    const s = a.side[i],
      g = war.wings[a.group[i]]
    g.crew++
    const flight = a.flight[i] - 1
    if (flight >= 0) {
      const lead = a.lead[flight]
      // If the whole flight takes the same manual order, keep its
      // leader. A partial detachment hands command to a free pilot.
      if (a.phase[lead] === DEAD || (!a.order[i] && (a.order[lead] || a.speed[i] > a.speed[lead])))
        a.lead[flight] = i
      a.lead[i] = a.lead[flight]
    }
    if (g.operation) countMember(war, g, i)
    if (!a.order[i]) {
      g.alive++
      g.leading = Math.max(g.leading, a.slotX[i] * (1 - 2 * s))
      war.nodes[g.site].assigned[s]++
    }
    if (a.phase[i] !== LIVE) continue
    const x = a.x[i],
      y = a.y[i],
      z = a.z[i]
    const n = war.nodes[sectorAt(x, y, z)]
    const plane = (y - n.y) ** 2 + (z - n.z) ** 2
    if ((x - n.x) ** 2 + plane < captureRadius ** 2) {
      n.controlForce[s] += Math.sqrt((a.hull[i] + a.shield[i]) / 350)
      if (s) n.b++
      else n.a++
    }
    if (war.tick - a.fireAt[i] < 84) {
      n.firing[s]++
      // An observer stays with a local exchange instead of pointing into
      // the empty gap between two separate fights in the same sector.
      const weight =
        1 / (1 + ((n.fireX - x) ** 2 + (n.fireY - y) ** 2 + (n.fireZ - z) ** 2) / 2100000) ** 2
      n.centroid[0] += x * weight
      n.centroid[1] += y * weight
      n.centroid[2] += z * weight
      n.centroid[3] += weight
    }
    const d2 = (x - n.line) ** 2 + plane
    if (d2 >= 11100 ** 2) continue
    if (!a.order[i] && g.site === n.id) g.onStation++
    if (flight >= 0) n.escorts[s]++
    else if (a.r[i] >= 110) {
      // A bounded list keeps late strikes affordable in the largest
      // battles. Keep commands visible and sample the rest across ranks.
      const list = n.capitals[s]
      const count = ++n.capitalCount[s]
      if (count <= 64) list.push(i)
      else if (a.r[i] > 245) {
        const slot = list.findIndex((j) => a.r[j] <= 245)
        if (slot >= 0) list[slot] = i
      } else {
        const slot = (Math.imul(i + 13, 2654435761) >>> 0) % count
        if (slot < 64 && a.r[list[slot]] <= 245) list[slot] = i
      }
    }
    if (war.templates[a.type[i]].bp.kind === 7) n.command[s]++
    const j = n.presence[s]++
    // Pressure comes only from hulls physically in this sector. A damaged
    // battleship has less influence and an incoming reinforcement has none.
    n.force[s] +=
      Math.sqrt((a.hull[i] + a.shield[i]) * 0.0036) * Math.min(1, (11100 ** 2 - d2) / 65000000)
    const scout = n.scouts[s]
    if (j < 94) scout.push(i)
    else {
      const k = ((Math.imul(i + 7, 2654435761) ^ Math.imul(n.id + 1, 2246822519)) >>> 0) % (j + 1)
      if (k < 94) scout[k] = i
    }
  }
  for (const n of war.nodes) {
    const f = n.centroid[3]
    if (f) {
      n.fireX = n.centroid[0] / f
      n.fireY = n.centroid[1] / f
      n.fireZ = n.centroid[2] / f
    } else if (war.tick - n.last > 120) {
      n.fireX = n.line
      n.fireY = n.y
      n.fireZ = n.z
    }
  }
}

const turnRate = 0.102
const sweepTime = (2 * Math.PI) / turnRate
// After one full sweep of a sector the bomber pilots have mapped the other
// line. A depleted fighter screen opens a window. The wing commits together
// and breaks off before the next pass. Only use ships on the actual front.
export function strikeTarget(war, g, n, time) {
  const foe = 1 - g.side
  if (
    !n.capitals[foe].length ||
    n.first < 0 ||
    time - n.first / 60 < sweepTime ||
    n.escorts[foe] * 5 > n.presence[foe] * 3 ||
    !g.onStation ||
    Math.sin(time * 0.155 + g.berth * 1.76 + n.id + g.side * 1.29) < -0.5
  )
    return -1
  const { a } = war
  let best = Infinity,
    mark = -1
  for (const j of n.capitals[foe]) {
    const d = (a.x[j] - g.gx) ** 2 + (a.y[j] - g.gy) ** 2 + (a.z[j] - g.gz) ** 2
    if (d > (a.r[j] > 245 ? 3560 : 2660) ** 2 || a.phase[j] !== LIVE) continue
    const score = d * (a.r[j] > 245 ? 0.1 : 1)
    if (score < best) {
      best = score
      mark = j
    }
  }
  return mark
}

export function positions(war) {
  const a = war.a
  const time = war.tick / 60
  for (const g of war.wings) {
    const n = war.nodes[g.site]
    const side = g.side,
      sign = 1 - 2 * side
    const formation = war.config.fleets[side].formation
    g.sweep = 0
    g.strike = -1
    if (g.via) {
      g.gx = g.via[0] + g.depth
      g.gy = g.via[1] + g.lateral
      g.gz = clamp(g.via[2] + g.height, -war.depth + 900, war.depth - 900)
      g.drift = 0
      continue
    }
    const anchored = g.operation ? g.guard : g.pinned || (g.spearhead && war.objective[side] >= 0)
    const curve = [-1, 0, 1][formation] * Math.min(106, Math.abs(g.lateral) * 0.019)
    const offset = anchored ? n.x : n.line
    // If the screen has been lost the next rank takes its place.
    const stepUp = g.alive ? clamp(30 - g.leading, 0, 198) : 0
    const standOff = [615, 496, 714][war.stance[side]] - stepUp
    g.drift = anchored ? 0 : n.velocity
    g.gx = offset + g.depth + sign * (curve - standOff)
    g.gy = n.y + g.lateral
    g.gz = n.z + g.height
    if (anchored) continue
    // Steam past the other line, turn together, then come back on the
    // reciprocal course. Adjacent divisions launch their screens in waves.
    const tack = time * turnRate + n.id * 1.31
    g.gy += sign * 680 * Math.sin(tack)
    g.sweep = sign * 69.36 * Math.cos(tack)
    if (!g.operation) g.strike = strikeTarget(war, g, n, time)
    if (g.operation || !g.onStation || !n.scouts[1 - side].length) continue
    // Wings on a quiet flank can wheel in to help, but keep their original
    // frontage. A single straggler cannot pull every wing off its station.
    let nearest = -1,
      best = Infinity
    for (const i of n.scouts[1 - side]) {
      const d2 = (a.x[i] - g.gx) ** 2 + (a.y[i] - g.gy) ** 2 + (a.z[i] - g.gz) ** 2
      if (d2 < best) {
        best = d2
        nearest = i
      }
    }
    if (nearest < 0 || best < 1780 ** 2) continue
    const gap = Math.sqrt(best)
    const u = Math.min(0.48, (gap - 1780) / gap, 1620 / gap)
    g.gy += (a.y[nearest] - g.gy) * u
    g.gz += (a.z[nearest] - g.gz) * u
  }
  war.engine.positions(war)
}

const pressureFactor = [1, 1.16, 0.92]
// A living flagship coordinates the local line. The bonus cannot stack
// or project into another sector, and vanishes with the command ship.
const force = (war, n, side) =>
  n.force[side] * pressureFactor[war.stance[side]] * (n.command[side] ? 1.12 : 1)

// The radar and dispatch preview use the same local balance as the line.
// Gates and supply stations have a fixed location and no front pressure.
export function bluePressure(war, n) {
  if (!frontOrder.includes(n.id)) return null
  const left = force(war, n, 0),
    right = force(war, n, 1)
  return left + right > 0 ? Math.round((100 * left) / (left + right)) : null
}

export function advance(war) {
  for (const id of frontOrder) {
    const n = war.nodes[id]
    const left = force(war, n, 0),
      right = force(war, n, 1)
    let want = 0
    if (n.first >= 0 && left + right > 0) {
      const pressure = (left - right) / (left + right)
      // The front has to be slow enough for the slowest capital rank
      // to hold formation even when the line is giving ground.
      const decisiveness = left * right ? 12 + 29 * Math.abs(pressure) : 51
      const bias = clamp(pressure * 2.46, -1, 1)
      // After a breakthrough the remaining forces exploit it until the next
      // rally point. A flanking relief force can then push them back again.
      want = decisiveness * bias
      if (!left || !right) {
        const forward = (n.line - n.x) * Math.sign(want)
        const owner = left ? -1 : 1
        if (n.owner !== owner && forward > 200) want = -Math.sign(want) * Math.min(forward, 51)
      }
    } else if (!left && !right) want = clamp((n.x - n.line) * 0.18, -51, 51)
    n.velocity += (want - n.velocity) * 0.091
    const next = n.line + n.velocity * 0.2
    n.line = clamp(next, n.x - maxPush, n.x + maxPush)
    if (n.line !== next) n.velocity = 0
  }
}

// Every two seconds, commanders can peel off a fraction of their wings.
// Do this for quiet sectors or a numerical advantage, never an entire flank.
// Count ships already en route when committing help, and avoid order churn.
export function redeploy(war) {
  if (war.contact < 0 || war.tick - war.contact < 480) return
  for (let s = 0; s < 2; s++) {
    const sign = 1 - 2 * s,
      home = s * 2,
      far = 2 - home
    const quota = Math.max(1, Math.floor(war.wingCount[s] * 0.037))
    const moved = new Map()
    // Scouts can see a raid being staged. Even a commander losing on every
    // flank will detach defenders before the first attackers reach the gate.
    const gate = war.nodes[home]
    const incoming = gate.assigned[1 - s] + Math.max(0, gate.presence[1 - s] - gate.assigned[1 - s])
    const guard = Math.min(
      Math.ceil(war.count[s] * 0.19),
      Math.ceil(incoming * 0.94 + (war.nodes[1].owner === sign ? war.count[s] * 0.045 : 0)),
    )
    let total = 0
    for (const g of war.wings) {
      if (total >= quota) break
      if (
        g.side !== s ||
        !g.onStation ||
        g.pinned ||
        g.operation ||
        (g.spearhead && war.objective[s] >= 0) ||
        war.tick - g.changed < 60 * 15
      )
        continue
      const source = war.nodes[g.site]
      // A fleet reaching a quiet post first must meet the inbound fleet.
      // Otherwise staggered arrival times let the two sides trade places.
      if (
        frontOrder.includes(source.id) &&
        source.assigned[1 - s] &&
        (source.first < 0 || war.tick - source.first < 60 * 85)
      )
        continue
      // Do not peel a whole wing away on the strength of one scout
      // entering the station radius while its capital ships are still at sea.
      if (g.onStation * 2 < g.alive) continue
      if (source.id === far && war.nodes[1].owner === -sign) continue
      if (source.supply && source.assigned[s] - g.alive < war.count[s] * 0.013) continue
      const relief = gate.assigned[s] < guard
      if (source.id === home && (source.presence[1 - s] || gate.assigned[s] - g.alive < guard))
        continue
      const extra = source.assigned[s] - g.alive
      if (extra < 1 && source.id !== home && source.owner !== -sign) continue
      if (source.force[1 - s] && source.force[s] < source.force[1 - s] * (relief ? 1.3 : 1.8))
        continue
      if (extra < Math.max(1, war.count[s] * source.weight * 0.15) && source.id !== home) continue
      let best = relief ? gate : null,
        rank = relief ? Infinity : 0.26
      for (const n of war.nodes) {
        if (n === source) continue
        const expected = Math.max(1, n.weight * war.count[s])
        const support = Math.max(0, n.assigned[s] - n.presence[s])
        const threat = n.force[1 - s]
        const supplied = n.force[s] + support * 1.4
        const shortage = (threat - supplied) / (1 + supplied + threat)
        let need = Math.max(0, shortage) * 2 + clamp(1 - n.assigned[s] / expected, 0, 1) * 0.66
        if (n.owner === sign) need += 0.32
        if (n.id === 1) need *= 1.44
        if (n.supply) {
          // A surplus on the upper or lower flank can raid the nearest
          // enemy supply post. Escort strength responds to a real threat.
          const friendly = Math.sign(n.x) === -sign
          const sameFlank = source.y * n.y > 0
          const breach =
            sameFlank &&
            !source.supply &&
            source.owner === -sign &&
            (source.line - source.x) * sign > 2350
          // Even a stalled front can support a high-orbit raid from a
          // secured depot. Detach one screen to cut the next reserve route
          // when scouts report a quiet, untested enemy supply station.
          const probe =
            !friendly &&
            n.first < 0 &&
            !n.assigned[s] &&
            war.tick - war.contact >= 16 * 60 &&
            war.nodes[depotFor(s, n.y)].owner === -sign &&
            source.id !== home &&
            source.id !== far &&
            (sameFlank || source.id === 1)
          const enemy = Math.max(n.assigned[1 - s], n.presence[1 - s])
          const cap = war.count[s] * (friendly ? 0.073 : 0.057)
          const goal = friendly ? Math.min(cap, Math.max(enemy * 1.08, expected * 0.55)) : cap
          need = probe
            ? 3.1
            : friendly || breach
              ? Math.max(0, 1 - n.assigned[s] / Math.max(1, goal)) *
                (friendly ? (enemy ? 2.6 : 1.2) : 1.78)
              : 0
        } else if (n.id === home) {
          need = threat > 0 ? 1.5 + shortage * 1.8 : n.owner === -sign ? 0 : 1.6
        } else if (n.id === far) {
          const through = war.nodes[1].owner === -sign
          const raid = source.owner === -sign && (source.line - source.x) * sign > 9600
          const limit = war.count[s] * (through ? 0.34 : 0.054)
          need =
            through || raid
              ? Math.max(0, 1 - n.assigned[s] / Math.max(1, limit)) * (through ? 1.49 : 0.82)
              : 0
        }
        const distance = Math.hypot(source.line - n.line, source.y - n.y)
        const merit = need / (1 + distance / 334000)
        if (merit > rank) {
          best = n
          rank = merit
        }
      }
      if (!best) continue
      source.assigned[s] -= g.alive
      best.assigned[s] += g.alive
      moved.set(best.id, (moved.get(best.id) || 0) + g.alive)
      g.route = best.id
      post(war, g, best.id)
      total++
    }
    if (total) {
      war.transfers[s] += total
      const [id, ships] = [...moved].sort((a, b) => b[1] - a[1])[0]
      if (war.tick - war.lastReport[s] >= 600 || id === home || id === far) {
        war.record(
          war.nodes[id].name + ' · ' + ships.toLocaleString('en-US') + ' ships redirected',
          s,
          id,
        )
        war.lastReport[s] = war.tick
      }
    }
  }
  positions(war)
}
