import assert from 'node:assert/strict'
import test from 'node:test'
import { contact, engagement, waitFor } from './voyage.js'
import { War } from '../src/simulation/war.js'
import { campaign, LIVE, DEAD, frontOrder } from '../src/simulation/theater.js'

function advance(w, seconds) {
  while (w.tick < seconds * 60 && !w.result) w.step()
}

// Measure actual ship positions after the lines meet. A 100-unit hash cell
// keeps this check linear in fleet size for a distributed engagement.
function closePairs(w) {
  const { a } = w,
    cells = new Map()
  let friends = 0,
    enemies = 0
  for (let i = 0; i < w.n; i++) {
    if (a.phase[i] !== LIVE || a.flight[i]) continue
    const cell =
      Math.floor(a.x[i] / 100) +
      4096 * Math.floor(a.y[i] / 100) +
      4096 ** 2 * Math.floor(a.z[i] / 100)
    for (let x = -1; x <= 1; x++)
      for (let y = -1; y <= 1; y++)
        for (let z = -1; z <= 1; z++) {
          const list = cells.get(cell + x + y * 4096 + z * 4096 ** 2)
          if (!list) continue
          for (const j of list) {
            if (
              (a.x[i] - a.x[j]) ** 2 + (a.y[i] - a.y[j]) ** 2 + (a.z[i] - a.z[j]) ** 2 >=
              100 ** 2
            )
              continue
            if (a.side[i] === a.side[j]) friends++
            else enemies++
          }
        }
    if (!cells.has(cell)) cells.set(cell, [])
    cells.get(cell).push(i)
  }
  return { friends, enemies }
}

test('the default war sustains separate firing lines with slow capital ships', () => {
  const w = new War(campaign(16384)),
    a = w.a
  const original = w.n
  contact(w)
  const engaged = [new Set(), new Set()],
    ranges = [],
    fighterRanges = [],
    speeds = [],
    sectors = new Set()
  let simultaneous = 0
  // Count unique shooters during the first major engagements. Fronts are
  // hundreds of seconds of travel apart and no longer open fire together.
  while (w.tick < w.contact + 185 * 60) {
    w.step()
    if (w.tick % 60) continue
    const line = frontOrder.filter((i) => w.nodes[i].firing.every(Boolean))
    simultaneous = Math.max(simultaneous, line.length)
    for (const i of line) sectors.add(i)
    if (w.tick % 600 === 0) {
      const { friends, enemies } = closePairs(w)
      assert.ok(friends < original * 0.025, friends + ' close friendly pairs')
      assert.ok(enemies < original * 0.003, enemies + ' close hostile pairs')
    }
    for (let i = 0; i < w.n; i++) {
      const j = a.target[i]
      if (a.phase[i] !== LIVE || j < 0 || a.phase[j] !== LIVE || w.tick - a.fireAt[i] > 84) continue
      const side = engaged[a.side[i]]
      if (side.has(i)) continue
      side.add(i)
      const range = Math.hypot(a.x[i] - a.x[j], a.y[i] - a.y[j], a.z[i] - a.z[j])
      if (a.flight[i]) fighterRanges.push(range)
      else ranges.push(range)
      if (w.templates[a.type[i]].bp.kind >= 2) speeds.push(Math.hypot(a.vx[i], a.vy[i], a.vz[i]))
    }
  }
  const median = (values) => values.sort((x, y) => x - y)[Math.floor(values.length / 2)]
  assert.ok(
    engaged.every((side) => side.size > 1500),
    'both fleets must actually fire',
  )
  assert.ok(median(ranges) > 1040, 'gun lines engage well beyond close quarters')
  assert.ok(
    fighterRanges.length > 900 && median(fighterRanges) < 630,
    'fighters make close attack runs',
  )
  assert.ok(speeds.length > 900 && median(speeds) < 145, 'gun ships making way at battle speed')
  assert.ok(simultaneous >= 5)
  assert.ok(sectors.size >= 5)
  let survivors = 0
  for (let i = 0; i < original; i++) if (a.phase[i] !== DEAD) survivors++
  assert.ok(
    survivors > original * 0.47 && survivors < original * 0.8,
    'sustained attrition, with reserves excluded',
  )
})

test('exact overlaps separate, and large move and focus orders give each ship a different station', () => {
  const w = new War(campaign(2048)),
    a = w.a
  for (let i = 0; i < 2; i++) {
    a.phase[i] = LIVE
    a.system[i] = 1
    for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz']) a[k][i] = 0
  }
  w.separate(0)
  assert.ok(a.vy[0] * a.vy[1] < 0)
  const ids = w.ids(0)
  const distinct = () => new Set(ids.map((i) => [a.dx[i], a.dy[i], a.dz[i]].join(','))).size
  w.command({ kind: 'move', ids, value: { x: w.span, y: -w.height, z: w.depth } })
  assert.equal(distinct(), ids.length)
  assert.ok(ids.every((i) => a.dx[i] <= w.span && a.dy[i] >= -w.height && a.dz[i] <= w.depth))
  w.command({ kind: 'attack', ids: ids.slice(0, 96), value: { id: w.flag[1] } })
  w.command({ kind: 'attack', ids: ids.slice(96), value: { id: w.flag[1] } })
  assert.equal(distinct(), ids.length)
  assert.ok(ids.every((i) => a.order[i] === 3 && a.target[i] === w.flag[1]))
})

test('an explicit target has one loss report across a save and two separate orders', () => {
  const w = engagement(2048, 29)
  const a = w.a
  const id = w
    .ids(1)
    .find((i) => a.phase[i] === LIVE && a.target[i] >= 0 && w.templates[a.type[i]].bp.kind === 0)
  assert.ok(id >= 0)
  const defender = a.target[id]
  const ids = w.ids(0, a.wing[defender])
  assert.ok(ids.length > 2)
  const name = w.ship(id).name
  for (const group of [ids.slice(0, 2), ids.slice(2)])
    w.command({ kind: 'attack', ids: group, value: { id } })
  assert.deepEqual(w.priorityTargets, [id])
  const restored = War.restore(structuredClone(w.snapshot()))
  advance(restored, w.tick / 60 + 100)
  assert.equal(restored.a.phase[id], DEAD)
  assert.deepEqual(restored.priorityTargets, [])
  assert.deepEqual(
    restored.events
      .filter((e) => e.priority && e.text.startsWith('Priority target'))
      .map((e) => e.text),
    ['Priority target destroyed · ' + name],
  )
  assert.ok(ids.every((i) => restored.a.phase[i] === DEAD || restored.a.order[i] !== 3))
})

test('one surviving long-range railgun fires once per reload, even with shorter weapons available', () => {
  const w = new War(campaign(128)),
    a = w.a,
    [i, j] = w.flag
  const ship = w.templates[a.type[i]]
  for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'ready']) a[k][i] = a[k][j] = 0
  a.phase[i] = a.phase[j] = LIVE
  a.system[i] = a.system[j] = 1
  // Immobilize the firing ship so the shorter torpedo launcher stays
  // below the range threshold throughout the entire reload.
  a.speed[i] = 0
  a.x[j] = 2210
  w.command({ kind: 'attack', ids: [i], value: { id: j } })
  a.initialized[i] = 1
  a.hp.set(ship.parts, i * 135)
  const long = ship.battery.filter((g) => g.range >= a.x[j])
  assert.equal(long.length, 2)
  a.hp[i * 135 + long[0].i] = 0
  const target = w.target(i)
  assert.equal(target.working, ship.battery.length - 1)
  assert.equal(target.inRange, 1)
  assert.equal(target.focused, true)
  w.tick = 3
  w.steer(i, false)
  assert.equal(a.fireAt[i], 3)
  const reload = a.reload[i]
  assert.ok(reload > w.tick + 90)
  while (w.tick + 3 < reload) {
    w.tick += 3
    w.steer(i, false)
  }
  assert.equal(a.fireAt[i], 3)
  assert.equal(w.queue.flat().length, 1)
  w.tick += 3
  w.steer(i, false)
  assert.equal(a.fireAt[i], w.tick)
  a.hp[i * 135 + long[1].i] = 0
  assert.equal(w.target(i).inRange, 0)
  w.tick = a.reload[i] + 3
  w.steer(i, false)
  assert.equal(w.queue.flat().length, 2)
})

test('a pre-formation save keeps its ships, component damage, orders and rounds already in flight', () => {
  const w = engagement(512, 20)
  waitFor(w, () => w.cast.some((p) => p.at > w.tick) && w.a.initialized.some(Boolean), 100)
  const ids = w.ids(0).slice(0, 10)
  w.command({ kind: 'attack', ids, value: { id: w.ids(1)[0] } })
  const data = structuredClone(w.snapshot())
  delete data.flightVersion
  delete data.a.reload
  for (const wing of data.wings) delete wing.berth
  data.a.slotY.fill(0)
  data.a.r.fill(1)
  const next = War.restore(data)
  assert.equal(next.legacy, true)
  assert.equal(next.tick, w.tick)
  assert.deepEqual(next.orders, w.orders)
  assert.deepEqual(next.queue, w.queue)
  assert.ok(next.queue.flat().length > 0)
  for (const k of ['x', 'y', 'z', 'vx', 'hp', 'order', 'hull', 'target', 'r'])
    assert.deepEqual(next.a[k].slice(0, data.a[k].length), w.a[k].slice(0, data.a[k].length), k)
  assert.ok(next.a.slotY.some(Boolean))
  assert.equal(
    new Set(ids.map((i) => [next.a.dx[i], next.a.dy[i], next.a.dz[i]].join(','))).size,
    ids.length,
  )
  assert.ok(next.wings.every((wing) => Number.isInteger(wing.berth)))
  advance(next, (w.tick + 60) / 60)
  assert.equal(next.tick, w.tick + 60)
})
