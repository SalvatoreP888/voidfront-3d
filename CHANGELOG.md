# Changelog

All notable changes to Voidfront 3D are recorded here.

## 0.3.0 — 2026-12-20

Three-system war, warp-in armadas and reserve waves.

- **Full three-system theater:** a live 3D war map of **Sol**, **Alpha Centauri** and the **Nidus Expanse**, linked by warp corridors Sol ↔ Alpha ↔ Nidus. Each system has an animated orrery (sun / binary suns, four orbiting planets, orbit rings), its authentic stronghold count (6 / 3 / 7) as orbiting ring-stations, four fleet-picket darts, gate pylons, moving convoy arrows and ownership-tinted labels/auras. Systems vary in scale and orbital tilt.
- **War campaign:** systems start Aegis (Sol) / Contested (Alpha) / Crimson (Nidus). Win a battle to flip a system to Aegis; lose it and Crimson takes it. Holding all three wins the war; losing all three loses it. Front line highlight, tally, engagement ledger, reset war, and `localStorage` persistence across reloads.
- **War map UI:** three system cards with owners, descriptions, stronghold chips, corridor routes and owner-colored warp buttons; header tally and footer corridor/score/reset; dedicated phone layout with hidden map labels and scrollable cards.
- **Both fleets warp in:** each deployment opens with giant cyan/Crimson warp rifts, collapsing per-ship portals (instanced), and staged hull materialization (lancers first, dreadnoughts last). Warping ships are frozen, untargetable and cannot fire; escorts appear only once their anchors arrive.
- **Massive armadas:** roster doubled to **24 capitals per side** (4 Sovereigns, 8 Bulwarks, 12 Lancers) plus 60 decorative instanced escorts per side. Two 6-ship reserve waves per side (thresholds 18 and 10 ships alive) warp in at the flank, up to 36 ships / 72 total per battle. HUD shows `alive / total` including reserves.
- **Per-system battle themes:** Sol (bright azure/gold home space), Alpha Centauri (pale violet giant, orange + cyan binary suns), Nidus Expanse (crimson/ember giant, red sun). Planet colour buffers, rings, halo, moon, nebula washes, lights, sun glints and star tints swap per system.
- **HUD/flow:** WAR MAP button in battle, theater-specific clock copy (`WARPING IN` / `REINFORCEMENTS INBOUND` / `FLEET ENGAGEMENT`), reserve-wave toast, after-action campaign strip (captured/lost system, systems held, next front or theater result), `RETURN TO WAR MAP` primary + `REPLAY BATTLE` secondary, restart preserves campaign state.
- **QA:** 11 tests (7 sim + 4 war). `scripts/verify.mjs` rewritten for the full flow: war map → deploy Alpha → warp → arrival → real mouse select/group/focus/move → live explosion battle shot → reserve wave → outcome/campaign → return map → reload persistence → reset → Sol theme/restart/back → phone layout. Docs screenshots refreshed for war map, warp-in, opening, battle, reinforcement, outcome, war-after and both other themes.

## 0.2.0 — 2026-12-20

Open-space scale refit.

- Removed the tabletop holo-board, rim, grid disc, pylons and all base/contact rings. The battle now takes place in real open space with an orbitable free camera, an invisible order plane, and a planet-scale backdrop.
- Huge scale pass: world multiplied 8× (`VISUAL_SCALE = 8`), engagement volume ~1,500 world units across, 2 Sovereigns + 4 Bulwarks + 6 Lancers per side (24 simulated ships), plus 36 decorative instanced escort craft per fleet.
- New deep-space environment: giant faceted gas giant with baked terminator lighting and tilted rings behind Crimson, distant moon, teal/violet/ember nebula layers, faint galactic band, 3,200-star shell, drifting dust, far asteroid belt.
- Slower, weightier battle: lower speeds and turn rates, slower fire cadence and projectiles, higher hull pools; 12-vs-12 engagements run roughly 3.5–4 minutes at 1×. First volley arrives around 5–6 seconds; dreadnoughts lumber into range later.
- Diagonal fleet echelons with 180° rotational symmetry replace mirrored rows; Aegis fights over dark space while Crimson is silhouetted against the gas giant.
- Reworked move-order waypoint with X-cross floor marker and pin beacon; selection brackets brightened; lower health-bar anchoring; top-center and footer HUD text updated for open space; duplicate run tag removed.
- QA updated for 24 ships / 12+12, longer pacing, open-space order point selection, frozen explosion capture, `advance(360)` outcome, and 12-ship restart reset.

## 0.1.0 — 2026-12-20

First playable release.

- New from-scratch Three.js tabletop skirmish, separate from the legacy 2D Voidfront repository.
- Deterministic 1/60 s simulation: 8v8 fleets (Sovereign, Bulwark, Lancer), seeded procedural combat, auto-engage, strafing, separation, projectiles, instant spinal lance beams, focus fire, formation move orders and victory/defeat resolution.
- Low-poly 3D tabletop arena: procedural circular holo-grid, emissive rim arcs, stars, ringed planet, moon, nebula washes and pylons.
- Procedural low-poly ship models with team materials, twin/triple/quad engine plumes, animated turrets, recoil, banking and hover.
- Full combat FX: bloom post-processing, additive tracers with glow, thruster flicker, muzzle flashes, hit sparks, faceted fireballs, layered shockwaves, tumbling debris, floating health bars and move-order waypoint beacons.
- HUD: brand header, engagement clock, fleet hull cards, selection/task-group stats, outcome report, pause/speed/restart, select-all, hover/selection/command feedback and keyboard controls.
- QA: six Node simulation tests plus `scripts/verify.mjs` headless-Chrome end-to-end verification with screenshot capture.
- GitHub Pages deployment workflow.
