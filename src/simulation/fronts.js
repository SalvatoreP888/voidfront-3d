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
      seats: [0, 0],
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
export function activeFronts(war) {
  return frontOrder.concat(depots, [0, 2]).filter((id) => war.tick - war.nodes[id].last < 120)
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

// Opposing wings approach a sector along several distinct bearings. The
// central line, a high and low screen and sweeping flanks meet at different
// elevations and depths. The posts are relative to the moving battle line.
const bearings = [
  [0, 0, 0],
  [-1970, 2820, 1090],
  [2190, -2740, -550],
  [2150, 1410, -2960],
  [-1720, -1170, 3140],
  [-2820, -3190, -1630],
  [2710, 3240, 1940],
]
const pattern = [0, 1, 2, 3, 4, 0, 5, 6, 0, 3, 4, 1, 2]
export function post(war, wing, id) {
  const n = war.nodes[id]
  const k = n.seats[wing.side]++
  const point = pattern[k % pattern.length]
  const phase = id * 1.431
  const [depth, lateral, altitude] = bearings[point]
  const c = Math.cos(phase),
    s = Math.sin(phase)
  const radius = k < 5 ? 0 : Math.sqrt((k * 0.61803398875) % 1) * 1450
  const angle = k * 2.3999632297 + phase
  const f = (n.supply || id === 0 || id === 2 ? 0.68 : 1) * war.dispersion
  wing.site = id
  wing.lateral = (lateral * c + altitude * s + radius * Math.cos(angle)) * f
  wing.height = (altitude * c - lateral * s + radius * Math.sin(angle)) * f
  wing.depth = (depth * (id % 2 ? 1 : -1) + Math.sin(angle) * radius * 0.4) * f
  wing.changed = war.tick
}
export function assignWing(war, side, site) {
  const index = war.wings.length
  const wing = {
    side,
    site,
    route: site,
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
    n.assigned.fill(0)
    n.firing.fill(0)
    n.scouts[0].length = n.scouts[1].length = 0
    n.centroid.fill(0)
  }
  for (const g of war.wings) g.alive = g.onStation = 0
  for (let i = 0; i < war.n; i++) {
    if (a.phase[i] === DEAD) continue
    const s = a.side[i],
      g = war.wings[a.group[i]]
    if (g.operation) countMember(war, g, i)
    if (!a.order[i]) {
      g.alive++
      war.nodes[g.site].assigned[s]++
    }
    if (a.phase[i] !== LIVE) continue
    const x = a.x[i],
      y = a.y[i],
      z = a.z[i]
    const n = war.nodes[sectorAt(x, y, z)]
    const plane = (y - n.y) ** 2 + (z - n.z) ** 2
    if ((x - n.x) ** 2 + plane < captureRadius ** 2) {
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

export function positions(war) {
  const a = war.a
  for (const g of war.wings) {
    const n = war.nodes[g.site]
    const side = g.side,
      sign = 1 - 2 * side
    const formation = war.config.fleets[side].formation
    if (g.via) {
      g.gx = g.via[0] + g.depth
      g.gy = g.via[1] + g.lateral
      g.gz = clamp(g.via[2] + g.height, -war.depth + 620, war.depth - 620)
      g.drift = 0
      continue
    }
    const anchored = g.operation ? g.guard : g.pinned || (g.spearhead && war.objective[side] >= 0)
    const curve = [-0.145, 0, 0.155][formation] * Math.abs(g.lateral)
    const offset = anchored ? n.x : n.line
    g.drift = anchored ? 0 : n.velocity
    g.gx = offset + g.depth + sign * (curve - 200)
    g.gy = n.y + g.lateral
    g.gz = n.z + g.height
    if (anchored || g.operation || !g.onStation || !n.scouts[1 - side].length) continue
    // Non-engaged escorts cross a local gap to face a real enemy. They never
    // home in on the average of all enemy positions across the solar system.
    let nearest = -1,
      best = Infinity
    for (const i of n.scouts[1 - side]) {
      const d2 = (a.x[i] - g.gx) ** 2 + (a.y[i] - g.gy) ** 2 + (a.z[i] - g.gz) ** 2
      if (d2 < best) {
        best = d2
        nearest = i
      }
    }
    if (nearest < 0 || best < 1880 ** 2) continue
    const u = Math.min(0.86, 1 - 1000 / Math.sqrt(best))
    g.gx += clamp((a.x[nearest] - g.gx) * u, -1870, 1870)
    g.gy += (a.y[nearest] - g.gy) * u
    g.gz += (a.z[nearest] - g.gz) * u
  }
  war.engine.positions(war)
}

export function advance(war) {
  const [blue, orange] = war.stance.map((s) => [1, 1.16, 0.92][s])
  for (const id of frontOrder) {
    const n = war.nodes[id]
    const left = n.force[0] * blue,
      right = n.force[1] * orange
    let want = 0
    if (n.first >= 0 && left + right > 0) {
      const pressure = (left - right) / (left + right)
      const decisiveness = left * right ? 820 : 1970
      const bias = clamp(pressure * 2.3, -1, 1)
      // After a breakthrough the remaining forces exploit it until the next
      // rally point. A flanking relief force can then push them back again.
      want = decisiveness * bias
      if (!left || !right) {
        const forward = (n.line - n.x) * Math.sign(want)
        const owner = left ? -1 : 1
        if (n.owner !== owner && forward > 200) want = -Math.sign(want) * Math.min(forward, 1320)
      }
    } else if (!left && !right) want = clamp((n.x - n.line) * 0.18, -1350, 1350)
    n.velocity += (want - n.velocity) * 0.23
    const next = n.line + n.velocity * 0.2
    n.line = clamp(next, n.x - maxPush, n.x + maxPush)
    if (n.line !== next) n.velocity = 0
  }
  positions(war)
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
      if (source.id === far && war.nodes[1].owner === -sign) continue
      if (source.supply && source.assigned[s] - g.alive < war.count[s] * 0.013) continue
      const relief = gate.assigned[s] < guard
      if (source.id === home && (source.presence[1 - s] || gate.assigned[s] - g.alive < guard))
        continue
      const extra = source.assigned[s] - g.alive
      if (extra < 1 && source.id !== home && source.owner !== -sign) continue
      if (!relief && source.force[1 - s] && source.force[s] < source.force[1 - s] * 1.42) continue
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
