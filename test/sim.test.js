import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation, SHIP_CLASSES, MAX_SHIP_RADIUS, formatTime, wrapAngle } from '../src/sim.js';

test('fleet setup: eight ships per side with fixed classes and ids', () => {
  const sim = new Simulation(1234);
  assert.equal(sim.ships.length, 16);
  assert.equal(sim.aliveCount(0), 8);
  assert.equal(sim.aliveCount(1), 8);
  for (const ship of sim.ships) {
    assert.ok(SHIP_CLASSES[ship.classKey]);
    assert.equal(ship.hp, ship.maxHp);
    assert.ok(Math.hypot(ship.x, ship.z) <= MAX_SHIP_RADIUS);
  }
  assert.equal(sim.ships.filter((s) => s.team === 0 && s.classKey === 'sovereign').length, 1);
  assert.equal(sim.ships.filter((s) => s.team === 1 && s.classKey === 'sovereign').length, 1);
});

test('simulation is deterministic for a seed and distinct across seeds', () => {
  const a = new Simulation(99);
  const b = new Simulation(99);
  for (let i = 0; i < 600; i++) {
    a.step(1 / 60);
    b.step(1 / 60);
  }
  assert.equal(a.snapshot(), b.snapshot());
  assert.ok(a.stats.shotsFired > 0);
  const c = new Simulation(100);
  for (let i = 0; i < 600; i++) c.step(1 / 60);
  assert.notEqual(a.snapshot(), c.snapshot());
});

test('commands move selected ships and focus fire targets', () => {
  const sim = new Simulation(5);
  const lancers = sim.ships.filter((s) => s.team === 0 && s.classKey === 'lancer');
  const ids = lancers.map((s) => s.id);
  const before = lancers.map((s) => Math.hypot(s.x, s.z - 20));
  assert.equal(sim.commandMove(ids, -10, 20), true);
  assert.ok(lancers.every((s) => s.order));
  for (let i = 0; i < 120; i++) sim.step(1 / 60);
  const after = lancers.map((s) => Math.hypot(s.x, s.z - 20));
  assert.ok(after.some((d, i) => d < before[i]), 'selected ships should move toward the order');

  const enemy = sim.ships.find((s) => s.team === 1);
  assert.equal(sim.commandFocus(ids, enemy.id), true);
  assert.ok(lancers.every((s) => s.focusId === enemy.id));
  for (let i = 0; i < 30; i++) sim.step(1 / 60);
  assert.ok(lancers.some((s) => s.targetId === enemy.id));
  assert.equal(sim.commandFocus(ids, 99999), false);
  assert.equal(sim.commandMove([], 0, 0), false);
});

test('weapons produce events, damage, deaths and an outcome', () => {
  const sim = new Simulation(74074);
  let guard = 0;
  while (!sim.outcome && guard < 60 * 180) {
    sim.step(1 / 60);
    guard++;
  }
  assert.ok(sim.outcome, 'battle should finish within three simulated minutes');
  assert.ok(['victory', 'defeat', 'draw'].includes(sim.outcome.result));
  assert.ok(sim.stats.shotsFired > 0);
  assert.ok(sim.stats.shotsHit > 0);
  assert.ok(sim.stats.damage[0] + sim.stats.damage[1] > 0);
  const dead = sim.ships.filter((s) => !s.alive);
  assert.ok(dead.length > 0);
  assert.equal(sim.stats.losses[0] + sim.stats.losses[1], dead.length);
  assert.equal(sim.outcome.result === 'victory' ? sim.aliveCount(1) : sim.aliveCount(0), 0);
});

test('damage bookkeeping records hits, kills and clamps position inside the table', () => {
  const sim = new Simulation(42);
  const attacker = sim.ships.find((s) => s.team === 0);
  const target = sim.ships.find((s) => s.team === 1 && s.classKey === 'lancer');
  const maxHp = target.hp;
  sim.applyDamage(target, 10, attacker, 'pulse');
  assert.equal(target.hp, maxHp - 10);
  assert.equal(sim.stats.damage[0], 10);
  assert.ok(sim.events.some((e) => e.type === 'hit' && e.targetId === target.id));
  sim.applyDamage(target, 10000, attacker, 'lance');
  assert.equal(target.alive, false);
  assert.equal(target.hp, 0);
  assert.equal(sim.stats.kills[0], 1);
  assert.equal(attacker.kills, 1);
  assert.ok(sim.events.some((e) => e.type === 'death' && e.id === target.id));

  target.x = 500;
  target.z = -500;
  sim.separateShips();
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
