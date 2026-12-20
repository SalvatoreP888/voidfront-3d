# Voidfront 3D

A stylized low-poly **tabletop fleet skirmish** built from scratch with **Three.js** — the 3D reimagining of Voidfront. Eight ships a side, real-time cannon fire, spinal lances, focus fire, move orders and a full 3D holo-table.

**Play online:** https://salvatorep888.github.io/voidfront-3d/

![Voidfront 3D opening tableau](docs/opening.png)

![Voidfront 3D mid-battle](docs/battle.png)

## Play

You command **Task Force Aegis** against **Hostile Fleet Crimson**. Both sides deploy the same eight-ship roster; the difference is your orders.

| Input | Action |
| --- | --- |
| **Left-click** friendly ship | Select it |
| **Shift + left-click** friendly ship | Add / remove from task group |
| **Left-click** enemy ship | Inspect its hull, class and armament |
| **Right-click** open tabletop | Move the task group in formation |
| **Right-click** enemy ship | Focus fire that target |
| **Left-drag / wheel** | Orbit / zoom |
| **Middle-drag**, **WASD** or **arrows** | Pan |
| **Space** | Pause / resume |
| **E** | Select all surviving ships |
| **1 / 2** | Simulation speed 1× / 2× |
| **R** | Restart with a fresh run seed |
| **Esc** | Clear selection |

The engagement is live from the moment the camera settles. Ships auto-acquire the nearest enemy, close to weapon range and strafe; explicit move and focus orders override that until they are carried out or the target is destroyed. First fleet to zero ships loses.

### Roster

| Class | Role | Hull | Speed | Range | Weapon |
| --- | --- | --- | --- | --- | --- |
| **Lancer** | Frigate | 95 | 19 | 25 | Pulse Repeater — rapid twin bolts |
| **Bulwark** | Cruiser | 235 | 12.5 | 33 | Plasma Battery — heavy shells |
| **Sovereign** | Dreadnought | 540 | 7.2 | 46 | Spinal Lance — instant beam |

Each fleet fields 1 Sovereign, 3 Bulwarks and 4 Lancers.

## Under the hood

- **Simulation** (`src/sim.js`) — pure, deterministic fixed-step logic (1/60 s). Seeded PRNG, no DOM, no Three.js, no wall clock. Same seed + same orders = same battle. Unit-tested with Node's built-in test runner.
- **Rendering** (`src/stage.js`, `src/models.js`, `src/fleetView.js`, `src/effects.js`) — Three.js 0.187 with ACES tone mapping, PCF soft shadows, a procedural 2048px holo-table texture, seeded starfield, ringed planet and moon, nebula washes, low-poly procedural ships, additive engine plumes, bloom via `EffectComposer` + `UnrealBloomPass`, segmented selection brackets, a corner-bracket target reticle, moving turrets, recoil, billboard health bars, pooled tracers, beams, faceted fireballs, shockwaves, debris and sparks.
- **HUD** (`src/hud.js`, `index.html`, `src/style.css`) — DOM overlay: fleet hull cards, engagement clock, selection/task-group card, move/focus toast feedback, pause/speed/restart controls, outcome report.
- **Build** — Vite 8 with relative base so the same `dist/` works at any GitHub Pages path.

```
src/
  sim.js          deterministic simulation, unit roster, commands
  stage.js        renderer, camera, lighting, table, backdrop, bloom
  models.js       procedural low-poly ship builders (shared geometry/materials)
  fleetView.js    ship views, plumes, turrets, selection markers, bars, tracers
  effects.js      particles, flashes, fireballs, shockwaves, debris, waypoints
  hud.js          DOM HUD binding and outcome modal
  main.js         input, camera controls, fixed-step loop, debug/QA surface
test/
  sim.test.js     determinism, commands, combat, outcome, bounds
scripts/
  verify.mjs      headless Chrome end-to-end smoke + screenshots + gameplay QA
```

## Development

Requires Node **20.19+** (developed on Node 26) and npm.

```bash
npm install
npm run dev        # local Vite server
npm test           # simulation unit tests (node --test)
npm run build      # production bundle -> dist/
npm run preview    # serve dist locally
npm run verify     # built bundle + headless Chrome end-to-end QA (needs Chrome)
```

`npm run verify` serves `dist/`, launches headless Chrome (set `CHROME_BIN` to override the default Windows path), checks WebGL boot, sim progress, real mouse selection, Shift-click grouping, right-click focus fire and move orders, toast feedback, live VFX, outcome overlay and restart, with zero page/console errors. Screenshots and `verify-report.json` land in `_scratch/`.

The page exposes a small `window.__VF3D` handle for QA and debugging (sim, stage, fleet view, effects, HUD, projections, commands, `advance(seconds)`).

## Determinism

`Simulation(seed)` uses a 32-bit `mulberry32` stream for fire jitter, projectile damage/lead variance and cooldown jitter. Ship ids, spawn slots, command formation offsets and resolution order are fixed. A fixed 1/60 s step with `dt` clamped to 0.05 s keeps tests and replays stable. Rendering effects use a separate visual PRNG and never feed back into the simulation.

## Automation

- `npm test` — 6 simulation unit tests covering fleet setup, seed determinism, move/focus commands, full battle to outcome, damage bookkeeping and bounds, and helpers.
- `scripts/verify.mjs` — end-to-end verification of 16 ships, 8+8, WebGL 2, scene mesh count, frame/time progress, UI selection card, task group, focus fire, move orders, toast, weapons fired/hit, live particles/rings, outcome modal, restart reset and zero browser errors.
- `.github/workflows/pages.yml` — on every push to `main`: install, run unit tests, build, upload `dist/` and deploy to GitHub Pages.

## License

[MIT](LICENSE) © 2026 Salvatore Pistorio
