import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation, SHIP_CLASSES, MAX_SHIP_RADIUS, formatTime, wrapAngle } from '../src/sim.js';

test('fleet setup: twenty-four ships per side, warp timers and 2/4/6 capital classes', () => {
  const sim = new Simulation(1234);
  assert.equal(sim.ships.length, 48);
  assert.equal(sim.aliveCount(0), 24);
  assert.equal(sim.aliveCount(1), 24);
  assert.deepEqual(sim.stats.initial, [24, 24]);
  assert.deepEqual(sim.wavesSent, [0, 0]);
  for (const ship of sim.ships) {
    assert.ok(SHIP_CLASSES[ship.classKey]);
    assert.equal(ship.hp, ship.maxHp);
    assert.ok(ship.warp > 0, 'initial fleet starts in warp');
    assert.equal(ship.arrived, false);
    assert.ok(Math.hypot(ship.x, ship.z) <= MAX_SHIP_RADIUS);
  }
  for (const team of [0, 1]) {
    assert.equal(sim.ships.filter((s) => s.team === team && s.classKey === 'sovereign').length, 4);
    assert.equal(sim.ships.filter((s) => s.team === team && s.classKey === 'bulwark').length, 8);
    assert.equal(sim.ships.filter((s) => s.team === team && s.classKey === 'lancer').length, 12);
  }
  assert.equal(sim.events.filter((e) => e.type === 'warpStart').length, 48);
});

test('both fleets warp in before engaging; no ship fires while warping', () => {
  const sim = new Simulation(1234);
  for (let i = 0; i < 120; i++) {
    sim.step(1 / 60);
    assert.equal(sim.stats.shotsFired, 0, 'no weapons fire during the warp window');
  }
  assert.ok(sim.ships.some((s) => s.warp > 0), 'some ships are still warping at two seconds');
  for (let i = 0; i < 150; i++) sim.step(1 / 60);
  assert.ok(sim.ships.every((s) => s.warp === 0 && s.arrived), 'all ships have arrived by 4.5 seconds');
  const arrivals = sim.events.filter((e) => e.type === 'warpArrive');
  assert.equal(arrivals.length, 48);
});

test('simulation is deterministic for a seed and distinct across seeds', () => {
  const a = new Simulation(99);
  const b = new Simulation(99);
  for (let i = 0; i < 900; i++) {
    a.step(1 / 60);
    b.step(1 / 60);
  }
  assert.equal(a.snapshot(), b.snapshot());
  assert.ok(a.stats.shotsFired > 0);
  const c = new Simulation(100);
  for (let i = 0; i < 900; i++) c.step(1 / 60);
  assert.notEqual(a.snapshot(), c.snapshot());
});

test('commands move selected ships and focus fire targets after arrival', () => {
  const sim = new Simulation(5);
  for (let i = 0; i < 240; i++) sim.step(1 / 60);
  const lancer = sim.ships.find((s) => s.team === 0 && s.classKey === 'lancer');
  const before = Math.hypot(lancer.x - (-200), lancer.z - 0);
  assert.equal(sim.commandMove([lancer.id], -200, 0), true);
  assert.ok(lancer.order);
  for (let i = 0; i < 120; i++) sim.step(1 / 60);
  const after = Math.hypot(lancer.x - (-200), lancer.z - 0);
  assert.ok(after < before, 'selected ship should move toward the order');

  const ids = sim.ships.filter((s) => s.team === 0 && s.classKey === 'lancer').map((s) => s.id);
  const enemy = sim.ships.find((s) => s.team === 1);
  assert.equal(sim.commandFocus(ids, enemy.id), true);
  assert.ok(ids.every((id) => sim.shipById(id).focusId === enemy.id));
  for (let i = 0; i < 30; i++) sim.step(1 / 60);
  assert.ok(ids.some((id) => sim.shipById(id).targetId === enemy.id));
  assert.equal(sim.commandFocus(ids, 99999), false);
  assert.equal(sim.commandMove([], 0, 0), false);
});

test('massive battle: reserve waves warp in and the war resolves', () => {
  const sim = new Simulation(24301);
  let guard = 0;
  let sawReinforcements = false;
  while (!sim.outcome && guard < 60 * 540) {
    sim.step(1 / 60);
    for (const evt of sim.events) {
      if (evt.type === 'reinforce') sawReinforcements = true;
    }
    sim.events.length = 0;
    guard++;
  }
  assert.ok(sim.outcome, 'battle should finish within nine simulated minutes');
  assert.ok(sawReinforcements, 'reserve waves should warp in during a full battle');
  assert.deepEqual(sim.wavesSent, [2, 2]);
  assert.deepEqual(sim.stats.initial, [36, 36]);
  assert.deepEqual(sim.stats.reinforcements, [12, 12]);
  assert.equal(sim.ships.length, 72);
  assert.ok(['victory', 'defeat', 'draw'].includes(sim.outcome.result));
  assert.ok(sim.stats.shotsFired > 0);
  assert.ok(sim.stats.shotsHit > 0);
  assert.ok(sim.stats.damage[0] + sim.stats.damage[1] > 0);
  const dead = sim.ships.filter((s) => !s.alive);
  assert.ok(dead.length > 0);
  assert.equal(sim.stats.losses[0] + sim.stats.losses[1], dead.length);
  assert.equal(sim.outcome.result === 'victory' ? sim.aliveCount(1) : sim.aliveCount(0), 0);
});

test('damage bookkeeping records hits, kills and clamps position inside the battle volume', () => {
  const sim = new Simulation(42);
  const attacker = sim.ships.find((s) => s.team === 0);
  const target = sim.ships.find((s) => s.team === 1 && s.classKey === 'lancer');
  const maxHp = target.hp;
  sim.applyDamage(target, 10, attacker, 'pulse');
  assert.equal(target.hp, maxHp - 10);
  assert.equal(sim.stats.damage[0], 10);
  assert.ok(sim.events.some((e) => e.type === 'hit' && e.targetId === target.id));
  sim.applyDamage(target, 100000, attacker, 'lance');
  assert.equal(target.alive, false);
  assert.equal(target.hp, 0);
  assert.equal(sim.stats.kills[0], 1);
  assert.equal(attacker.kills, 1);
  assert.ok(sim.events.some((e) => e.type === 'death' && e.id === target.id));

  // Push living ships toward the rim and confirm the clamp holds after simulation.
  for (const ship of sim.ships) {
    if (!ship.alive) continue;
    ship.x = Math.sign(ship.x || 1) * 5000;
    ship.z = Math.sign(ship.z || 1) * 5000;
  }
  for (let i = 0; i < 60; i++) sim.step(1 / 60);
  for (const ship of sim.ships) {
    if (!ship.alive) continue;
    assert.ok(Number.isFinite(ship.x) && Number.isFinite(ship.z));
    assert.ok(Math.hypot(ship.x, ship.z) <= MAX_SHIP_RADIUS + 0.001);
  }
});

test('helpers format time and wrap angles', () => {
  assert.equal(formatTime(0), '00:00');
  assert.equal(formatTime(125.9), '02:05');
  assert.equal(formatTime(-4), '00:00');
  assert.ok(Math.abs(wrapAngle(Math.PI * 3) - Math.PI) < 1e-9);
  assert.ok(Math.abs(wrapAngle(-Math.PI * 1.5) - Math.PI * 0.5) < 1e-9);
});
