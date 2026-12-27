import assert from 'node:assert/strict'
import test from 'node:test'
import { War, WAR_DT, flightVersion } from '../src/simulation/war.js'
import { campaign, cruiseSpeed, gateX, LIVE, DROP, WARP, DEAD } from '../src/simulation/theater.js'
import { waitFor } from './voyage.js'
import { underway } from '../src/render/flights.js'

test('every ship from both yards and their reserves exits on the gate plane, then sails to contact', () => {
  const w = new War(campaign(512))
  const { a } = w
  const x = a.x.slice(),
    y = a.y.slice(),
    z = a.z.slice()
  const seen = new Uint8Array(w.capacity)
  const planeCount = [0, 0],
    reserveCount = [0, 0]
  let launched = 0,
    worst = 0
  // Check positions on every published 50 ms tick, not just the velocity
  // fields or a few waypoints. An extra placement at a post would fail.
  while (w.contact < 0 && !w.result && w.tick < 1800 * 60) {
    w.step()
    for (let i = 0; i < w.n; i++) {
      const side = a.side[i]
      if (a.phase[i] === DEAD) continue
      if (a.system[i] !== 1) {
        assert.equal(seen[i], 0)
        assert.equal(a.system[i], a.phase[i] === WARP ? side + 3 : side * 2)
        continue
      }
      if (!seen[i]) {
        seen[i] = 1
        if (a.leave[i]) {
          assert.equal(a.phase[i], DROP)
          assert.equal(a.x[i], (side ? 1 : -1) * gateX)
          assert.ok(Math.hypot(a.y[i], a.z[i]) + a.r[i] < w.gateRadius[side] * 0.55)
          assert.equal(a.vx[i], side ? -42 : 42)
          assert.ok(w.tick >= a.enter[i] && w.tick - a.enter[i] < 3)
          planeCount[side]++
          if (a.origin[i]) reserveCount[side]++
        } else {
          const parent = a.hangar[i] - 1
          assert.ok(parent >= 0)
          assert.equal(a.phase[parent], LIVE)
          assert.equal(a.side[parent], side)
          assert.ok(
            Math.hypot(a.x[parent] - a.x[i], a.y[parent] - a.y[i], a.z[parent] - a.z[i]) <
              a.r[parent],
          )
          launched++
        }
      } else if (!a.hangar[i]) {
        const d2 = (x[i] - a.x[i]) ** 2 + (y[i] - a.y[i]) ** 2 + (z[i] - a.z[i]) ** 2
        const g = w.wings[a.group[i]]
        if (
          a.flight[i] &&
          (a.x[i] - g.gx) ** 2 + (a.y[i] - g.gy) ** 2 + (a.z[i] - g.gz) ** 2 < 6500 ** 2
        ) {
          // Short-range fighter maneuvers are local to the destination.
          if (d2 > (Math.max(cruiseSpeed, a.speed[i] * 1.16) * WAR_DT + 0.04) ** 2)
            assert.fail('fighter displacement')
        } else {
          worst = Math.max(worst, d2)
          if (d2 > (cruiseSpeed * WAR_DT + 0.04) ** 2)
            assert.fail(`Ship ${i} displaced ${Math.sqrt(d2)} at tick ${w.tick}`)
        }
      }
      x[i] = a.x[i]
      y[i] = a.y[i]
      z[i] = a.z[i]
    }
    if (w.tick === 60 * 600) {
      const route = underway(w, w.flag[0], 1280)
      assert.match(route.label, /^Normal space · West Gate → Concord/)
      assert.ok(route.fraction > 0.36 && route.fraction < 0.5)
      assert.ok(w.a.x[w.flag[0]] < -145000 && w.a.x[w.flag[1]] > 145000)
    }
  }
  assert.ok(w.contact >= 60 * 1280, 'combat requires the whole normal-space approach')
  assert.ok(Math.sqrt(worst) <= 11.04)
  assert.ok(launched > 0)
  for (let side = 0; side < 2; side++) {
    assert.equal(reserveCount[side], 2 * w.waves[side])
    assert.equal(planeCount[side], w.strength[side] + reserveCount[side])
  }
  assert.equal(planeCount[0] + planeCount[1] + launched, w.n)
})

test('mid-crossing saves resume the same positions, even when diverted to the far gate', () => {
  const w = new War(campaign(512))
  waitFor(w, () => w.coasting && w.tick % 60 === 21)
  const saved = War.restore(structuredClone(w.snapshot()))
  const a = w.a
  for (const world of [w, saved]) {
    for (let k = 0; k < 17; k++) world.step()
    world.command({ kind: 'reinforce', ids: [world.flag[0]], value: 2 })
    world.command({ kind: 'jumpNow', side: 0 })
    for (let k = 0; k < 800; k++) world.step()
  }
  assert.deepEqual(saved.a, a)
  assert.deepEqual(saved.timeline, w.timeline)
  assert.ok(a.x[w.flag[0]] < -255000)
  assert.equal(a.system[w.flag[0]], 1)
})

test('a boosted legacy save stays where it was, drops old speeds and preserves the open order', () => {
  const w = new War(campaign(512))
  const i = w.flag[0],
    j = w.flag[1]
  waitFor(w, () => w.a.phase[i] === DROP)
  w.command({ kind: 'hold', ids: [j] })
  const data = structuredClone(w.snapshot())
  data.flightVersion = 3
  delete data.a.coast
  data.a.x[i] += 1470
  data.a.vx[i] = 8450
  data.a.vx[j] = -8320
  const restored = War.restore(data)
  assert.equal(restored.flightVersion, flightVersion)
  assert.equal(restored.a.x[i], data.a.x[i])
  assert.equal(restored.a.order[j], 1)
  assert.ok(Math.abs(restored.a.vx[i]) <= cruiseSpeed)
  restored.step()
  assert.ok(Math.abs(restored.a.x[i] - data.a.x[i]) < 11.04)
  assert.equal(restored.a.phase[i], LIVE)
})
