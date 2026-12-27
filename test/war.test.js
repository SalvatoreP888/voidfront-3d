import assert from 'node:assert/strict'
import test from 'node:test'
import { contact, waitFor } from './voyage.js'
import { War } from '../src/simulation/war.js'
import {
  campaign,
  scales,
  warDuration,
  waveInterval,
  bases,
  MUSTER,
  WARP,
  DROP,
  LIVE,
  DEAD,
} from '../src/simulation/theater.js'
import { total, validConfig } from '../src/catalog.js'

function run(w, seconds) {
  const end = w.tick + seconds * 60
  while (w.tick < end && !w.result) w.step()
}
test('the war presents three distinct systems, a connected front and real sizes up to 250,000', () => {
  assert.deepEqual(
    bases.map((b) => b.length),
    [9, 15, 9],
  )
  assert.deepEqual(
    bases[1].slice(0, 3).map((b) => b[0]),
    ['West Gate', 'Centauri Concord', 'East Gate'],
  )
  for (const size of scales) {
    const c = campaign(size)
    assert.ok(validConfig(c))
    assert.deepEqual(c.fleets.map(total), [size / 2, size / 2])
  }
  const c = campaign(250000)
  const w = new War(c)
  assert.equal(w.n, 250000)
  assert.deepEqual(w.traffic, [
    [125000, 0, 0, 0],
    [0, 0, 125000, 0],
  ])
  assert.equal(w.a.serial[249999], 125000)
  c.fleets[0].counts[1]++
  assert.equal(validConfig(c), false)
})
test('every starting ship gathers, jumps, drops and fights in 3D without cross-system hits', () => {
  const w = new War(campaign(2048)),
    a = w.a
  const flags = w.flag,
    phases = flags.map(() => new Set())
  const startZ = w.a.z[0]
  assert.ok(a.x[flags[0]] < 0 && a.x[flags[1]] > 0)
  const mask = new Uint8Array(w.n)
  const cleared = Math.max(...w.arriving.map((g) => g.until)) / 60 + 1
  for (let j = 0; j < cleared * 20; j++) {
    for (const [index, id] of flags.entries()) phases[index].add(a.phase[id])
    for (let i = 0; i < mask.length; i++) {
      mask[i] |= 1 << a.phase[i]
      if (a.phase[i] === WARP) assert.equal(a.system[i], 3 + a.side[i])
      if (a.phase[i] === DROP || a.phase[i] === LIVE) assert.equal(a.system[i], 1)
    }
    w.step()
  }
  assert.ok(mask.every((n) => n === 31))
  assert.deepEqual([...phases[0]], [0, 1, 2, 3, 4])
  assert.deepEqual([...phases[1]], [0, 1, 2, 3, 4])
  assert.notEqual(a.z[0], startZ)
  assert.ok(w.traffic.every((t) => t[1] >= 1024))
  assert.deepEqual(w.damage, [0, 0])
  run(w, waveInterval + 1 - w.tick / 60)
  for (let side = 0; side < 2; side++) {
    assert.ok(w.traffic[side][side * 2] > 0)
    assert.equal(w.reserves[side], 1)
  }
  run(w, 19)
  assert.equal(w.contact, -1)
  assert.deepEqual(w.damage, [0, 0])
  contact(w)
  waitFor(w, () => w.damage.every((n) => n > 0) && w.cast.length, 120)
  assert.ok(w.contact > 0 && w.damage.every((n) => n > 0))
  assert.ok(w.cast.length)
  for (const p of w.cast) {
    assert.equal(a.system[p.i], 1)
    assert.equal(a.system[p.j], 1)
    assert.notEqual(a.side[p.i], a.side[p.j])
    assert.ok(Number.isFinite(p.tz))
  }
  assert.equal(w.traffic[0][0] + w.traffic[1][2], 0)
})
test('jump and reserve orders use the owning home system and support custom rosters', () => {
  const w = new War(campaign(128))
  run(w, 1)
  w.command({ kind: 'jumpNow', side: 0 })
  run(w, 3.5)
  assert.ok(w.traffic[0][3] > 0)
  assert.equal(w.a.phase[w.flag[1]], MUSTER)
  const before = w.n
  w.command({ kind: 'reserve', side: 1 })
  assert.equal(w.n - before, Math.ceil(64 * 0.12))
  for (let i = before; i < w.n; i++) {
    assert.equal(w.a.phase[i], MUSTER)
    assert.equal(w.a.system[i], 2)
  }
  run(w, 8)
  assert.equal(w.damage[0] + w.damage[1], 0)
})
test('snapshots preserve pending volleys, damaged modules, orders, RNG and sector scans', () => {
  const w = new War(campaign(512))
  contact(w, 12.25)
  waitFor(w, () => w.cast.some((p) => p.at > w.tick), 50)
  w.command({ kind: 'stance', side: 1, value: 1 })
  w.command({ kind: 'objective', side: 0, value: 2 })
  w.command({ kind: 'hold', ids: [w.flag[0]] })
  assert.ok(w.queue.some((q) => q.length))
  const resume = War.restore(structuredClone(w.snapshot()))
  const replay = new War(w.config)
  for (const { tick, action } of w.orders) {
    run(replay, (tick - replay.tick) / 60)
    replay.command(action)
  }
  for (const sim of [w, resume, replay]) run(sim, 12.5)
  for (const test of [resume, replay]) {
    assert.deepEqual(test.count, w.count)
    assert.deepEqual(test.damage, w.damage)
    assert.deepEqual(test.a, w.a)
    assert.deepEqual(test.queue, w.queue)
    assert.deepEqual(test.orders, w.orders)
    assert.equal(test.seed, w.seed)
  }
})
test('war ends with exact survivor accounting and deterministic outcome', () => {
  const make = () => {
    const w = new War(campaign(512))
    run(w, warDuration + 1)
    return w
  }
  const w = make()
  assert.ok(w.result)
  assert.deepEqual(w.result, make().result)
  assert.equal(w.deployed[0] + w.deployed[1], w.n)
  const survivors = [0, 0]
  for (let i = 0; i < w.n; i++) {
    if (w.a.phase[i] !== DEAD) survivors[w.a.side[i]]++
    for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'hull', 'shield', 'energy'])
      assert.ok(Number.isFinite(w.a[k][i]))
  }
  assert.deepEqual(w.count, survivors)
})

test('preflight holds anchor at the arrival gate, and individual orders change real altitude', () => {
  const w = new War(campaign(128)),
    i = w.flag[0],
    a = w.a
  w.command({ kind: 'hold', ids: [i] })
  assert.equal(a.order[i], 4)
  run(w, 17)
  assert.equal(a.phase[i], LIVE)
  assert.equal(a.order[i], 1)
  assert.ok(a.dx[i] < -3000 && Math.abs(a.dy[i]) < 150)
  const before = a.z[i],
    to = before + 880
  w.command({ kind: 'move', ids: [i], value: { x: a.x[i], y: a.y[i], z: to } })
  run(w, 3)
  assert.equal(a.dz[i], Math.fround(to))
  assert.ok(a.z[i] > before + 150)
  w.command({ kind: 'auto', ids: [i] })
  assert.equal(a.order[i], 0)
})

test('an assigned stronghold controls movement during an exchange of fire', () => {
  const w = new War(campaign(32)),
    i = 0,
    j = w.flag[1],
    a = w.a
  run(w, 18)
  a.x[i] = 0
  a.x[j] = 650
  a.y[i] = a.y[j] = a.z[i] = a.z[j] = 0
  a.target[i] = j
  a.vx[i] = 0
  a.ready[i] = 0
  w.command({ kind: 'objective', side: 0, value: 0 })
  w.steer(i, false)
  assert.ok(a.vx[i] < 0, 'return to west gate')
  assert.ok(
    w.queue.some((q) => q.some((p) => p.i === i && p.j === j)),
    'keep firing at nearby enemy',
  )
  w.command({ kind: 'attack', ids: [i], value: { id: j, system: 'drive' } })
  assert.equal(a.focus[i], 2)
  a.phase[j] = DEAD
  w.steer(i, false)
  assert.equal(a.focus[i], 0)
  assert.equal(a.order[i], 0)
})

test('close approach steers two ships apart vertically without changing other systems', () => {
  const w = new War(campaign(16)),
    a = w.a
  for (let i = 0; i < 2; i++) {
    a.phase[i] = LIVE
    a.system[i] = 1
    a.x[i] = a.y[i] = 0
    a.z[i] = i * 3
    a.vx[i] = a.vy[i] = a.vz[i] = 0
  }
  w.separate(0)
  assert.ok(a.vz[0] < 0 && a.vz[1] > 0)
  assert.equal(a.vz[2], 0)
  assert.equal(a.phase[2], MUSTER)
})

test('all three strongholds must be connected and continuously held to win', () => {
  const w = new War(campaign(32))
  const [, middle, east] = w.nodes
  east.controlForce[0] = 100
  for (let i = 0; i < 15; i++) w.strategic()
  assert.equal(east.control, 1)
  middle.controlForce[0] = 100
  for (let i = 0; i < 19; i++) w.strategic()
  assert.equal(middle.owner, -1)
  assert.equal(east.owner, -1)
  assert.ok(w.hold[0] > 0)
  assert.equal(w.result, null)
  east.controlForce[1] = 200
  east.controlForce[0] = 0
  east.control = -0.01
  w.strategic()
  assert.equal(w.hold[0], 0)
  east.controlForce[1] = 0
  east.controlForce[0] = 100
  while (east.owner !== -1) w.strategic()
  for (let i = 0; i < 8; i++) w.strategic()
  assert.equal(w.result, null)
  w.strategic()
  assert.equal(w.result.winner, 0)
  assert.match(w.result.reason, /strongholds/)
})

test('the live route agrees with every actor on every tick, including inter-wave carrier launches', () => {
  const w = new War(campaign(512))
  let launches = 0
  for (let frame = 0; frame < 1500 * 20 && !w.result; frame++) {
    const prior = w.n
    w.step()
    for (let i = prior; i < w.n; i++) if (w.a.hangar[i]) launches++
    const counts = [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]
    for (let i = 0; i < w.n; i++)
      if (w.a.phase[i] !== DEAD) counts[w.a.side[i]][Math.min(3, w.a.system[i])]++
    assert.deepEqual(w.traffic, counts)
    assert.deepEqual(
      counts.map((row) => row.reduce((a, n) => a + n, 0)),
      w.count,
    )
  }
  assert.ok(launches > 0)
})

test('a doctrine order can swing a full war with unchanged fleets and battle seed', () => {
  const config = campaign(2048)
  // This sector mix is decided by whether the battle line closes early.
  const baseline = new War(config)
  const defense = new War(config)
  defense.command({ kind: 'stance', side: 0, value: 2 })
  for (const w of [baseline, defense]) {
    run(w, warDuration + 1)
    assert.ok(w.result)
    assert.ok(w.damage.every((n) => n > 0))
  }
  assert.deepEqual(new Set([baseline.result.winner, defense.result.winner]), new Set([0, 1]))
  assert.deepEqual(baseline.config, defense.config)
})

test('visual sampling and camera locks never change a combat result or pending salvo', () => {
  const c = campaign(1024)
  const rendering = new War(c)
  const quiet = new War(c)
  quiet.effects = false
  for (const w of [rendering, quiet]) {
    w.subject = w.flag[1]
    w.selected = w.flag[0]
    contact(w, 33.6)
  }
  for (
    let k = 0;
    k < 900 && !(rendering.fx.length && rendering.cast.some((p) => p.at > rendering.tick));
    k++
  ) {
    rendering.step()
    quiet.step()
  }
  assert.ok(rendering.fx.length && rendering.cast.length)
  assert.deepEqual(quiet.fx, [])
  assert.deepEqual(quiet.cast, [])
  assert.deepEqual(rendering.queue, quiet.queue)
  assert.deepEqual(rendering.a, quiet.a)
  assert.deepEqual(rendering.damage, quiet.damage)
  assert.deepEqual(rendering.nodes, quiet.nodes)
  assert.equal(rendering.seed, quiet.seed)
  const save = rendering.snapshot()
  assert.equal(save.a.hp.byteLength, rendering.n * 135)
  assert.equal(save.a.hull.buffer.byteLength, rendering.n * 4)
  assert.equal(save.boxes.length, rendering.n)
  assert.ok(save.queue.some((q) => q.length && q instanceof Uint32Array))
})

test('batched flight publishes a whole tick and drains cleanly for orders and saves', () => {
  const w = new War(campaign(32768))
  contact(w, 12)
  const ref = War.restore(structuredClone(w.snapshot()))
  const a = w.a
  assert.ok(w.contact > 0)
  for (let k = 0; k < 16; k++) {
    const tick = w.tick
    const oldX = a.x.slice(0, w.n)
    const count = w.count.slice()
    const oldFire = a.fireAt.slice(0, w.n)
    const oldSeed = w.seed
    ref.step()
    assert.equal(w.step(-1), false)
    assert.equal(w.tick, tick)
    assert.ok(w.engine.pending.next > 0 && w.engine.pending.next < w.n)
    // A camera may allocate or read the projection buffers between batches.
    w.engine.frame()
    assert.deepEqual(w.count, count)
    assert.deepEqual(a.x.subarray(0, w.n), oldX)
    assert.deepEqual(a.fireAt.subarray(0, w.n), oldFire)
    assert.equal(w.seed, oldSeed)
    if (k === 5) {
      const move = { kind: 'objective', side: 0, value: 3 }
      w.command(move)
      ref.command(move)
      assert.equal(w.orders.at(-1).tick, ref.tick)
    } else if (k === 9) {
      assert.deepEqual(w.snapshot().queue, ref.snapshot().queue)
    } else {
      assert.equal(w.step(-1), true)
    }
    assert.equal(w.tick, ref.tick)
    assert.equal(w.seed, ref.seed)
    assert.deepEqual(w.count, ref.count)
    assert.deepEqual(w.damage, ref.damage)
    assert.deepEqual(a.x, ref.a.x)
  }
  assert.deepEqual(w.snapshot(), ref.snapshot())
})
