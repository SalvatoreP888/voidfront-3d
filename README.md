# Voidfront 3D

A stylized low-poly **three-system space war**, rebuilt from scratch with **Three.js**. The full theater — **Sol**, **Alpha Centauri** and the **Nidus Expanse** — is live in 3D. Pick a system, and both fleets **warp in** with 24 capital ships and two reserve waves a side; win the battle to plant the Aegis flag, lose it and Crimson takes the system. Take all three to win the war.

**Play online:** https://salvatorep888.github.io/voidfront-3d/

![Voidfront 3D war map](docs/war-map.png)

![Both fleets warping in](docs/warp-in.png)

![Massive fleet battle](docs/battle.png)

## The War for the Frontier

The game opens on the **three-system theater** — a live 3D orrery above three system cards.

| System | Strongholds | Starts as | Theme |
| --- | --- | --- | --- |
| **Sol** — Aegis Homestead | 6 — Gaia Shield, Lunar Forge, Venus Relay, Mars Bastion, Ceres Citadel, Sol Transit Gate | Aegis | Bright blue/gold home space |
| **Alpha Centauri** — Frontier Crossroads | 3 — Centauri West Gate, Centauri Concord, Centauri East Gate | Contested | Pale violet contested giant |
| **Nidus Expanse** — Crimson Stronghold | 7 — Outer Nidus Gate, Chitin Foundry, Maw Relay, Brood Cradle, Cinder Yard, Hive Spire, Rift Relay | Crimson | Ember/crimson giant |

Warp corridors link **Sol ↔ Alpha Centauri ↔ Nidus Expanse** (no direct Sol–Nidus lane), and the map shows each system's ownership, stronghold count, fleet pickets, gate pylons, convoy traffic and a highlighted **front line**. The war map is orbitable with drag and wheel.

- **Pick any system and deploy** — `WARP FLEET TO …` starts a battle in that system.
- **Win** → that system flips to **Aegis Control**.
- **Lose** → that system flips to **Crimson War Hold** (including contested Alpha).
- **All three Aegis** → war won. **All three Crimson** → war lost. `RESET WAR` starts the campaign over.
- Progress is saved in `localStorage` and restored on reload.

![War map after capturing Alpha Centauri](docs/war-after.png)

## The Battle System

Every deployment opens with both fleets arriving from their own warp rift:

- **Warp-in cinematic (about 3.5 s):** giant cyan and Crimson warp rifts open at the fleet edges, per-ship portals collapse around the formation, and ships stretch in and materialize — lancers first, cruisers next, dreadnoughts last. Warping ships cannot move, fire or be targeted. Escort screens appear once their anchors arrive.
- **24 capitals per side:** 4 **Sovereigns**, 8 **Bulwarks**, 12 **Lancers**, plus a 60-craft decorative strike-craft screen per fleet.
- **Reserve waves:** when a fleet is down to 18 ships its first 6-ship reserve wave warps in at its flank (1 Sovereign, 2 Bulwarks, 3 Lancers); a second wave arrives at 10 ships. A maximum battle fields 36 ships a side (72 total).
- **Real combat:** auto target acquisition, slow approach and strafing, focus fire, projectile travel and hits, spinal-lance beams, explosions, debris, death, fleet hull tracking and a full after-action report.
- **Slow, weighty pace:** first lancers make contact around 8–10 seconds; a full uncommanded battle runs roughly **4.5–6 minutes** at 1× (seed `24301`: Aegis victory at 04:37). 2× speed is available.

### Roster

| Class | Role | Hull | Speed | Range | Weapon |
| --- | --- | --- | --- | --- | --- |
| **Lancer** | Frigate | 380 | 40 | 200 | Pulse Repeater — rapid twin bolts |
| **Bulwark** | Cruiser | 1,100 | 27 | 264 | Plasma Battery — heavy shells |
| **Sovereign** | Dreadnought | 2,600 | 20 | 368 | Spinal Lance — instant long-range beam |

Each fleet starts with 23,760 total capital hull per 24-ship line; each 6-ship reserve wave adds 5,940 more hull.

### Three battle themes

![Nidus Expanse theme](docs/theme-nidus.png)

![Sol theme](docs/theme-sol.png)

- **Sol:** bright azure gas giant, gold-white suns, teal/gold nebulas, warm key light.
- **Alpha Centauri:** lavender/violet giant, orange primary and cyan-white companion stars, violet/amber nebula wash.
- **Nidus Expanse:** crimson/ember giant, red sun, magenta/violet and red nebula layers.

## Controls

| Input | Action |
| --- | --- |
| **War map:** click `WARP FLEET TO …` | Deploy to that system; both fleets warp in |
| **War map:** drag / wheel | Orbit / zoom the three-system orrery |
| **Left-click** friendly ship | Select it |
| **Shift + left-click** friendly ship | Add / remove from task group |
| **Left-click** enemy ship | Inspect its hull, class and armament |
| **Right-click** open space | Move the task group in formation |
| **Right-click** enemy ship | Focus fire that target |
| **Left-drag / wheel** | Orbit / zoom |
| **Middle-drag**, **WASD** or **arrows** | Pan |
| **WAR MAP** button | Return to the theater (an unfinished battle is abandoned) |
| **Space** | Pause / resume |
| **E** | Select all surviving ships |
| **1 / 2** | Simulation speed 1× / 2× |
| **R** | Restart this battle with a fresh run seed |
| **Esc** | Clear selection |

![Reserve wave warping in](docs/reinforce.png)

![After-action report with campaign result](docs/outcome.png)

<p><img src="docs/mobile.png" alt="Phone-width war map layout" width="300"></p>

## Under the hood

- **Simulation** (`src/sim.js`) — pure deterministic fixed-step logic (1/60 s), no DOM/Three/wall clock. `VISUAL_SCALE = 8`, `SPACE_RADIUS = 820`, `MAX_SHIP_RADIUS = 790`. 48 initial ships (ids 1–48): 4 Sovereigns, 8 Bulwarks and 12 Lancers per side. Per-ship `warp` / `warpTotal` / `arrived` timers gate movement, targeting, separation and fire. Reserve waves are spawned deterministically from `wavesSent` thresholds `[18, 10]`; new ships join the id sequence and update `stats.initial` / `stats.reinforcements`.
- **War state** (`src/war.js`) — pure three-system state: `SYSTEMS`, `LANES`, owners (`aegis` / `crimson` / `neutral`), `createWarState`, `applyBattleResult`, `warSummary`, `frontLine`, `serializeWarState` / `hydrateWarState`, `resetWarState`. Stronghold lists mirror the original three-system theater (Sol 6, Alpha 3, Nidus 7). `src/warUi.js` renders the cards and war ledger.
- **Stage** (`src/stage.js`) — WebGL2, ACES, restrained bloom (strength 0.2, radius 0.4, threshold 0.86), no shadow maps. Two camera layouts: **theater** at `(0, 760, 1350)` looking at `(0, 0, -20)` with view offset 75/900; **battle** home at `(0, 980, 1100)` with offset 80/900 and an intro fly-in from `(0, 1640, 1860)`.
  - **Theater scene:** three animated 3D solar systems with faceted suns (Alpha is binary), four orbiting planets each, orbit rings, 16 actual stronghold ring-stations (6/3/7) orbiting at 190 local radius, four fleet-picket darts per system, dynamic ownership label textures and aura rings, four gate pylons, and two arched warp-corridor tubes with moving convoy arrows recolored by lane ownership. Systems vary in scale (0.94 / 0.86 / 1.06) and orbital tilt.
  - **Battle sky:** huge faceted gas giant (`IcosahedronGeometry(950, 3)`, baked per-face terminator lighting into vertex colours for each theme), thin tilted rings, atmosphere halo, moon, 3,200-star shell, layered nebula sprites, 520 dust points, 170-instance far asteroid belt, two sun-glow sprites. `applySystemTheme('sol' | 'alpha' | 'nidus')` swaps planet colour buffers, ring/halo/moon/nebula/lights/sun/star tints.
- **Models** (`src/models.js`) — procedural low-poly ships in compact local units (Lancer ~8, Bulwark ~12, Sovereign ~18 long) with shared geometry/material caches, team hulls, turrets, animated plumes and hit proxies.
- **Fleet view** (`src/fleetView.js`) — world roots scaled by 8; selection brackets, focus corner brackets, billboard health bars, pooled projectiles. While `ship.warp > 0` the hull is hidden until 45% of its warp timer, then stretches in and scales up; plumes, bars and markers stay hidden until arrival; escorts hide while their anchor is warping.
- **Warp & combat FX** (`src/effects.js`) — instanced fleet warp portals (72-slot vertical + floor rings), two giant animated warp rifts with rotating arc segments, pooled particles (1100), rings, beams, flashes, fireballs, specular debris, waypoint beacons and instanced warp tractor columns. Effects live in an 8× group so event coordinates are converted to local space before spawning.
- **Escorts** (`src/swarm.js`) — 60 visual-only instanced strike craft per side anchored around capitals (oriented around arrived anchors only); two draw calls, never simulated or targetable.
- **Main** (`src/main.js`) — theater/battle mode state machine, localStorage war persistence, fixed-step loop gated by mode, camera pan, QA handle `window.__VF3D` (`sim`, `war`, `warState`, `state`, `stage`, `fleetView`, `swarm`, `effects`, `hud`, `startBattle(id)`, `returnToTheater()`, `resetWar()`, `advance(seconds)`, etc.). `advance()` fast-forwards the sim and ages FX in lockstep for deterministic QA.

```
src/
  war.js          three-system theater data, ownership rules, persistence codec
  warUi.js        system cards, scoreboard, deploy/reset handlers
  sim.js          deterministic 48+24-ship simulation, warp timers, reserve waves
  stage.js        renderer, theater orrery, themed battle sky, camera modes
  models.js       procedural low-poly ship builders
  fleetView.js    hull views, warp materialization, markers, bars, projectiles
  effects.js      combat FX, instanced warp portals, giant warp rifts, waypoints
  swarm.js        instanced escort screens
  hud.js          battle HUD, selection card, outcome + campaign strip
  main.js         war campaign flow, input, camera, loop, QA API
test/
  sim.test.js     roster, warp-in, determinism, commands, reserve waves, bounds
  war.test.js     three-system ownership, captures, defeats, persistence codec
```

## Development

Requires Node **20.19+** (developed on Node 26) and npm.

```bash
npm install
npm run dev        # dev server
npm test           # 11 pure tests: simulation + war rules (node --test)
npm run build      # production bundle -> dist/
npm run preview    # serve dist locally
npm run verify     # built bundle + headless Chrome end-to-end QA (needs Chrome)
```

`npm run verify` serves `dist/`, launches headless Chrome, and checks:

- **War map entry:** 3 cards (SOL, ALPHA CENTAURI, NIDUS EXPANSE), initial owners Aegis/Contested/Crimson, 6/3/7 stronghold markers, 3D labels and systems, tally, WebGL2, 1,500+ scene meshes.
- **Warp-in:** click-deploy to Alpha Centauri → 48 ships / 24v24, warp timers running, 48 active portals, 2 active rifts, `WARPING IN` copy, zero shots fired, Alpha theme active.
- **Arrival:** after advance → all warped and arrived, 24v24 at 100% hull, `FLEET ENGAGEMENT`; real-time frame progress also sampled.
- **Controls:** real mouse select Sovereign, Shift-click Bulwark task group, right-click focus fire, Select All 24 + right-click open-space move order, matching toast/card text.
- **Massive combat:** advances to a live explosion, verifies shots/hits/particles/rings/fireballs and captures the battle shot.
- **Reserve waves:** waits for a reserve wave, verifies 30/30 totals, 6 reinforcements and active warp portals, captures reinforcement shot.
- **Outcome + campaign:** fast-forwards to after-action report; verifies result maps to Alpha ownership and campaign line; clicks `RETURN TO WAR MAP`, checks updated card/label/front line; reloads to check persistence; resets war; checks Sol battle theme, topbar restart and WAR MAP; phone-width layout check (390×844, labels hidden).
- Screenshots and `_scratch/verify-report.json` land in `_scratch/`; zero browser errors allowed.

## Determinism

`Simulation(seed)` uses a 32-bit `mulberry32` stream for jitter, damage/lead variance and cooldown rolls. Ship ids, formation slots, warp timers, reserve-wave thresholds and command offsets are fixed. A fixed 1/60 s step keeps tests and replays stable. Rendering, FX, escort motion and the theater orrery use separate visual PRNGs and clocks and never feed back into the simulation.

## Automation

- `npm test` — **11 tests**: 7 simulation tests (48-ship setup + warp timers, no firing while warping, seeded determinism, commands after arrival, full massive battle with both reserve waves and 72 ships, damage/clamping, helpers) and 4 war tests (initial ownership, capture/defeat transitions, war termination, serialization/tamper handling).
- `npm run verify` — the headless-Chrome end-to-end run above.
- `.github/workflows/pages.yml` — on every push to `main`: install, run tests, build, upload `dist/`, deploy to GitHub Pages.

## License

[MIT](LICENSE) © 2026 Salvatore Pistorio
