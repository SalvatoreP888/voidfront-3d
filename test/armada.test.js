import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { stock, total, validConfig } from '../src/catalog.js'
import { War } from '../src/simulation/war.js'
import { bluePressure } from '../src/simulation/fronts.js'
import {
  armada,
  campaign,
  fleetMix,
  fleetMixes,
  resizeFleet,
  scales,
  setFleetMix,
  DEAD,
  DROP,
  LIVE,
  gateX,
  cruiseSpeed,
} from '../src/simulation/theater.js'
import {
  flightMembers,
  flightLead,
  flightOrders,
  flightSubject,
  nextFlag,
} from '../src/render/flights.js'
import { cruiseHull } from '../src/render/cruise.js'
import { CameraRig } from '../src/render/camera.js'

const advance = (w, t) => {
  while (w.tick < t * 60 && !w.result) w.step()
}
const distance = (a, i, j) => Math.hypot(a.x[i] - a.x[j], a.y[i] - a.y[j], a.z[i] - a.z[j])

test('each fleet mix preserves crew strength, command ships and the other side at every scale', () => {
  const config = campaign()
  const [left, right] = config.fleets
  const original = structuredClone(right)
  for (const [m] of fleetMixes.entries()) {
    setFleetMix(left, m)
    for (const size of scales) {
      resizeFleet(left, size / 2)
      assert.equal(total(left), size / 2)
      assert.equal(fleetMix(left), m)
      assert.equal(left.counts[7], armada(size / 2)[7])
      assert.ok(left.counts.every((n) => n > 0))
      assert.deepEqual(right, original)
      assert.ok(validConfig(config))
    }
  }
  assert.equal(armada(8192)[0], 6143)
  assert.equal(armada(8192, 1)[0], 7306)
  assert.equal(armada(8192, 2)[6], 196)
  assert.equal(armada(8192, 3)[5], 409)
})

test('resizing a hand-built force keeps rare designs and changing mix only reassigns stock ships', () => {
  const config = campaign()
  const [left, right] = config.fleets
  left.counts.fill(0)
  left.counts[0] = 65000
  left.counts[7] = 1
  left.custom.push({ bp: stock(0, 4), count: 1 })
  assert.equal(fleetMix(left), -1)
  resizeFleet(left, 1024)
  assert.equal(total(left), 1024)
  assert.equal(left.counts[0], 1022)
  assert.equal(left.counts[7], 1)
  assert.equal(left.custom[0].count, 1)
  setFleetMix(left, 2)
  assert.equal(total(left), 1024)
  assert.equal(left.custom[0].count, 1)
  assert.equal(fleetMix(left), 2)
  right.counts.fill(0)
  right.custom.push({ bp: stock(8, 3), count: 5 }, { bp: stock(8, 4), count: 0 })
  for (const size of scales) {
    resizeFleet(left, size / 2)
    resizeFleet(right, size / 2)
    assert.equal(fleetMix(left), 2)
    assert.equal(total(left), size / 2)
    assert.equal(total(right), size / 2)
    assert.equal(right.custom[0].count, size / 2)
    assert.equal(right.custom[1].count, 0)
    assert.ok(validConfig(config))
  }
})

test('both navies have ten silhouettes, including at the two instanced viewing distances', () => {
  const { hulls } = JSON.parse(readFileSync(new URL('../assets/catalog.json', import.meta.url)))
  const keys = [...hulls.Aegis, ...hulls.Hive]
  assert.equal(new Set(keys).size, 20)
  for (const tiny of [true, false]) {
    const signatures = new Set()
    for (const key of keys) {
      const shape = cruiseHull(key, tiny)
      const vertices = shape.attributes.position
      assert.ok(vertices.count >= 36 && vertices.array.every(Number.isFinite), key)
      assert.ok(shape.attributes.normal.array.every(Number.isFinite), key)
      shape.computeBoundingBox()
      assert.ok(shape.boundingBox.max.x - shape.boundingBox.min.x > 1.08, key)
      signatures.add(vertices.array.join(','))
      shape.dispose()
    }
    assert.equal(signatures.size, 20)
  }
})

test('small screens, heavy gun lines and named flagships are distinct working actors', () => {
  const w = new War(campaign(16384))
  const { a } = w
  let last = -1
  const names = new Set()
  for (let index = 0; index < 5; index++) {
    for (const side of [0, 1]) {
      assert.equal(w.flagships[side].length, 5)
      last = nextFlag(w, last)
      assert.equal(last, w.flagships[side][index])
      names.add(w.name(last))
    }
  }
  assert.equal(names.size, 10)
  assert.equal(nextFlag(w, last), w.flag[0])
  for (const side of [0, 1]) {
    const sites = new Set(w.flagships[side].map((i) => w.wings[a.group[i]].site))
    assert.equal(sites.size, 5)
    const screen = w.ids(side).filter((i) => a.flight[i])
    assert.ok(screen.length > 0.74 * w.strength[side])
    const kite = w.templates[a.type[screen[0]]]
    const flag = w.templates[a.type[w.flag[side]]]
    const line = w.templates[a.type[w.ids(side).find((i) => w.templates[a.type[i]].bp.kind === 5)]]
    assert.ok(flag.r > 125 * kite.r && flag.r > 2 * line.r)
    assert.ok(line.r > 60 * kite.r && line.hull > 100 * kite.hull)
    assert.ok(kite.thrust > 3 * line.thrust && kite.range < 0.3 * line.range)
    assert.ok(flag.battery.length >= 8 && flag.bays > 0)
    for (const i of screen) {
      const first = a.flight[i] - 1
      assert.equal(a.lead[i], first)
      assert.equal(a.leave[i], a.leave[first])
      assert.equal(a.group[i], a.group[first])
      assert.ok(distance(a, i, first) < 61)
      if (i === first) assert.ok([7, 8].includes(flightMembers(w, i).length))
    }
  }
})

test('a command ship contributes only near the actual front and its command bonus never stacks', () => {
  const w = new War(campaign(2048))
  const { a } = w,
    n = w.nodes[1]
  const move = (i, offset) => {
    a.phase[i] = LIVE
    a.system[i] = 1
    a.x[i] = n.line + offset
    a.y[i] = n.y
    a.z[i] = n.z
    w.census()
  }
  const [first, second] = w.flagships[0]
  move(first, 12200)
  assert.deepEqual(n.command, [0, 0])
  move(first, 1200)
  assert.deepEqual(n.command, [1, 0])
  n.force = [100, 100]
  assert.equal(bluePressure(w, n), 53)
  move(second, 2100)
  assert.deepEqual(n.command, [2, 0])
  n.force = [100, 100]
  assert.equal(bluePressure(w, n), 53)
  assert.equal(w.commandShip(0), first)
  a.phase[first] = DEAD
  assert.equal(w.commandShip(0), second)
  a.phase[second] = DEAD
  w.census()
  n.force = [100, 100]
  assert.equal(bluePressure(w, n), 50)
})

test('retasking and early launch cannot bypass either gate or cross space in one step', () => {
  const w = new War(campaign(2048)),
    a = w.a
  w.command({ kind: 'jumpNow', side: 0 })
  advance(w, 44)
  const first = w.n
  for (const side of [0, 1]) {
    w.command({ kind: 'reserve', side })
    w.command({ kind: 'jumpNow', side })
    w.command({ kind: 'objective', side, value: 1 })
  }
  const end = w.n
  const phases = new Uint8Array(end)
  const x = a.x.slice(0, end),
    y = a.y.slice(0, end),
    z = a.z.slice(0, end)
  const flagDistance = []
  while (w.tick < 60 * 77) {
    if (w.tick === 60 * 57) {
      // Even a direct order on a far gate starts a long normal-space leg.
      for (const side of [0, 1]) {
        const gate = w.nodes[2 - 2 * side]
        w.command({ kind: 'move', ids: [w.flag[side]], value: { x: gate.x, y: gate.y, z: gate.z } })
      }
    }
    w.step()
    for (let i = 0; i < end; i++) {
      const side = a.side[i]
      if (a.phase[i] === DROP) {
        assert.equal(a.system[i], 1)
        const plane = side ? gateX : -gateX
        if (!(phases[i] & (1 << DROP))) assert.equal(a.x[i], plane)
        assert.ok(Math.abs(a.x[i] - plane) < 40)
        assert.ok(Math.hypot(a.y[i], a.z[i]) + a.r[i] < 0.55 * w.gateRadius[side])
      }
      if (phases[i] & ((1 << DROP) | (1 << LIVE))) {
        assert.ok(a.phase[i] === LIVE || a.phase[i] === DROP)
        assert.equal(a.system[i], 1)
        const dist2 = (a.x[i] - x[i]) ** 2 + (a.y[i] - y[i]) ** 2 + (a.z[i] - z[i]) ** 2
        assert.ok(dist2 < (cruiseSpeed / 20 + 0.03) ** 2, 'normal-space speed exceeded')
      }
      phases[i] |= 1 << a.phase[i]
      x[i] = a.x[i]
      y[i] = a.y[i]
      z[i] = a.z[i]
    }
    if (w.tick % 300 === 0) flagDistance.push(distance(a, ...w.flag))
  }
  assert.ok(phases.subarray(first).every((v) => v === 31))
  assert.ok(flagDistance[0] > flagDistance.at(-1))
  assert.ok(flagDistance.at(-1) > 2 * (gateX - 77 * cruiseSpeed))
  assert.ok(cruiseSpeed <= 220, 'no high-speed second leg')
  assert.equal(w.contact, -1)
  assert.deepEqual(w.damage, [0, 0])
})

test('escort flights survive a manual maneuver, reform for an attack and replace a lost leader', () => {
  const w = new War(campaign(2048)),
    a = w.a
  advance(w, 34)
  const lead = flightSubject(w, 0)
  const ids = flightMembers(w, lead)
  assert.ok(ids.length >= 6)
  assert.ok(ids.every((i) => distance(a, i, lead) < 63))
  const check = () => {
    const slots = ids.map((i) => [a.dx[i], a.dy[i], a.dz[i]])
    assert.equal(new Set(slots.map((v) => v.join(','))).size, ids.length)
    assert.ok(slots.every((v) => Math.hypot(...v.map((d, j) => d - slots[0][j])) < 63))
  }
  w.command({ kind: 'move', ids, value: { x: -50000, y: 0, z: 0 } })
  check()
  advance(w, 37)
  assert.ok(ids.every((i) => distance(a, i, lead) < 66))
  assert.deepEqual(flightOrders(w, ids.at(-1)), ids)
  assert.equal(flightLead(w, lead), lead)
  assert.deepEqual(flightOrders(w, w.flag[0]), [])
  assert.deepEqual(flightOrders(w, -1), [])
  for (const part of [ids.slice(0, 2), ids.slice(2)])
    w.command({ kind: 'attack', ids: part, value: { id: w.flag[1] } })
  check()
  w.command({ kind: 'auto', ids })
  const rig = new CameraRig()
  rig.resize(1366, 768)
  rig.lock(w, lead, true, false, true)
  rig.updateCamera(w, 1 / 30, 0)
  a.phase[lead] = DEAD
  assert.equal(flightLead(w, lead), ids[1])
  assert.deepEqual(flightOrders(w, lead), ids.slice(1))
  assert.deepEqual(flightMembers(w, lead, true), ids)
  w.census()
  rig.updateCamera(w, 1 / 30, 0)
  assert.ok(!flightMembers(w, lead).includes(lead))
  assert.ok(ids.slice(1).every((i) => a.lead[i] === rig.follow))
  assert.equal(rig.mode, 'Chase')
})

test('ordering part of a flight leaves a free pilot leading the others', () => {
  const w = new War(campaign(2048))
  const lead = flightSubject(w, 0)
  const ids = flightOrders(w, lead)
  const split = ids.slice(0, 2)
  w.command({ kind: 'hold', ids: split })
  w.census()
  assert.equal(flightLead(w, lead), ids[2])
  assert.equal(flightOrders(w, ids.at(-1))[0], ids[2])
  w.command({ kind: 'auto', ids: split })
  w.census()
  assert.ok(ids.every((i) => w.a.lead[i] === ids[2]))
  for (const i of ids) w.a.phase[i] = DEAD
  assert.deepEqual(flightOrders(w, lead), [])
})

test('a carrier rolls a flight off its own deck, including after a mid-launch save', () => {
  const w = new War(campaign(2048)),
    a = w.a
  let lead = -1
  while (lead < 0 && w.tick < 60 * 1450) {
    const before = w.n
    w.step()
    for (let i = before; i < w.n; i++)
      if (a.hangar[i]) {
        lead = i
        break
      }
  }
  assert.ok(lead >= 2048)
  const parent = a.hangar[lead] - 1
  assert.ok(parent >= 0)
  const ids = flightMembers(w, lead)
  assert.equal(ids.length, 8)
  for (const i of ids) {
    assert.equal(a.hangar[i], parent + 1)
    assert.equal(a.system[i], 1)
    assert.equal(a.phase[i], LIVE)
    assert.equal(a.enter[i], w.tick)
    assert.equal(a.group[i], a.group[parent])
    assert.ok(distance(a, parent, i) < a.r[parent])
  }
  const saved = War.restore(structuredClone(w.snapshot()))
  const stop = w.tick / 60 + 2.5
  for (const battle of [w, saved]) advance(battle, stop)
  for (const i of ids) {
    assert.equal(a.hangar[i], 0)
    assert.ok(distance(a, parent, i) > a.r[parent])
    assert.ok(distance(a, parent, i) < 1600)
    for (const key of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'flight', 'lead', 'hangar'])
      assert.equal(saved.a[key][i], a[key][i], key)
  }
})

test('the open crossing preserves single-ship steering and responds to a nearby interceptor', () => {
  const convoy = new War(campaign(2048))
  advance(convoy, 56)
  const a = convoy.a
  const fighter = flightSubject(convoy, 0)
  const hostile = flightSubject(convoy, 1)
  assert.equal(a.phase[fighter], LIVE)
  assert.equal(a.phase[hostile], LIVE)
  // Put an interceptor inside search range of this flight in open space.
  // Select a scanning pilot for this tick and verify its wingmen can react.
  const pilot = flightMembers(convoy, fighter).find((i) => i % 6 === (convoy.tick / 3) % 6)
  assert.ok(pilot !== undefined)
  a.x[hostile] = a.x[pilot] + 740
  a.y[hostile] = a.y[pilot]
  a.z[hostile] = a.z[pilot]
  convoy.spatial()
  const reference = War.restore(structuredClone(convoy.snapshot()))
  for (let i = 0; i < reference.n; i++) {
    if (reference.a.phase[i] === LIVE) reference.steer(i, i % 6 === (convoy.tick / 3) % 6)
  }
  convoy.engine.physics(convoy, convoy.n)
  assert.equal(a.target[pilot], hostile)
  for (const key of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'target'])
    assert.deepEqual(a[key], reference.a[key], key)
})
