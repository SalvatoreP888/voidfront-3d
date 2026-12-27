import test from 'node:test'
import { engagement, waitFor } from './voyage.js'
import assert from 'node:assert/strict'
import { CameraRig } from '../src/render/camera.js'
import { rewind, highlight } from '../src/simulation/journal.js'
import { War } from '../src/simulation/war.js'
import { strikeTarget } from '../src/simulation/fronts.js'
import { campaign, LIVE, DEAD } from '../src/simulation/theater.js'

function fixture() {
  const w = new War(campaign(2048))
  const { a } = w
  const find = (side, role) => w.ids(side).find((i) => w.templates[a.type[i]].bp.kind === role)
  const flag = w.flag[1]
  const bomber = find(0, 1)
  const fighter = find(1, 0)
  const screen = find(0, 0)
  const group = w.wings[a.group[bomber]]
  // The remaining ships are still at muster and cannot be targeted.
  for (const i of [flag, bomber, fighter, screen]) {
    a.phase[i] = LIVE
    w.transfer(i, 1)
    a.x[i] = a.y[i] = a.z[i] = a.vx[i] = a.vy[i] = a.vz[i] = 0
    a.ready[i] = 0
  }
  a.x[flag] = 1200
  a.x[fighter] = 520
  a.x[screen] = 190
  group.gx = group.gy = group.gz = 0
  group.onStation = 1
  group.berth = 0
  w.spatial()
  return { w, flag, bomber, fighter, screen, group }
}

test('a full scouting pass and a depleted local fighter screen open a strike window', () => {
  const { w, flag, group } = fixture()
  const n = w.nodes[1]
  n.capitals[1].push(flag)
  n.presence[1] = 10
  n.escorts[1] = 5
  assert.equal(strikeTarget(w, group, n, 100), -1)
  n.first = 0
  assert.equal(strikeTarget(w, group, n, 47), -1)
  n.escorts[1] = 7
  assert.equal(strikeTarget(w, group, n, 80), -1)
  n.escorts[1] = 5
  assert.equal(strikeTarget(w, group, n, 80), flag)
  group.onStation = 0
  assert.equal(strikeTarget(w, group, n, 80), -1)
  group.onStation = 1
  w.a.x[flag] = 15000
  assert.equal(strikeTarget(w, group, n, 80), -1)
  w.a.x[flag] = 1000
  w.a.phase[flag] = DEAD
  assert.equal(strikeTarget(w, group, n, 80), -1)
})

test('defenders intercept a marked strike and a real torpedo stays queued across a save', () => {
  const { w, flag, bomber, fighter, screen, group } = fixture()
  assert.equal(w.choose(fighter), screen)
  group.strike = flag
  w.engine.positions(w)
  assert.equal(w.choose(fighter), bomber)
  w.steer(bomber, true)
  assert.equal(w.a.target[bomber], flag)
  assert.equal(w.activity(bomber), 'Torpedo run')
  assert.equal(w.cast.length, 1)
  const round = w.cast[0]
  assert.equal(round.k, 'missile')
  assert.equal(round.j, flag)
  assert.ok(round.at > round.t)
  assert.ok(round.amount > 100)
  assert.equal(w.events.filter((x) => x.text === 'Torpedo run on Matriarch').length, 1)
  const saved = War.restore(structuredClone(w.snapshot()))
  assert.deepEqual(saved.queue, w.queue)
  assert.equal(saved.wings[w.a.group[bomber]].strike, flag)
  w.a.order[bomber] = 3
  w.a.target[bomber] = fighter
  w.a.ready[bomber] = w.a.reload[bomber] = 0
  w.steer(bomber, true)
  assert.equal(w.a.target[bomber], fighter)
  assert.ok(w.cast.at(-1).amount < 50, 'ordinary rounds against a fighter')
})

test('the Director follows a real bombing run and cuts to the same target', () => {
  const w = engagement(2048, 55)
  const rig = new CameraRig()
  rig.resize(1280, 720)
  rig.film = true
  let mark,
    seen = 0
  while (!w.result) {
    w.step()
    if (w.tick % 6) continue
    rig.updateCamera(w, 0.1, 0)
    const shot = rig.shot
    if (shot.kind === 'Strike') {
      if (!mark) {
        assert.equal(w.templates[w.a.type[shot.hero]].bp.kind, 1)
        assert.equal(shot.enemy, w.a.target[shot.hero])
        assert.ok(w.a.r[shot.enemy] >= 110)
        mark = shot
      }
      assert.ok(rig.camera.matrixWorld.elements.every(Number.isFinite))
    } else if (mark) {
      assert.ok(['Impact', 'Torpedo'].includes(shot.kind))
      assert.equal(shot.hero, mark.enemy)
      assert.equal(shot.front, mark.front)
      if (shot.kind === 'Torpedo') assert.equal(shot.round.j, mark.enemy)
      mark = null
      if (++seen >= 2) break
    }
  }
  assert.ok(seen >= 2)
})

test('watching a strike and a loss rewinds to the same actors and leaves their order tape intact', () => {
  const w = engagement(2048)
  waitFor(
    w,
    () =>
      w.tick % 60 === 0 &&
      ['Strike', 'Loss'].every((kind) => w.events.some((e) => e.camera?.kind === kind)),
  )
  assert.equal(
    highlight(
      w.events.find((e) => !e.camera),
      0,
    ),
    null,
  )
  for (const kind of ['Strike', 'Loss']) {
    const event = w.events.find((e) => e.camera?.kind === kind)
    assert.ok(event, 'missing ' + kind)
    const moment = highlight(event, 0)
    const { from, tick, hero, enemy, front } = moment
    assert.equal(tick - from, kind === 'Loss' ? 360 : 165)
    assert.equal(highlight(event, tick - 15).from, tick - 15)
    const past = new War(w.config)
    assert.ok(rewind(past, w.orders, from))
    assert.equal(past.a.phase[hero], LIVE)
    const rig = new CameraRig()
    rig.resize(1280, 720)
    rig.film = true
    rig.cut(past, front)
    rig.moment = moment
    const through = (end) => {
      while (past.tick < end) {
        past.step()
        rig.updateCamera(past, 0.05, 0)
        assert.ok(rig.camera.matrixWorld.elements.every(Number.isFinite))
      }
    }
    through(tick)
    assert.equal(rig.shot.kind, kind)
    assert.equal(rig.subject, hero)
    assert.equal(rig.shot.front, front)
    assert.deepEqual(
      past.events.find((e) => e.camera?.kind === kind),
      event,
    )
    if (kind === 'Loss') {
      assert.equal(past.a.phase[hero], DEAD)
      assert.equal(past.a.hitAt[hero], tick)
      assert.match(rig.descriptor, /Last stand/)
      assert.equal(rig.caption, past.name(hero))
    } else {
      assert.equal(past.a.target[hero], enemy)
      assert.match(rig.descriptor, new RegExp(past.name(enemy)))
    }
    through(tick + 60)
    assert.equal(rig.subject, kind === 'Loss' ? hero : enemy)
    assert.equal(rig.shot.kind, kind === 'Loss' ? 'Loss' : 'Impact')
    if (kind === 'Strike') rig.cut(past)
    else through(tick + 201)
    assert.equal(rig.moment, null)
    assert.equal(rig.pinnedFront, front)
    assert.deepEqual(past.orders, w.orders)
  }
})
