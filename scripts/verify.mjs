import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, '_scratch');
fs.mkdirSync(OUT, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
};

function serve() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const file = path.resolve(DIST, rel);
      if (!file.startsWith(DIST)) {
        res.writeHead(403).end('forbidden');
        return;
      }
      fs.readFile(file, (err, data) => {
        if (err) {
          res.writeHead(404).end('not found');
          return;
        }
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
        res.end(data);
      });
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

const chromePath = process.env.CHROME_BIN || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const server = await serve();
const url = `http://127.0.0.1:${server.address().port}/`;
const browser = await puppeteer.launch({
  executablePath: chromePath,
  headless: 'new',
  args: ['--no-sandbox', '--disable-gpu-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
});

const pageErrors = [];
const consoleErrors = [];
const failedRequests = [];
const report = { url, checks: {}, screenshots: {}, errors: [] };
let activePage = null;
const shot = async (name) => {
  const file = path.join(OUT, `verify-${name}.png`);
  await activePage.screenshot({ path: file });
  report.screenshots[name] = file;
  return file;
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

try {
  const page = await browser.newPage();
  activePage = page;
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('requestfailed', (req) => failedRequests.push(`${req.url()} ${req.failure()?.errorText || ''}`));

  await page.goto(url, { waitUntil: 'networkidle0', timeout: 30000 });
  await page.waitForFunction(() => window.__VF3D && window.__VF3D.ready, { timeout: 20000 });
  await sleep(600);

  // ---------- 1. War map (entry view) ----------
  const theater = await page.evaluate(() => {
    const v = window.__VF3D;
    const canvas = document.getElementById('stage');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    const cards = [...document.querySelectorAll('.system-card')].map((card) => ({
      id: card.dataset.system,
      name: card.querySelector('h2').textContent,
      owner: card.querySelector('.owner-badge').textContent,
      front: card.classList.contains('front'),
      strongholds: card.querySelectorAll('.hold-chip').length,
    }));
    const systems = Object.entries(v.stage.theaterSystems || {}).map(([id, system]) => ({
      id,
      label: system.def.name,
      strongholds: system.strongholds.length,
      planets: system.planets.length,
      fleetTokens: system.fleetTokens.length,
      labelKey: system.labelKey,
    }));
    return {
      mode: document.body.dataset.mode,
      title: document.title,
      cards,
      systems,
      war: v.warState,
      owners: {
        sol: v.war.systems.sol.owner,
        alpha: v.war.systems.alpha.owner,
        nidus: v.war.systems.nidus.owner,
      },
      tally: document.getElementById('warTally').textContent.replace(/\s+/g, ' ').trim(),
      deployButtons: [...document.querySelectorAll('[data-deploy]')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()),
      warMapDisplay: getComputedStyle(document.getElementById('warMap')).display,
      fleetDisplay: getComputedStyle(document.querySelector('.fleet-player')).display,
      fleetVisible: v.fleetView.root.visible,
      gl: gl ? gl.getParameter(gl.VERSION) : 'no-webgl',
      sceneObjects: (() => { let n = 0; v.stage.scene.traverse(() => n++); return n; })(),
      sceneMeshes: (() => { let n = 0; v.stage.scene.traverse((o) => { if (o.isMesh) n++; }); return n; })(),
      routes: [...document.querySelectorAll('.sys-route')].map((el) => el.textContent),
    };
  });
  report.checks.theater = theater;
  await shot('theater');
  if (theater.mode !== 'theater' || theater.title !== 'VOIDFRONT 3D — Three-System War') throw new Error('Theater mode/title not booted');
  if (!theater.gl || theater.gl === 'no-webgl') throw new Error('WebGL context not available');
  if (theater.cards.length !== 3 || theater.cards.map((c) => c.id).join(',') !== 'sol,alpha,nidus') throw new Error('Three system cards missing');
  if (theater.owners.sol !== 'aegis' || theater.owners.alpha !== 'neutral' || theater.owners.nidus !== 'crimson') throw new Error('Unexpected initial war ownership');
  if (theater.war.status !== 'ongoing' || theater.war.aegis !== 1 || theater.war.crimson !== 1 || theater.war.neutral !== 1) throw new Error('Unexpected war summary');
  if (!theater.cards.find((c) => c.id === 'alpha')?.front) throw new Error('Alpha Centauri should be the front line');
  if (theater.cards.find((c) => c.id === 'alpha')?.owner !== 'CONTESTED') throw new Error('Alpha should read CONTESTED');
  if (theater.systems.length !== 3 || theater.systems.map((s) => s.strongholds).join(',') !== '6,3,7') throw new Error('Theater stronghold markers mismatch');
  if (!theater.systems.every((s) => s.planets >= 3 && s.fleetTokens === 4 && /AEGIS|CONTESTED|CRIMSON/.test(s.labelKey))) throw new Error('Theater 3D systems incomplete');
  if (theater.warMapDisplay === 'none' || theater.fleetDisplay !== 'none' || theater.fleetVisible) throw new Error('Theater/battle layers not separated');
  if (theater.sceneMeshes < 1500) throw new Error('Theater scene did not build enough meshes');

  // ---------- 2. Deploy to Alpha Centauri -> both fleets warp in ----------
  await page.click('[data-deploy="alpha"]');
  await page.waitForFunction(() => document.body.dataset.mode === 'battle' && window.__VF3D.state.systemId === 'alpha', { timeout: 10000 });
  await page.evaluate(() => window.__VF3D.advance(1.15));
  await sleep(260);
  const warp = await page.evaluate(() => {
    const v = window.__VF3D;
    return {
      mode: document.body.dataset.mode,
      system: v.state.systemId,
      theme: v.stage.theme,
      time: +v.sim.time.toFixed(2),
      ships: v.sim.ships.length,
      alive: [v.sim.aliveCount(0), v.sim.aliveCount(1)],
      initial: [...v.sim.stats.initial],
      warping: v.sim.ships.filter((s) => s.warp > 0).length,
      activePortals: v.effects.warpSlots.filter((s) => s.active).length,
      activeRifts: v.effects.warpRifts.filter((r) => r.active).length,
      sector: document.getElementById('sectorTag').textContent,
      toast: document.getElementById('toast').textContent.trim(),
      counts: [document.getElementById('playerCount').textContent, document.getElementById('enemyCount').textContent],
      warpMapDisplay: getComputedStyle(document.getElementById('warMap')).display,
      theaterGroupVisible: v.stage.theaterGroup.visible,
      skyVisible: v.stage.battleSkyGroup.visible,
      fleetVisible: v.fleetView.root.visible,
      shots: v.sim.stats.shotsFired,
    };
  });
  report.checks.warp = warp;
  await shot('warp');
  if (warp.mode !== 'battle' || warp.system !== 'alpha' || warp.theme !== 'alpha') throw new Error('Battle did not enter Alpha Centauri theme');
  if (warp.ships !== 48 || warp.alive[0] !== 24 || warp.alive[1] !== 24 || warp.initial.join(',') !== '24,24') throw new Error('Unexpected armada size');
  if (warp.warping < 24 || warp.activePortals < 24 || warp.activeRifts !== 2) throw new Error('Warp-in FX did not activate for both fleets');
  if (!/ALPHA CENTAURI · WARPING IN/.test(warp.sector) || !/WARPING IN/.test(warp.toast)) throw new Error('Warp status copy missing');
  if (warp.counts.join('|') !== '24 / 24|24 / 24' || warp.shots !== 0) throw new Error('Fleets should be arriving, not firing');
  if (warp.warpMapDisplay !== 'none' || warp.theaterGroupVisible || !warp.skyVisible || !warp.fleetVisible) throw new Error('Battle layers not shown');

  // ---------- 3. Fleets finish arriving; clean 24v24 opening ----------
  await page.evaluate(() => window.__VF3D.advance(3.0));
  await sleep(240);
  const boot = await page.evaluate(() => {
    const v = window.__VF3D;
    return {
      time: +v.sim.time.toFixed(2),
      ships: v.sim.ships.length,
      alive: [v.sim.aliveCount(0), v.sim.aliveCount(1)],
      initial: [...v.sim.stats.initial],
      warping: v.sim.ships.filter((s) => s.warp > 0).length,
      arrived: v.sim.ships.every((s) => s.arrived),
      hpPct: [0, 1].map((team) => {
        const ships = v.sim.ships.filter((s) => s.team === team);
        return Math.round(ships.reduce((a, s) => a + s.hp, 0) / ships.reduce((a, s) => a + s.maxHp, 0) * 100);
      }),
      sector: document.getElementById('sectorTag').textContent,
      counts: [document.getElementById('playerCount').textContent, document.getElementById('enemyCount').textContent],
      hulls: [document.getElementById('playerHull').textContent, document.getElementById('enemyHull').textContent],
      outcomeHidden: document.getElementById('outcome').classList.contains('hidden'),
      selectionText: document.getElementById('selectionCard').textContent.replace(/\s+/g, ' ').trim().slice(0, 60),
    };
  });
  report.checks.boot = boot;
  await shot('initial');
  if (boot.warping !== 0 || !boot.arrived) throw new Error('Fleets did not finish warp-in');
  if (boot.hpPct[0] !== 100 || boot.hpPct[1] !== 100) throw new Error('Opening fleet hull should be 100% before contact');
  if (boot.hulls.join('|') !== '100%|100%' || boot.counts.join('|') !== '24 / 24|24 / 24') throw new Error('Opening HUD counts wrong');
  if (!/ALPHA CENTAURI · FLEET ENGAGEMENT/.test(boot.sector) || !boot.outcomeHidden) throw new Error('Battle HUD state wrong after arrival');

  // Real-time progress check (frame + clock advancing on its own).
  const frameBefore = await page.evaluate(() => ({ time: window.__VF3D.sim.time, frames: window.__VF3D.stage.renderer.info.render.frame }));
  await sleep(1000);
  const frameAfter = await page.evaluate(() => ({ time: window.__VF3D.sim.time, frames: window.__VF3D.stage.renderer.info.render.frame }));
  report.checks.running = {
    simSecondsAdvanced: +(frameAfter.time - frameBefore.time).toFixed(3),
    framesAdvanced: frameAfter.frames - frameBefore.frames,
  };
  if (frameAfter.time <= frameBefore.time || frameAfter.frames <= frameBefore.frames) throw new Error('Simulation/frame loop did not advance');

  // ---------- 4. Real mouse selection, Shift group, focus fire ----------
  const pick = async (predicate) => page.evaluate((predSrc) => {
    const v = window.__VF3D;
    const pred = new Function('s', `return (${predSrc})(s);`);
    for (const ship of v.sim.ships) {
      if (!ship.alive || ship.warp > 0 || !pred(ship)) continue;
      const pos = v.projectShip(ship.id);
      if (!pos || pos.x < 80 || pos.x > 1360 || pos.y < 130 || pos.y > 760) continue;
      if (v.pickShipAt(pos.x, pos.y)?.id === ship.id) return { id: ship.id, name: ship.name, classKey: ship.classKey, x: pos.x, y: pos.y };
    }
    return null;
  }, predicate.toString());
  const sovereign = await pick((s) => s.team === 0 && s.classKey === 'sovereign');
  if (!sovereign) throw new Error('Could not find a clickable friendly Sovereign');
  await page.mouse.click(sovereign.x, sovereign.y);
  await page.waitForFunction(() => document.getElementById('selectionCard').textContent.includes('Spinal Lance'), { timeout: 5000 });
  await sleep(60);
  const sel1 = await page.evaluate(() => ({
    ids: [...window.__VF3D.state.selectedIds],
    card: document.getElementById('selectionCard').textContent.replace(/\s+/g, ' ').trim(),
  }));
  if (sel1.ids.length !== 1 || sel1.ids[0] !== sovereign.id || !/Dreadnought · AEGIS/.test(sel1.card) || !/2600 \/ 2600/.test(sel1.card) || !/Spinal Lance/.test(sel1.card)) {
    throw new Error(`Sovereign selection failed: ${JSON.stringify(sel1)}`);
  }
  const bulwark = await pick((s) => s.team === 0 && s.classKey === 'bulwark');
  if (!bulwark) throw new Error('Could not find a clickable friendly Bulwark');
  await page.keyboard.down('Shift');
  await page.mouse.click(bulwark.x, bulwark.y);
  await page.keyboard.up('Shift');
  await page.waitForFunction(() => document.getElementById('selectionCard').textContent.includes('2 SHIPS SELECTED'), { timeout: 5000 });
  await sleep(60);
  const sel2 = await page.evaluate(() => ({
    ids: [...window.__VF3D.state.selectedIds],
    card: document.getElementById('selectionCard').textContent.replace(/\s+/g, ' ').trim(),
  }));
  report.checks.selection = { sovereign, bulwark, sel1: sel1.ids, sel2: sel2.ids, card: sel2.card.slice(0, 140) };
  if (sel2.ids.length !== 2 || !sel2.ids.includes(sovereign.id) || !sel2.ids.includes(bulwark.id)) throw new Error('Shift-click group selection failed');
  if (!/2 SHIPS SELECTED/.test(sel2.card) || !/1× SOVEREIGN/.test(sel2.card) || !/1× BULWARK/.test(sel2.card)) throw new Error('Task group card copy wrong');
  await shot('selected');

  const enemy = await pick((s) => s.team === 1 && (s.classKey === 'sovereign' || s.classKey === 'bulwark' || s.classKey === 'lancer'));
  if (!enemy) throw new Error('Could not find a clickable enemy ship');
  await page.mouse.click(enemy.x, enemy.y, { button: 'right' });
  await sleep(180);
  const focus = await page.evaluate(() => {
    const v = window.__VF3D;
    const ids = [...v.state.selectedIds];
    return {
      ids,
      focusIds: ids.map((id) => v.sim.shipById(id)?.focusId),
      enemyId: v.sim.ships.find((s) => s.team === 1)?.id,
      toast: document.getElementById('toast').textContent.trim(),
    };
  });
  report.checks.focus = { enemy, focusIds: focus.focusIds, toast: focus.toast };
  if (!focus.ids.every((id, i) => focus.focusIds[i] === enemy.id) || !/FOCUS FIRE/.test(focus.toast)) throw new Error('Right-click focus fire failed');
  await shot('focus');

  // Select all + right-click open space move.
  await page.click('#allBtn');
  await sleep(100);
  const ground = await page.evaluate(() => {
    const v = window.__VF3D;
    const canvas = document.getElementById('stage');
    for (const [x, z] of [[0, 300], [220, 180], [-240, 220], [310, 10], [-300, -200], [120, -360], [-140, 390], [60, 420]]) {
      const p = v.projectPoint(x, 0, z);
      if (!p.visible || p.x < 80 || p.x > 1360 || p.y < 140 || p.y > 760) continue;
      const el = document.elementFromPoint(p.x, p.y);
      if (el === canvas && !v.pickShipAt(p.x, p.y)) return { x: p.x, y: p.y };
    }
    return null;
  });
  if (!ground) throw new Error('Could not find open-space ground point');
  await page.mouse.click(ground.x, ground.y, { button: 'right' });
  await sleep(200);
  const move = await page.evaluate(() => {
    const v = window.__VF3D;
    const ids = [...v.state.selectedIds];
    return {
      selectedCount: ids.length,
      orders: ids.filter((id) => v.sim.shipById(id)?.order).length,
      toast: document.getElementById('toast').textContent.trim(),
      allLabel: document.getElementById('allBtn').textContent.replace(/\s+/g, ' ').trim(),
    };
  });
  report.checks.move = { ground, ...move };
  if (move.selectedCount !== 24 || move.orders !== 24 || !/MOVE ORDER/.test(move.toast) || !/SELECT ALL 24/.test(move.allLabel)) throw new Error('Select-all + move order failed');
  await shot('all-selected');
  // Clear selection so the action shot shows the clean fleet HUD and no giant task-group card.
  await page.evaluate(() => { window.__VF3D.state.selectedIds.clear(); });
  await sleep(140);

  // ---------- 5. Massive combat: advance to a live explosion, freeze ----------
  let battle = null;
  for (let i = 0; i < 96; i++) {
    await page.evaluate(() => window.__VF3D.advance(0.4));
    const cur = await page.evaluate(() => {
      const v = window.__VF3D;
      const lost = v.sim.stats.losses[0] + v.sim.stats.losses[1];
      return {
        time: +v.sim.time.toFixed(2),
        shots: v.sim.stats.shotsFired,
        hits: v.sim.stats.shotsHit,
        losses: [...v.sim.stats.losses],
        alive: [v.sim.aliveCount(0), v.sim.aliveCount(1)],
        particles: v.effects.particles.length,
        activeRings: v.effects.rings.filter((r) => r.active).length,
        activeBeams: v.effects.beams.filter((b) => b.active).length,
        activeFlashes: v.effects.flashes.filter((f) => f.active).length,
        activeFireballs: v.effects.fireballs.filter((f) => f.active).length,
        waves: [...v.sim.wavesSent],
        initial: [...v.sim.stats.initial],
        shipCount: v.sim.ships.length,
        outcome: v.sim.outcome ? v.sim.outcome.result : null,
      };
    });
    if (cur.shots > 0 && cur.hits > 0 && (cur.activeFireballs > 0 || (cur.losses[0] + cur.losses[1] > 0 && cur.activeRings > 0)) && cur.time > 10) {
      battle = cur;
      break;
    }
    if (cur.outcome) {
      battle = cur;
      break;
    }
  }
  if (!battle) throw new Error('Combat never started during advance loop');
  await page.evaluate(() => window.__VF3D.advance(0.05));
  await sleep(160);
  await shot('battle');
  report.checks.battle = battle;
  if (battle.shots <= 0 || battle.hits <= 0 || battle.activeRings + battle.activeFireballs + battle.activeBeams <= 0) throw new Error('No live combat FX captured');
  if (battle.particles < 20) throw new Error('No combat particles captured');


  // ---------- 6. Reserve waves warp in ----------
  let reinforce = null;
  for (let i = 0; i < 240; i++) {
    await page.evaluate(() => window.__VF3D.advance(0.25));
    const cur = await page.evaluate(() => {
      const v = window.__VF3D;
      return {
        time: +v.sim.time.toFixed(2),
        waves: [...v.sim.wavesSent],
        initial: [...v.sim.stats.initial],
        reinforcements: [...v.sim.stats.reinforcements],
        shipCount: v.sim.ships.length,
        warping: v.sim.ships.filter((s) => s.alive && s.warp > 0).length,
        activePortals: v.effects.warpSlots.filter((s) => s.active).length,
        counts: [document.getElementById('playerCount').textContent, document.getElementById('enemyCount').textContent],
        toast: document.getElementById('toast').textContent.trim(),
        alive: [v.sim.aliveCount(0), v.sim.aliveCount(1)],
        outcome: v.sim.outcome ? v.sim.outcome.result : null,
      };
    });
    if (cur.waves[0] + cur.waves[1] >= 1 && cur.initial[0] + cur.initial[1] > 48) {
      reinforce = cur;
      break;
    }
    if (cur.outcome) { reinforce = cur; break; }
  }
  if (!reinforce) throw new Error('Reserve waves never arrived');
  await page.evaluate(() => window.__VF3D.advance(0.85));
  await sleep(170);
  const reinforceNow = await page.evaluate(() => {
    const v = window.__VF3D;
    return {
      time: +v.sim.time.toFixed(2),
      waves: [...v.sim.wavesSent],
      initial: [...v.sim.stats.initial],
      reinforcements: [...v.sim.stats.reinforcements],
      shipCount: v.sim.ships.length,
      warping: v.sim.ships.filter((s) => s.alive && s.warp > 0).length,
      activePortals: v.effects.warpSlots.filter((s) => s.active).length,
      counts: [document.getElementById('playerCount').textContent, document.getElementById('enemyCount').textContent],
      sector: document.getElementById('sectorTag').textContent,
      toast: document.getElementById('toast').textContent.trim(),
      alive: [v.sim.aliveCount(0), v.sim.aliveCount(1)],
      outcome: v.sim.outcome ? v.sim.outcome.result : null,
    };
  });
  await shot('reinforce');
  reinforce = { ...reinforce, ...reinforceNow };
  report.checks.reinforce = reinforce;
  if (reinforce.initial[0] + reinforce.initial[1] <= 48 || reinforce.shipCount <= 48) throw new Error('Reserve wave did not add ships');
  const spawnedTeam = reinforce.waves[0] > 0 ? 0 : 1;
  if (reinforce.initial[spawnedTeam] !== 30 || reinforce.reinforcements[spawnedTeam] !== 6) throw new Error('Reserve wave size wrong');

  // ---------- 7. Finish battle -> outcome + campaign capture ----------
  await page.evaluate(() => window.__VF3D.advance(460));
  await sleep(220);
  const outcome = await page.evaluate(() => {
    const v = window.__VF3D;
    const summary = v.warState;
    return {
      result: v.sim.outcome?.result || null,
      time: +(v.sim.outcome?.time || v.sim.time).toFixed(2),
      waves: [...v.sim.wavesSent],
      initial: [...v.sim.stats.initial],
      shipCount: v.sim.ships.length,
      alive: [v.sim.aliveCount(0), v.sim.aliveCount(1)],
      stats: { shots: v.sim.stats.shotsFired, hits: v.sim.stats.shotsHit, losses: [...v.sim.stats.losses], kills: [...v.sim.stats.kills] },
      overlayHidden: document.getElementById('outcome').classList.contains('hidden'),
      title: document.getElementById('outcomeTitle').textContent,
      sub: document.getElementById('outcomeSub').textContent,
      warLine: document.getElementById('outcomeWar').textContent,
      eyebrow: document.getElementById('outcomeEyebrow').textContent,
      alphaOwner: v.war.systems.alpha.owner,
      summary,
      history: v.war.history,
      warMapBtn: !!document.getElementById('warMapBtn'),
      againBtn: !!document.getElementById('againBtn'),
      outcomeShown: v.state.outcomeShown,
    };
  });
  report.checks.outcome = outcome;
  await shot('outcome');
  if (!outcome.result || outcome.overlayHidden || !outcome.outcomeShown) throw new Error('Outcome overlay did not appear');
  if (outcome.title !== (outcome.result === 'victory' ? 'FLEET VICTORY' : 'FLEET LOST')) throw new Error('Outcome title mismatch');
  const expectedOwner = outcome.result === 'victory' ? 'aegis' : 'crimson';
  if (outcome.alphaOwner !== expectedOwner) throw new Error('Campaign did not apply battle result to Alpha Centauri');
  if (!/ALPHA CENTAURI/.test(outcome.warLine) || !/AEGIS CONTROLS/.test(outcome.warLine)) throw new Error('Outcome campaign line missing');
  if (outcome.waves.join(',') !== '2,2' || outcome.shipCount !== 72 || outcome.summary.status !== 'ongoing') throw new Error('Full-war reserve/outcome state wrong');

  // Primary outcome button returns to the war map with updated ownership.
  await page.click('#warMapBtn');
  await sleep(320);
  const afterMap = await page.evaluate(() => {
    const v = window.__VF3D;
    return {
      mode: document.body.dataset.mode,
      warMapDisplay: getComputedStyle(document.getElementById('warMap')).display,
      alphaOwner: v.war.systems.alpha.owner,
      cardAlphaBadge: document.querySelector('.system-card[data-system="alpha"] .owner-badge').textContent,
      cardAlphaFront: document.querySelector('.system-card[data-system="alpha"]').classList.contains('front'),
      cardNidusFront: document.querySelector('.system-card[data-system="nidus"]').classList.contains('front'),
      tally: document.getElementById('warTally').textContent.replace(/\s+/g, ' ').trim(),
      labelAlpha: v.stage.theaterSystems.alpha.labelKey,
      score: document.getElementById('warScore').textContent,
      fleetVisible: v.fleetView.root.visible,
      outcomeHidden: document.getElementById('outcome').classList.contains('hidden'),
    };
  });
  report.checks.afterMap = afterMap;
  await shot('war-after');
  const expectedBadge = expectedOwner === 'aegis' ? 'AEGIS CONTROL' : 'CRIMSON WAR HOLD';
  if (afterMap.mode !== 'theater' || afterMap.warMapDisplay === 'none' || afterMap.outcomeHidden === false) throw new Error('Return to war map failed');
  if (afterMap.alphaOwner !== expectedOwner || afterMap.cardAlphaBadge !== expectedBadge) throw new Error('War map card not updated after battle');
  if (!afterMap.labelAlpha.includes(expectedOwner === 'aegis' ? 'AEGIS' : 'CRIMSON')) throw new Error('3D map label not updated after battle');
  if (expectedOwner === 'aegis' && (!afterMap.cardNidusFront || afterMap.cardAlphaFront)) throw new Error('Front line should advance to Nidus after Alpha is captured');
  if (afterMap.fleetVisible) throw new Error('Fleets still visible on war map');

  // Persistence: reload restores the captured system from localStorage.
  await page.reload({ waitUntil: 'networkidle0', timeout: 30000 });
  await page.waitForFunction(() => window.__VF3D && window.__VF3D.ready, { timeout: 20000 });
  await sleep(500);
  const persisted = await page.evaluate(() => {
    const v = window.__VF3D;
    return {
      mode: document.body.dataset.mode,
      alphaOwner: v.war.systems.alpha.owner,
      war: v.warState,
      cardAlphaBadge: document.querySelector('.system-card[data-system="alpha"] .owner-badge').textContent,
      battles: v.war.battles,
    };
  });
  report.checks.persisted = persisted;
  if (persisted.alphaOwner !== expectedOwner || persisted.mode !== 'theater') throw new Error('War state did not persist across reload');

  // Reset war button restores the opening three-system layout.
  await page.click('#warResetBtn');
  await sleep(160);
  const reset = await page.evaluate(() => {
    const v = window.__VF3D;
    return {
      owners: [v.war.systems.sol.owner, v.war.systems.alpha.owner, v.war.systems.nidus.owner],
      summary: v.warState,
      battles: v.war.battles,
      cards: [...document.querySelectorAll('.system-card .owner-badge')].map((el) => el.textContent),
      frontAlpha: document.querySelector('.system-card[data-system="alpha"]').classList.contains('front'),
      alphaLabel: v.stage.theaterSystems.alpha.labelKey,
    };
  });
  report.checks.reset = reset;
  if (reset.owners.join(',') !== 'aegis,neutral,crimson' || reset.battles !== 0 || !reset.frontAlpha || !reset.alphaLabel.includes('CONTESTED')) throw new Error('Reset war failed');

  // ---------- 8. Battle restart + topbar WAR MAP button ----------
  await page.click('[data-deploy="sol"]');
  await page.waitForFunction(() => document.body.dataset.mode === 'battle' && window.__VF3D.state.systemId === 'sol', { timeout: 10000 });
  await page.evaluate(() => window.__VF3D.advance(1.0));
  const warpingSol = await page.evaluate(() => ({
    warping: window.__VF3D.sim.ships.filter((s) => s.warp > 0).length,
    theme: window.__VF3D.stage.theme,
    sector: document.getElementById('sectorTag').textContent,
    owner: window.__VF3D.war.systems.alpha.owner,
  }));
  report.checks.solWarp = warpingSol;
  if (warpingSol.theme !== 'sol' || warpingSol.warping < 24 || !/^SOL · WARPING IN/.test(warpingSol.sector)) throw new Error('Sol battle warp-in failed');
  await page.click('#restartBtn');
  await sleep(180);
  const restarted = await page.evaluate(() => {
    const v = window.__VF3D;
    return {
      mode: v.state.mode,
      systemId: v.state.systemId,
      ships: v.sim.ships.length,
      alive: [v.sim.aliveCount(0), v.sim.aliveCount(1)],
      time: +v.sim.time.toFixed(2),
      warping: v.sim.ships.filter((s) => s.warp > 0).length,
      outcomeHidden: document.getElementById('outcome').classList.contains('hidden'),
      activeRifts: v.effects.warpRifts.filter((r) => r.active).length,
    };
  });
  report.checks.restart = restarted;
  if (restarted.mode !== 'battle' || restarted.systemId !== 'sol' || restarted.ships !== 48 || restarted.alive.join(',') !== '24,24' || restarted.time > 0.5 || restarted.warping < 48 || !restarted.outcomeHidden) {
    throw new Error('Topbar restart did not replay the battle cleanly');
  }
  await page.click('#mapBtn');
  await sleep(240);
  const backMap = await page.evaluate(() => ({
    mode: document.body.dataset.mode,
    warMapDisplay: getComputedStyle(document.getElementById('warMap')).display,
    fleetVisible: window.__VF3D.fleetView.root.visible,
    frontAlpha: document.querySelector('.system-card[data-system="alpha"]').classList.contains('front'),
  }));
  report.checks.backMap = backMap;
  if (backMap.mode !== 'theater' || backMap.warMapDisplay === 'none' || backMap.fleetVisible || !backMap.frontAlpha) throw new Error('Topbar WAR MAP button failed');

  // Compact / phone layout sanity: war labels hidden behind header, map scrolls, cards remain.
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  await sleep(360);
  const mobile = await page.evaluate(() => {
    const v = window.__VF3D;
    const labelsHidden = Object.values(v.stage.theaterSystems).every((s) => !s.label.visible);
    return {
      mode: document.body.dataset.mode,
      compactView: !!v.stage.compactView,
      labelsHidden,
      cards: document.querySelectorAll('.system-card').length,
      scrollable: document.getElementById('warMap').scrollHeight > 0,
      warMapDisplay: getComputedStyle(document.getElementById('warMap')).display,
    };
  });
  report.checks.mobile = mobile;
  await shot('mobile');
  if (mobile.mode !== 'theater' || !mobile.compactView || !mobile.labelsHidden || mobile.cards !== 3 || mobile.warMapDisplay === 'none') throw new Error('Compact war map layout failed');

  report.errors = [...pageErrors, ...consoleErrors, ...failedRequests];
  if (report.errors.length) throw new Error(`Browser errors: ${report.errors.join(' | ')}`);
  fs.writeFileSync(path.join(OUT, 'verify-report.json'), JSON.stringify(report, null, 2));
  console.log('VERIFY PASS');
  console.log(JSON.stringify({
    theater: `${theater.cards.length} systems / ${theater.systems.map((s) => s.strongholds).join('-')} strongholds`,
    warp: `${warp.ships} ships, ${warp.activePortals} portals, ${warp.activeRifts} rifts at t=${warp.time}`,
    opening: `t=${boot.time} ${boot.alive.join('v')} at ${boot.hpPct.join('%/')}%`,
    running: report.checks.running,
    selection: `${sel2.ids.length} selected | focus ${enemy.name}`,
    move: `${move.orders}/${move.selectedCount} orders`,
    battle: `t=${battle.time} shots=${battle.shots} hits=${battle.hits} alive=${battle.alive.join('/')}`,
    reinforce: `t=${reinforce.time} waves=${reinforce.waves.join('/')} initial=${reinforce.initial.join('/')}`,
    outcome: `${outcome.result} t=${outcome.time} ${outcome.warLine}`,
    afterMap: afterMap.tally,
    persisted: persisted.alphaOwner,
    errors: 0,
  }, null, 1));
} catch (error) {
  report.errors = [...pageErrors, ...consoleErrors, ...failedRequests];
  fs.writeFileSync(path.join(OUT, 'verify-report.json'), JSON.stringify(report, null, 2));
  console.error('VERIFY FAIL:', String(error.stack || error));
  console.error('BROWSER ERRORS:', JSON.stringify(report.errors));
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
