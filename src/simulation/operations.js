import { DEAD, LIVE, cruiseSpeed, frontNames } from './theater.js'
import { bluePressure, post, positions } from './fronts.js'

export const routes = ['Direct', 'High orbit', 'Low orbit']
export const engaged = (op) => op.state === 'crossing' || op.state === 'holding'

// A read-only inspection. Opening the map, changing the preview and
// canceling must not perturb the next AI decision or advance the RNG.
export function staging(war, side) {
  const groups = war.wings.map((g, index) => ({
    index,
    site: g.site,
    alive: 0,
    waiting: 0,
    near: 0,
    disabled: 0,
    arrival: 0,
    leader: -1,
    flag: false,
    blocked: g.pinned || g.operation || (g.spearhead && war.objective[side] >= 0),
  }))
  const a = war.a
  for (let i = 0; i < war.n; i++) {
    if (a.side[i] !== side || a.phase[i] === DEAD) continue
    const info = groups[a.group[i]]
    info.alive++
    if (a.order[i]) info.blocked = true
    if (!a.speed[i]) info.disabled++
    if (i === war.flag[side]) info.flag = true
    if (a.speed[i] && (info.leader < 0 || a.r[i] > a.r[info.leader])) info.leader = i
    if (a.phase[i] !== LIVE) {
      info.waiting++
      info.arrival += a.enter[i] + 54
      continue
    }
    const n = war.nodes[info.site]
    const plane = (a.y[i] - n.y) ** 2 + (a.z[i] - n.z) ** 2
    if ((a.x[i] - n.line) ** 2 + plane < 11100 ** 2) info.near++
  }
  const teams = war.nodes.map((n) => ({ id: n.id, present: 0, ready: [], mobile: 0, waiting: 0 }))
  for (const g of groups) {
    if (!g.alive) continue
    const home = g.waiting === g.alive
    const source = teams[home ? side * 2 : g.site]
    if (!home && (g.waiting || g.near * 2 < g.alive)) continue
    source.present += g.alive
    if (g.blocked || g.disabled === g.alive) continue
    source.ready.push(g)
    source.mobile += g.alive - g.disabled
    source.waiting += g.waiting
  }
  for (const s of teams) {
    // Commit intact, full-strength flights first. Keep the command ship
    // until the player deliberately empties the post.
    s.ready.sort(
      (a, b) =>
        Number(a.flag) - Number(b.flag) ||
        b.alive - b.disabled - (a.alive - a.disabled) ||
        a.index - b.index,
    )
  }
  return teams
}

export function routePlan(war, side, source, value) {
  const { from, to, wings, path, hold } = value
  const start = war.nodes[from],
    end = war.nodes[to]
  if (
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    !start ||
    !end ||
    from === to ||
    !Number.isInteger(wings) ||
    wings < 1 ||
    !Number.isInteger(path) ||
    !routes[path] ||
    typeof hold !== 'boolean' ||
    !source ||
    source.id !== from ||
    wings > source.ready.length
  )
    return
  const groups = source.ready.slice(0, wings)
  const origin = [start.line, start.y, start.z]
  const destination = [hold ? end.x : end.line, end.y, end.z]
  const via = path
    ? [
        (origin[0] + destination[0]) / 2,
        (origin[1] + destination[1]) / 2,
        path === 1 ? 25400 : -24500,
      ]
    : null
  const gap = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
  const distance = via ? gap(origin, via) + gap(via, destination) : gap(origin, destination)
  let ships = 0,
    departureTotal = 0,
    mustering = 0
  for (const g of groups) {
    ships += g.alive - g.disabled
    if (g.waiting) mustering += g.alive - g.disabled
    departureTotal += (g.waiting ? g.arrival / g.waiting : war.tick) * (g.alive - g.disabled)
  }
  // Estimate time to the edge of the 11,100-unit arrival sphere. Battle damage and motion of the
  // objective can change it after launch.
  const travel =
    groups.reduce((sum, g) => sum + (g.alive - g.disabled) / war.wings[g.index].cruise, 0) / ships
  const eta = Math.round(
    departureTotal / ships +
      60 *
        ((Math.max(0, distance - 11100) * travel) / cruiseSpeed +
          (via ? 7 : 4) +
          (9 * mustering) / ships),
  )
  return {
    side,
    from,
    to,
    hold,
    path,
    origin,
    via,
    destination,
    ships,
    eta,
    left: source.present - ships,
    groups: groups.map((g) => g.index),
    leader: groups[0].leader,
  }
}

function localPressure(war, op) {
  const blue = bluePressure(war, war.nodes[op.to])
  return blue == null || !op.side ? blue : 100 - blue
}

export function dispatch(war, side, value) {
  if (!value || (side !== 0 && side !== 1)) return
  const source = staging(war, side)[value.from]
  const plan = routePlan(war, side, source, value)
  if (!plan) return
  const op = {
    ...plan,
    id: war.operations.length + 1,
    start: war.tick,
    alive: plan.ships,
    initialPressure: localPressure(war, plan),
    state: 'crossing',
    center: plan.origin.slice(),
    passed: !plan.via,
  }
  war.operations.push(op)
  for (const index of op.groups) {
    const wing = war.wings[index]
    wing.operation = op.id
    wing.via = op.via
    wing.guard = op.hold
    post(war, wing, op.to)
  }
  war.record(
    frontNames[op.from] +
      ' → ' +
      frontNames[op.to] +
      ' · ' +
      op.ships.toLocaleString('en-US') +
      ' ships ' +
      (op.hold ? 'to hold' : 'to reinforce'),
    side,
    op.to,
  )
  positions(war)
  return op
}

function detach(war, op) {
  for (const id of op.groups) {
    const g = war.wings[id]
    if (g.operation !== op.id) continue
    g.operation = 0
    g.via = null
    g.guard = false
    g.route = g.site
    g.changed = war.tick
    if (g.spearhead && war.objective[g.side] >= 0) post(war, g, war.objective[g.side])
  }
}
export function release(war, side, id) {
  const op = war.operations[id - 1]
  if (!Number.isInteger(id) || !op || op.side !== side || !engaged(op)) return
  detach(war, op)
  op.state = 'released'
  op.end = war.tick
  war.record(frontNames[op.to] + ' · wings returned to fleet command', op.side, op.to)
  positions(war)
  return op
}

export function resetOperations(war) {
  for (const op of war.operations) {
    if (!engaged(op)) continue
    op.alive = op.ready = op.atWaypoint = op.atTarget = 0
    op.center.fill(0)
    op.leader = -1
  }
}
export function countMember(war, g, i) {
  const op = war.operations[g.operation - 1],
    a = war.a
  if (a.order[i] || !a.speed[i]) return
  op.alive++
  if (op.leader < 0 || a.r[i] > a.r[op.leader]) op.leader = i
  if (a.phase[i] !== LIVE) return
  op.ready++
  const x = a.x[i],
    y = a.y[i],
    z = a.z[i]
  op.center[0] += x
  op.center[1] += y
  op.center[2] += z
  if (!op.passed) {
    if ((x - g.gx) ** 2 + (y - g.gy) ** 2 + (z - g.gz) ** 2 < 5100 ** 2) op.atWaypoint++
  } else {
    const dest = war.nodes[op.to]
    const at = op.hold ? dest.x : dest.line
    if ((x - at) ** 2 + (y - dest.y) ** 2 + (z - dest.z) ** 2 < 11100 ** 2) op.atTarget++
  }
}
export function trackOperations(war) {
  for (const op of war.operations) {
    if (!engaged(op)) continue
    if (!op.alive) {
      detach(war, op)
      op.state = 'dispersed'
      op.end = war.tick
      war.record(frontNames[op.to] + ' · formation dispersed', op.side, op.to)
      continue
    }
    for (let i = 0; i < 3; i++) op.center[i] = op.ready ? op.center[i] / op.ready : op.origin[i]
    if (op.state === 'holding') continue
    if (!op.passed && op.atWaypoint * 2 >= op.alive) {
      op.passed = true
      for (const id of op.groups) if (war.wings[id].operation === op.id) war.wings[id].via = null
    } else if (op.passed && op.atTarget * 2 >= op.alive) {
      op.state = op.hold ? 'holding' : 'joined'
      op.arrived = war.tick
      if (!op.hold) {
        op.end = war.tick
        detach(war, op)
      }
      const status = op.hold ? 'defense established' : 'reinforcements arrived'
      // Report the two observations, without attributing every change to
      // this order. Other flights and casualties also affect the balance.
      const before = op.initialPressure
      const after = localPressure(war, op)
      const change =
        before == null || after == null
          ? ''
          : ` · ${op.side ? 'Orange' : 'Blue'} pressure ${before}% → ${after}%`
      const event = war.record(frontNames[op.to] + ' · ' + status + change, op.side, op.to)
      event.priority = true
    }
  }
}
