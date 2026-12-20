import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SYSTEMS,
  LANES,
  WAR_STORAGE_KEY,
  createWarState,
  normalizeWarState,
  ownerOf,
  warSummary,
  frontLine,
  applyBattleResult,
  serializeWarState,
  hydrateWarState,
} from '../src/war.js';

test('three-system war opens with Sol Aegis, Alpha contested, Nidus Crimson', () => {
  const war = createWarState();
  assert.equal(SYSTEMS.length, 3);
  assert.deepEqual(SYSTEMS.map((s) => s.id), ['sol', 'alpha', 'nidus']);
  assert.equal(ownerOf(war, 'sol'), 'aegis');
  assert.equal(ownerOf(war, 'alpha'), 'neutral');
  assert.equal(ownerOf(war, 'nidus'), 'crimson');
  assert.deepEqual(warSummary(war), { aegis: 1, crimson: 1, neutral: 1, total: 3, status: 'ongoing' });
  assert.equal(frontLine(war), 'alpha');
  assert.ok(SYSTEMS.some((s) => s.strongholds.includes('GAIA SHIELD')));
  assert.ok(SYSTEMS.some((s) => s.strongholds.includes('HIVE SPIRE')));
  assert.equal(SYSTEMS[0].strongholds.length + SYSTEMS[1].strongholds.length + SYSTEMS[2].strongholds.length, 16);
  assert.deepEqual(LANES.map((l) => `${l.from}>${l.to}`), ['sol>alpha', 'alpha>nidus']);
  assert.equal(WAR_STORAGE_KEY, 'voidfront3d.war.v1');
});

test('victories capture systems and secure the theater; defeats hand systems to Crimson', () => {
  const war = createWarState();
  const first = applyBattleResult(war, 'alpha', 'victory');
  assert.equal(first.before, 'neutral');
  assert.equal(first.after, 'aegis');
  assert.equal(first.changed, true);
  assert.equal(frontLine(war), 'nidus');
  assert.equal(warSummary(war).aegis, 2);

  const second = applyBattleResult(war, 'nidus', 'victory');
  assert.equal(second.after, 'aegis');
  assert.equal(second.summary.status, 'victory');
  assert.equal(frontLine(war), null);

  const lost = applyBattleResult(war, 'sol', 'defeat');
  assert.equal(lost.before, 'aegis');
  assert.equal(lost.after, 'crimson');
  assert.equal(lost.summary.status, 'ongoing');
  assert.equal(frontLine(war), 'sol');
  assert.equal(war.battles, 3);
  assert.equal(war.wins, 2);
  assert.equal(war.losses, 1);
});

test('losing contested or held systems can end the war for Crimson', () => {
  const war = createWarState();
  applyBattleResult(war, 'alpha', 'defeat');
  assert.equal(ownerOf(war, 'alpha'), 'crimson');
  assert.equal(frontLine(war), 'alpha');
  applyBattleResult(war, 'sol', 'defeat');
  const summary = warSummary(war);
  assert.equal(summary.crimson, 3);
  assert.equal(summary.status, 'defeat');
  assert.equal(frontLine(war), 'sol');
});

test('war state serializes, hydrates, and rejects tampered owners', () => {
  const war = createWarState();
  applyBattleResult(war, 'alpha', 'victory');
  applyBattleResult(war, 'nidus', 'defeat');
  const round = hydrateWarState(serializeWarState(war));
  assert.equal(ownerOf(round, 'sol'), 'aegis');
  assert.equal(ownerOf(round, 'alpha'), 'aegis');
  assert.equal(ownerOf(round, 'nidus'), 'crimson');
  assert.equal(round.battles, 2);
  assert.equal(round.wins, 1);
  assert.equal(round.losses, 1);
  assert.equal(round.history.length, 2);
  const bad = normalizeWarState({ systems: { sol: { owner: 'pirates' }, alpha: { owner: 'crimson' } }, battles: -4 });
  assert.equal(ownerOf(bad, 'sol'), 'aegis');
  assert.equal(ownerOf(bad, 'alpha'), 'crimson');
  assert.equal(ownerOf(bad, 'nidus'), 'crimson');
  assert.equal(bad.battles, 0);
  assert.equal(ownerOf(hydrateWarState('not json'), 'alpha'), 'neutral');
});
