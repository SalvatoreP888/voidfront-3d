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
const flat = (text) => text.replace(/\s+/g, ' ').trim();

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
  await sleep(700);

  // ---------- 1. Constant-battlefield war map ----------
  const theater = await page.evaluate(() => {
    const v = window.__VF3D;
    const glCanvas = document.getElementById('stage');
    const gl = glCanvas.getContext('webgl2') || glCanvas.getContext('webgl');
    return {
      mode: document.body.dataset.mode,
      title: document.title,
      summary: v.warState,
      cards: [...document.querySelectorAll('.system-card')].map((card) => ({
        id: card.dataset.system,
        name: card.querySelector('h2').textContent,
        badge: card.querySelector('.owner-badge').textContent,
        front: card.classList.contains('front'),
        battlefield: card.classList.contains('battlefield'),
        strongholds: card.querySelectorAll('.hold-chip').length,
        route: card.querySelector('.sys-route').textContent,
        deploy: !!card.querySelector('[data-deploy]'),
        flow: card.querySelector('.flow-tag')?.textContent || null,
      })),
      systems: Object.entries(v.stage.theaterSystems || {}).map(([id, s]) => ({
        id,
        planets: s.planets.length,
        strongholds: s.strongholds.length,
        fleetTokens: s.fleetTokens.length,
        labelKey: s.labelKey,
      })),
      deployButtons: [...document.querySelectorAll('[data-deploy]')].map((b) => ({ sys: b.dataset.deploy, text: b.textContent.replace(/\s+/g, ' ').trim() })),
      laneCount: v.stage.theaterLanes.length,
      laneColors: v.stage.theaterLanes.map((l) => l.color),
      alphaArcs: v.stage.alphaBattle?.arcs.length || 0,
      alphaFlashes: v.stage.alphaBattle?.flashes.length || 0,
      tally: document.getElementById('warTally').textContent.replace(/\s+/g, ' ').trim(),
      score: document.getElementById('warScore').textContent,
      header: {
        eyebrow: document.getElementById('warEyebrow').textContent,
        title: document.getElementById('warTitle').textContent,
        sub: document.getElementById('warSub').textContent,
      },
      warMapDisplay: getComputedStyle(document.getElementById('warMap')).display,
      fleetDisplay: getComputedStyle(document.querySelector('.fleet-player')).display,
      fleetVisible: v.fleetView.root.visible,
      gl: gl ? gl.getParameter(gl.VERSION) : 'no-webgl',
      sceneMeshes: (() => { let n = 0; v.stage.scene.traverse((o) => { if (o.isMesh) n++; }); return n; })(),
    };
  });
  report.checks.theater = theater;
  await shot('theater');
  if (theater.mode !== 'theater' || theater.title !== 'VOIDFRONT 3D — The Constant Battlefield') throw new Error('Theater mode/title not booted');
  if (!theater.gl || theater.gl === 'no-webgl') throw new Error('WebGL context not available');
  if (theater.cards.map((c) => c.id).join(',') !== 'sol,alpha,nidus') throw new Error('Three system cards missing');
  if (theater.cards.map((c) => c.strongholds).join(',') !== '6,3,7') throw new Error('Stronghold chips mismatch');
  if (theater.cards.map((c) => c.badge).join('|') !== 'AEGIS HOMEWORLD|PERPETUAL WAR|CRIMSON HOMEWORLD') throw new Error('Home/battlefield badges wrong');
  const alphaCard = theater.cards.find((c) => c.id === 'alpha');
  if (!alphaCard.battlefield || !alphaCard.front || !alphaCard.deploy) throw new Error('Alpha card should be the only deployable battlefield');
  if (theater.cards.filter((c) => c.deploy).length !== 1) throw new Error('Only Alpha may have a deploy button');
  if (theater.deployButtons.length !== 1 || theater.deployButtons[0].sys !== 'alpha' || !/WARP INTO ALPHA CENTAURI/.test(theater.deployButtons[0].text)) throw new Error('Deploy buttons wrong');
  if (!theater.cards.find((c) => c.id === 'sol').flow.includes('→ ALPHA CENTAURI')) throw new Error('Sol convoy direction copy missing');
  if (!theater.cards.find((c) => c.id === 'nidus').flow.includes('CONVOYS → ALPHA CENTAURI')) throw new Error('Nidus convoy direction copy missing');
  if (!/SOL → ALPHA CENTAURI ← NIDUS/.test(alphaCard.route)) throw new Error('Corridor route wrong');
  if (theater.summary.status !== 'ongoing' || theater.summary.front !== 0 || theater.summary.aegisShare !== 50 || theater.summary.total !== 3) throw new Error('Initial war summary wrong');
  if (theater.systems.length !== 3 || theater.systems.map((s) => s.strongholds).join(',') !== '6,3,7') throw new Error('3D theater systems mismatch');
  if (!theater.systems.every((s) => s.planets >= 3 && s.fleetTokens === (s.id === 'alpha' ? 8 : 4))) throw new Error('3D theater fleets/planets incomplete');
  const alphaLabel = theater.systems.find((s) => s.id === 'alpha').labelKey;
  if (!/CONSTANT BATTLEFIELD/.test(alphaLabel)) throw new Error('Alpha 3D label wrong');
  if (theater.laneCount !== 2 || theater.laneColors.join(',') !== '#7ceaff,#ffb079') throw new Error('Warp corridors wrong');
  if (theater.alphaArcs !== 2 || theater.alphaFlashes !== 6) throw new Error('Alpha perpetual battle FX missing');
  if (theater.warMapDisplay === 'none' || theater.fleetDisplay !== 'none' || theater.fleetVisible) throw new Error('Theater/battle layers not separated');
  if (theater.sceneMeshes < 200) throw new Error('Theater scene did not build enough meshes');

  // ---------- 2. Deploy into Alpha Centauri: both armadas stream through flank gates ----------
  await page.click('[data-deploy="alpha"]');
  await page.waitForFunction(() => document.body.dataset.mode === 'battle' && window.__VF3D.state.systemId === 'alpha', { timeout: 10000 });
  await page.evaluate(() => { const v = window.__VF3D; v.state.paused = true; v.snapCamera(0, 1700, 2220); v.advance(1.5); });
  await sleep(230);
  const warp = await page.evaluate(() => {
    const v = window.__VF3D;
    const left = v.sim.ships.filter((s) => s.team === 0);
    const right = v.sim.ships.filter((s) => s.team === 1);
    return {
      mode: v.state.mode,
      system: v.state.systemId,
      theme: v.stage.theme,
      time: +v.sim.time.toFixed(2),
      ships: v.sim.ships.length,
      alive: [v.sim.aliveCount(0), v.sim.aliveCount(1)],
      initial: [...v.sim.stats.initial],
      warping: v.sim.ships.filter((s) => s.warp > 0).length,
      shots: v.sim.stats.shotsFired,
      activeRifts: v.effects.warpRifts.filter((r) => r.active).length,
      persistentRifts: v.effects.warpRifts.filter((r) => r.active && r.persistent).length,
      minSpawn: +Math.min(...v.sim.ships.map((s) => Math.abs(s.spawnX))).toFixed(0),
      gateX: left[0].gateX,
      frontL: +Math.max(...left.map((s) => s.x)).toFixed(0),
      backL: +Math.min(...left.map((s) => s.x)).toFixed(0),
      frontR: +Math.min(...right.map((s) => s.x)).toFixed(0),
      backR: +Math.max(...right.map((s) => s.x)).toFixed(0),
      counts: [document.getElementById('playerCount').textContent, document.getElementById('enemyCount').textContent],
      sector: document.getElementById('sectorTag').textContent,
      toast: document.getElementById('toast').textContent.replace(/\s+/g, ' ').trim(),
      warMapDisplay: getComputedStyle(document.getElementById('warMap')).display,
      fleetVisible: v.fleetView.root.visible,
      skyVisible: v.stage.battleSkyGroup.visible,
      instanced: (() => { let n = 0; v.stage.scene.traverse((o) => { if (o.isInstancedMesh) n++; }); return n; })(),
      home: v.stage.battleHomePosition.toArray().map((n) => +n.toFixed(0)),
    };
  });
  report.checks.warp = warp;
  await shot('warp');
  if (warp.mode !== 'battle' || warp.system !== 'alpha' || warp.theme !== 'alpha') throw new Error('Battle did not enter Alpha Centauri');
  if (warp.ships !== 80 || warp.alive.join(',') !== '40,40' || warp.initial.join(',') !== '40,40') throw new Error('Unexpected initial armada size');
  if (warp.warping !== 80 || warp.shots !== 0) throw new Error('Fleets should still be arriving at 1.5s');
  if (warp.activeRifts !== 2 || warp.persistentRifts !== 2) throw new Error('Both persistent flank rifts should be open');
  if (warp.minSpawn < 4800 || Math.abs(warp.gateX) !== 1200) throw new Error(`Warp entries/gates wrong: ${JSON.stringify(warp)}`);
  if (!(warp.backL < -3800 && warp.frontL < -2900 && warp.frontR > 2900 && warp.backR > 3800)) throw new Error(`Armadas should still be far out at 1.5s: ${JSON.stringify(warp)}`);
  if (warp.counts.join('|') !== '40 / 40|40 / 40') throw new Error('Initial HUD counts wrong');
  if (!/ALPHA CENTAURI · WARPING IN FROM SOL & NIDUS/.test(warp.sector) || !/WARPING IN/.test(warp.toast)) throw new Error('Warp copy missing');
  if (warp.warMapDisplay !== 'none' || !warp.fleetVisible || !warp.skyVisible) throw new Error('Battle layers not shown');
  if (warp.instanced < 48) throw new Error(`Expected instanced fleet pools, saw ${warp.instanced}`);
  if (warp.home.join(',') !== '0,1700,2220') throw new Error(`Battle home camera wrong: ${warp.home}`);

  // ---------- 2b. Mid-warp: both armadas straddle their far flank gates ----------
  await page.evaluate(() => window.__VF3D.advance(2.05));
  await sleep(230);
  const warpMid = await page.evaluate(() => {
    const v = window.__VF3D;
    const left = v.sim.ships.filter((s) => s.team === 0);
    const right = v.sim.ships.filter((s) => s.team === 1);
    return {
      time: +v.sim.time.toFixed(2),
      warping: v.sim.ships.filter((s) => s.warp > 0).length,
      shots: v.sim.stats.shotsFired,
      throughLeft: left.filter((s) => s.x > s.gateX).length,
      behindLeft: left.filter((s) => s.x <= s.gateX).length,
      throughRight: right.filter((s) => s.x < s.gateX).length,
      behindRight: right.filter((s) => s.x >= s.gateX).length,
      backL: +Math.min(...left.map((s) => s.x)).toFixed(0),
      frontL: +Math.max(...left.map((s) => s.x)).toFixed(0),
    };
  });
  report.checks.warpMid = warpMid;
  await shot('warp-mid');
  if (warpMid.warping !== 80 || warpMid.shots !== 0) throw new Error('Ships should still be mid-warp at 3.55s');
  if (warpMid.behindLeft < 1 || warpMid.throughLeft < 1 || warpMid.behindRight < 1 || warpMid.throughRight < 1) throw new Error(`Ships should straddle their flank gates mid-warp: ${JSON.stringify(warpMid)}`);
  if (!(warpMid.frontL > -900 && warpMid.backL < -1200)) throw new Error(`Mid-warp stream positions wrong: ${JSON.stringify(warpMid)}`);

  // ---------- 3. Arrival: all 40v40 ships deployed, opening salvos at stand-off ----------
  await page.evaluate(() => window.__VF3D.advance(2.8));
  await sleep(280);
  const boot = await page.evaluate(() => {
    const v = window.__VF3D;
    const arrived = v.sim.ships.filter((s) => s.arrived).length;
    const dead = v.sim.ships.filter((s) => !s.alive).length;
    return {
      time: +v.sim.time.toFixed(2),
      warping: v.sim.ships.filter((s) => s.warp > 0).length,
      arrived,
      dead,
      ships: v.sim.ships.length,
      alive: [v.sim.aliveCount(0), v.sim.aliveCount(1)],
      initial: [...v.sim.stats.initial],
      hpPct: [0, 1].map((team) => {
        const list = v.sim.ships.filter((s) => s.team === team);
        const hp = list.reduce((sum, s) => sum + Math.max(0, s.hp), 0);
        const max = list.reduce((sum, s) => sum + s.maxHp, 0);
        return Math.round((hp / max) * 100);
      }),
      shots: v.sim.stats.shotsFired,
      hits: v.sim.stats.shotsHit,
      projectiles: v.sim.projectiles.length,
      counts: [document.getElementById('playerCount').textContent, document.getElementById('enemyCount').textContent],
      sector: document.getElementById('sectorTag').textContent,
      outcomeHidden: document.getElementById('outcome').classList.contains('hidden'),
      fleetBuckets: v.fleetView.buckets.size,
      projectileBuckets: v.fleetView.projectileBuckets.size,
      swarmMeshes: v.swarm.meshes.length,
      healthRootVisible: v.fleetView.healthRoot.visible,
    };
  });
  report.checks.boot = boot;
  await shot('initial');
  if (boot.warping !== 0 || boot.arrived < 76) throw new Error('Fleets did not finish warp-in');
  if (boot.counts.join('|') !== '40 / 40|40 / 40') throw new Error('Arrival HUD counts wrong');
  if (!/ALPHA CENTAURI · (FLEET ENGAGEMENT|RESERVE CONVOYS INBOUND)/.test(boot.sector) || !boot.outcomeHidden) throw new Error('Battle HUD state wrong after arrival');
  if (!(boot.shots > 0) || !(boot.projectiles > 0)) throw new Error('Long-range fire did not open after arrival');
  if (boot.fleetBuckets !== 6 || boot.projectileBuckets !== 4 || boot.swarmMeshes !== 2) throw new Error('Instanced rendering pools incomplete');

  // Live frame loop advancing.
  const frameBefore = await page.evaluate(() => ({ time: window.__VF3D.sim.time, frames: window.__VF3D.stage.renderer.info.render.frame }));
  await page.evaluate(() => { window.__VF3D.state.paused = false; });
  await sleep(850);
  const frameAfter = await page.evaluate(() => ({ time: window.__VF3D.sim.time, frames: window.__VF3D.stage.renderer.info.render.frame }));
  await page.evaluate(() => { window.__VF3D.state.paused = true; });
  const running = {
    simSecondsAdvanced: +(frameAfter.time - frameBefore.time).toFixed(3),
    framesAdvanced: frameAfter.frames - frameBefore.frames,
  };
  report.checks.running = running;
  if (frameAfter.time <= frameBefore.time || frameAfter.frames <= frameBefore.frames) throw new Error('Simulation/frame loop did not advance');

  // ---------- 4. Mouse picking, task group, focus fire, move orders ----------
  const pick = async (predicate) => page.evaluate((predSrc) => {
    const v = window.__VF3D;
    const pred = new Function('s', `return (${predSrc})(s);`);
    for (const ship of v.sim.ships) {
      if (!ship.alive || ship.warp > 0 || !pred(ship)) continue;
      const pos = v.projectShip(ship.id);
      if (!pos || pos.x < 70 || pos.x > 1370 || pos.y < 120 || pos.y > 760) continue;
      if (v.pickShipAt(pos.x, pos.y)?.id === ship.id) return { id: ship.id, name: ship.name, classKey: ship.classKey, x: pos.x, y: pos.y };
    }
    return null;
  }, predicate.toString());
  const sovereign = await pick((s) => s.team === 0 && s.classKey === 'sovereign');
  if (!sovereign) throw new Error('Could not find a clickable friendly Sovereign');
  await page.mouse.click(sovereign.x, sovereign.y);
  await page.waitForFunction(() => document.getElementById('selectionCard').textContent.includes('Spinal Lance'), { timeout: 5000 });
  await sleep(70);
  const sel1 = await page.evaluate(() => ({
    ids: [...window.__VF3D.state.selectedIds],
    card: document.getElementById('selectionCard').textContent.replace(/\s+/g, ' ').trim(),
  }));
  if (sel1.ids.length !== 1 || sel1.ids[0] !== sovereign.id || !/Dreadnought · AEGIS/.test(sel1.card) || !/\/ 2600/.test(sel1.card) || !/Spinal Lance/.test(sel1.card)) {
    throw new Error(`Sovereign selection failed: ${JSON.stringify(sel1)}`);
  }
  const bulwark = await pick((s) => s.team === 0 && s.classKey === 'bulwark');
  if (!bulwark) throw new Error('Could not find a clickable friendly Bulwark');
  await page.keyboard.down('Shift');
  await page.mouse.click(bulwark.x, bulwark.y);
  await page.keyboard.up('Shift');
  await page.waitForFunction(() => document.getElementById('selectionCard').textContent.includes('2 SHIPS SELECTED'), { timeout: 5000 });
  await sleep(70);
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
      focusIds: ids.map((id) => v.sim.shipById(id)?.focusId),
      toast: document.getElementById('toast').textContent.replace(/\s+/g, ' ').trim(),
    };
  });
  report.checks.focus = { enemy, focusIds: focus.focusIds, toast: focus.toast };
  if (!focus.focusIds.every((id) => id === enemy.id) || !/FOCUS FIRE/.test(focus.toast)) throw new Error('Right-click focus fire failed');
  await shot('focus');

  await page.click('#allBtn');
  await sleep(90);
  const ground = await page.evaluate(() => {
    const v = window.__VF3D;
    const canvas = document.getElementById('stage');
    for (const [x, z] of [[0, 300], [200, 160], [-220, 200], [290, 10], [-280, -180], [120, -330], [-120, 360], [60, 400]]) {
      const p = v.projectPoint(x, 0, z);
      if (!p.visible || p.x < 80 || p.x > 1360 || p.y < 140 || p.y > 740) continue;
      const el = document.elementFromPoint(p.x, p.y);
      if (el === canvas && !v.pickShipAt(p.x, p.y)) return { x: p.x, y: p.y };
    }
    return null;
  });
  if (!ground) throw new Error('Could not find open-space ground point');
  await page.mouse.click(ground.x, ground.y, { button: 'right' });
  await sleep(180);
  const move = await page.evaluate(() => {
    const v = window.__VF3D;
    const ids = [...v.state.selectedIds];
    return {
      selectedCount: ids.length,
      orders: ids.filter((id) => v.sim.shipById(id)?.order).length,
      toast: document.getElementById('toast').textContent.replace(/\s+/g, ' ').trim(),
      allLabel: document.getElementById('allBtn').textContent.replace(/\s+/g, ' ').trim(),
    };
  });
  report.checks.move = { ground, ...move };
  if (move.selectedCount !== 40 || move.orders !== 40 || !/MOVE ORDER/.test(move.toast) || !/SELECT ALL 40/.test(move.allLabel)) throw new Error('Select-all + move order failed');
  await shot('all-selected');
  await page.evaluate(() => { window.__VF3D.state.selectedIds.clear(); });
  await sleep(120);

  // ---------- 5. Live battle: explosions + colored streams ----------
  let battle = null;
  for (let i = 0; i < 140; i++) {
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
        activeDebris: v.effects.debris.filter((d) => d.active).length,
        waves: [...v.sim.wavesSent],
        initial: [...v.sim.stats.initial],
        shipCount: v.sim.ships.length,
        outcome: v.sim.outcome ? v.sim.outcome.result : null,
      };
    });
    if (cur.shots > 0 && cur.hits > 0 && cur.activeFireballs >= 4 && cur.time > 10) {
      battle = cur;
      break;
    }
    if (cur.outcome) { battle = cur; break; }
  }
  if (!battle) throw new Error('Combat never reached a live explosion frame');
  await page.evaluate(() => window.__VF3D.advance(0.05));
  await sleep(170);
  await shot('battle');
  report.checks.battle = battle;
  if (battle.shots <= 0 || battle.hits <= 0 || battle.activeFireballs + battle.activeRings + battle.activeBeams <= 0) throw new Error('No live combat FX captured');
  if (battle.particles < 20 || battle.activeDebris <= 0) throw new Error('No debris/particles captured');

  // ---------- 6. Reserve convoys warp in from the home corridors ----------
  let reinforce = null;
  for (let i = 0; i < 320; i++) {
    await page.evaluate(() => window.__VF3D.advance(0.25));
    const cur = await page.evaluate(() => {
      const v = window.__VF3D;
      return {
        time: +v.sim.time.toFixed(2),
        waves: [...v.sim.wavesSent],
        initial: [...v.sim.stats.initial],
        reinforcements: [...v.sim.stats.reinforcements],
        shipCount: v.sim.ships.length,
        outcome: v.sim.outcome ? v.sim.outcome.result : null,
      };
    });
    if (cur.waves[0] + cur.waves[1] >= 1 && cur.initial[0] + cur.initial[1] > 80) { reinforce = cur; break; }
    if (cur.outcome) { reinforce = cur; break; }
  }
  if (!reinforce) throw new Error('Reserve convoys never warped in');
  await page.evaluate(() => window.__VF3D.advance(0.8));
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
      reserveWarping: v.sim.ships.filter((s) => s.alive && s.warp > 0 && s.reinforcement).length,
      activePortals: v.effects.warpSlots.filter((s) => s.active).length,
      activeRifts: v.effects.warpRifts.filter((r) => r.active).length,
      counts: [document.getElementById('playerCount').textContent, document.getElementById('enemyCount').textContent],
      sector: document.getElementById('sectorTag').textContent,
      toast: document.getElementById('toast').textContent.replace(/\s+/g, ' ').trim(),
      alive: [v.sim.aliveCount(0), v.sim.aliveCount(1)],
      outcome: v.sim.outcome ? v.sim.outcome.result : null,
    };
  });
  await shot('reinforce');
  reinforce = { ...reinforce, ...reinforceNow };
  report.checks.reinforce = reinforce;
  if (reinforce.initial[0] + reinforce.initial[1] <= 80 || reinforce.shipCount <= 80) throw new Error('Reserve wave did not add ships');
  const spawnedTeam = reinforce.reinforcements[0] > 0 ? 0 : 1;
  if (reinforce.reinforcements[spawnedTeam] !== 8 || reinforce.initial[spawnedTeam] !== 48) throw new Error('Reserve wave size wrong');
  if (reinforce.reserveWarping < 1 || reinforce.activeRifts !== 2) throw new Error('Reserve convoy warp FX missing');
  if (!/REINFORCEMENTS/.test(reinforce.toast) || !/(SOL|NIDUS)/.test(reinforce.toast)) throw new Error('Reserve origin toast missing');

  // ---------- 7. Finish battle -> momentum shift + after-action report ----------
  await page.evaluate(() => window.__VF3D.advance(560));
  await sleep(240);
  const outcome = await page.evaluate(() => {
    const v = window.__VF3D;
    const sim = v.sim;
    return {
      result: sim.outcome?.result || null,
      time: +(sim.outcome?.time || sim.time).toFixed(2),
      waves: [...sim.wavesSent],
      shipCount: sim.ships.length,
      losses: [...sim.stats.losses],
      summary: v.warState,
      overlayHidden: document.getElementById('outcome').classList.contains('hidden'),
      title: document.getElementById('outcomeTitle').textContent,
      sub: document.getElementById('outcomeSub').textContent,
      warLine: document.getElementById('outcomeWar').textContent.replace(/\s+/g, ' ').trim(),
      eyebrow: document.getElementById('outcomeEyebrow').textContent,
      outcomeShown: v.state.outcomeShown,
    };
  });
  report.checks.outcome = outcome;
  await shot('outcome');
  if (!outcome.result || outcome.overlayHidden || !outcome.outcomeShown) throw new Error('Outcome overlay did not appear');
  const expectedTitle = outcome.result === 'victory' ? 'FLEET VICTORY' : outcome.result === 'defeat' ? 'FLEET LOST' : 'MUTUAL ATTRITION';
  if (outcome.title !== expectedTitle) throw new Error(`Outcome title mismatch: ${outcome.title}`);
  const expectedDelta = outcome.result === 'victory' ? 12 : outcome.result === 'defeat' ? -12 : 0;
  if (outcome.summary.front !== expectedDelta || outcome.summary.battles !== 1) throw new Error('War momentum not applied');
  if (!/ALPHA CENTAURI/.test(outcome.warLine) || !/FRONT/.test(outcome.warLine) || !/AEGIS \d+% vs CRIMSON \d+%/.test(outcome.warLine)) throw new Error(`Outcome war line missing: ${outcome.warLine}`);
  if (outcome.eyebrow !== 'THE CONSTANT BATTLEFIELD · AFTER-ACTION REPORT') throw new Error('Outcome eyebrow wrong');
  if (outcome.waves.join(',') !== '5,5' || outcome.shipCount !== 160) throw new Error('Full-war reserve state wrong');

  // ---------- 8. Return to war map: battlefield stays contested, momentum carries ----------
  await page.click('#warMapBtn');
  await sleep(340);
  const afterMap = await page.evaluate(() => {
    const v = window.__VF3D;
    const alpha = document.querySelector('.system-card[data-system="alpha"]');
    return {
      mode: document.body.dataset.mode,
      warMapDisplay: getComputedStyle(document.getElementById('warMap')).display,
      fleetVisible: v.fleetView.root.visible,
      outcomeHidden: document.getElementById('outcome').classList.contains('hidden'),
      alphaBadge: alpha.querySelector('.owner-badge').textContent,
      alphaFront: alpha.classList.contains('front'),
      alphaBattlefield: alpha.classList.contains('battlefield'),
      deploy: alpha.querySelector('[data-deploy]').textContent.replace(/\s+/g, ' ').trim(),
      solBadge: document.querySelector('.system-card[data-system="sol"] .owner-badge').textContent,
      nidusBadge: document.querySelector('.system-card[data-system="nidus"] .owner-badge').textContent,
      tally: document.getElementById('warTally').textContent.replace(/\s+/g, ' ').trim(),
      score: document.getElementById('warScore').textContent,
      summary: v.warState,
      alphaLabel: v.stage.theaterSystems.alpha.labelKey,
      resetActive: document.getElementById('warResetBtn').classList.contains('active'),
    };
  });
  report.checks.afterMap = afterMap;
  await shot('war-after');
  if (afterMap.mode !== 'theater' || afterMap.warMapDisplay === 'none' || afterMap.outcomeHidden === false) throw new Error('Return to war map failed');
  if (afterMap.alphaBadge !== 'PERPETUAL WAR' || !afterMap.alphaFront || !afterMap.alphaBattlefield || !/WARP INTO ALPHA CENTAURI/.test(afterMap.deploy)) throw new Error('Alpha should remain the permanent battlefield card');
  if (afterMap.solBadge !== 'AEGIS HOMEWORLD' || afterMap.nidusBadge !== 'CRIMSON HOMEWORLD') throw new Error('Homeworld cards changed');
  if (!/ALPHA FRONT · (AEGIS \+12|CRIMSON \+12|DEADLOCK)/.test(afterMap.tally)) throw new Error(`Front meter copy wrong: ${afterMap.tally}`);
  if (!/ENGAGEMENTS 1 · AEGIS WINS [01] · CRIMSON WINS [01]/.test(afterMap.score)) throw new Error(`Score line wrong: ${afterMap.score}`);
  if (!/CONSTANT BATTLEFIELD/.test(afterMap.alphaLabel)) throw new Error('3D map should keep Alpha as the constant battlefield');
  if (afterMap.fleetVisible) throw new Error('Fleets still visible on war map');
  if (!afterMap.resetActive) throw new Error('Reset war button should activate after battles');

  // ---------- 9. Persistence across reload ----------
  await page.reload({ waitUntil: 'networkidle0', timeout: 30000 });
  await page.waitForFunction(() => window.__VF3D && window.__VF3D.ready, { timeout: 20000 });
  await sleep(520);
  const persisted = await page.evaluate(() => {
    const v = window.__VF3D;
    return {
      mode: document.body.dataset.mode,
      summary: v.warState,
      battles: v.war.battles,
      front: v.war.front,
      score: document.getElementById('warScore').textContent,
      tally: document.getElementById('warTally').textContent.replace(/\s+/g, ' ').trim(),
    };
  });
  report.checks.persisted = persisted;
  if (persisted.mode !== 'theater' || persisted.battles !== 1 || persisted.front !== expectedDelta || persisted.summary.front !== expectedDelta) throw new Error('War momentum did not persist across reload');

  // ---------- 10. Reset war ----------
  await page.click('#warResetBtn');
  await sleep(180);
  const reset = await page.evaluate(() => {
    const v = window.__VF3D;
    return {
      summary: v.warState,
      battles: v.war.battles,
      badges: [...document.querySelectorAll('.system-card .owner-badge')].map((el) => el.textContent),
      frontAlpha: document.querySelector('.system-card[data-system="alpha"]').classList.contains('front'),
      alphaLabel: v.stage.theaterSystems.alpha.labelKey,
      tally: document.getElementById('warTally').textContent.replace(/\s+/g, ' ').trim(),
      score: document.getElementById('warScore').textContent,
      resetActive: document.getElementById('warResetBtn').classList.contains('active'),
    };
  });
  report.checks.reset = reset;
  if (reset.summary.front !== 0 || reset.battles !== 0 || reset.badges.join('|') !== 'AEGIS HOMEWORLD|PERPETUAL WAR|CRIMSON HOMEWORLD') throw new Error('Reset war failed');
  if (!reset.frontAlpha || !/CONSTANT BATTLEFIELD/.test(reset.alphaLabel) || /ALPHA FRONT · (AEGIS|CRIMSON) \+/.test(reset.tally) || reset.score !== 'ENGAGEMENTS 0 · AEGIS WINS 0 · CRIMSON WINS 0' || reset.resetActive) throw new Error('Reset war copy wrong');

  // ---------- 11. Restart replays the Alpha battle; topbar WAR MAP returns ----------
  await page.click('[data-deploy="alpha"]');
  await page.waitForFunction(() => document.body.dataset.mode === 'battle' && window.__VF3D.state.systemId === 'alpha', { timeout: 10000 });
  await page.evaluate(() => { window.__VF3D.state.paused = true; window.__VF3D.advance(0.9); });
  await page.click('#restartBtn');
  await sleep(180);
  const restarted = await page.evaluate(() => {
    const v = window.__VF3D;
    return {
      mode: v.state.mode,
      systemId: v.state.systemId,
      theme: v.stage.theme,
      ships: v.sim.ships.length,
      alive: [v.sim.aliveCount(0), v.sim.aliveCount(1)],
      time: +v.sim.time.toFixed(2),
      warping: v.sim.ships.filter((s) => s.warp > 0).length,
      outcomeHidden: document.getElementById('outcome').classList.contains('hidden'),
      activeRifts: v.effects.warpRifts.filter((r) => r.active).length,
    };
  });
  report.checks.restart = restarted;
  if (restarted.mode !== 'battle' || restarted.systemId !== 'alpha' || restarted.theme !== 'alpha' || restarted.ships !== 80 || restarted.alive.join(',') !== '40,40' || restarted.time > 0.5 || restarted.warping < 80 || !restarted.outcomeHidden || restarted.activeRifts !== 2) {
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

  // ---------- 12. Compact / phone theater layout ----------
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  await sleep(420);
  const mobile = await page.evaluate(() => {
    const v = window.__VF3D;
    const labelsHidden = Object.values(v.stage.theaterSystems).every((s) => !s.label.visible);
    return {
      mode: document.body.dataset.mode,
      compactView: !!v.stage.compactView,
      labelsHidden,
      cards: document.querySelectorAll('.system-card').length,
      deployButtons: document.querySelectorAll('[data-deploy]').length,
      scrollable: document.getElementById('warMap').scrollHeight > 0,
      warMapDisplay: getComputedStyle(document.getElementById('warMap')).display,
    };
  });
  report.checks.mobile = mobile;
  await shot('mobile');
  if (mobile.mode !== 'theater' || !mobile.compactView || !mobile.labelsHidden || mobile.cards !== 3 || mobile.deployButtons !== 1 || mobile.warMapDisplay === 'none') throw new Error('Compact war map layout failed');

  report.errors = [...pageErrors, ...consoleErrors, ...failedRequests];
  if (report.errors.length) throw new Error(`Browser errors: ${report.errors.join(' | ')}`);
  fs.writeFileSync(path.join(OUT, 'verify-report.json'), JSON.stringify(report, null, 2));
  console.log('VERIFY PASS');
  console.log(JSON.stringify({
    theater: `${theater.cards.length} systems / ${theater.cards.map((c) => c.strongholds).join('-')} strongholds / deploy=${theater.deployButtons.map((b) => b.sys).join(',')}`,
    warp: `t=${warp.time} far=${warp.frontL}..${warp.backL}/${warp.frontR}..${warp.backR} rifts=${warp.activeRifts} | mid t=${warpMid.time} straddle=${warpMid.behindLeft}+${warpMid.throughLeft}/${warpMid.behindRight}+${warpMid.throughRight}`,
    opening: `t=${boot.time} ${boot.alive.join('v')} arrived=${boot.arrived} shots=${boot.shots} projectiles=${boot.projectiles} instanced=${warp.instanced}`,
    running,
    selection: `${sel2.ids.length} selected | enemy ${enemy.name}`,
    move: `${move.orders}/${move.selectedCount} orders`,
    battle: `t=${battle.time} shots=${battle.shots} hits=${battle.hits} losses=${battle.losses.join('/')} fireballs=${battle.activeFireballs} debris=${battle.activeDebris}`,
    reinforce: `t=${reinforce.time} waves=${reinforce.waves.join('/')} initial=${reinforce.initial.join('/')} reserveWarping=${reinforce.reserveWarping} rifts=${reinforce.activeRifts}`,
    outcome: `${outcome.result} t=${outcome.time} front=${outcome.summary.front} ${outcome.warLine}`,
    afterMap: `${afterMap.score} | ${afterMap.tally}`,
    persisted: `front=${persisted.front} battles=${persisted.battles}`,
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
