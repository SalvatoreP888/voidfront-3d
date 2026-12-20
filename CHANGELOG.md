# Changelog

All notable changes to Voidfront 3D are recorded here.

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
