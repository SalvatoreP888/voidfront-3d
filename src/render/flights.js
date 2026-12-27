import { DEAD, LIVE, DROP, WARP, frontNames } from '../simulation/theater.js'
import { sectorAt } from '../simulation/fronts.js'
import { WING_SIZE } from '../simulation/formation.js'

// A section can have noncontiguous IDs in a mixed wing. Flight IDs are
// permanent, even after another pilot takes over as leader.
export function flightMembers(w, id, includeLost = false) {
  const { a } = w
  const flight = a.flight[id]
  const members = []
  if (!flight) return members
  for (let i = flight - 1; i < Math.min(w.n, flight - 1 + WING_SIZE); i++) {
    if (a.flight[i] === flight && (includeLost || a.phase[i] !== DEAD)) members.push(i)
    else if (a.flight[i] && a.flight[i] !== flight) break
  }
  return members
}

// Keep command and views on the same member after a casualty. There can
// be up to one census interval between a kill and a formal transfer.
export function flightLead(w, id) {
  const { a } = w
  const first = a.flight[id] - 1
  if (!(first >= 0)) return -1
  const lead = a.lead[first]
  if (a.phase[lead] !== DEAD && a.flight[lead] === first + 1) return lead
  return flightMembers(w, first)[0] ?? -1
}

export function flightOrders(w, id) {
  const lead = flightLead(w, id)
  if (lead < 0) return []
  return [lead, ...flightMembers(w, id).filter((i) => i !== lead)]
}

// Select once at a cut, never by per-frame visibility. Deliberately prefer
// complete formations and two-way exchanges to a lone scout out of range.
export function flightSubject(w, side, site = -1, skip = -1, take = 0) {
  const { a } = w
  let peak = -1,
    id = -1
  const exclude = a.flight[skip]
  for (let i = 0; i < w.n; i++) {
    if (!a.flight[i] || i !== a.lead[i] || a.phase[i] === DEAD || a.flight[i] === exclude) continue
    if (side >= 0 && a.side[i] !== side) continue
    if (site >= 0 && (a.phase[i] !== LIVE || sectorAt(a.x[i], a.y[i], a.z[i]) !== site)) continue
    const hot = w.tick - a.fireAt[i] < 125
    const active = a.phase[i] === LIVE
    const speed2 = a.vx[i] ** 2 + a.vy[i] ** 2 + a.vz[i] ** 2
    const inBattle = w.contact >= 0
    const score =
      (active ? 3 : 0) +
      (hot ? 7 : 0) +
      (a.target[i] >= 0 ? 3 : 0) +
      (inBattle && speed2 > 110 ** 2 && speed2 < 440 ** 2 ? 3 : 0) +
      (a.escort[i] && !inBattle ? 2 : 0) +
      a.hull[i] / w.templates[a.type[i]].hull +
      (Math.imul(i + (take + 1) * 413, 2654435761) >>> 0) / 4294967296
    // At least one intact element and a live lead make a useful shot.
    if (score + 8 <= peak) continue
    const members = flightMembers(w, i)
    let near = 0
    for (const j of members) {
      if ((a.x[j] - a.x[i]) ** 2 + (a.y[j] - a.y[i]) ** 2 + (a.z[j] - a.z[i]) ** 2 < 107 ** 2)
        near++
    }
    if (score + near > peak) {
      id = i
      peak = score + near
    }
  }
  return id
}

// Prefer a real bomber closing on the marked capital. An order, loss of
// contact or absence of bombers leaves the ordinary flyby in the cut list.
export function strikeSubject(w, pinned = -1) {
  if (!w.wings.some((g) => g.strike >= 0)) return -1
  const { a } = w
  let best = 0,
    pick = -1
  for (let i = 0; i < w.n; i++) {
    if (a.phase[i] !== LIVE || a.order[i] || w.templates[a.type[i]].bp.kind !== 1) continue
    const j = a.target[i]
    if (j < 0 || w.wings[a.group[i]].strike !== j || a.phase[j] !== LIVE) continue
    if (pinned >= 0 && sectorAt(a.x[i], a.y[i], a.z[i]) !== pinned) continue
    const x = a.x[j] - a.x[i],
      y = a.y[j] - a.y[i],
      z = a.z[j] - a.z[i]
    const dist = Math.hypot(x, y, z)
    if (dist < 630 || dist > 1870 || Math.abs(z) > dist * 0.62) continue
    const approach = (x * a.vx[i] + y * a.vy[i] + z * a.vz[i]) / dist
    if (approach < 10 || approach > 250) continue
    const score =
      (a.r[j] * (a.ready[i] < w.tick + 168 ? 1.7 : 1) * (a.hull[i] / w.templates[a.type[i]].hull)) /
      (1 + Math.abs(1180 - dist) / 470)
    if (score > best) {
      best = score
      pick = i
    }
  }
  return pick
}

// A small wreck cools quickly. Widen toward the surviving flight or the
// nearby exchange. Choose once per loss so two crossing pilots do not fight
// for the camera as it pulls back.
export function survivor(w, hero, enemy) {
  const { a } = w
  let pick = -1,
    best = Infinity
  for (let j = 0; j < w.n; j++) {
    if (a.phase[j] !== LIVE || a.system[j] !== a.system[hero]) continue
    const d2 = (a.x[j] - a.x[hero]) ** 2 + (a.y[j] - a.y[hero]) ** 2 + (a.z[j] - a.z[hero]) ** 2
    if (d2 > 1800 ** 2) continue
    const nearby = a.flight[hero] === a.flight[j] ? 0.24 : j === enemy ? 0.5 : 1
    const score = (nearby * d2) / (1 + Math.min(1, a.r[j] / 90))
    if (score < best) {
      best = score
      pick = j
    }
  }
  return pick
}

export function nextFlag(w, current = -1) {
  const flags = []
  for (let j = 0; j < Math.max(...w.flagships.map((f) => f.length)); j++) {
    for (const side of [0, 1]) {
      const i = w.flagships[side][j]
      if (i !== undefined && w.a.phase[i] !== DEAD) flags.push(i)
    }
  }
  return flags.length ? flags[(flags.indexOf(current) + 1) % flags.length] : -1
}

// Use an actual ship for every flyby, even with edited rosters. A wing
// headed for a different front gives each cut a distinct backdrop.
export function approaching(w, side, kind, take) {
  const { a } = w
  if (kind === 0) {
    const i = flightSubject(w, side, -1, -1, take)
    if (i >= 0 && a.phase[i] === LIVE) return i
  }
  let pick = -1,
    best = -Infinity
  for (let i = 0; i < w.n; i++) {
    if (a.side[i] !== side || a.phase[i] !== LIVE) continue
    const role = w.templates[a.type[i]].bp.kind
    const g = w.wings[a.group[i]]
    const dist2 = (g.gx - a.x[i]) ** 2 + (g.gy - a.y[i]) ** 2 + (g.gz - a.z[i]) ** 2
    const score =
      (role === kind ? 18 : 0) +
      (g.site !== 1 && g.site <= 10 ? 1 : 0) +
      (dist2 > 6000 ** 2 ? 5 : 0) +
      (kind === 6 && a.nextBay[i] && dist2 < 30200 ** 2 ? 5 : 0) +
      Math.min(1.4, a.r[i] / 123) +
      (Math.imul(i + take * 31, 2654435761) >>> 0) / 4294967296
    if (score > best) {
      best = score
      pick = i
    }
  }
  return pick
}

export function routeTo(w, id) {
  const { a } = w
  if (a.phase[id] !== LIVE) return null
  const wing = w.wings[a.group[id]]
  const name = frontNames[wing.site]
  const distance = Math.hypot(wing.gx - a.x[id], wing.gy - a.y[id], wing.gz - a.z[id])
  const remaining = Math.hypot(
    wing.gx + a.slotX[id] - a.x[id],
    wing.gy + a.slotY[id] - a.y[id],
    wing.gz + a.slotZ[id] - a.z[id],
  )
  return { name, distance, remaining, site: wing.site }
}

const fmt = new Intl.NumberFormat('en-US')
// Report the observed hull's own position. A reinforcement entering the
// lane cannot turn a ship already in Centauri back into a warp contact.
export function underway(w, i, width) {
  const { a } = w
  if (i < 0 || i >= w.n) return null
  const gate = w.nodes[a.side[i] * 2]
  if (a.phase[i] === WARP) return { label: 'Warp → ' + gate.name }
  if (a.phase[i] === DROP) return { label: gate.name + ' · Normal space' }
  if (a.order[i] || a.hangar[i]) return null
  const route = routeTo(w, i)
  if (!route || route.remaining < 3800) return null
  const wing = w.wings[a.group[i]]
  const fromGate = w.contact < 0 && a.leave[i] && !wing.operation && !wing.pinned
  const distance = fmt.format(Math.round(route.remaining / 10) * 10)
  const origin = fromGate && width >= 720 ? gate.name + ' → ' : ''
  const point = wing.via ? 'Waypoint' : route.name
  const label = 'Normal space · ' + origin + point + ' · ' + distance + ' to go'
  if (!fromGate) return { label }
  const length = Math.hypot(
    wing.gx + a.slotX[i] - gate.x,
    wing.gy + a.slotY[i] - a.rallyY[i],
    wing.gz + a.slotZ[i] - a.rallyZ[i],
  )
  return {
    label,
    side: a.side[i],
    fraction: Math.max(0, 1 - route.remaining / Math.max(1, length)),
  }
}
