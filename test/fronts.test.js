import assert from 'node:assert/strict'
import test from 'node:test'
import { contact, waitFor } from './voyage.js'
import { PerspectiveCamera } from 'three'
import { War } from '../src/simulation/war.js'
import {
  gateX,
  frontOrder,
  campaign,
  LIVE,
  WARP,
  depotFor,
  depots,
} from '../src/simulation/theater.js'
import { sectorAt, maxPush, activeFronts, bluePressure } from '../src/simulation/fronts.js'
import { FireControl, tailFraction } from '../src/render/fire-control.js'

const advance = (w, t) => {
  while (!w.result && w.tick < t * 60) w.step()
}
const copy = (w) => War.restore(structuredClone(w.snapshot()))

test('both forces exchange fire across nine separate sectors, counterattack and raid the rear', () => {
  const w = new War(campaign(2048))
  const line = frontOrder.map((id) => w.nodes[id])
  const range = Math.max(...w.templates.map((d) => d.range))
  // The gates are still over a thousand fighter ranges apart. Capital
  // railguns outrange the screen, but stay within one targeting grid cell.
  assert.ok(2 * gateX > 1000 * w.templates[0].range)
  assert.ok(range < 3072 && 2 * gateX > 250 * range)
  assert.ok(line.at(-1).y - line[0].y > 393000)
  contact(w)
  const reached = new Set(),
    exchanged = new Set(),
    attacked = new Set()
  const directions = new Map(),
    reversed = new Set()
  let together = 0
  while (!w.result) {
    w.step()
    if (w.tick % 12 !== 0) continue
    const active = activeFronts(w)
    let battles = 0
    for (const n of line) {
      assert.ok(Math.abs(n.line - n.x) <= maxPush)
      if (n.presence.every(Boolean)) reached.add(n.id)
      if (n.presence.every(Boolean) && n.firing.every(Boolean)) {
        assert.ok(active.includes(n.id))
        exchanged.add(n.id)
        battles++
      }
      if (n.first >= 0 && w.tick - n.first < 37 * 60)
        assert.ok(Math.abs(n.line - n.x) < 2000, 'a fresh line cannot run away from its capitals')
      if (Math.abs(n.line - n.x) > 1250) attacked.add(Math.sign(n.line - n.x))
      if (Math.abs(n.velocity) < 25) continue
      const sign = Math.sign(n.velocity)
      if (directions.get(n.id) === -sign) reversed.add(n.id)
      directions.set(n.id, sign)
    }
    together = Math.max(together, battles)
  }
  assert.deepEqual(reached, new Set(frontOrder))
  assert.deepEqual(exchanged, new Set(frontOrder))
  assert.ok(together >= 3, 'multiple simultaneous engagements in a small fleet')
  assert.deepEqual(attacked, new Set([-1, 1]))
  assert.ok(reversed.size >= 3)
  assert.ok(w.transfers.every((n) => n > 20))
  for (const bank of [depots.slice(0, 2), depots.slice(2)])
    assert.ok(
      bank.some((id) => w.nodes[id].volleys > 0),
      'both rear lines saw real raids',
    )
})

test('altitude separates depot actions from ecliptic battles and targeting spans the map corners', () => {
  const w = new War(campaign(512))
  for (const n of w.nodes) {
    assert.equal(sectorAt(n.x, n.y, n.z), n.id)
    if (n.supply) assert.ok(frontOrder.includes(sectorAt(n.x, n.y, 0)))
  }
  const a = w.a
  const [i, j] = w.flag
  a.phase[i] = a.phase[j] = LIVE
  for (const x of [-w.span, w.span])
    for (const y of [-w.height, w.height])
      for (const z of [-w.depth, w.depth]) {
        a.x[i] = x
        a.x[j] = x + 75
        a.y[i] = a.y[j] = y
        a.z[i] = a.z[j] = z
        w.spatial()
        assert.equal(w.choose(i), j)
        assert.equal(w.choose(j), i)
        a.z[j] = -z
        w.spatial()
        assert.equal(w.choose(i), -1)
        assert.equal(w.choose(j), -1)
      }
})

test('a fleet priority leaves its screens in place, while a wing assignment persists until released', () => {
  const w = new War(campaign(2048))
  const groups = w.wings.filter((g) => g.side === 0 && g.spearhead)
  const screens = w.wings.filter((g) => g.side === 0 && !g.spearhead)
  const coverage = screens.map((g) => g.site)
  const group = w.wings.indexOf(groups[0])
  const id = w.a.group.indexOf(group)
  w.command({ kind: 'reinforce', ids: [id], value: 11 })
  w.command({ kind: 'objective', side: 0, value: 10 })
  assert.ok(groups.slice(1).every((g) => g.site === 10))
  assert.deepEqual(
    screens.map((g) => g.site),
    coverage,
  )
  assert.equal(groups[0].site, 11)
  advance(w, 41)
  const restored = copy(w)
  const g = restored.wings[group]
  assert.equal(g.site, 11)
  assert.ok(g.pinned)
  const ids = restored.ids(0, w.a.wing[id])
  assert.ok(ids.length)
  restored.command({ kind: 'reinforce', ids, value: -1 })
  assert.equal(g.pinned, false)
  assert.equal(g.site, 10)
  restored.command({ kind: 'objective', side: 0, value: -1 })
  assert.equal(g.site, g.route)
  assert.equal(restored.objective[0], -1)
})

test('a large manual move near the system boundary creates unique slots on multiple decks', () => {
  const w = new War(campaign(16384))
  const value = { x: 2 * w.span, y: -2 * w.height, z: 2 * w.depth }
  w.command({ kind: 'move', side: 0, value })
  const a = w.a,
    slots = new Set(),
    decks = new Set()
  for (const i of w.ids(0)) {
    assert.equal(a.order[i], 2)
    const x = a.dx[i],
      y = a.dy[i],
      z = a.dz[i]
    assert.ok(Math.abs(x) <= w.span && Math.abs(y) <= w.height && Math.abs(z) <= w.depth)
    slots.add([x, y, z].join(','))
    decks.add(z)
  }
  assert.equal(slots.size, 8192)
  assert.ok(decks.size > 10)
  assert.ok(w.ids(1).every((i) => a.order[i] === 0))
})

test('a reserve can only jump to its own entry gate regardless of territorial control', () => {
  for (const side of [0, 1]) {
    const w = new War(campaign(2048))
    const start = w.n
    w.command({ kind: 'reserve', side })
    const i = w.ids(side).find((i) => i >= start && w.nodes[w.wings[w.a.group[i]].site].y !== 0)
    assert.ok(i >= start)
    const goal = w.nodes[w.wings[w.a.group[i]].site]
    const depot = w.nodes[depotFor(side, goal.y)]
    w.a.phase[i] = WARP
    w.transfer(i, 3 + side)
    w.tick = w.a.enter[i]
    for (const lost of [-1, side * 2, depot.id]) {
      const check = copy(w)
      if (lost !== -1) check.nodes[lost].owner = 0
      check.nodes[1].owner = side * 2 - 1
      check.journey(i)
      const target = w.nodes[side * 2]
      const { x, y, z, system } = check.a
      assert.equal(system[i], 1)
      assert.equal(x[i], target.x)
      assert.ok(Math.hypot(y[i], z[i]) + check.a.r[i] < check.gateRadius[side] * 0.55)
      assert.ok(Math.abs(x[i] - depot.x) > 80000)
      assert.ok(Math.abs(x[i] - goal.x) > 230000)
    }
  }
})

test('legacy saves retain ship state and orders when the wings disperse on the new map', () => {
  const original = new War(campaign(512))
  original.command({ kind: 'hold', ids: [original.flag[0]] })
  advance(original, 7)
  const old = structuredClone(original.snapshot())
  old.nodes.length = 3
  for (const prop of ['group', 'rallyX', 'rallyY', 'rallyZ']) delete old.a[prop]
  for (const prop of ['wings', 'wingCount', 'transfers', 'depth', 'lastReport']) delete old[prop]
  old.span = 5350
  const w = War.restore(old)
  assert.deepEqual(w.orders, original.orders)
  assert.deepEqual(w.a.hull, original.a.hull)
  assert.deepEqual(w.traffic, original.traffic)
  assert.equal(w.nodes.length, 15)
  assert.equal(w.tick, original.tick)
  assert.ok(w.span > gateX)
  waitFor(w, () => w.nodes.filter((n) => n.first >= 0).length > 4)
  assert.ok(w.nodes.filter((n) => n.first >= 0).length > 4)
  assert.deepEqual(w.nodes, copy(w).nodes)
})

test('10,000 overlapping rounds yield at most one tracer per faction in a tile', () => {
  const camera = new PerspectiveCamera(48, 1.6, 0.7, 1000000)
  camera.position.z = 500
  camera.updateMatrixWorld()
  const matrix = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse)
  const control = new FireControl()
  const side = new Uint8Array(10000)
  const cast = Array.from({ length: side.length }, (_, i) => {
    side[i] = i % 2
    return { i, j: i ^ 1, t: 0, at: 60, x: -20, y: 0, z: 0, tx: 20, ty: 0, tz: 0, k: 'gun' }
  })
  const war = { cast, a: { side } }
  const original = structuredClone(cast)
  const view = { distance: 500, width: 1280, height: 720, trails: 0, selected: [0], subject: -1 }
  const selection = () => {
    control.select(war, view, matrix, 30)
    return Array.from(control.indices.slice(0, control.count))
  }
  assert.deepEqual(selection(), [0, 1])
  view.trails = 1
  assert.deepEqual(selection(), [0, 1])
  view.trails = 2
  assert.deepEqual(selection(), [])
  view.trails = 0
  view.distance = 25000
  assert.deepEqual(selection(), [])
  assert.deepEqual(cast, original)
  view.distance = 500
  for (const p of cast) {
    p.x = p.tx = ((p.i % 100) - 50) * 5.5
    p.z = p.tz = (Math.floor(p.i / 100) - 50) * 3.2
  }
  const adaptive = selection()
  assert.ok(
    adaptive.length > 20 && adaptive.length <= 2 * Math.ceil(1280 / 82) * Math.ceil(720 / 82),
  )
  view.trails = 1
  const sparse = selection()
  assert.ok(sparse.length < adaptive.length)
  assert.deepEqual(selection(), sparse)
  for (const [k, pixels] of [
    ['gun', 34],
    ['rail', 74],
    ['missile', 57],
  ]) {
    assert.ok((tailFraction({ k }, 1400, 70, 800) * 1400 * 800) / 70 <= pixels + 0.001)
  }
})

test('line pressure accounts for surviving strength and doctrine, not reinforcements in flight', () => {
  const w = new War(campaign(2048))
  const n = w.nodes[1]
  assert.equal(bluePressure(w, n), null)
  n.assigned = [250, 2]
  n.presence = [13, 28]
  n.force = [52, 48]
  assert.equal(bluePressure(w, n), 52)
  w.stance[1] = 1
  assert.equal(bluePressure(w, n), 48)
  w.nodes[11].force = [14, 13]
  assert.equal(bluePressure(w, w.nodes[11]), null)
})
