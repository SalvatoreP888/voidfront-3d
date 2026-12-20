# Voidfront 3D

A stylized low-poly **open-space fleet battle** built from scratch with **Three.js** — the 3D reimagining of Voidfront. Twelve capital-line ships a side, escort screens of tiny strike craft, a planet-scale backdrop, slow weighty maneuvering, and a full tactical HUD in real deep space.

**Play online:** https://salvatorep888.github.io/voidfront-3d/

![Voidfront 3D opening](docs/opening.png)

![Voidfront 3D fleet combat](docs/battle.png)

## Play

You command **Task Force Aegis** against **Hostile Fleet Crimson** in open space. Both sides deploy the same twelve-ship line plus decorative escort screens; the difference is your orders.

| Input | Action |
| --- | --- |
| **Left-click** friendly ship | Select it |
| **Shift + left-click** friendly ship | Add / remove from task group |
| **Left-click** enemy ship | Inspect its hull, class and armament |
| **Right-click** open space | Move the task group in formation |
| **Right-click** enemy ship | Focus fire that target |
| **Left-drag / wheel** | Orbit / zoom |
| **Middle-drag**, **WASD** or **arrows** | Pan |
| **Space** | Pause / resume |
| **E** | Select all surviving ships |
| **1 / 2** | Simulation speed 1× / 2× |
| **R** | Restart with a fresh run seed |
| **Esc** | Clear selection |

Ships auto-acquire the nearest enemy, close slowly to weapon range and strafe; explicit move and focus orders override that until carried out or the target is destroyed. First fleet to zero ships loses. A full 12-vs-12 engagement runs roughly **3–4 minutes** at 1× (2× speed is available) — capital ships take 15–20 seconds just to reach the firing line.

### Roster

Each fleet fields 2 Sovereigns, 4 Bulwarks and 6 Lancers (12 ships, 11,880 total hull). Both sides also have 36 tiny non-interactive strike-craft escorts for visual scale and fleet mass.

| Class | Role | Hull | Speed | Range | Weapon |
| --- | --- | --- | --- | --- | --- |
| **Lancer** | Frigate | 380 | 40 | 200 | Pulse Repeater — rapid twin bolts |
| **Bulwark** | Cruiser | 1,100 | 27 | 264 | Plasma Battery — heavy shells |
| **Sovereign** | Dreadnought | 2,600 | 20 | 368 | Spinal Lance — instant long-range beam |

### Scale and setting

- **Open space, not a board** — no tabletop, grid disc, rim, base rings or contact shadows. Ships float in a deep-space engagement volume roughly 1,500 world units across, with orbit, pan and zoom free to explore.
- **Planet-scale backdrop** — a huge faceted low-poly gas giant with tilted rings fills the right sky behind Crimson; a distant moon, layered nebula washes, parallax dust, an asteroid belt, 3,200 stars and drifting escort craft sell the scale.
- **Weighty pacing** — on-screen movement is roughly 4× slower than the original tabletop build; turrets track lazily, engine plumes and fires resolve slower, and battles run minutes instead of seconds.
- **Same low-poly art style** — flat-shaded procedural ships and planets, cyan Aegis vs rust/orange Crimson, crisp geometric HUD.

## Under the hood

- **Simulation** (`src/sim.js`) — pure, deterministic fixed-step logic (1/60 s). Seeded PRNG, no DOM, no Three.js, no wall clock. Same seed + same orders = same battle. 24 simulated ships (2 flagships + 4 cruisers + 6 frigates per side) at a `VISUAL_SCALE = 8` world multiplier; battle volume `SPACE_RADIUS = 820`, ship boundary `MAX_SHIP_RADIUS = 790`.
- **Rendering** (`src/stage.js`, `src/models.js`, `src/fleetView.js`, `src/effects.js`, `src/swarm.js`) — Three.js 0.187, ACES tone mapping, bloom via `EffectComposer` + `UnrealBloomPass`. Deep-space backdrop with gas giant, moon, nebulas, asteroid field and 3,200-star shell. Ships, effects and projectiles render inside uniformly `8×` scaled root groups so model geometry stays compact in local units. Segmented arc selection brackets, corner-bracket target reticles, pooled additive tracers with glow sprites, beam cylinders, faceted fireballs, shockwave rings, sparks, debris, move-order waypoint beacons with X-cross marker and vertical pin, plus `InstancedMesh` escort screens (2 draw calls).
- **HUD** (`src/hud.js`, `index.html`, `src/style.css`) — DOM overlay: fleet hull cards, engagement clock, selection/task-group card, move/focus toast feedback, pause/speed/restart controls, outcome report.
- **Build** — Vite 8 with relative base so the same `dist/` works at any GitHub Pages path.

```
src/
  sim.js          deterministic open-space simulation, roster, commands
  stage.js        renderer, space camera, deep-space backdrop, planet, bloom
  models.js       procedural low-poly ship builders (shared geometry/materials)
  fleetView.js    ship views, plumes, turrets, markers, bars, pooled tracers
  effects.js      particles, flashes, fireballs, shockwaves, debris, waypoints
  swarm.js        instanced visual-only escort screens around the fleets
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
npm run dev        # local dev server
npm test           # simulation unit tests (node --test)
npm run build      # production bundle -> dist/
npm run preview    # serve dist locally
npm run verify     # built bundle + headless Chrome end-to-end QA (needs Chrome)
```

`npm run verify` serves `dist/`, launches headless Chrome (set `CHROME_BIN` to override the default Windows path), checks WebGL boot, 24 ships / 12+12, sim progression, clean 100% opening, real mouse selection, Shift-click grouping, right-click focus fire and open-space move orders, toast feedback, live VFX on a frozen explosion frame, outcome after a full simulated battle (`advance(360)`), restart reset and zero page/console/request errors. Screenshots and `verify-report.json` land in `_scratch/`.

The page exposes a small `window.__VF3D` handle for QA and debugging (sim, stage, fleet view, swarm, effects, HUD, projections, commands, `advance(seconds)`).

## Determinism

`Simulation(seed)` uses a 32-bit `mulberry32` stream for fire jitter, damage/lead variance and cooldown jitter. Ship ids, spawn slots, command formation offsets and resolution order are fixed. A fixed 1/60 s step with `dt` clamped to 0.05 s keeps tests and replays stable. Rendering, effects and escort screens use separate visual PRNGs and never feed back into the simulation.

## Automation

- `npm test` — 6 simulation unit tests covering 12+12 roster, seed determinism, move/focus commands, full battle to outcome within six simulated minutes, damage bookkeeping and bounds, and helpers.
- `scripts/verify.mjs` — end-to-end verification of 24 ships (12+12), WebGL 2, scene mesh count, frame/time progress, HP bounds, UI selection card, task group, focus fire, open-space move orders, toast, live particles/rings, outcome modal, restart reset and zero browser errors.
- `.github/workflows/pages.yml` — on every push to `main`: install, run unit tests, build, upload `dist/` and deploy to GitHub Pages.

## License

[MIT](LICENSE) © 2026 Salvatore Pistorio
