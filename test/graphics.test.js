import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import * as T from 'three'
import { inspectModel } from '../src/model-format.js'
import { orient } from '../src/render/attitude.js'
import { CameraRig } from '../src/render/camera.js'
import { assembly, releaseAssembly } from '../src/render/blueprint.js'
import { campaign } from '../src/simulation/theater.js'
import { War } from '../src/simulation/war.js'
import { stock, stats, classes, validate } from '../src/catalog.js'

test('all shipped hulls are independent valid GLBs with matching engine coordinates', async () => {
  const models = JSON.parse(await readFile('assets/models.json', 'utf8'))
  const catalog = JSON.parse(await readFile('assets/catalog.json', 'utf8'))
  assert.ok(Object.keys(models).length >= 30)
  for (const { file, engines } of Object.values(models)) {
    const raw = await readFile('assets/' + file)
    const doc = inspectModel(raw)
    assert.ok(doc.meshes.length)
    for (const e of engines) {
      assert.equal(e.length, 4)
      assert.ok(e.every(Number.isFinite) && e[3] > 0)
    }
  }
  for (const name of catalog.plans) {
    assert.equal(catalog.hulls[name].length, classes.length)
    for (const k of catalog.hulls[name]) assert.ok(Object.hasOwn(models, k))
  }
  assert.equal(Object.keys(catalog.audio).length, 19)
  assert.equal(Object.keys(catalog.sky).length, 6)
})

function glb(attributes = {}) {
  const value = {
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{}],
    accessors: [{ count: 3 }],
    ...attributes,
  }
  const data = Buffer.from(JSON.stringify(value))
  const raw = Buffer.alloc(20 + data.length)
  raw.write('glTF')
  raw.writeUInt32LE(2, 4)
  raw.writeUInt32LE(raw.length, 8)
  raw.writeUInt32LE(data.length, 12)
  raw.write('JSON', 16)
  data.copy(raw, 20)
  return raw
}
test('malformed models and external or unsupported glTF resources fail before loading', () => {
  assert.throws(() => inspectModel(new Uint8Array(0)), /GLB/)
  assert.throws(() => inspectModel(glb({ images: [{ uri: 'map.png' }] })), /self-contained/)
  assert.throws(() => inspectModel(glb({ buffers: [{ uri: 'buffers.bin' }] })), /self-contained/)
  assert.throws(
    () => inspectModel(glb({ extensionsUsed: ['KHR_draco_mesh_compression'] })),
    /uncompressed/,
  )
  assert.throws(() => inspectModel(glb({ accessors: [{ count: 300001 }] })), /300,000/)
})

test('every fitted socket has a true 3D surface, a pick target and an engine when applicable', () => {
  for (const [kind] of classes.entries()) {
    const bp = stock(0, kind)
    bp.modular = true
    assert.equal(validate(bp), '')
    const { ship, engines } = assembly(bp)
    assert.equal(engines.length, stats(bp).drives)
    const ids = new Set()
    for (const mesh of ship.children) {
      const g = mesh.geometry
      for (const id of g.userData.cells) ids.add(id)
      assert.ok(g.attributes.position.array.every(Number.isFinite))
      assert.equal(g.userData.cells.length, g.attributes.position.count / 3)
    }
    const box = new T.Box3().setFromObject(ship)
    assert.ok(box.max.y > 0 && box.min.y < 0 && box.max.z > 0 && box.min.z < 0)
    assert.deepEqual(
      [...ids].sort((a, b) => a - b),
      stats(bp).items,
    )
    releaseAssembly(ship)
  }
})

test('3D follow camera stays on a real actor through warp and orbit, pan, zoom and altitude orders change independent axes', () => {
  const b = new War(campaign(64)),
    rig = new CameraRig()
  const id = b.flag[0],
    a = b.a
  rig.resize(1440, 900)
  rig.lock(b, id, true)
  const systems = new Set()
  for (let i = 0; i < 335; i++) {
    b.step()
    rig.updateCamera(b, 1 / 20, 0.013)
    systems.add(rig.system)
    const p = new T.Vector3(
      a.x[id] + 0.013 * a.vx[id],
      a.z[id] + 0.013 * a.vz[id],
      a.y[id] + 0.013 * a.vy[id],
    ).project(rig.camera)
    assert.ok(Math.abs(p.x) + Math.abs(p.y) < 1e-6)
  }
  assert.deepEqual([...systems], [0, 3, 1])
  const yaw = rig.yaw,
    dist = rig.distance
  rig.orbit(120, 45, false)
  rig.zoom(720, 450, 2)
  rig.updateCamera(b, 0.12, 0)
  assert.ok(Math.abs(rig.yaw - yaw) > 0.18)
  assert.ok(rig.distance < dist)
  const goal = rig.goal.clone()
  rig.orbit(70, -4, true)
  assert.ok(rig.goal.distanceTo(goal) > 0)
  assert.equal(rig.mode, 'Free')
  rig.destination = { floor: 0, altitude: 1275 }
  const point = rig.movePoint(740, 510, b, b.ship(id))
  assert.equal(point.z, 1275)
  assert.ok(Number.isFinite(point.x + point.y))
})

test('a vertical climb and full reversal keep three unit axes and a rigid hull', () => {
  const state = new Float32Array(5)
  const m = new T.Matrix4()
  const bow = new T.Vector3()
  const turn = (t, x, y, z) => {
    orient(m, state, 0, t, 0, x, y, z, 5)
    for (let i = 0; i < 3; i++) {
      const axis = new T.Vector3().setFromMatrixColumn(m, i)
      assert.ok(Math.abs(axis.length() - 1) < 0.00001)
    }
    assert.ok(Math.abs(m.determinant() - 1) < 0.00001)
    return bow.setFromMatrixColumn(m, 0)
  }
  assert.equal(turn(0, 40, 0, 0).x, 1)
  // At the half-way orientation a linear vector blend would be zero.
  const half = Math.log(2) / 5
  assert.ok(Math.abs(turn(half, -40, 0, 0).x) < 0.0001)
  for (let i = 1; i <= 120; i++) turn(half + i / 60, -40, 0, 0)
  assert.ok(bow.x < -0.9999)
  for (let i = 1; i <= 120; i++) turn(half + 2 + i / 60, 0, 38, 0)
  assert.ok(bow.y > 0.9999)
  for (let i = 1; i <= 120; i++) turn(half + 4 + i / 60, 0, -38, 0)
  assert.ok(bow.y < -0.9999)
})

test('pausing, orbiting and stopping engines retain the current attitude', () => {
  const state = new Float32Array(10)
  const m = new T.Matrix4()
  orient(m, state, 1, 0, 1, 0, 0, 0, 4)
  assert.equal(m.elements[0], -1)
  orient(m, state, 1, 0.05, 1, 24, 63, -9, 4)
  const frozen = state.slice()
  for (let i = 0; i < 50; i++) orient(m, state, 1, 0.05, 1, -100, 0, 20, 4)
  assert.deepEqual(state, frozen)
  orient(m, state, 1, 0.2, 1, 0, 0, 0, 4)
  assert.deepEqual(state.slice(5, 9), frozen.slice(5, 9))
  assert.deepEqual(state.slice(0, 5), new Float32Array(5))
})

test('a breaking hull keeps whole triangles and leaves the live model untouched', async () => {
  const { wreckGeometry } = await import('../src/render/fracture.js')
  const source = new T.BoxGeometry(2, 0.5, 0.8, 10, 2, 6)
  const original = source.attributes.position.array.slice()
  const broken = wreckGeometry(source, 3)
  const { age, pivot, position } = broken.attributes
  assert.equal(position.count, source.index.count)
  assert.equal(age.count, 3)
  assert.equal(pivot.count, position.count)
  const groups = new Set()
  const v = new T.Vector3()
  for (let i = 0; i < pivot.count; i += 3) {
    const key = v.fromBufferAttribute(pivot, i).toArray().join(',')
    groups.add(key)
    for (let j = i + 1; j < i + 3; j++)
      assert.equal(v.fromBufferAttribute(pivot, j).toArray().join(','), key)
  }
  assert.ok(groups.size >= 6)
  assert.deepEqual(source.attributes.position.array, original)
  assert.equal(source.attributes.pivot, undefined)
})
