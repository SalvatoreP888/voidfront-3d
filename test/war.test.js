import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SYSTEMS,
  LANES,
  OWNERS,
  WAR_STORAGE_KEY,
  FRONT_STEP,
  FRONT_MAX,
  createWarState,
  normalizeWarState,
  ownerInfo,
  warSummary,
  frontLine,
  applyBattleResult,
  serializeWarState,
  hydrateWarState,
} from '../src/war.js';

test('three-system theater: Sol and Nidus are homeworlds, Alpha Centauri is the constant battlefield', () => {
  assert.equal(SYSTEMS.length, 3);
  assert.deepEqual(SYSTEMS.map((s) => s.id), ['sol', 'alpha', 'nidus']);
  assert.deepEqual(SYSTEMS.map((s) => s.startOwner), ['aegis', 'neutral', 'crimson']);
  assert.deepEqual(SYSTEMS.map((s) => s.strongholds.length), [6, 3, 7]);
  assert.equal(SYSTEMS[1].tagline, 'THE CONSTANT BATTLEFIELD');
  assert.ok(SYSTEMS[0].strongholds.includes('GAIA SHIELD'));
  assert.ok(SYSTEMS[2].strongholds.includes('HIVE SPIRE'));
  assert.deepEqual(LANES.map((l) => `${l.from}>${l.to}`), ['sol>alpha', 'nidus>alpha']);
  assert.equal(frontLine(), 'alpha');
  assert.equal(WAR_STORAGE_KEY, 'voidfront3d.war.v2');
  assert.equal(OWNERS.neutral.label, 'CONSTANT BATTLEFIELD');
  assert.equal(ownerInfo('missing').short, 'BATTLEFIELD');
});

test('the Alpha front is a tug-of-war that never ends', () => {
  const war = createWarState();
  assert.deepEqual(warSummary(war), {
    front: 0,
    leader: 'neutral',
    aegisShare: 50,
    crimsonShare: 50,
    battles: 0,
    wins: 0,
    losses: 0,
    status: 'ongoing',
    total: 3,
  });

  const win = applyBattleResult(war, 'alpha', 'victory');
  assert.equal(win.before, 0);
  assert.equal(win.after, FRONT_STEP);
  assert.equal(win.delta, FRONT_STEP);
  assert.equal(win.summary.leader, 'aegis');
  assert.equal(win.summary.aegisShare, 56);
  assert.equal(win.summary.status, 'ongoing');

  const loss = applyBattleResult(war, 'alpha', 'defeat');
  assert.equal(loss.before, 12);
  assert.equal(loss.after, 0);
  assert.equal(loss.delta, -FRONT_STEP);
  assert.equal(loss.summary.leader, 'neutral');
  assert.equal(war.battles, 2);
  assert.equal(war.wins, 1);
  assert.equal(war.losses, 1);
  assert.equal(war.history.length, 2);
  assert.deepEqual(war.history[0], { systemId: 'alpha', result: 'victory', before: 0, after: 12, delta: 12 });

  const draw = applyBattleResult(war, 'alpha', 'draw');
  assert.equal(draw.delta, 0);
  assert.equal(war.battles, 3);
  assert.equal(war.wins, 1);
  assert.equal(war.losses, 1);
  assert.equal(war.front, 0);
});

test('front momentum caps at +/-100 and only Alpha Centauri can be fought over', () => {
  const war = createWarState();
  for (let i = 0; i < 12; i++) applyBattleResult(war, 'alpha', 'victory');
  assert.equal(war.front, FRONT_MAX);
  assert.equal(warSummary(war).aegisShare, 100);
  assert.equal(warSummary(war).crimsonShare, 0);
  const capped = applyBattleResult(war, 'alpha', 'victory');
  assert.equal(capped.after, FRONT_MAX);
  assert.equal(capped.delta, 0);
  assert.equal(war.battles, 13);
  for (let i = 0; i < 25; i++) applyBattleResult(war, 'alpha', 'defeat');
  assert.equal(war.front, -FRONT_MAX);
  assert.equal(warSummary(war).leader, 'crimson');
  assert.equal(warSummary(war).crimsonShare, 100);
  assert.equal(warSummary(war).status, 'ongoing');
  assert.throws(() => applyBattleResult(war, 'sol', 'victory'), /Alpha Centauri/);
  assert.throws(() => applyBattleResult(war, 'nidus', 'defeat'), /Alpha Centauri/);
  assert.throws(() => applyBattleResult(war, 'unknown', 'victory'), /Alpha Centauri/);
});

test('war state serializes, hydrates, and clamps tampered payloads', () => {
  const war = createWarState();
  applyBattleResult(war, 'alpha', 'victory');
  applyBattleResult(war, 'alpha', 'defeat');
  applyBattleResult(war, 'alpha', 'victory');
  const round = hydrateWarState(serializeWarState(war));
  assert.equal(round.front, 12);
  assert.equal(round.battles, 3);
  assert.equal(round.wins, 2);
  assert.equal(round.losses, 1);
  assert.equal(round.history.length, 3);
  assert.equal(warSummary(round).leader, 'aegis');

  const tampered = normalizeWarState({ front: 9999, battles: -4, wins: 'x', history: [{ result: 'victory', before: 0, after: 99, delta: 99 }] });
  assert.equal(tampered.front, FRONT_MAX);
  assert.equal(tampered.battles, 0);
  assert.equal(tampered.wins, 0);
  assert.equal(tampered.history.length, 1);
  assert.equal(tampered.history[0].systemId, 'alpha');
  assert.equal(tampered.history[0].delta, 99);

  assert.equal(hydrateWarState('not json').front, 0);
  assert.equal(hydrateWarState(JSON.stringify({ version: 1, war: { front: 50 } })).front, 0);
  assert.deepEqual(hydrateWarState(serializeWarState(createWarState())), createWarState());
});
