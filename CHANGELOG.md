# Changelog

All notable changes to Voidfront 3D are recorded here.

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
