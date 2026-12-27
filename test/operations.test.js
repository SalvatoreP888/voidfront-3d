import test from 'node:test'
import { contact, waitFor } from './voyage.js'
import assert from 'node:assert/strict'
import { War } from '../src/simulation/war.js'
import { campaign, LIVE } from '../src/simulation/theater.js'
import { staging, engaged, routePlan } from '../src/simulation/operations.js'
import { bluePressure } from '../src/simulation/fronts.js'
import { historical, rewind, sample } from '../src/simulation/journal.js'

const mission = { from: 0, to: 7, wings: 3, path: 1, hold: true }
function run(w, seconds) {
  const until = w.tick + seconds * 60
  while (w.tick < until && !w.result) w.step()
}
function send(w, side = 0, extra = {}) {
  return w.command({ kind: 'dispatch', side, value: { ...mission, from: 2 * side, ...extra } })
}

test('route previews are read-only and invalid or overcommitted orders do not mutate a fleet', () => {
  const w = new War(campaign(2048))
  const original = structuredClone(w.snapshot())
  const first = staging(w, 0)[0]
  const plan = routePlan(w, 0, first, mission)
  assert.ok(plan.ships > 0)
  assert.equal(plan.ships + plan.left, 1024)
  assert.equal(plan.groups.length, 3)
  assert.ok(!plan.groups.includes(w.a.group[w.flag[0]]))
  assert.ok(plan.via[2] > 24000)
  for (const value of [
    { from: -1 },
    { from: 2 },
    { from: 0.5 },
    { to: '1' },
    { to: 0 },
    { to: 19 },
    { path: 3 },
    { wings: 1.5 },
    { wings: 0 },
    { wings: 100000 },
    { hold: 1 },
  ]) {
    assert.equal(send(w, 0, value), undefined)
  }
  assert.equal(w.command({ kind: 'dispatch', side: 0 }), undefined)
  assert.equal(send(w, 2), undefined)
  assert.equal(w.command({ kind: 'recall', side: 1, value: 1 }), undefined)
  assert.deepEqual(w.snapshot(), original)
  const op = send(w)
  assert.deepEqual(op.groups, plan.groups)
  assert.equal(staging(w, 0)[0].ready.length, first.ready.length - 3)
  assert.equal(send(w, 0, { wings: first.ready.length }), undefined)
  assert.equal(w.orders.length, 1)
  assert.equal(w.command({ kind: 'recall', side: 1, value: op.id }), undefined)
  assert.ok(engaged(op))
})

test('both orbital paths climb or dive, descend to the station and hold until released', () => {
  const w = new War(campaign(2048))
  const ops = [send(w), send(w, 1, { to: 8, path: 2 })]
  const mid = Math.min(...ops.map((op) => op.eta)) / 120
  run(w, mid)
  assert.ok(ops[0].center[2] > 18500)
  assert.ok(ops[1].center[2] < -18500)
  for (const op of ops) {
    assert.equal(w.a.phase[op.leader], LIVE)
    assert.equal(op.state, 'crossing')
    assert.ok(op.alive === op.ships)
  }
  waitFor(w, () => ops.every((op) => op.state === 'holding'))
  for (const op of ops) {
    assert.equal(op.state, 'holding')
    assert.ok(op.passed)
    assert.ok(
      Math.abs(op.eta - op.arrived) < (op.eta - op.start) * 0.03,
      'arrival estimate within 3% including gate clearance and course changes, error ' +
        (op.eta - op.arrived) / 60 +
        's',
    )
    w.command({ kind: 'objective', side: op.side, value: 4 })
    for (const group of op.groups) {
      const g = w.wings[group]
      assert.equal(g.site, op.to)
      assert.equal(g.via, null)
      assert.ok(g.guard)
    }
    assert.equal(w.command({ kind: 'recall', side: op.side, value: op.id }), op)
    assert.equal(op.state, 'released')
    for (const index of op.groups) {
      assert.ok(!w.wings[index].guard)
      assert.equal(w.wings[index].operation, 0)
      if (w.wings[index].spearhead) assert.equal(w.wings[index].site, 4)
    }
  }
})

test('voluntary reinforcements rejoin on arrival and separate ship orders take precedence', () => {
  const w = new War(campaign(2048))
  const leader = staging(w, 0)[0].ready[0].leader
  w.command({ kind: 'hold', ids: [leader] })
  const op = send(w, 0, { to: 6, path: 0, hold: false })
  assert.ok(!op.groups.includes(w.a.group[leader]))
  assert.equal(op.via, null)
  const detour = send(w, 1, { wings: 1 })
  w.command({ kind: 'reinforce', ids: [detour.leader], value: 10 })
  assert.equal(detour.state, 'dispersed')
  assert.ok(w.wings[detour.groups[0]].pinned)
  assert.equal(w.wings[detour.groups[0]].site, 10)
  waitFor(w, () => op.state === 'joined')
  assert.equal(op.state, 'joined')
  assert.ok(!engaged(op))
  assert.ok(op.groups.every((index) => w.wings[index].operation === 0))
  assert.equal(w.a.order[leader], 1)
  assert.ok(staging(w, 0).some((row) => row.ready.length && !row.waiting))
})

test('relief reports compare the ordering side’s pressure on departure and arrival once', () => {
  const w = new War(campaign(2048))
  contact(w)
  waitFor(
    w,
    () =>
      w.nodes[1].presence.every(Boolean) &&
      [0, 1].every((s) =>
        staging(w, s).some((row) => row.id !== 1 && row.ready.length && !row.waiting),
      ),
  )
  const startState = structuredClone(w.snapshot())
  for (const side of [0, 1]) {
    const w = War.restore(structuredClone(startState))
    const n = w.nodes[1]
    const local = () => (side ? 100 - bluePressure(w, n) : bluePressure(w, n))
    assert.ok(n.presence.every(Boolean))
    const start = local()
    const source = staging(w, side)
      .filter((row) => row.id !== n.id && row.ready.length && !row.waiting)
      .sort((a, b) => Math.abs(w.nodes[a.id].y) - Math.abs(w.nodes[b.id].y))[0]
    const op = send(w, side, { from: source.id, to: n.id, wings: 1, path: 0, hold: false })
    assert.equal(op.initialPressure, start)
    waitFor(w, () => !engaged(op))
    assert.equal(op.state, 'joined')
    const expected = `${side ? 'Orange' : 'Blue'} pressure ${start}% → ${local()}%`
    run(w, 1)
    const reports = w.events.filter(
      (e) =>
        e.priority &&
        e.side === side &&
        e.sector === n.id &&
        e.text.includes('reinforcements arrived'),
    )
    assert.equal(reports.length, 1)
    assert.ok(reports[0].text.endsWith(expected), reports[0].text)
  }
})

test('replaying from seed or restoring a mid-flight save reproduces the full battle and its timeline', () => {
  const w = new War(campaign(1024))
  run(w, 1.25)
  send(w)
  w.command({ kind: 'jumpNow', side: 0 })
  run(w, 13.75)
  const save = structuredClone(w.snapshot())
  send(w, 1, { from: 2, to: 12, path: 2, wings: 1 })
  run(w, 90)
  w.command({ kind: 'recall', side: 0, value: 1 })
  w.command({ kind: 'stance', side: 0, value: 2 })
  run(w, 11.5)
  const later = structuredClone(w.snapshot())
  const rebuilt = new War(w.config)
  assert.ok(!rewind(rebuilt, w.orders, w.tick, 0))
  assert.ok(rebuilt.tick > 0 && rebuilt.tick < w.tick)
  const restored = War.restore(save)
  for (const sim of [rebuilt, restored]) {
    assert.ok(rewind(sim, w.orders, w.tick))
    assert.deepEqual(sim.a, w.a)
    assert.deepEqual(sim.queue, w.queue)
    assert.deepEqual(sim.timeline, w.timeline)
    assert.deepEqual(sim.operations, w.operations)
    assert.deepEqual(sim.orders, w.orders)
    assert.equal(sim.seed, w.seed)
    assert.deepEqual(sim.events, w.events)
  }
  assert.equal(w.timeline.length, 117)
  const point = historical(w, w.timeline[104])
  assert.ok(point.tracks.length > 0)
  assert.equal(point.tick, 104 * 60)
  assert.ok(point.nodes.every((n) => !n.firing[0] && !n.firing[1]))
  assert.ok(point.tracks.every((p) => Math.abs(((p & 32767) / 16383.5 - 1) * w.span) > 255000))
  assert.deepEqual(sample(w).count, w.count)
  const branch = new War(w.config)
  rewind(branch, w.orders, 105 * 60)
  assert.ok(branch.orders.every((order) => order.tick < branch.tick))
  assert.equal(branch.stance[0], 0)
  branch.command({ kind: 'stance', side: 0, value: 1 })
  run(branch, 11.5)
  assert.notDeepEqual(branch.orders, w.orders)
  assert.deepEqual(w.snapshot(), later)
})
