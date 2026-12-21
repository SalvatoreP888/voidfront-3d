# Voidfront 3D

A stylized low-poly **three-system space war**, rebuilt from scratch with **Three.js**. **Sol** and the **Nidus Expanse** are the two homeworlds; **Alpha Centauri** is the constant battlefield. Armadas from both home systems warp in through their own flank gates, trade long-range fire across open space, and keep feeding reserve convoys in until a line breaks. Every engagement shifts the Alpha front on a tug-of-war meter that never ends.

**Play online:** https://salvatorep888.github.io/voidfront-3d/

![The constant battlefield war map](docs/war-map.png)

![Armadas warping in from Sol and Nidus](docs/warp-in.png)

![Massive long-range battle at Alpha Centauri](docs/battle.png)

## The Constant Battlefield

The game opens on the **three-system theater** — a live 3D orrery above three system cards.

| System | Role | Strongholds | Feeds |
| --- | --- | --- | --- |
| **Sol** — System 01 | Aegis Homeworld | 6 — Gaia Shield, Lunar Forge, Venus Relay, Mars Bastion, Ceres Citadel, Sol Transit Gate | War convoys → Alpha Centauri |
| **Alpha Centauri** — System 02 | **The Constant Battlefield** | 3 — Centauri West Gate, Centauri Concord, Centauri East Gate | Both corridors converge here |
| **Nidus Expanse** — System 03 | Crimson Homeworld | 7 — Outer Nidus Gate, Chitin Foundry, Maw Relay, Brood Cradle, Cinder Yard, Hive Spire, Rift Relay | War convoys → Alpha Centauri |

There is only one place to fight: **Alpha Centauri**. Sol and Nidus are homeworlds, not capturable objectives — the map shows their convoy streams and persistent warp corridors pouring inward (`SOL → ALPHA CENTAURI ← NIDUS`). In 3D, Alpha carries split cyan/Crimson war arcs, roving flak flashes and eight clashing pickets, while both home systems stay in their home colours.

- **Every battle moves the front:** an Aegis victory adds `+12` Aegis momentum; a defeat adds `+12` Crimson momentum; a draw moves nothing. Momentum runs from 0–100% and caps at ±100.
- **No ownership flips, no war ending:** Alpha is `PERPETUAL WAR` and stays the only `WARP INTO ALPHA CENTAURI →` target after every result. `RESET WAR` clears momentum, battles and the ledger.
- **Saved progress:** momentum, battle count, wins/losses and the last 14 engagements live in `localStorage` under `voidfront3d.war.v2`.

![Alpha after an engagement](docs/war-after.png)

## The Battle System

- **Warp-in from both home systems:** each deployment opens with the Sol armada emerging from the left flank gate and the Crimson armada emerging from the right. Every ship follows a curved warp corridor from off-screen → flank rift aperture → its formation slot, stretched into a warp streak, then settling in. The two rifts are permanent for the whole battle, pulsing whenever a fresh convoy arrives.
- **Opening armada — 40 capitals per side:** 5 **Sovereigns**, 10 **Bulwarks** and 25 **Lancers**, plus a 160-craft decorative strike-craft screen per fleet. Warping ships cannot move, fire or be targeted; lancers arrive first, capitals last.
- **Five reserve convoys per side:** whenever a fleet thins to 33 / 26 / 19 / 12 / 6 living ships, an 8-ship convoy (1 Sovereign, 2 Bulwarks, 5 Lancers) warps in from that side's home corridor. A maximum battle fields **80 capitals and 160 escorts per side — 160 capitals and 320 escorts on screen**.
- **Long-range gunnery:** Lancer range 1,000, Bulwark 1,400, Sovereign 1,900 world units. Front lines open fire while 700+ units apart, and the fleets fight from stand-off distance across a wide central kill zone rather than closing to a brawl.
- **Slow, weighty pace:** first lancers arrive around 2.1 s and start firing around 2.9 s; capitals and cruisers are still warping in while the first shots cross. A full uncommanded engagement runs roughly **6–8 minutes** at 1×. Speed 2× is available.

### Roster

| Class | Role | Hull | Speed | Range | Weapon |
| --- | --- | --- | --- | --- | --- |
| **Lancer** | Frigate | 380 | 52 | 1,000 | Pulse Repeater — rapid twin long-range bolts |
| **Bulwark** | Cruiser | 1,100 | 34 | 1,400 | Plasma Battery — heavy long-range shells |
| **Sovereign** | Dreadnought | 2,600 | 26 | 1,900 | Spinal Lance — instant trans-system beam |

Initial fleet: **33,500 capital hull per side**; each reserve convoy adds **6,700** hull (up to 67,000 per side). Ship models are scaled for hierarchy — Lancers read as sleek picket craft, Bulwarks as broad cruisers, and Sovereigns as huge hero dreadnoughts.

### Battle backdrop

Alpha Centauri is a cold violet system with a swollen faceted ringed giant in the upper-right sky, a tilted ring, atmosphere halo, moon, star shell, nebula washes, drifting asteroids, dust and binary sun glints. The giant sits out of the firing corridor so both fleets stay readable against deep space.

![Opening formation](docs/opening.png)

![Reserve convoy warping in](docs/reinforce.png)

## Controls

| Input | Action |
| --- | --- |
| **War map:** `WARP INTO ALPHA CENTAURI →` | Deploy; both armadas warp in from Sol and Nidus |
| **War map:** drag / wheel | Orbit / zoom the three-system orrery |
| **Left-click** friendly ship | Select / inspect it |
| **Shift + left-click** friendly ship | Add / remove from task group |
| **Left-click** enemy ship | Inspect its hull, class and armament |
| **Right-click** open space | Move the task group in formation |
| **Right-click** enemy ship | Focus fire that target |
| **Left-drag / wheel** | Orbit / zoom |
| **Middle-drag**, **WASD** or **arrows** | Pan |
| **WAR MAP** button | Return to the theater (abandons the current battle) |
| **Space** | Pause / resume |
| **E** | Select all surviving ships |
| **1 / 2** | Simulation speed 1× / 2× |
| **R** | Restart this battle with a fresh run seed |
| **Esc** | Clear selection |

![After-action report](docs/outcome.png)

<p><img src="docs/mobile.png" alt="Phone-width theater layout" width="300"></p>

## Under the hood

### Simulation (`src/sim.js`)

Pure deterministic fixed-step logic (1/60 s) with no DOM, Three.js, or wall-clock dependencies.

- Constants: `VISUAL_SCALE = 14`, `SPACE_RADIUS = 2400`, `MAX_SHIP_RADIUS = 2050`, `WARP_ENTRY = ±1280`, `REINFORCE_ENTRY = ±1580`.
- **Roster:** 40 ships per side — 5 Sovereigns, 10 Bulwarks, 25 Lancers — with 40 unique names each. Physical radii 105 / 58 / 46.
- **Warp:** each ship stores `spawnX/Z`, `gateX/Z`, `formationX/Z`, `warp` and `warpTotal`. While `warp > 0` it follows a quadratic Bézier through its flank gate (world x = ±1030) and stays frozen for movement, targeting, separation and fire. Arrival emits `warpArrive`; escorts only appear around arrived anchors.
- **Reserve convoys:** thresholds `[33, 26, 19, 12, 6]`, five waves of eight (`1 Sovereign + 2 Bulwarks + 5 Lancers`) spawned from off-screen behind the fleet and flown through the same gate. Ids keep incrementing; `stats.initial` / `stats.reinforcements` track totals (40 → 80 per side).
- **Combat:** nearest-enemy acquisition, stand-off positioning at `0.8 × range`, strafing, separation, lead-predicted projectiles, instant Spinal Lance beams, focus fire, damage/kill bookkeeping, point-blank fallback and outcome resolution.

### War state (`src/war.js`, `src/warUi.js`)

Pure three-system state: `SYSTEMS`, `LANES`, `OWNERS`, `createWarState`, `normalizeWarState`, `warSummary`, `frontLine() === 'alpha'`, `applyBattleResult(war, 'alpha', result)`, `serializeWarState` / `hydrateWarState`, `resetWarState`. `applyBattleResult` throws for any system other than Alpha. `warUi.js` renders the header, momentum meter, homeworld/battlefield cards, convoy tags, ledger and reset button.

### Stage (`src/stage.js`)

WebGL2 renderer with ACES tone mapping and restrained bloom (strength 0.2, radius 0.4, threshold 0.86), no shadow maps.

- **Theater:** orbitable 3D orrery across Sol → Alpha → Nidus; faceted suns (Alpha binary), four planets per system, 16 orbiting stronghold ring-stations (6/3/7), eight clashing Alpha pickets vs four elsewhere, four gate pylons, inward-pointing convoy arrows on both warp corridors, split Cyan/Crimson Alpha war arcs, six roving flak flashes and live label textures (`SYSTEM 01 · AEGIS HOMEWORLD`, `SYSTEM 02 · CONSTANT BATTLEFIELD`, `SYSTEM 03 · CRIMSON HOMEWORLD`). Camera `(0, 760, 1350)` → `(0, 0, -20)`, view offset 75/900.
- **Battle:** camera home `(0, 1180, 1530)` → origin, intro fly-in from `(0, 2100, 2700)` over 2.35 s, view offset 0/900. Deep-space backdrop: faceted gas giant at `(1450, -700, -2550)`, radius 950, three bands of baked terminator lighting, thin tilted rings, halo, moon, 3,200-star shell, layered nebula sprites, 520 dust points, 170 far asteroids and binary sun glints.

### Instanced fleet, FX and escorts

- **`src/fleetView.js`** bakes one merged model per class/team into instanced role meshes (`hull`, `plate`, `dark`, `accent`, `glow`) plus instanced engine plumes and cores: capacities 12 / 24 / 56 per team. Class model scale ×1.24 / ×1.48 / ×1.98 (Lancer / Bulwark / Sovereign). Also instanced: selection markers (160), target reticle, billboard health bars (240, culled when the ship leaves the viewport). Projectiles are four instanced buckets (`team × pulse/plasma`) of 420 spindle bolts + additive glow billboards, with per-shot length/thickness/altitude variation. Ships have depth-sorted altitude lift, banking and warp-stretch trails.
- **`src/effects.js`** — pooled particles (1,900), rings (44), beams (12), debris (64), flashes (30) and fireballs (36, clustered additive chunks per kill); persistent instanced arrival portals (72 slots); two permanent animated flank rifts with rotating arcs at world ±1030, height 105; waypoints; layered shockwaves. Effects live in a group scaled by `VISUAL_SCALE`.
- **`src/swarm.js`** — 160 visual-only instanced escorts per side orbiting their arrived anchors; two draw calls total, never simulated or targetable.

### Main (`src/main.js`)

Theater/battle state machine, `localStorage` persistence, fixed-step loop, input, pan/OrbitControls, and QA handle `window.__VF3D` (`sim`, `war`, `warState`, `state`, `stage`, `fleetView`, `swarm`, `effects`, `hud`, `startBattle`, `returnToTheater`, `resetWar`, `advance(seconds)`, `projectShip`, `pickShipAt`, etc.). `advance()` fast-forwards the sim and ages FX in lockstep for deterministic QA.

```
src/
  war.js          constant-battlefield data, momentum rules, v2 codec
  warUi.js        momentum meter, homeworld/battlefield cards, reset
  sim.js          deterministic 40v40 simulation, Bézier warp corridors, 5 reserve convoys
  stage.js        renderer, 3D theater orrery, Alpha battle sky, cameras
  models.js       procedural low-poly ship builders
  fleetView.js    instanced fleet/projectiles, markers, health bars
  effects.js      clustered explosions, shocks, persistent rifts, portals
  swarm.js        instanced 160-per-side escort screens
  hud.js          HUD, selection card, after-action report with momentum
  main.js         campaign flow, input, camera, loop, QA API
test/
  sim.test.js     roster, long-range first shots, gate warps, determinism, commands, reserves, bounds
  war.test.js     constant-battlefield rules, momentum caps, serialization
```

## Development

Requires Node **20.19+** (developed on Node 26) and npm.

```bash
npm install
npm run dev        # dev server
npm test           # 12 pure tests: simulation + war rules (node --test)
npm run build      # production bundle -> dist/
npm run preview    # serve dist locally
npm run verify     # built bundle + headless Chrome end-to-end QA (needs Chrome)
```

`npm run verify` serves `dist/`, launches headless Chrome, and checks:

- **Theater:** three cards (SOL / ALPHA CENTAURI / NIDUS EXPANSE), badges Aegis Homeworld / Perpetual War / Crimson Homeworld, one deploy button (`WARP INTO ALPHA CENTAURI`), 6/3/7 strongholds, inward convoy copy, momentum meter, 3D systems with Alpha battle arcs/flashes and inward corridors, WebGL2, instanced pools, zero console errors.
- **Warp-in:** deploys into Alpha, verifies all 80 ships are mid-warp at 1.5 s and straddle their flank gates (ships on both sides of ±1030), both persistent rifts open, zero shots fired, 40/40 counters, warp copy and 60+ instanced meshes.
- **Arrival:** advances to 4.4 s, checks all ships arrived, 40v40, `FLEET ENGAGEMENT`, first salvos already in flight at long range, 6 fleet buckets + 4 projectile buckets + 2 swarm meshes, and live frame-loop progress.
- **Controls:** real mouse select Sovereign, Shift-click Bulwark task group, right-click focus fire, Select All 40 + right-click move order.
- **Combat:** advances to a live explosion frame with fireballs, debris, rings and particles; captures `battle`.
- **Reserve convoys:** waits for a convoy, verifies wave size 8, initial 48, 8 ships warping, rifts open and `REINFORCEMENTS` toast naming Sol/Nidus.
- **Outcome and theater:** fast-forwards to after-action report, checks title, momentum delta ±12, front meter text, five waves / 160 total ships; returns to map, checks Alpha stays `PERPETUAL WAR` + `ALPHA FRONT · …`, reloads to verify persistence, resets war, restarts battle from topbar, returns via WAR MAP, and validates the 390×844 compact layout.

Screenshots and `_scratch/verify-report.json` land in `_scratch/`.

## Determinism

`Simulation(seed)` uses a 32-bit `mulberry32` stream for jitter, damage variance and cooldown rolls. Ship ids, formation slots, warp-gate paths, reserve thresholds and orders are fixed. A fixed 1/60 s step keeps tests and replays stable. Rendering, FX, escort motion and the theater orrery use separate visual PRNGs and clocks and never feed back into the simulation.

## Automation

- `npm test` — **12 tests**: 8 simulation tests (40-ship roster, long-range first shots, warp through flank gates, determinism, commands, full five-convoy battle, damage/clamping, helpers) and 4 war tests (constant battlefield layout, momentum tug-of-war, caps/Alpha-only, serialization/tamper handling).
- `npm run verify` — the headless-Chrome end-to-end run above.
- `.github/workflows/pages.yml` — on every push to `main`: install, test, build, upload `dist/`, deploy to GitHub Pages.

## License

[MIT](LICENSE) © 2026 Salvatore Pistorio
