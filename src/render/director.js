import {
  DEAD,
  LIVE,
  WARP,
  homeGate,
  departureSequence,
  gateX,
  frontNames,
  systemNames,
} from '../simulation/theater.js'
import { advancingSide, sectorAt } from '../simulation/fronts.js'
import { acquire, track } from './torpedo.js'
import { wreckDrift } from './fracture.js'
import { approaching, flightSubject, flightMembers, strikeSubject, survivor } from './flights.js'

// The cut list is in simulation seconds. Camera paths use the same clock as
// the ships, so pausing freezes a flyby and replays work at any selected rate.
const contact = [
  ['Engagement', 4.8],
  ['Guns', 3.65],
]
const pursuit = [
  ['Pass', 3.5],
  ['Torpedo', 2.47],
  ['Pursuit', 3.25],
  ['Dogfight', 4.45],
]
const battery = [
  ['Broadside', 4.55],
  ['Deck', 3.1],
  ['Command', 4.8],
]
const wide = ['Front', 3.6]
const raid = [
  ['Raid', 4.4],
  ['Impact', 3.4],
]
const screen = ['Screen', 5.2]
// Cut in short sequences. Later rotations change the order of the scenes
// while retaining the time window for an actual relief flight to arrive.
const sequences = [
  [...contact, ...pursuit, ...battery, wide, ...raid, screen],
  [...contact, ...pursuit, screen, ...raid, wide, ...battery],
  [...contact, ...pursuit, wide, ...battery, screen, ...raid],
]
const loop = sequences[0].reduce((sum, [, seconds]) => sum + seconds, 0)
const followUp = {
  Guns: 'Engagement',
  Torpedo: 'Pass',
  Pursuit: 'Torpedo',
  Deck: 'Broadside',
  Impact: 'Raid',
}
const limit = (n, min = 0, max = 1) => (n < min ? min : n > max ? max : n)
const smooth = (v) => v * v * (3 - 2 * v)
const ease = (v) => v * 0.38 + smooth(v) * 0.62
const mix = (x, y, u) => x + (y - x) * u
const active = (war, i) => i >= 0 && i < war.n && war.a.phase[i] !== DEAD
const medium = (kind) => kind === 'Engagement' || kind === 'Screen' || kind === 'Raid'

// Prefer a live exchange over a sector with high cumulative losses. Return
// to an earlier location only after seeing the fighting on another flank.
function selectFront(war, kind, take, previous) {
  const prior = previous?.front ?? -1
  // Finish an exchange at the same location while both lines are active.
  if (prior >= 0 && followUp[kind] === previous.kind) {
    const n = war.nodes[prior]
    if (war.tick - n.last < 60 && n.firing[0] && n.firing[1]) return prior
  }
  const hot = war.nodes.filter((n) => war.tick - n.last < 120)
  if (!hot.length) {
    for (const n of war.nodes) if (n.presence[0] + n.presence[1]) hot.push(n)
  }
  const rank = (n) => {
    let value = Math.sqrt(n.firing[0] * n.firing[1]) + (n.firing[0] + n.firing[1]) * 0.15
    if (war.tick - n.last < 15) value += 18
    if (kind === 'Raid' && (n.supply || n.id === 0 || n.id === 2)) value = (value + 200) * 18
    if (n.id === prior) value *= 0.35
    if (kind === 'Broadside' && n.firing[0] && n.firing[1] && advancingSide(n) >= 0) {
      value *= 1 + Math.min(3, Math.abs(n.velocity) / 48)
    }
    // A 1,860-unit gate fills the gap between the columns. Keep gate
    // approaches for the raid and use the open line for the fleet view.
    if (kind === 'Screen' && (n.id === 0 || n.id === 2)) value *= 0.1
    return value
  }
  hot.sort((a, b) => rank(b) - rank(a))
  const top = medium(kind) || kind === 'Broadside' ? 1 : 4
  return hot[take % Math.min(top, hot.length)]?.id ?? 1
}

// Scout real incoming fire for a potential hull breach. The camera knows
// where rounds are heading, but neither predicts the combat RNG nor changes it.
// A nimble target can still dodge the salvo or get its shields back in time.
function underFire(w, front, pinned) {
  const a = w.a
  const danger = new Map()
  for (const p of w.cast) {
    const i = p.j
    const left = (p.at - w.tick) / 60
    if (a.phase[i] !== LIVE || left < 0 || left > 1.47) continue
    const hp = a.hull[i] + a.shield[i]
    if (hp > 1100 || hp <= 0) continue
    let shot = danger.get(i)
    if (!shot) {
      const site = sectorAt(a.x[i], a.y[i], a.z[i])
      if (pinned >= 0 && site !== pinned) continue
      shot = { site, hp, damage: 0, time: 0, immediate: 0 }
      danger.set(i, shot)
    }
    const guided = p.k === 'missile' || p.k === 'lens' || p.k === 'beam' || p.k === 'arc'
    const miss = guided
      ? 0
      : (a.x[i] + a.vx[i] * left - p.tx) ** 2 +
        (a.y[i] + a.vy[i] * left - p.ty) ** 2 +
        (a.z[i] + a.vz[i] * left - p.tz) ** 2
    const damage = p.amount * (miss > (a.r[i] + 55) ** 2 ? 0.35 : 1)
    if (left <= 0.47) shot.immediate += damage
    shot.damage += damage
    shot.time += damage * left
  }
  let id = -1,
    best = 0
  for (const [i, target] of danger) {
    const certainty = target.damage / target.hp
    if (certainty < 0.77) continue
    const delay = target.time / target.damage
    const score =
      ((a.r[i] + 3) *
        (target.site === front ? 1.45 : 1) *
        Math.min(1.46, certainty) *
        (target.immediate > target.hp * 0.85 ? 0.09 : 1)) /
      (1 + Math.abs(delay - 0.81) * 2.22)
    if (score > best) {
      best = score
      id = i
    }
  }
  return id
}

function action(w, shot, pinned) {
  const a = w.a
  const strike = shot.kind === 'Pass' ? strikeSubject(w, pinned) : -1
  if (strike >= 0) {
    shot.kind = 'Strike'
    shot.front = sectorAt(a.x[strike], a.y[strike], a.z[strike])
  }
  const endangered = shot.mark ?? (shot.kind === 'Impact' ? underFire(w, shot.front, pinned) : -1)
  if (endangered >= 0) shot.front = sectorAt(a.x[endangered], a.y[endangered], a.z[endangered])
  const n = w.nodes[shot.front]
  let pick = strike >= 0 ? strike : endangered,
    best = strike >= 0 ? Infinity : 0
  const prefer = (shot.take + (shot.kind === 'Guns' ? 1 : 0)) % 2
  const chase = shot.kind === 'Pursuit'
  const blast = shot.kind === 'Impact'
  const opening = shot.kind === 'Engagement'
  if (shot.kind === 'Dogfight') {
    pick = flightSubject(w, -1, n.id, -1, shot.take)
    if (pick >= 0) {
      shot.members = flightMembers(w, pick)
      best = Infinity
    } else shot.kind = 'Pursuit'
  }
  if (shot.kind === 'Command') {
    const leaders = [...w.flagships[prefer], ...w.flagships[1 - prefer]]
    for (const id of leaders) {
      if (a.phase[id] !== LIVE) continue
      const site = sectorAt(a.x[id], a.y[id], a.z[id])
      if (pinned >= 0 && site !== pinned) continue
      const score =
        (w.tick - a.fireAt[id] < 132 ? 9 : 0) +
        (a.target[id] >= 0 ? 5 : 0) +
        (a.side[id] === prefer ? 1 : 0) +
        a.hull[id] / w.templates[a.type[id]].hull +
        Math.cos((shot.take + id) * 77)
      if (score > best) {
        pick = id
        best = score
        shot.front = site
      }
    }
    if (pick >= 0) best = Infinity
    else shot.kind = 'Pass'
  }
  // Resolve both ends of an actual exchange. This uses simulation state, so
  // hiding tracers or changing graphics quality never removes a candidate.
  for (let i = 0; best !== Infinity && endangered < 0 && i < w.n; i++) {
    if (a.phase[i] !== LIVE) continue
    const fired = w.tick - a.fireAt[i]
    const hit = w.tick - a.hitAt[i]
    if (fired > 125 && hit > 125 && !opening) continue
    if (sectorAt(a.x[i], a.y[i], a.z[i]) !== n.id) continue
    const target = a.target[i]
    const duel = target >= 0 && a.phase[target] === LIVE
    const d = w.templates[a.type[i]]
    const hp = a.hull[i] / d.hull
    const speed = a.vx[i] ** 2 + a.vy[i] ** 2 + a.vz[i] ** 2
    const orbit = chase ? limit(Math.sqrt(speed) / 270, 0.19, 1.8) : 1
    const health = blast ? 1 / (0.16 + hp) : limit(hp * 1.6, 0.15, 1)
    let score = (a.r[i] + (chase ? 10 : 0)) * health * orbit
    if (a.side[i] === prefer) score *= 1.38
    if (opening) {
      // Establish scale with a living capital in the foreground, looking
      // down the length of its formation as the first batteries open up.
      score *= (a.r[i] / 30) ** 2
      if (a.y[i] < n.y - 500) score *= 0.4
      if (Math.abs(a.z[i] - n.z) > 1700) score *= 0.5
    }
    if (duel) score *= 2.15
    if (chase) {
      const enemySpeed = duel ? Math.hypot(a.vx[target], a.vy[target], a.vz[target]) : 0
      const alignment =
        enemySpeed > 1
          ? (a.vx[i] * a.vx[target] + a.vy[i] * a.vy[target] + a.vz[i] * a.vz[target]) /
            (Math.sqrt(speed) * enemySpeed + 1)
          : 0
      if (duel && speed > 100 ** 2 && speed < 745 ** 2 && enemySpeed < 800) score *= 2.7 + alignment
      if (d.bp.kind === 0) score *= 13
      else if (d.bp.kind < 3) score *= 4.7
      if (hit < 15) score *= 1.35
    }
    if (shot.kind === 'Broadside' && duel) {
      // Keep the battery in profile as the two columns pass one another.
      const crossing = Math.abs(a.vy[i]) / (1 + Math.sqrt(speed))
      score *= (1 + Math.min(6, d.battery.length) * 0.5) * (0.4 + crossing) * health
      if (a.reload[i] < w.tick + 45) score *= 1.7
    }
    if (shot.kind === 'Deck') {
      // Look for a capital ship already bearing down on a living target.
      // Broadside ships can be moving sideways relative to their guns.
      if (duel && speed > 25 ** 2 && speed < 750 ** 2 && hp > 0.58) {
        const x = a.x[target] - a.x[i],
          y = a.y[target] - a.y[i],
          z = a.z[target] - a.z[i]
        const approach =
          (x * a.vx[i] + y * a.vy[i] + z * a.vz[i]) /
          Math.max(1, Math.hypot(x, y, z) * Math.sqrt(speed))
        score *= 1 + 5.7 * limit((approach - 0.6) / 0.4) ** 2
        score *= 1.7 - Math.min(1, Math.abs(a.vz[i]) / Math.sqrt(speed))
        if (d.bp.faction === 0 && d.bp.kind >= 3) score *= 1.5
      } else score *= 0.08
    }
    if (hit < 32) score *= blast ? 4.4 : 1.3
    if (fired < 24) score *= 1.68
    if (speed > 1450 ** 2) score *= 0.15
    if (medium(shot.kind)) {
      const r2 = (a.x[i] - n.fireX) ** 2 + (a.y[i] - n.fireY) ** 2 + (a.z[i] - n.fireZ) ** 2
      score /= 1 + r2 / 3000000
    }
    if (score > best) {
      pick = i
      best = score
    }
  }
  if (pick < 0) {
    // On a quiet pinned front stay with the defenders. A newly arriving
    // patrol may not have fired yet.
    let closest = 14000 ** 2
    for (let i = 0; i < w.n; i++) {
      if (a.phase[i] !== LIVE) continue
      const d = (a.x[i] - n.line) ** 2 + (a.y[i] - n.y) ** 2 + (a.z[i] - n.z) ** 2
      if (d < closest) {
        closest = d
        pick = i
      }
    }
    if (pick < 0) return
  }
  const j = shot.attacker ?? a.target[pick]
  shot.hero = pick
  shot.enemy = j
  if (shot.kind === 'Screen') {
    // A frontage extends several thousand units. Frame one real exchange,
    // then sail along the line instead of chasing each change of target.
    const duel = j >= 0 && a.phase[j] === LIVE
    shot.line = {
      x: (duel ? (a.x[pick] + a.x[j]) / 2 : n.fireX) - n.line,
      y: duel ? (a.y[pick] + a.y[j]) / 2 : a.y[pick],
      z: duel ? (a.z[pick] + a.z[j]) / 2 : a.z[pick],
    }
  }
  shot.sign = a.side[pick] === 0 ? 1 : -1
  const duel = j >= 0 && a.phase[j] === LIVE
  const dx = duel ? a.x[j] - a.x[pick] : a.vx[pick]
  const dy = duel ? a.y[j] - a.y[pick] : a.vy[pick]
  const dz = duel ? a.z[j] - a.z[pick] : a.vz[pick]
  shot.bearing = Math.atan2(-dx, -dy)
  shot.elevation = limit(Math.atan2(-dz, Math.hypot(dx, dy)), -0.83, 0.82)
  shot.heading = Math.atan2(-a.vx[pick], -a.vy[pick])
  // Dolly past the flank that puts the opposing battery beyond the hull.
  shot.turn = Math.sin(shot.bearing - shot.heading) < 0 ? -1 : 1
  shot.lift = limit(Math.atan2(-a.vz[pick], Math.hypot(a.vx[pick], a.vy[pick])), -0.78, 0.78)
}

function cue(c, w, id, kind, u, take = 0, side = 0) {
  const change = id !== c.segment
  if (change) {
    const prior = c.shot
    const shot = (c.shot = { kind, take, hero: -1, sign: 1, front: -1, enemy: -1 })
    c.segment = id
    if (w.contact >= 0 && kind !== 'Front') {
      shot.front = c.pinnedFront >= 0 ? c.pinnedFront : selectFront(w, kind, take, prior)
      // Keep a bomber's next shot on its actual target, even if a torpedo
      // has just hit, the tracer layer is off, or a pilot was shot down.
      if (kind === 'Torpedo' && prior?.kind === 'Strike' && active(w, prior.enemy)) {
        shot.front = prior.front
        shot.mark = prior.enemy
        shot.attacker = prior.hero
      }
      if (kind !== 'Torpedo' || c.reduced || c.trails === 2 || !acquire(w, shot, c.pinnedFront)) {
        if (kind === 'Torpedo') shot.kind = 'Impact'
        action(w, shot, c.pinnedFront)
      }
    } else if (kind !== 'Front' && kind !== 'Gate') {
      shot.hero = w.flag[side]
      shot.sign = side ? -1 : 1
    }
    if (shot.front >= 0) {
      const n = w.nodes[shot.front]
      const advance = advancingSide(n)
      // Freeze the report for this shot. Do not flicker when the line wavers.
      shot.report =
        w.tick - n.last >= 120
          ? 'Standing by'
          : n.supply
            ? 'Supply raid'
            : advance >= 0
              ? advance
                ? 'Orange advancing'
                : 'Blue advancing'
              : 'Alpha Centauri'
    }
    c.front = shot.front
    c.snap = true
    c.jumpCut = false
    c.shake = 0
    c.transition = 0
  }
  c.shot.u = limit(u)
  return c.shot
}

// In longer campaigns follow the next relief flight all the way from
// the home system to its actual drop point. A sector lock or a manual
// cut takes precedence. An exhausted fleet has no convoy to photograph.
const convoyLength = sequences[0].slice(0, 4).reduce((length, cut) => length + cut[1], 0)
function reliefFlight(w, start) {
  const a = w.a
  let hero = -1,
    best = 0
  for (const { start: first, end } of w.arriving) {
    for (let i = first; i < end; i++) {
      if (a.phase[i] >= WARP || !a.origin[i]) continue
      const until = a.leave[i] / 60 - start
      if (until < 2.45 || until > 5.9) continue
      const side = a.side[i]
      const rank =
        (a.r[i] * (w.count[side] < w.count[1 - side] ? 1.32 : 1)) /
        (1 + Math.abs(until - 3.05) * 0.4 + Math.hypot(a.rallyY[i], a.rallyZ[i]) / 7200)
      if (rank <= best) continue
      best = rank
      hero = i
    }
  }
  if (hero < 0) return null
  return {
    hero,
    sign: a.side[hero] ? -1 : 1,
    start,
    leave: a.leave[hero] / 60,
    arrive: a.enter[hero] / 60,
    end: start + convoyLength,
    heading: Math.atan2(-a.vx[hero], -a.vy[hero]),
  }
}

function escort(c, b, t, flight) {
  const { hero, sign, start, leave, arrive, end, heading } = flight
  const system = b.a.system[hero]
  const lane = system >= 3
  const landing = system === 1
  const kind = landing ? 'Reentry' : lane ? 'Bridge' : 'Reserve'
  if (c.shot?.flight !== flight || c.shot.kind !== kind) {
    const site = landing ? b.a.side[hero] * 2 : -1
    c.shot = { hero, sign, flight, kind, heading, site, front: -1, next: end - b.contact / 60 }
    c.front = -1
    c.segment = 'relief-' + kind
    c.snap = true
    c.shake = 0
  }
  c.shot.u = limit(
    landing
      ? (t - arrive) / (end - arrive)
      : lane
        ? (t - leave) / (arrive - leave)
        : (t - start) / (leave - start),
  )
  return c.shot
}

// The normal-space leg lasts many minutes. Move between divisions
// on different headings, with occasional wide shots to show real progress.
// These are views of the continuous simulation. A cut never moves a ship.
const passage = [
  ['Convoy', 1, 7],
  ['Formation', 0, 0],
  ['Flyby', 1, 4],
  ['Armada', 0, 5],
  ['Runway', 0, 6],
  ['Formation', 1, 0],
  ['Front', 0, 3],
  ['Flyby', 0, 9],
  ['Armada', 1, 8],
  ['Convoy', 0, 7],
  ['Runway', 1, 6],
  ['Formation', 0, 0],
  ['Flyby', 1, 3],
  ['Armada', 0, 5],
]
// Catch a real pair rolling along the flight deck. A fleet with no
// carriers, an interrupted approach or a manual cut keeps the normal flyby.
function launchShot(c, b, t) {
  const a = b.a
  const prev = c.shot
  if (prev?.kind === 'Launch' && active(b, prev.hero)) {
    const age = t - a.enter[prev.hero] / 60
    if (age >= 0 && age < 4.76) {
      prev.u = age / 4.76
      return prev
    }
    return
  }
  // The original manifest is consecutive, with newly launched flights
  // at the tail. No spatial scan is needed to pick up a fresh flight.
  const first = b.strength[0] + b.strength[1]
  for (let i = b.n - 1; i >= first; i--) {
    if (b.tick - a.origin[i] > 23) break
    const parent = a.hangar[i] - 1
    if (parent < 0 || a.file[i] !== 0 || a.rallyZ[i] <= 0 || a.phase[i] !== LIVE) continue
    if (a.system[parent] !== 1 || a.phase[parent] !== LIVE) continue
    const shot = cue(c, b, 'launch-' + i, 'Launch', (b.tick - a.enter[i]) / (60 * 4.76))
    shot.hero = i
    shot.deck = parent
    shot.heading = Math.atan2(-a.startX[i], -a.startY[i])
    shot.lift = Math.atan2(a.startZ[i], Math.hypot(a.startX[i], a.startY[i]))
    shot.front = b.wings[a.group[i]].site
    shot.turn = Math.sign(a.rallyY[i])
    c.front = shot.front
    return shot
  }
}
function crossing(c, b, t) {
  const span = 10.8
  const index = Math.floor(t / span)
  const take = index + (c.passageOffset || 0)
  // Carriers launch when their actual hull nears a post. Photograph a
  // fresh launch when it happens, regardless of the route or fleet size.
  if (
    !c.reduced &&
    !c.passageOffset &&
    (c.shot?.kind === 'Launch' || b.tick - (c.lastLaunch ?? -Infinity) > 60 * 50)
  ) {
    const launch = launchShot(c, b, t + b.a.enter[b.flag[0]] / 60 + departureSequence)
    if (launch) {
      c.lastLaunch = b.tick
      return launch
    }
  }
  const [kind, side, role] = passage[take % passage.length]
  const id = 'sail-' + take
  const change = c.segment !== id
  const shot = cue(c, b, id, kind, (t - index * span) / span, take, side)
  if (change && kind !== 'Front') {
    const i = approaching(b, side, role, take)
    if (i < 0) {
      shot.kind = 'Front'
      return shot
    }
    const a = b.a
    shot.hero = i
    shot.front = b.wings[a.group[i]].site
    shot.report = frontNames[shot.front] + ' approach'
    shot.heading = Math.atan2(-a.vx[i], -a.vy[i])
    shot.turn = take % 2 ? 1 : -1
    if (kind === 'Formation') {
      if (a.flight[i]) shot.members = flightMembers(b, i)
      else shot.kind = 'Convoy'
    }
    if (role !== 0 && b.templates[a.type[i]].bp.kind !== role) {
      if (a.flight[i]) {
        shot.members = flightMembers(b, i)
        shot.kind = 'Formation'
      } else shot.kind = 'Flyby'
    }
    c.front = shot.front
  }
  return shot
}

// A timeline highlight uses the actors and clock of the rebuilt battle.
// Watching it does not restore any camera state or inject a gameplay order.
function replayMoment(c, b, t) {
  const { hero, enemy, tick, from, front, kind } = c.moment
  const a = b.a
  const end = tick / 60 + 3.3
  const cut = tick / 60 + 0.23
  if (t >= end || hero < 0 || hero >= b.n || (kind === 'Strike' && !(enemy >= 0 && enemy < b.n))) {
    c.director(front)
    c.snap = true
    return null
  }
  const impact = kind === 'Strike' && t >= cut
  const id = impact ? enemy : hero,
    other = impact ? hero : enemy
  const key = impact ? 'replay-impact' : 'replay-' + kind
  if (c.segment !== key) {
    c.segment = key
    c.front = front
    c.shot = {
      kind: impact ? 'Impact' : kind,
      hero: id,
      enemy: other ?? -1,
      sign: a.side[id] ? -1 : 1,
      front,
      report: frontNames[front],
      heading: Math.atan2(-a.vx[id], -a.vy[id]),
    }
    if (impact) {
      const dx = a.x[id] - a.x[other],
        dy = a.y[id] - a.y[other]
      c.shot.bearing = Math.atan2(dx, dy)
      c.shot.elevation = Math.atan2(a.z[id] - a.z[other], Math.hypot(dx, dy))
    }
    c.shake = c.transition = 0
    c.snap = true
  }
  const start = impact ? cut : from / 60
  const stop = kind === 'Strike' && !impact ? cut : end
  c.shot.u = limit((t - start) / Math.max(0.05, stop - start))
  return c.shot
}

function sequence(c, b, t) {
  if (c.moment) {
    const shot = replayMoment(c, b, t)
    if (shot) return shot
  }
  if (b.contact < 0) {
    const departure = b.a.leave[b.flag[0]] / 60
    const arrival = b.a.enter[b.flag[0]] / 60
    const first = Math.min(3.95, departure * 0.49)
    const second = Math.min(b.a.leave[b.flag[1]] / 60, departure * 0.808)
    if (t < first) return cue(c, b, 'earth', 'Departure', t / first)
    if (t < second) return cue(c, b, 'nidus', 'Counterpart', (t - first) / (second - first), 0, 1)
    if (t < departure) return cue(c, b, 'gate', 'Gate', (t - second) / (departure - second))
    if (t < arrival) return cue(c, b, 'jump', 'Slipstream', (t - departure) / (arrival - departure))
    const since = t - arrival
    // Keep both exits in view long enough for even the slow command rank
    // to clear the aperture. An early launch can stagger the two fleets.
    if (since < 11) return cue(c, b, 'west-exit', 'Arrival', since / 11)
    if (since < 21 && b.a.system[b.flag[1]] === 1)
      return cue(c, b, 'east-exit', 'Arrival', (since - 11) / 10, 0, 1)
    if (since < 29 && active(b, b.flag[0]))
      return cue(c, b, 'approach', 'Approach', (since - 21) / 8)
    if (since < departureSequence)
      return cue(c, b, 'routes', 'Front', (since - 29) / (departureSequence - 29))
    return crossing(c, b, since - departureSequence)
  }
  const age = Math.max(0, t - b.contact / 60 + c.cutOffset + 1e-7)
  const allowFlight = c.film && c.pinnedFront < 0 && c.cutOffset === 0 && !c.reduced
  const flight = c.shot?.flight
  if (allowFlight && flight && c.segment && t < flight.end && active(b, flight.hero))
    return escort(c, b, t, flight)
  const cycle = Math.floor(age / loop)
  const cuts = sequences[cycle % sequences.length]
  let btime = age - cycle * loop
  for (let i = 0; i < cuts.length; i++) {
    const [kind, length] = cuts[i]
    if (btime < length || i === cuts.length - 1) {
      const local = kind === 'Front' && c.pinnedFront >= 0 ? 'Screen' : kind
      const key = cycle * cuts.length + i
      if (allowFlight && cycle > 0 && c.segment !== key && btime < 0.4) {
        const convoy = reliefFlight(b, t - btime)
        if (convoy) return escort(c, b, t, convoy)
      }
      const shot = cue(c, b, key, local, btime / length, cycle * 3 + i)
      shot.next = age - btime + length
      return shot
    }
    btime -= length
  }
}

// Lens and composition are independent. Screen offsets are fractions of
// the half-frame. A change of focal length therefore keeps the hero on its mark.
function lens(c, fov, x = 0, y = 0, bank = 0) {
  c.focal = fov
  c.offsetX = x * Math.min(1, c.camera.aspect / 1.4)
  c.offsetY = y
  c.bank = c.reduced ? 0 : bank
}

function vista(c, b, u) {
  c.subject = -1
  c.setSystem(1)
  c.goal.set(0, 0, 4500)
  const open = b.contact < 0
  // Once the wings fan out, move closer between the columns. Leave the
  // gates behind the camera while keeping both approaching lines in view.
  const crossing = open && b.tick > 590 * 60
  const distance = (crossing ? 1.49 - 0.24 * u : open ? 2.28 - u * 0.45 : 1.9 + u * 0.39) * gateX
  c.radius =
    Math.max(distance, (gateX * (crossing ? 1.83 : open ? 2.43 : 2.27)) / c.camera.aspect) *
    (c.film ? 1.04 : c.safeFrame())
  c.azimuth = crossing ? 0.22 - u * 0.31 : -0.18 + u * 0.26
  c.altitude = crossing ? 1.04 - 0.18 * u : 0.74 + 0.36 * u
  lens(c, 49)
}

// The final orbit is a photograph of the last committed tick. Choose a
// living ship with a combat record on the winning side. Draws and mutual
// destruction get a view of the front where hostilities stopped.
export function closingShot(w) {
  let hero = -1,
    best = -1
  const side = w.result.winner
  const a = w.a
  if (side !== null) {
    for (let i = 0; i < w.n; i++) {
      if (a.side[i] !== side || a.phase[i] !== LIVE) continue
      const rank = a.r[i] * (1 + Math.log1p(a.damage[i]) * 0.09) + Math.min(a.kills[i], 12) * 2
      if (rank <= best) continue
      hero = i
      best = rank
    }
  }
  if (hero < 0) return { hero, u: 0 }
  const heading = Math.atan2(-a.vx[hero], -a.vy[hero])
  return { hero, heading, u: 0 }
}

function epilogue(c, w) {
  const { hero, heading, u } = c.ending
  const t = c.reduced ? 0.65 : 1 - (1 - u) ** 2
  c.snap = true
  c.shake = 0
  c.setSystem(1)
  c.transition = 0
  if (hero < 0) return vista(c, w, t)
  c.subject = hero
  c.positionAt(w, hero)
  c.radius = w.a.r[hero] * (5.78 - 1.67 * t) * Math.max(1, 1.25 / c.camera.aspect)
  c.altitude = 0.39 - t * 0.19
  c.azimuth = heading + 0.69 + t * 0.61
  const portrait = c.camera.aspect < 1
  lens(c, 41 + 3 * t, portrait ? 0 : 0.401, portrait ? 0.42 : 0.078, -0.064 + 0.065 * t)
}

export function directWar(c, b, t) {
  if (c.ending) return epilogue(c, b)
  const shot = sequence(c, b, t)
  const a = b.a,
    hero = shot.hero,
    kind = shot.kind
  const u = c.reduced ? 0.45 : ease(shot.u)
  const aspect = Math.max(1, 1.13 / c.camera.aspect)
  const r = hero >= 0 ? Math.max(3.15, a.r[hero]) : 1
  const sign = shot.sign
  c.tempo = 1
  c.subject = -1
  c.caption = ''
  if (kind === 'Front') {
    vista(c, b, u)
    c.caption = 'Alpha Centauri'
    c.descriptor = b.contact < 0 ? 'The approach' : 'Orbital front'
    return
  }
  if (kind === 'Gate') {
    // Let the actual ships overtake the lens outside the departure gate.
    c.setSystem(0)
    const r = b.gateRadius[0]
    c.goal.set(homeGate - r * (0.56 - u * 0.4), -r * 0.075, 0)
    c.radius = r * (2.76 - u * 1.21) * aspect
    c.azimuth = 0.68 + 0.55 * u
    c.altitude = 0.13 + 0.13 * u
    lens(c, 54 + 6 * u, -0.05, 0.05, 0.065 - 0.084 * u)
    c.tempo = 0.73
    return
  }
  c.setSystem(shot.front < 0 && active(b, hero) ? a.system[hero] : 1)
  if (shot.front >= 0) {
    c.caption = frontNames[shot.front]
    c.descriptor = shot.report
  }
  // Linger on a real loss long enough to see the breakup, then widen back
  // out to the exchange. Never cut rapidly between doomed fighters.
  const deadAge = hero >= 0 && !active(b, hero) ? t - a.hitAt[hero] / 60 : 0
  if (hero < 0) {
    const site = b.nodes[shot.front]
    if (!site) return vista(c, b, u)
    c.goal.set(site.fireX, site.fireZ, site.fireY)
    c.radius = c.frontRadius(site) * (1.09 - u * 0.51)
    c.azimuth = -0.8 + u * 0.57
    c.altitude = 0.34
    lens(c, 48)
    return
  }
  if (shot.line) {
    // Look along the corridor between the two squadrons, keeping both
    // gun lines visible as they pass. The midpoint moves with the sector.
    const n = b.nodes[shot.front]
    const { x, y, z } = shot.line
    const bow = Math.atan(0.18 * Math.cos(n.id * 1.431))
    const reverse = shot.take % 2
    c.goal.set(n.line + x, z, y + (reverse ? -1 : 1) * (680 - 1160 * u))
    c.azimuth = bow + reverse * Math.PI + 0.12 - 0.47 * u
    c.altitude = 0.14 + 0.42 * u
    c.radius = Math.max(1, 1.5 / c.camera.aspect) * mix(1250, 3800, u)
    lens(c, 46 - 6 * u, 0, -0.035, 0.013 - 0.022 * u)
    c.tempo = c.reduced ? 1 : 0.83
    return
  }
  c.subject = hero
  c.positionAt(b, hero)
  const size = r * aspect
  switch (kind) {
    case 'Engagement':
      c.radius = (size + 15) * (6.9 + 6.4 * u)
      c.azimuth = Math.atan(0.18 * Math.cos(shot.front * 1.431)) - sign * (0.61 - 0.448 * u)
      c.altitude = 0.21 - 0.12 * u
      lens(c, 46 - 11 * u, -sign * (0.12 + 0.24 * u), -0.15, 0.04 - 0.062 * u)
      c.tempo = c.reduced ? 1 : 0.84
      break
    case 'Reserve':
      c.radius = size * (10.3 - 5.88 * u)
      c.azimuth = shot.heading + sign * (1.62 - 0.98 * u)
      c.altitude = 0.11 + 0.22 * u
      c.caption = systemNames[c.system]
      c.descriptor = 'Reserve fleet'
      lens(c, 46 - 5 * u, sign * (0.23 - 0.42 * u), 0.04, sign * (0.065 - 0.12 * u))
      c.tempo = 0.97
      break
    case 'Bridge':
      c.deckCamera(b, hero, t, 1 - u)
      c.tempo = 1.36
      break
    case 'Reentry': {
      const n = b.nodes[shot.site]
      c.azimuth = sign * (-1.91 + 1.65 * u)
      c.altitude = 0.13 + 0.18 * u
      c.radius = size * (5.6 + 13.1 * u * u)
      lens(c, 59 - 16 * u, sign * (0.18 - 0.39 * u), -0.04, sign * (0.058 - 0.128 * u))
      c.tempo = 0.72 + u * 0.57
      c.caption = n.supply || n.id === 0 || n.id === 2 ? n.name : 'Alpha Centauri'
      c.descriptor = 'Reinforcements'
      break
    }
    case 'Departure':
      c.radius = size * (4.34 + 1.36 * u - 0.58 * Math.sin(u * Math.PI))
      c.azimuth = -0.39 + u * 0.68
      c.altitude = 0.46 - u * 0.31
      lens(c, 46 - 6 * u, 0.085 - 0.27 * u, -0.045, -0.036 + 0.058 * u)
      c.caption = systemNames[0]
      c.descriptor = 'Earth orbit'
      c.tempo = 0.91
      break
    case 'Counterpart':
      c.radius = size * (7.35 - u * 3.66)
      c.azimuth = -0.96 + u * 1.39
      c.altitude = 0.27 - 0.16 * u
      lens(c, 38 + u * 7, 0.15 - 0.2 * u, 0.04, 0.06 - 0.122 * u)
      c.caption = systemNames[2]
      c.descriptor = 'Outer fleet'
      c.tempo = 0.86
      break
    case 'Slipstream':
      c.azimuth = -1.29 - 0.53 * u
      c.altitude = 0.11 - 0.14 * u
      c.radius = size * (6.45 - 2.45 * Math.sin(u * Math.PI) + 1.21 * u)
      lens(c, 56 + 9 * u, -0.2 + 0.37 * u, -0.095, -0.09 + 0.176 * u)
      c.tempo = 1.36
      break
    case 'Arrival':
      c.azimuth = sign * (1.1 - 1.53 * u)
      c.altitude = 0.16 + 0.26 * u
      c.radius = size * (5.7 + 4.6 * u)
      lens(c, 52 - 9 * u, sign * (-0.13 + 0.12 * u), -0.07, sign * (0.047 - 0.06 * u))
      c.caption = frontNames[a.side[hero] * 2]
      c.descriptor = 'Alpha Centauri · Normal space'
      c.tempo = 0.83 + 0.17 * u
      break
    case 'Formation':
    case 'Dogfight': {
      const fighting = kind === 'Dogfight'
      const direction = shot.take % 2 ? -1 : 1
      c.azimuth = shot.heading + direction * (fighting ? 0.21 + 0.89 * u : 1.33 - 1.6 * u)
      c.altitude = fighting ? 0.35 + 0.27 * u : 0.64 - 0.38 * u
      c.radius = aspect * (fighting ? 98 - 48 * u : 124 - 66 * u + 19 * u * u)
      lens(c, 48 + u * 8, 0, -0.06, direction * (0.13 - 0.22 * u))
      c.caption = fighting ? 'Interception' : b.templates[a.type[hero]].bp.name + ' flight'
      c.descriptor =
        frontNames[b.wings[a.group[hero]].site] + ' · ' + (shot.members?.length || 1) + ' fighters'
      c.tempo = fighting ? 0.52 : 1.22
      break
    }
    case 'Command':
    case 'Convoy': {
      const turn = shot.take % 2 ? 1 : -1
      c.azimuth = shot.heading + turn * (2.94 - 1.54 * u)
      c.altitude = 0.19 + 0.31 * u
      c.radius = size * (6.8 - 3.22 * u)
      lens(c, 44 + u * 4, turn * (0.17 - u * 0.24), -0.04, turn * (0.06 - u * 0.12))
      c.caption = b.name(hero)
      c.descriptor = frontNames[shot.front] + ' · Flagship'
      c.tempo = kind === 'Command' ? 0.88 : 1.36
      break
    }
    case 'Launch': {
      const swing = shot.turn
      c.azimuth = shot.heading + Math.PI - swing * (0.65 - 0.59 * u + 1.72 * u * u)
      c.altitude = shot.lift + 0.19 + 0.19 * Math.sin(u * Math.PI)
      c.radius = aspect * (22 + 20 * u + 62 * u * u)
      lens(c, 52 - 11 * u, -0.14 * swing, -0.045, swing * (0.035 - 0.14 * u))
      c.caption = b.templates[a.type[hero]].bp.name + ' launch'
      c.descriptor = b.name(shot.deck) + ' · ' + frontNames[shot.front]
      c.tempo = 0.48 + 0.77 * u
      break
    }
    case 'Runway':
      c.azimuth = shot.heading + sign * (0.22 + 1.36 * u)
      c.altitude = 0.21 + 0.71 * u
      c.radius = size * (2.72 + 2.31 * u)
      lens(c, 56 - u * 10, sign * (0.1 - 0.18 * u), -0.035, 0.08 - 0.16 * u)
      c.caption = b.name(hero)
      c.descriptor = frontNames[shot.front] + ' · Carrier'
      c.tempo = 1.31
      break
    case 'Armada':
      c.azimuth = shot.heading + sign * (0.88 - 0.82 * u)
      c.altitude = 0.58 - 0.39 * u
      c.radius = aspect * (4300 - 3100 * u)
      lens(c, 46 + 10 * u, 0, -0.04, sign * (0.064 - 0.09 * u))
      c.caption = frontNames[shot.front]
      c.descriptor = 'Task force · ' + (sign > 0 ? 'Sol' : 'Nidus')
      c.tempo = 1.47
      break
    case 'Flyby': {
      const along = 8.6 - u * 17.2
      c.azimuth = shot.heading + sign * (Math.PI / 2 - Math.atan2(along, 3.29))
      c.altitude = 0.24 + 0.23 * Math.sin(Math.PI * u)
      c.radius = size * Math.hypot(along, 3.29)
      lens(
        c,
        47 + 7 * Math.sin(Math.PI * u),
        sign * (0.31 - 0.62 * u),
        0.01,
        sign * (0.15 - 0.3 * u),
      )
      c.caption = b.name(hero)
      c.descriptor = frontNames[shot.front] + ' approach'
      c.tempo = 1.48 - 0.62 * Math.sin(Math.PI * u) ** 4
      break
    }
    case 'Approach':
      c.azimuth = 0.42 - 1.68 * u
      c.altitude = 0.08 + 0.11 * u
      c.radius = size * (7.6 - 3.85 * Math.sin(u * Math.PI))
      lens(c, 42 + 13 * u, -0.21, 0.02, 0.085 * Math.sin(u * Math.PI))
      c.tempo = 0.91
      c.caption = b.name(hero)
      c.descriptor = 'Underway to ' + frontNames[b.wings[a.group[hero]].site]
      break
    case 'Raid':
      c.radius = aspect * mix(2490, 630, u)
      c.azimuth = -0.91 + 0.61 * u
      c.altitude = 0.39 - 0.25 * u
      lens(c, 43, -sign * 0.085, -0.04, 0.042 - 0.081 * u)
      c.tempo = 0.87
      break
    case 'Guns':
    case 'Impact': {
      // Keep a moving adversary ahead of the gun deck without swinging
      // the lens around when two fighters cross at close range.
      const target = shot.enemy
      let arc = 0,
        rise = 0
      if (active(b, target)) {
        const x = a.x[hero] - a.x[target],
          y = a.y[hero] - a.y[target],
          z = a.z[hero] - a.z[target]
        const turn = Math.atan2(x, y) - shot.bearing
        const pitch = Math.atan2(z, Math.hypot(x, y)) - shot.elevation
        const aim = 0.69 * smooth(limit(u * 2))
        arc = limit(Math.sin(turn), -0.56, 0.56) * aim
        rise = limit(pitch, -0.39, 0.39) * aim
        shot.arc = arc
        shot.rise = rise
      } else {
        arc = shot.arc || 0
        rise = shot.rise || 0
      }
      c.radius = size * (kind === 'Guns' ? 7.58 - 3.16 * u : 5.1 + 4.55 * u)
      c.azimuth = shot.bearing + arc + sign * (0.54 - 0.93 * u)
      c.altitude = shot.elevation + rise + 0.21 - 0.1 * u
      lens(c, 47 - 8 * u, sign * (0.19 - 0.38 * u), -0.15, sign * (0.08 - 0.137 * u))
      c.tempo = kind === 'Impact' ? 0.71 : 0.79
      break
    }
    case 'Pass': {
      // A straight dolly pass relative to the hull. Compute polar coordinates
      // from a lateral track so the speed peaks naturally at closest approach.
      const along = 9.2 - u * 18.4
      const away = 3.55
      const turn = shot.turn
      c.azimuth = shot.heading + turn * (Math.PI / 2 - Math.atan2(along, away))
      c.altitude = 0.17 + 0.1 * u + shot.elevation * 0.5
      c.radius = size * Math.hypot(along, away)
      lens(
        c,
        45 + 7 * Math.sin(u * Math.PI),
        turn * (0.36 - u * 0.72),
        0.05,
        turn * (-0.1 + 0.19 * u),
      )
      c.tempo = 1.25 - 0.86 * Math.sin(u * Math.PI) ** 4
      break
    }
    case 'Loss':
      c.radius = size * (6.36 - 2.36 * u)
      c.azimuth = shot.heading + sign * (1.97 - 1.03 * u)
      c.altitude = 0.11 + 0.24 * u
      lens(c, 43 - 4 * u, sign * (0.23 - 0.27 * u), -0.08, 0.063 - 0.12 * u)
      c.caption = b.name(hero)
      c.descriptor = frontNames[shot.front] + ' · Last stand'
      c.tempo = 0.91 - 0.54 * Math.exp(-((t - c.moment.tick / 60) ** 2) / 1.44)
      break
    case 'Strike': {
      const j = shot.enemy
      const x = a.x[hero] - a.x[j],
        y = a.y[hero] - a.y[j],
        z = a.z[hero] - a.z[j]
      c.azimuth = Math.atan2(x, y) + sign * (0.42 - 0.31 * u)
      c.altitude = Math.atan2(z, Math.hypot(x, y)) + 0.17 - 0.06 * u
      c.radius = size * (9.2 - 3.8 * u)
      lens(c, 47 - 4 * u, -sign * 0.23, -0.17, sign * (0.13 - 0.21 * u))
      c.caption = 'Torpedo run'
      c.descriptor = b.name(hero) + ' · ' + b.name(j)
      c.tempo = 0.7
      break
    }
    case 'Torpedo':
      track(c, b, shot, t, size)
      break
    case 'Deck':
      if (!c.reduced && active(b, hero)) {
        c.deckCamera(b, hero, t, u)
        c.tempo = 0.77
        break
      }
      // A static exterior angle remains available with reduced motion.
      c.azimuth = shot.heading
      c.altitude = shot.lift + 0.28
      c.radius = size * 5.8
      lens(c, 52)
      break
    case 'Pursuit':
      c.azimuth = shot.bearing - sign * (0.32 - 0.69 * u)
      c.altitude = shot.elevation + 0.15
      c.radius = size * (6.55 - 2.3 * u)
      lens(c, 54 + 6 * u, -0.13 * sign, -0.16, sign * (0.11 - 0.24 * u))
      c.tempo = 0.86
      break
    case 'Broadside':
      c.azimuth = shot.bearing + sign * (0.44 - 0.92 * u)
      c.altitude = shot.elevation * 0.84 + 0.14 + 0.12 * u
      c.radius = size * (9.3 - 3.9 * u)
      lens(c, 41 + 5 * u, (0.26 - 0.52 * u) * sign, -0.11, 0.019 - 0.065 * u)
      c.tempo = 0.91
      break
  }
  if (deadAge > 0) {
    c.goal.x += a.vx[hero] * deadAge * wreckDrift
    c.goal.y += a.vz[hero] * deadAge * wreckDrift
    c.goal.z += a.vy[hero] * deadAge * wreckDrift
    const pull = smooth(limit(deadAge / 1.54))
    c.radius *= 1 + pull * 0.76
    // After the wreck has scattered, continue the same outward camera move.
    // This keeps the cut on the same axis and reveals the surrounding action.
    if (a.flight[hero] && deadAge > 0.56 && !c.reduced) {
      const j = (shot.survivor ??= survivor(b, hero, shot.enemy))
      const spread = smooth(limit((deadAge - 0.56) / 1.29))
      if (j >= 0) {
        const dx = a.x[j] - c.goal.x,
          dy = a.z[j] - c.goal.y,
          dz = a.y[j] - c.goal.z
        const pan = spread * spread
        c.goal.x += dx * pan
        c.goal.y += dy * pan
        c.goal.z += dz * pan
        c.radius += spread * aspect * Math.min(1400, Math.max(236, Math.hypot(dx, dy, dz) * 1.12))
      } else c.radius += spread * aspect * 2670
    } else c.radius += Math.max(0, deadAge - 1) ** 2 * 162 * aspect
    c.tempo = mix(0.48, 1.26, smooth(limit((deadAge - 0.74) / 0.99)))
  }
  if (b.contact < 0 && c.system === 1) c.tempo = Math.min(1, c.tempo)
  if (c.reduced) c.tempo = 1
}
