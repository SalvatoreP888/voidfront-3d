import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Simulation,
  SHIP_CLASSES,
  MAX_SHIP_RADIUS,
  SPACE_RADIUS,
  WARP_GATE_X,
  WARP_ENTRY,
  RESERVE_WAVES,
  RESERVE_WAVE_SIZE,
  formatTime,
  wrapAngle,
} from '../src/sim.js';

test('fleet setup: forty ships per side — 5 sovereigns, 10 bulwarks, 25 lancers — all warp in', () => {
  const sim = new Simulation(1234);
  assert.equal(sim.ships.length, 80);
  assert.deepEqual(sim.stats.initial, [40, 40]);
  assert.deepEqual(sim.wavesSent, [0, 0]);
  assert.equal(SPACE_RADIUS, 6400);
  assert.equal(WARP_GATE_X, 1200);
  assert.ok(WARP_ENTRY[0].x <= -5000 && WARP_ENTRY[1].x >= 5000, 'home entries sit far outside the battle volume');
  assert.ok(Math.max(...sim.ships.map((s) => Math.abs(s.spawnX))) >= 4800, 'spawn points are far from center');
  for (const ship of sim.ships) {
    assert.ok(SHIP_CLASSES[ship.classKey]);
    assert.equal(ship.hp, ship.maxHp);
    assert.ok(ship.warp > 0, 'initial fleet starts in warp');
    assert.equal(ship.arrived, false);
    assert.ok(Math.hypot(ship.x, ship.z) <= MAX_SHIP_RADIUS);
  }
  for (const team of [0, 1]) {
    assert.equal(sim.ships.filter((s) => s.team === team && s.classKey === 'sovereign').length, 5);
    assert.equal(sim.ships.filter((s) => s.team === team && s.classKey === 'bulwark').length, 10);
    assert.equal(sim.ships.filter((s) => s.team === team && s.classKey === 'lancer').length, 25);
  }
  assert.equal(sim.events.filter((e) => e.type === 'warpStart').length, 80);
});

test('long-range guns: weapons are trans-system and open fire at stand-off distance', () => {
  assert.ok(SHIP_CLASSES.lancer.range >= 900);
  assert.ok(SHIP_CLASSES.bulwark.range >= 1300);
  assert.ok(SHIP_CLASSES.sovereign.range >= 1800);
  const sim = new Simulation(7);
  let firstShotTime = null;
  let minPair = Infinity;
  for (let i = 0; i < 360; i++) {
    sim.step(1 / 60);
    sim.events.length = 0;
    if (firstShotTime === null && sim.stats.shotsFired > 0) {
      firstShotTime = sim.time;
      for (const a of sim.ships) {
        if (!a.alive || a.team !== 0 || a.warp > 0) continue;
        for (const b of sim.ships) {
          if (!b.alive || b.team !== 1 || b.warp > 0) continue;
          minPair = Math.min(minPair, Math.hypot(a.x - b.x, a.z - b.z));
        }
      }
      break;
    }
  }
  assert.ok(firstShotTime !== null, 'firing begins shortly after the first lancers arrive');
  assert.ok(minPair > 600, `first shots happen at stand-off range (closest pair ${minPair.toFixed(0)})`);
});

test('both fleets warp in from far home entries through their flank corridor gates', () => {
  const sim = new Simulation(1234);
  const probe = sim.ships.find((s) => s.team === 0 && s.classKey === 'lancer');
  for (let i = 0; i < 125; i++) {
    sim.step(1 / 60);
    assert.equal(sim.stats.shotsFired, 0, 'no weapons fire during the first two warp seconds');
  }
  assert.ok(sim.ships.some((s) => s.warp > 0), 'ships are still warping at two seconds');
  assert.ok(sim.ships.filter((s) => s.team === 0).every((s) => s.x < -2000), 'Sol fleet is still far out at two seconds');
  assert.ok(sim.ships.filter((s) => s.team === 1).every((s) => s.x > 2000), 'Nidus fleet is still far out at two seconds');
  let crossing = null;
  for (let i = 0; i < 190 && !crossing; i++) {
    sim.step(1 / 60);
    sim.events.length = 0;
    if (probe.warp > 0 && probe.x >= probe.gateX) crossing = { x: probe.x, z: probe.z, warp: probe.warp };
  }
  assert.ok(crossing, 'inbound ship crosses the flank gate');
  assert.ok(Math.abs(crossing.x - probe.gateX) < 160, 'crossing happens close to the gate plane');
  assert.ok(Math.abs(crossing.z - probe.gateZ) < 230, 'ship threads the gate aperture');
  const left = sim.ships.filter((s) => s.team === 0);
  const right = sim.ships.filter((s) => s.team === 1);
  assert.ok(left.some((s) => s.x > s.gateX) && left.some((s) => s.x <= s.gateX), 'Sol ships straddle the gate mid-stream');
  assert.ok(right.some((s) => s.x < s.gateX) && right.some((s) => s.x >= s.gateX), 'Nidus ships straddle the gate mid-stream');
  let arrivals = 0;
  for (let i = 0; i < 250; i++) {
    sim.step(1 / 60);
    arrivals += sim.events.filter((e) => e.type === 'warpArrive').length;
    sim.events.length = 0;
  }
  assert.ok(sim.ships.every((s) => s.warp === 0 && s.arrived), 'all 80 ships have arrived by 9.5 seconds');
  assert.ok(arrivals > 0, 'arrival events fire during the approach');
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
  for (let i = 0; i < 405; i++) { sim.step(1 / 60); sim.events.length = 0; }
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

test('massive battle: five reserve convoys per side warp in and the war resolves', () => {
  const sim = new Simulation(24301);
  let guard = 0;
  let sawReinforcements = false;
  let sawReinforceWarpArrive = false;
  while (!sim.outcome && guard < 60 * 660) {
    sim.step(1 / 60);
    for (const evt of sim.events) {
      if (evt.type === 'reinforce') sawReinforcements = true;
      if (evt.type === 'warpArrive' && evt.reinforcement) sawReinforceWarpArrive = true;
    }
    sim.events.length = 0;
    guard++;
  }
  assert.ok(sim.outcome, 'battle should finish within eleven simulated minutes');
  assert.ok(sawReinforcements, 'reserve convoys should warp in during a full battle');
  assert.ok(sawReinforceWarpArrive, 'reserve ships complete their warp run');
  assert.equal(RESERVE_WAVES, 5);
  assert.equal(RESERVE_WAVE_SIZE, 8);
  assert.deepEqual(sim.wavesSent, [5, 5]);
  assert.deepEqual(sim.stats.initial, [80, 80]);
  assert.deepEqual(sim.stats.reinforcements, [40, 40]);
  assert.equal(sim.ships.length, 160);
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
