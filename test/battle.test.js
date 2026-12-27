import test from 'node:test'
import assert from 'node:assert/strict'
import { Battle, systems } from '../src/battle.js'
import {
  scenes,
  factions,
  classes,
  stock,
  stats,
  validate,
  validConfig,
  center,
  total,
} from '../src/catalog.js'
const run = (b, n = 10800) => {
  while (n-- > 0 && !b.result) b.step()
  return b
}
const make = (i) => {
  const b = new Battle(scenes[i])
  b.effects = false
  return b
}
const roundtrip = (x) => JSON.parse(JSON.stringify(x))
test('all faction/class combinations are connected, powered and armed', () => {
  assert.equal(factions.length * classes.length, 260)
  for (const f of factions)
    for (let k = 0; k < classes.length; k++) {
      const bp = stock(f.id, k),
        d = stats(bp)
      assert.equal(validate(bp), '', f.name + ' ' + k)
      assert.ok(d.cores > 0 && d.drives > 0 && d.guns.length > 0)
    }
})
test('reject malformed imports and illegal deployments', () => {
  const c = structuredClone(scenes[0]),
    bp = stock(0, 0)
  bp.grid[0] = 'armor'
  assert.match(validate(bp), /Connect/)
  c.fleets[0].custom = [{ bp, count: 1 }]
  assert.equal(validConfig(c), false)
  bp.grid[0] = null
  assert.ok(validConfig(c))
  bp.grid[center] = 'laser'
  assert.equal(validConfig(c), false)
  assert.throws(() => new Battle({ ...scenes[0], seed: -1 }))
  c.fleets[0].custom = []
  c.fleets[1].counts[1] = 513
  assert.throws(() => new Battle(c))
})
for (const [i, c] of scenes.entries())
  test(c.name + ' resolves with consistent accounting', () => {
    const b = make(i)
    assert.deepEqual(b.count, c.fleets.map(total))
    run(b)
    assert.ok(b.result && b.result.tick <= 10800)
    assert.ok(b.damage.every((d) => d > 0))
    for (const s of b.ships) {
      assert.ok(
        [s.x, s.y, s.z, s.vz, s.angle, s.shield, s.hull, s.damage, s.energy].every(Number.isFinite),
      )
      if (s.dead === null) assert.ok(s.hp[center] > 0)
    }
    for (const n of [0, 1])
      assert.equal(b.count[n], b.ships.filter((s) => s.side === n && s.dead === null).length)
    if (c.mode === 1) {
      assert.equal(b.nodes.length, 21)
      assert.ok(b.score.every((n) => n > 0))
    }
    if (c.mode === 2) assert.ok(b.flag.some((id) => b.ships[id].dead !== null))
    if (i === 5) assert.equal(b.ships.filter((s) => s.born === 0).length, 1024)
  })
test('a recorded command stream replays to the same complete state', () => {
  const live = make(0)
  run(live, 45)
  live.command({ kind: 'stance', side: 1, value: 2 })
  run(live, 73)
  live.command({ kind: 'attack', ids: [0, 1], value: { id: 24, system: 'core' } })
  run(live, 99)
  live.command({ kind: 'move', ids: [0, 1], value: { x: 110, y: 35 } })
  run(live)
  const replay = make(0)
  for (const cmd of roundtrip(live.orders)) {
    run(replay, cmd.tick - replay.tick)
    replay.command(cmd.action)
  }
  run(replay)
  assert.deepEqual(replay.snapshot(), live.snapshot())
})
test('mid-salvo JSON save resumes identically through carriers and reinforcements', () => {
  const live = run(make(3), 1015)
  assert.ok(live.shots.length)
  const resumed = Battle.restore(roundtrip(live.snapshot()))
  run(live)
  run(resumed)
  assert.deepEqual(roundtrip(live.snapshot()), roundtrip(resumed.snapshot()))
})
test('components fail independently and severed pods detach', () => {
  const b = make(0),
    s = b.ships[0]
  for (const i of s.d.items) if (s.bp.grid[i] === 'drive') s.hp[i] = 0
  systems(s)
  assert.equal(s.engine, 0)
  assert.ok(s.power > 0)
  const bp = stock(0, 0)
  bp.grid[center + 2] = 'armor'
  bp.grid[center + 3] = 'armor'
  const target = b.spawn(0, b.design(bp), 0, 0)
  target.hp[center + 2] = 0
  b.hit(target, s, 50, 'rail', { x: 1, y: 0 })
  assert.equal(target.hp[center + 3], 0)
})
test('changing a seed changes the opening positions', () => {
  const a = make(0),
    b = new Battle({ ...scenes[0], seed: 0 })
  assert.notEqual(a.ships[0].x, b.ships[0].x)
})
test('Conquest strongholds require continuous travel, including legacy jump orders', () => {
  const b = make(3)
  const ship = b.ships[0],
    destination = b.nodes[14]
  b.effects = true
  b.command({ kind: 'transfer', ids: [0], value: 14 })
  assert.equal(ship.energy, 100)
  let halfway = false
  for (let i = 0; i < 1800 && ship.order; i++) {
    const { x, y, z } = ship
    b.step()
    assert.ok(Math.hypot(ship.x - x, ship.y - y, ship.z - z) < 10)
    assert.ok(!b.fx.some((e) => e.type === 'warp'))
    if (i === 119) assert.ok(Math.abs(ship.y - destination.y) > 200)
    if (Math.abs(ship.y) < 30) halfway = true
  }
  assert.ok(halfway)
  assert.ok(Math.hypot(ship.x - destination.x, ship.y - destination.y) < 83)
  assert.match(b.log[0].text, /arrived at East 1/)
  b.command({ kind: 'jump', ids: [1], value: 14 })
  assert.equal(b.ships[1].order.kind, 'transfer')
  destination.control = 0
  run(b, 1)
  assert.equal(b.ships[1].order, null)
  assert.match(b.log[0].text, /interrupted/)
})
test('forward ownership cannot move the Conquest reserve entry point', () => {
  const b = make(3)
  for (const side of [0, 1]) {
    b.reserves[side] = 1
    const start = b.ships.length
    for (const n of b.nodes) n.control = side ? 1 : -1
    b.reinforce(side)
    assert.ok(b.ships.length > start)
    for (const s of b.ships.slice(start)) assert.ok(s.x * (side ? 1 : -1) > b.span * 0.9)
  }
})
test('opposing hulls separate, conserving linear momentum', () => {
  const b = make(0),
    a = b.ships[0],
    o = b.ships[30]
  b.ships = [a, o]
  a.x = 0
  o.x = 10
  a.y = o.y = a.z = o.z = 0
  a.vx = 40
  o.vx = -20
  const momentum = () => a.hull * a.vx + o.hull * o.vx
  const before = momentum()
  b.index()
  b.contacts()
  assert.ok(o.x - a.x > 10)
  assert.ok(o.vx > a.vx)
  assert.ok(Math.abs(momentum() - before) < 1e-7)
})
