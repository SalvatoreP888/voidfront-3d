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
let browserClosed = false;

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('requestfailed', (req) => failedRequests.push(`${req.url()} ${req.failure()?.errorText || ''}`));

  await page.goto(url, { waitUntil: 'networkidle0', timeout: 30000 });
  await page.waitForFunction(() => window.__VF3D && window.__VF3D.ready, { timeout: 20000 });
  // Let the camera intro finish and sample a short run.
  await new Promise((resolve) => setTimeout(resolve, 2400));

  const boot = await page.evaluate(() => {
    const v = window.__VF3D;
    const canvas = document.getElementById('stage');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    return {
      ships: v.sim.ships.length,
      alive: [v.sim.aliveCount(0), v.sim.aliveCount(1)],
      time: v.sim.time,
      canvas: { width: canvas.width, height: canvas.height },
      gl: gl ? gl.getParameter(gl.VERSION) : 'no-webgl',
      sceneObjects: (() => { let n = 0; v.stage.scene.traverse(() => n++); return n; })(),
      sceneMeshes: (() => { let n = 0; v.stage.scene.traverse((o) => { if (o.isMesh) n++; }); return n; })(),
      title: document.title,
      outcomeHidden: document.getElementById('outcome').classList.contains('hidden'),
    };
  });
  report.checks.boot = boot;
  if (boot.ships !== 24 || boot.alive[0] !== 12 || boot.alive[1] !== 12) throw new Error('Unexpected fleet counts');
  if (!boot.gl || boot.gl === 'no-webgl') throw new Error('WebGL context not available');
  if (boot.sceneMeshes < 100) throw new Error('Scene did not build enough meshes');
  await page.screenshot({ path: path.join(OUT, 'verify-initial.png') });
  report.screenshots.initial = path.join(OUT, 'verify-initial.png');

  // Measure real animation progress + frame pacing over one second.
  const frameBefore = await page.evaluate(() => ({ time: window.__VF3D.sim.time, frames: window.__VF3D.stage.renderer.info.render.frame }));
  await new Promise((resolve) => setTimeout(resolve, 1100));
  const frameAfter = await page.evaluate(() => ({ time: window.__VF3D.sim.time, frames: window.__VF3D.stage.renderer.info.render.frame }));
  report.checks.running = {
    simSecondsAdvanced: +(frameAfter.time - frameBefore.time).toFixed(3),
    framesAdvanced: frameAfter.frames - frameBefore.frames,
  };
  if (frameAfter.time <= frameBefore.time) throw new Error('Simulation time did not advance while running');

  // UI data sanity: fleet/selection values never exceed max hull.
  const uiSanity = await page.evaluate(() => {
    const v = window.__VF3D;
    return v.sim.ships.reduce((acc, s) => {
      if (s.hp > s.maxHp + 1e-6 || s.hp < 0) acc.bad.push(s.id);
      return acc;
    }, { bad: [] });
  });
  report.checks.uiSanity = uiSanity;
  if (uiSanity.bad.length) throw new Error('Ship HP out of range');

  // Select a visible friendly ship with a real left click.
  const playerSovereign = await page.evaluate(() => {
    const v = window.__VF3D;
    const ship = v.sim.ships.find((s) => s.team === 0 && s.classKey === 'sovereign' && s.alive);
    return { id: ship.id, screen: v.projectShip(ship.id) };
  });
  await page.mouse.click(playerSovereign.screen.x, playerSovereign.screen.y);
  await new Promise((resolve) => setTimeout(resolve, 120));
  const selected = await page.evaluate(() => [...window.__VF3D.state.selectedIds]);
  report.checks.select = { target: playerSovereign.id, selected, card: await page.$eval('#selectionCard', (el) => el.textContent.replace(/\s+/g, ' ').trim()) };
  if (!selected.includes(playerSovereign.id)) throw new Error('Left-click did not select the friendly flagship');
  if (!report.checks.select.card.includes('Aegis Crown')) throw new Error('Selection card did not show selected ship');

  // Shift-click a friendly cruiser to add it to the task group.
  const playerCruiser = await page.evaluate(() => {
    const v = window.__VF3D;
    const ship = v.sim.ships.find((s) => s.team === 0 && s.classKey === 'bulwark' && s.alive);
    return { id: ship.id, screen: v.projectShip(ship.id) };
  });
  await page.keyboard.down('Shift');
  await page.mouse.click(playerCruiser.screen.x, playerCruiser.screen.y);
  await page.keyboard.up('Shift');
  await new Promise((resolve) => setTimeout(resolve, 100));
  const groupSelected = await page.evaluate(() => [...window.__VF3D.state.selectedIds]);
  report.checks.groupSelect = groupSelected;
  if (!groupSelected.includes(playerCruiser.id) || groupSelected.length < 2) throw new Error('Shift-click did not add a ship');

  // Right-click an enemy to focus fire.
  const enemy = await page.evaluate(() => {
    const v = window.__VF3D;
    const ship = v.sim.ships.find((s) => s.team === 1 && s.alive);
    return { id: ship.id, screen: v.projectShip(ship.id) };
  });
  await page.mouse.click(enemy.screen.x, enemy.screen.y, { button: 'right' });
  await new Promise((resolve) => setTimeout(resolve, 150));
  const focus = await page.evaluate((ids) => {
    const v = window.__VF3D;
    return { focus: ids.map((id) => v.sim.shipById(id)?.focusId), target: v.state.selectedIds.size };
  }, groupSelected);
  report.checks.focus = { enemyId: enemy.id, ...focus };
  if (!focus.focus.every((id) => id === enemy.id)) throw new Error('Right-click enemy did not set focus fire');

  // Right-click an open patch of space to issue a move order.
  const ground = await page.evaluate(() => {
    const v = window.__VF3D;
    const candidates = [
      [0, 280],
      [250, 240],
      [-260, 260],
      [320, 30],
      [0, 380],
      [120, -340],
      [-320, 120],
      [0, 0],
    ];
    for (const [x, z] of candidates) {
      const p = v.projectPoint(x, 0, z);
      const el = document.elementFromPoint(p.x, p.y);
      if (p.visible && el === document.getElementById('stage') && !v.pickShipAt(p.x, p.y)) return { x: p.x, y: p.y, world: { x, z } };
    }
    return null;
  });
  report.checks.moveGround = ground;
  if (!ground) throw new Error('Could not find an open-space point for the move-order test');
  await page.mouse.click(ground.x, ground.y, { button: 'right' });
  await new Promise((resolve) => setTimeout(resolve, 360));
  const orders = await page.evaluate((ids) => ids.map((id) => window.__VF3D.sim.shipById(id)?.order), groupSelected);
  report.checks.moveOrders = orders;
  if (!orders.every((order) => order && Number.isFinite(order.x))) throw new Error('Right-click open space did not set move orders');
  const toast = await page.$eval('#toast', (el) => ({ text: el.textContent.trim(), gone: el.classList.contains('gone'), opacity: getComputedStyle(el).opacity }));
  report.checks.toast = toast;
  if (!toast.text.includes('MOVE ORDER') || toast.gone) throw new Error('Move-order toast feedback missing');
  await page.screenshot({ path: path.join(OUT, 'verify-selected.png') });
  report.screenshots.selected = path.join(OUT, 'verify-selected.png');

  // Let the battle play out at 2x, then freeze on an active VFX moment for the action shot.
  await page.click('#speedBtn');
  await new Promise((resolve) => setTimeout(resolve, 5200));
  await page.waitForFunction(() => {
    const v = window.__VF3D;
    const bigRing = v.effects.rings.some((r) => r.active && r.mesh.visible && r.mesh.scale.x > 5.5);
    const bigFlash = v.effects.flashes.some((f) => f.active && f.sprite.scale.x > 7.5 && f.material.opacity > 0.3);
    return bigRing || bigFlash;
  }, { timeout: 28000, polling: 30 }).catch(() => {});
  await page.evaluate(() => { window.__VF3D.state.paused = true; });
  await new Promise((resolve) => setTimeout(resolve, 120));
  const battle = await page.evaluate(() => {
    const v = window.__VF3D;
    return {
      time: +v.sim.time.toFixed(2),
      alive: [v.sim.aliveCount(0), v.sim.aliveCount(1)],
      shots: v.sim.stats.shotsFired,
      hits: v.sim.stats.shotsHit,
      projectiles: v.sim.projectiles.length,
      effects: {
        particles: v.effects.particles.length,
        activeRings: v.effects.rings.filter((r) => r.active).length,
        rings: v.effects.rings.filter((r) => r.active).map((r) => ({ vis: r.mesh.visible, delay: +r.delay.toFixed(2), life: +r.life.toFixed(2), scale: +r.mesh.scale.x.toFixed(1), op: +r.material.opacity.toFixed(2), x: +r.mesh.position.x.toFixed(0), z: +r.mesh.position.z.toFixed(0) })),
        flashes: v.effects.flashes.filter((f) => f.active).map((f) => ({ vis: f.sprite.visible, life: +f.life.toFixed(2), scale: +f.sprite.scale.x.toFixed(1), op: +f.material.opacity.toFixed(2), y: +f.sprite.position.y.toFixed(1) })),
        beams: v.effects.beams.filter((b) => b.active).length,
        debris: v.effects.debris.filter((d) => d.active).length,
        waypoints: v.effects.waypoints.filter((w) => w.active).length,
        particleSample: v.effects.particles.slice(0, 5).map((p) => ({ x: +p.x.toFixed(1), y: +p.y.toFixed(1), z: +p.z.toFixed(1), life: +p.life.toFixed(2) })),
      },
      outcome: v.sim.outcome,
    };
  });
  report.checks.battle = battle;
  if (battle.shots <= 0 || battle.hits <= 0) throw new Error('Weapons did not fire/hit during live battle');
  await page.screenshot({ path: path.join(OUT, 'verify-battle.png') });
  report.screenshots.battle = path.join(OUT, 'verify-battle.png');
  await page.evaluate(() => { window.__VF3D.state.paused = false; });

  // Finish the engagement quickly and verify the outcome UI.
  await page.evaluate(() => window.__VF3D.advance(360));
  await new Promise((resolve) => setTimeout(resolve, 700));
  const outcome = await page.evaluate(() => {
    const v = window.__VF3D;
    return {
      outcome: v.sim.outcome,
      hidden: document.getElementById('outcome').classList.contains('hidden'),
      title: document.getElementById('outcomeTitle').textContent,
      stats: {
        time: document.getElementById('statTime').textContent,
        lost: document.getElementById('statLost').textContent,
        kills: document.getElementById('statKills').textContent,
        damage: document.getElementById('statDamage').textContent,
      },
    };
  });
  report.checks.outcome = outcome;
  if (!outcome.outcome || outcome.hidden) throw new Error('Battle did not reach an outcome with overlay');
  await page.screenshot({ path: path.join(OUT, 'verify-outcome.png') });
  report.screenshots.outcome = path.join(OUT, 'verify-outcome.png');

  // Restart from the outcome overlay.
  await page.click('#againBtn');
  await new Promise((resolve) => setTimeout(resolve, 250));
  const restarted = await page.evaluate(() => {
    const v = window.__VF3D;
    return {
      time: v.sim.time,
      alive: [v.sim.aliveCount(0), v.sim.aliveCount(1)],
      outcome: v.sim.outcome,
      hidden: document.getElementById('outcome').classList.contains('hidden'),
      selected: v.state.selectedIds.size,
    };
  });
  report.checks.restart = restarted;
  if (restarted.alive[0] !== 12 || restarted.alive[1] !== 12 || restarted.outcome !== null || !restarted.hidden) {
    throw new Error('Restart did not reset battle state');
  }

  report.pageErrors = pageErrors;
  report.consoleErrors = consoleErrors;
  report.failedRequests = failedRequests;
  if (pageErrors.length || consoleErrors.length || failedRequests.length) {
    throw new Error(`Browser errors: page=${pageErrors.length} console=${consoleErrors.length} requests=${failedRequests.length}`);
  }
} catch (error) {
  report.errors.push(String(error && error.stack ? error.stack : error));
  report.pageErrors = pageErrors;
  report.consoleErrors = consoleErrors;
  report.failedRequests = failedRequests;
  try {
    const pages = await browser.pages();
    if (pages[0]) await pages[0].screenshot({ path: path.join(OUT, 'verify-failure.png') });
  } catch {}
  process.exitCode = 1;
} finally {
  fs.writeFileSync(path.join(OUT, 'verify-report.json'), JSON.stringify(report, null, 2));
  if (!browserClosed) await browser.close();
  server.close();
}

console.log(JSON.stringify(report, null, 2));
