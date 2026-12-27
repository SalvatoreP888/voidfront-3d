import assert from 'node:assert/strict'
import test from 'node:test'
import { engagement, waitFor } from './voyage.js'
import * as T from 'three'
import { CameraRig, live } from '../src/render/camera.js'
import { effectNear, wreckDrift } from '../src/render/fracture.js'
import { closingShot } from '../src/render/director.js'
import { Battle } from '../src/battle.js'
import { scenes } from '../src/catalog.js'
import { War } from '../src/simulation/war.js'
import { campaign, waveInterval } from '../src/simulation/theater.js'

const matrix = new T.Matrix4()
function project(w, view, lead = 0) {
  const camera = view.camera
  const data = matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements
  return w.engine.project(
    w.n,
    view,
    lead,
    data,
    view.height * camera.projectionMatrix.elements[5],
    view.mode === 'Chase' ? view.follow : view.subject,
    3.8,
  )
}
function position(w, id, lead = 0) {
  const a = w.a
  return new T.Vector3(
    a.x[id] + a.vx[id] * lead,
    a.z[id] + a.vz[id] * lead,
    a.y[id] + a.vy[id] * lead,
  )
}

test('the cinematic opening visits both home fleets, a gate, the actual jump and several live engagements', () => {
  const w = new War(campaign(2048))
  const view = new CameraRig()
  view.resize(1280, 720)
  view.film = true
  const kinds = new Set(),
    systems = new Set(),
    fronts = new Set()
  let hit = 0
  for (let j = 0; !w.result && (w.contact < 0 || w.tick < w.contact + 60 * 240); j++) {
    w.step()
    const lead = 0.014
    view.updateCamera(w, 1 / 20, lead)
    const shot = view.shot
    assert.ok(shot)
    kinds.add(shot.kind)
    systems.add(view.system)
    assert.ok(view.camera.matrixWorld.elements.every(Number.isFinite))
    assert.ok(view.camera.projectionMatrix.elements.every(Number.isFinite))
    assert.ok(view.tempo > 0 && view.tempo < 2)
    if (w.contact < 0 && view.system === 1) assert.ok(view.tempo <= 1)
    if (shot.kind === 'Arrival') {
      const id = view.subject
      assert.equal(view.system, 1)
      assert.ok(Math.abs(w.a.x[id] - w.nodes[w.a.side[id] * 2].x) < 4500)
    }
    if (view.subject >= 0 && live(w, view.subject)) {
      const id = view.subject
      const hero = position(w, id, lead).project(view.camera)
      if (!view.mounted)
        assert.ok(
          Math.abs(hero.x) < 0.42 && Math.abs(hero.y) < 0.3,
          `${shot.kind} hero fell outside the shot (${hero.x}, ${hero.y}) at ${w.tick}`,
        )
      assert.equal(w.a.system[id], view.system)
      if (w.contact >= 0) {
        fronts.add(shot.front)
        if (w.tick - w.a.hitAt[id] < 90) hit++
      }
      if (j % 12 === 0) {
        const frame = project(w, view, lead)
        assert.ok(frame.nearby.subarray(0, frame.detail).includes(id))
        assert.ok(Math.abs(frame.screen[id * 4] - (hero.x + 1) * 640) < 0.002)
        assert.ok(Math.abs(frame.screen[id * 4 + 1] - (1 - hero.y) * 360) < 0.002)
      }
    }
  }
  assert.deepEqual([...systems], [0, 2, 3, 1])
  for (const shot of [
    'Departure',
    'Counterpart',
    'Gate',
    'Slipstream',
    'Arrival',
    'Front',
    'Formation',
    'Convoy',
    'Flyby',
    'Armada',
    'Runway',
    'Launch',
    'Engagement',
    'Guns',
    'Pass',
    'Broadside',
    'Deck',
    'Pursuit',
    'Command',
    'Dogfight',
    'Raid',
    'Impact',
  ])
    assert.ok(kinds.has(shot), shot)
  assert.ok(fronts.size >= 3)
  assert.ok(hit > 0)
})

test('the Director stays with a contested line for the next angle and reports its movement', () => {
  const war = engagement(2048)
  const rig = new CameraRig()
  rig.resize(1280, 720)
  rig.film = true
  const pairs = new Map([
    ['Guns', 'Engagement'],
    ['Pursuit', 'Torpedo'],
    ['Deck', 'Broadside'],
  ])
  const seen = new Set(),
    fronts = new Set()
  let last = null,
    moving = false
  while (war.tick < war.contact + 240 * 60) {
    war.step()
    rig.updateCamera(war, 0.05, 0)
    const shot = rig.shot
    if (last === shot) continue
    if (last && pairs.get(shot.kind) === last.kind) {
      assert.equal(shot.front, last.front)
      seen.add(shot.kind)
    }
    if (shot.kind === 'Broadside' && shot.report.endsWith('advancing')) moving = true
    if (shot.front >= 0) fronts.add(shot.front)
    last = shot
  }
  assert.deepEqual(seen, new Set(pairs.keys()))
  assert.ok(fronts.size >= 3)
  assert.ok(moving)
})

test('both the map and close lens keep the selected vessel pickable without changing the battle', () => {
  const w = new War(campaign(8192))
  waitFor(w, () => !w.arriving.length)
  const before = structuredClone(w.snapshot())
  const view = new CameraRig()
  view.resize(980, 520)
  view.manual(1)
  view.updateCamera(w, 0, 0)
  const map = project(w, view)
  const count = map.count + map.detail
  assert.ok(count > w.count[0])
  assert.equal(new Set(map.visible.slice(0, count)).size, count)
  assert.ok(map.points.subarray(0, map.count * 5).every(Number.isFinite))
  const champion = map.visible[0]
  view.selected = [champion]
  const frame = project(w, view)
  assert.ok(frame.nearby.subarray(0, frame.detail).includes(champion))
  assert.equal(frame.detail + frame.count, count)
  assert.deepEqual(w.snapshot(), before)
  w.engine.m.memory.grow(1)
  w.engine.bind()
  const active = project(w, view)
  assert.notEqual(active.points.buffer, map.points.buffer)
  assert.equal(active.detail + active.count, count)
  assert.deepEqual(w.snapshot(), before)
})

test('cinema pause and reduced camera effects preserve composition', () => {
  const w = new War(campaign(512))
  const view = new CameraRig()
  view.resize(412, 900)
  view.reduced = view.film = true
  for (let j = 0; j < 20 * 25; j++) {
    w.step()
    view.updateCamera(w, 0.05, 0)
    assert.equal(view.bank, 0)
  }
  const e = view.camera.matrixWorld.elements.slice()
  for (let k = 0; k < 100; k++) view.updateCamera(w, 0.02, 0)
  assert.deepEqual(view.camera.matrixWorld.elements, e)
})

test('manual cuts stay on the chosen front and do not spend simulation ticks', () => {
  const w = engagement(2048)
  waitFor(w, () => w.nodes.filter((n) => n.firing.every(Boolean)).length >= 3)
  const view = new CameraRig()
  view.resize(1280, 720)
  view.film = true
  const snapshot = structuredClone(w.snapshot())
  for (const { id } of w.nodes.filter((n) => n.firing.every(Boolean)).slice(0, 3)) {
    view.cut(w, id)
    const kinds = new Set()
    for (let i = 0; i < 11; i++) {
      view.updateCamera(w, 0.03, 0)
      assert.equal(view.shot.front, id)
      assert.equal(view.pinnedFront, id)
      kinds.add(view.shot.kind)
      view.cut(w)
    }
    assert.ok(kinds.size > 6)
  }
  view.cut(w, -1)
  view.updateCamera(w, 0.03, 0)
  assert.equal(view.pinnedFront, -1)
  assert.deepEqual(w.snapshot(), snapshot)
})

test('the camera rides an existing homing round, including in portrait, and respects reduced motion', () => {
  const w = engagement(2048)
  const rigs = [new CameraRig(), new CameraRig(), new CameraRig()]
  rigs[0].resize(1280, 720)
  rigs[1].resize(375, 810)
  rigs[2].resize(1280, 720)
  rigs[2].reduced = true
  assert.ok(w.contact > 0)
  let samples = 0
  for (let i = 0; i < 20 * 240 && samples <= 4; i++) {
    w.step()
    for (const rig of rigs) rig.updateCamera(w, 0.05, 0.003)
    assert.ok(!rigs[2].missile)
    if (!rigs[0].missile) continue
    samples++
    for (const rig of rigs.slice(0, 2)) {
      const { x, y, z, p } = rig.missile
      assert.ok(w.cast.some((a) => a.t === p.t && a.i === p.i && a.j === p.j && a.k === 'missile'))
      const point = new T.Vector3(x, y, z).project(rig.camera)
      assert.ok(Math.abs(point.x) < 1 && Math.abs(point.y) < 1, 'projectile left the frame')
    }
  }
  assert.ok(samples > 4)
})

test('a broadside tracks a gun platform, and impact follows a real incoming salvo without moving the simulation clock', () => {
  const w = engagement(2048, 31)
  const fixedTick = w.tick
  const c = new CameraRig()
  c.resize(1280, 720)
  c.film = true
  c.cut(w, 1)
  c.updateCamera(w, 1 / 60, 0)
  for (let i = 0; i < 20 && c.shot.kind !== 'Broadside'; i++) {
    c.cut(w)
    c.updateCamera(w, 1 / 60, 0)
  }
  assert.equal(c.shot.kind, 'Broadside')
  const id = c.shot.hero
  assert.ok(live(w, id))
  assert.ok(w.templates[w.a.type[id]].battery.length > 1)
  assert.ok(w.a.target[id] >= 0)
  for (let i = 0; i < 20 && c.shot.kind !== 'Raid'; i++) {
    c.cut(w)
    c.updateCamera(w, 1 / 60, 0)
  }
  assert.equal(c.shot.kind, 'Raid')
  // The camera has one wounded ship with a round inbound at the chosen
  // station. Keeping a copy of the queue also checks that the director
  // never changes a pending hit just to obtain a shot.
  w.cast = [
    { i: w.a.target[id], j: id, k: 'missile', t: w.tick - 12, at: w.tick + 45, amount: 130 },
  ]
  w.a.hull[id] = 52
  w.a.shield[id] = 0
  const before = structuredClone(w.cast)
  c.cut(w)
  c.updateCamera(w, 1 / 60, 0.016)
  assert.equal(w.tick, fixedTick)
  assert.deepEqual(w.cast, before)
  assert.equal(c.shot.kind, 'Impact')
  assert.equal(c.subject, id)
  assert.equal(w.a.hull[id], 52)
})

test('a deck camera shares the hull pose, keeps the bow in frame, and unmounts cleanly', () => {
  const w = new War(campaign(2048))
  const rig = new CameraRig()
  const id = w.flag[0]
  const radius = w.a.r[id]
  const deckHeight = 0.36
  rig.fleet = {
    attitudes: new Float32Array(5 * w.n),
    models: new Map([['ship', { geometry: { boundingBox: { max: { y: deckHeight } } } }]]),
    kinds: { [w.a.type[id]]: 'ship' },
  }
  rig.resize(1536, 864)
  rig.lock(w, id, true, true)
  const lead = 0.018
  for (const direction of [
    [0, 0, 0],
    [32, 165, 125],
    [0, 0, 243],
    [-142, 98, -233],
  ]) {
    w.step()
    ;[w.a.vx[id], w.a.vy[id], w.a.vz[id]] = direction
    rig.updateCamera(w, 0.05, lead)
    assert.ok(rig.mounted)
    const rotation = new T.Quaternion().fromArray(rig.fleet.attitudes, 5 * id)
    const origin = position(w, id, lead)
    const offset = rig.camera.position
      .clone()
      .sub(origin)
      .divideScalar(radius)
      .applyQuaternion(rotation.clone().invert())
    assert.ok(Math.abs(offset.y - (deckHeight + 0.0775)) < 1e-5)
    assert.ok(offset.x < 0 && Math.abs(offset.z) < 0.1)
    const nose = new T.Vector3(radius, 0, 0)
      .applyQuaternion(rotation)
      .add(origin)
      .project(rig.camera)
    assert.ok(Math.abs(nose.x) < 0.2 && nose.y < 0 && nose.y > -0.85)
    const visible = project(w, rig, lead)
    assert.ok(visible.nearby.subarray(0, visible.detail).includes(id))
    const fixed = rig.camera.matrixWorld.clone()
    rig.updateCamera(w, 1 / 30, lead)
    assert.ok(
      fixed.elements.every((v, i) => Math.abs(v - rig.camera.matrixWorld.elements[i]) < 1e-5),
    )
  }
  rig.reduced = true
  rig.updateCamera(w, 1 / 30, lead)
  assert.deepEqual(rig.camera.up.toArray(), [0, 1, 0])
  rig.lock(w, id, true)
  rig.updateCamera(w, 1 / 30, lead)
  assert.ok(!rig.mounted && !rig.deck)
  assert.ok(rig.camera.position.distanceTo(position(w, id, lead)) > radius * 2)
})

test('losing a mounted ship frames the wreck and returns to its own battle unless interrupted', () => {
  const w = engagement(2048)
  const rigs = [new CameraRig(), new CameraRig(), new CameraRig()]
  // Preview the first real loss near Concord, then ride that pilot in
  // the original sim. Its ID depends on the composition of the screen.
  const preview = War.restore(structuredClone(w.snapshot()))
  const candidates = w.ids(0).filter((i) => w.a.flight[i] && w.wings[w.a.group[i]].site === 1)
  let id
  while (preview.tick < w.contact + 160 * 60 && id == null) {
    preview.step()
    const n = preview.nodes[1],
      a = preview.a
    id = candidates.find(
      (i) =>
        !live(preview, i) &&
        a.hitAt[i] === preview.tick &&
        Math.hypot(n.fireX - a.x[i], n.fireY - a.y[i], n.fireZ - a.z[i]) < 4000,
    )
  }
  assert.ok(id >= 0)
  for (const rig of rigs) {
    rig.resize(1280, 720)
    rig.lock(w, id, true, true)
    rig.updateCamera(w, 0.05, 0)
    assert.ok(rig.mounted)
  }
  while (live(w, id) && w.tick < w.contact + 160 * 60) w.step()
  assert.ok(!live(w, id))
  const [auto, manual, still] = rigs
  still.reduced = true
  for (const rig of rigs) {
    rig.updateCamera(w, 0.05, 0)
    assert.equal(rig.mode, 'Wreck')
    assert.equal(rig.loss.id, id)
    assert.equal(rig.loss.name, w.ship(id).name)
    assert.equal(rig.front, 1)
    assert.ok(!rig.mounted)
  }
  const start = auto.camera.matrixWorld.clone()
  const distance = auto.distance
  auto.updateCamera(w, 1, 0)
  assert.deepEqual(auto.camera.matrixWorld, start)
  assert.ok(still.distance > distance * 10)
  manual.orbit(35, 0, false)
  assert.equal(manual.mode, 'Free')
  for (let i = 0; i < 70; i++) {
    w.step()
    for (const rig of rigs) rig.updateCamera(w, 0.05, 0)
    if (i === 3) {
      const wreck = auto.loss.origin.clone().addScaledVector(auto.loss.drift, 0.2)
      assert.ok(auto.focus.distanceTo(wreck) < 0.001)
    }
  }
  assert.equal(auto.mode, 'Front')
  assert.equal(auto.front, 1)
  assert.ok(auto.distance > distance * 10)
  assert.equal(manual.mode, 'Free')
  assert.equal(manual.distance, distance)
})

test('a skirmish loss uses the blueprint radius and releases the camera for manual flight', () => {
  const b = new Battle(scenes[0])
  const rig = new CameraRig()
  rig.resize(1280, 720)
  rig.lock(b, 0, true)
  rig.updateCamera(b, 1 / 60, 0)
  b.ships[0].dead = b.tick
  for (let i = 0; i < 200; i++) {
    b.step()
    rig.updateCamera(b, 1 / 60, 0)
    assert.ok(rig.camera.matrixWorld.elements.every(Number.isFinite))
  }
  assert.equal(rig.mode, 'Free')
})

test('the victory orbit belongs to a living ship on the winning side and draws show the whole front', () => {
  const w = engagement(512, 33)
  for (const side of [1, 0, null]) {
    w.finish(side, 'Ceasefire')
    const before = structuredClone(w.snapshot())
    const view = new CameraRig()
    view.film = true
    view.ending = closingShot(w)
    const id = view.ending.hero
    if (side === null) assert.equal(id, -1)
    else {
      assert.equal(w.a.side[id], side)
      assert.ok(live(w, id))
    }
    for (const [width, height] of [
      [1440, 810],
      [360, 780],
    ]) {
      view.resize(width, height)
      for (const u of [0, 0.25, 0.5, 1]) {
        view.ending.u = u
        view.updateCamera(w, 0.016, 0)
        assert.equal(view.system, 1)
        if (id < 0) {
          assert.ok(view.distance > 144000)
          continue
        }
        const actor = position(w, id, 0).project(view.camera)
        assert.ok(width > height ? actor.x > 0.35 : actor.y > 0.38)
      }
    }
    assert.deepEqual(w.snapshot(), before)
    view.reset()
    assert.equal(view.ending, null)
  }
})

test('the relief flight follows one real reserve from its yard to its drop, respecting pinned battles and cuts', () => {
  const config = campaign(2048)
  for (const f of config.fleets) f.waves = 3
  const w = new War(config)
  const [auto, pinned, manual, reduced] = Array.from({ length: 4 }, () => {
    const view = new CameraRig()
    view.resize(1376, 774)
    view.film = true
    return view
  })
  waitFor(w, () => w.tick >= 60 * waveInterval * 3)
  assert.ok(w.contact >= 0)
  pinned.director(1)
  reduced.reduced = true
  const takes = new Set()
  let id = -1,
    changed = false
  for (let i = 0; i < 415; i++) {
    w.step()
    for (const rig of [auto, pinned, manual, reduced]) rig.updateCamera(w, 1 / 20, 0.014)
    assert.equal(pinned.system, 1)
    assert.ok(!pinned.shot.flight && !reduced.shot.flight)
    if (changed) assert.ok(!manual.shot.flight)
    if (!auto.shot.flight) continue
    if (id < 0) id = auto.subject
    assert.equal(auto.subject, id)
    assert.ok(w.a.origin[id] > 0)
    assert.equal(auto.system, w.a.system[id])
    const frame = project(w, auto, 0.014)
    assert.ok(frame.nearby.subarray(0, frame.detail).includes(id))
    takes.add(auto.shot.kind)
    if (auto.shot.kind === 'Bridge' && !changed) {
      const tick = w.tick
      assert.ok(auto.mounted && auto.system >= 3)
      manual.cut(w)
      manual.updateCamera(w, 0, 0.014)
      assert.ok(!manual.shot.flight)
      assert.equal(w.tick, tick)
      changed = true
    }
  }
  assert.ok(changed)
  assert.deepEqual([...takes], ['Reserve', 'Bridge', 'Reentry'])
  assert.equal(auto.system, 1)
})

test('a fighter breakup remains visible at chase distance before the Director reveals a survivor', () => {
  const w = engagement(2048)
  const c = new CameraRig()
  c.film = true
  c.resize(1440, 810)
  const { a } = w,
    point = new T.Vector3()
  let before = 0,
    after = 0
  while (!w.result && !after) {
    w.step()
    c.updateCamera(w, 0.05, 0)
    const i = c.subject
    if (i < 0 || !a.flight[i] || live(w, i)) continue
    const age = (w.tick - a.hitAt[i]) / 60
    if (age < 0.46) {
      const hit = w.fx.find((p) => p.type === 'blast' && p.id === i)
      assert.ok(hit)
      const drift = age * wreckDrift
      point
        .set(hit.x + hit.vx * drift, hit.z + hit.vz * drift, hit.y + hit.vy * drift)
        .applyMatrix4(c.camera.matrixWorldInverse)
      const depth = -point.z
      assert.ok(depth >= effectNear(hit.size, true))
      if (depth < effectNear(hit.size, false)) before++
    }
    const j = c.shot.survivor
    if (age >= 1.9 && j >= 0 && live(w, j)) {
      point.set(a.x[j], a.z[j], a.y[j]).project(c.camera)
      assert.ok(Math.abs(point.x) < 0.55 && Math.abs(point.y) < 0.55 && point.z < 1)
      after++
    }
  }
  assert.ok(before >= 4)
  assert.ok(after)
})
