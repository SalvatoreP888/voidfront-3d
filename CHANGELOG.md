# Changelog

All notable changes to Voidfront 3D are recorded here.

## 0.5.0 — 2026-12-20

Huge Alpha Centauri solar system + far-off spawns.

- **Vast battlefield:** `SPACE_RADIUS` 2400 → **6400**, `MAX_SHIP_RADIUS` 2050 → **5800**; pan speed raised to 1200/s, camera zoom limit 10,000. Flank gates moved outward to ±1200 and enlarged (294-unit aperture).
- **Far spawns:** initial home entries moved from ±1280 → **±5200**; reserve convoy entries ±1580 → **±5000**. Ships make a long Bézier warp run from far outside the system through the flank gate into formation. Warp times raised to 5.4 s / 4.8 s / 4.2 s (Sovereign/Bulwark/Lancer) plus stagger, +0.9 s for reserves: all initial ships arrive around 5.8 s, first lancers fire around 5.0 s.
- **Huge system backdrop:** Alpha Centauri now reads as a full solar system — binary stars with faceted stellar cores and corona sprites, ringed teal ice giant, warm rocky inner world, outer moon, huge violet ringed gas giant (radius 1650 at `(3700,-1100,-6000)` with 4850 halo), three muted elliptical orbital lanes, a 210-rock instanced asteroid belt around the barycentre, 130 far-field asteroids, 4,200 stars, 620 dust motes and enlarged nebula washes.
- **Cinematic opening:** battle camera home moved to `(0, 1700, 2220)` with both flank gates fully in frame; intro now starts on a wide establishing shot `(0, 4900, 6350)` over 3.8 s with smoothstep easing, revealing the whole system and the armadas spawning far out before pushing into battle framing.
- **QA/docs:** tests updated for far entries, long warp periods, gate-thread straddle and 6400 bounds; `scripts/verify.mjs` pauses for deterministic far/mid warp checks (t=1.55 far out at ±3,000–4,000, t=3.6 straddling ±1200), arrival at 6.4 s, plus updated camera assertion. Docs refreshed (`system.png` wide establishing shot, new `warp-in.png`, `battle.png`, `reinforce.png`, `mobile.png`).

## 0.4.0 — 2026-12-20

The Constant Battlefield — massive scale refit.

- **Alpha Centauri is the permanent battlefield:** Sol and Nidus are fixed homeworlds. Alpha can never be captured or flip; every battle shifts a tug-of-war front by ±12 momentum (0–100% per side, ±100 cap), and the war never ends. Only `WARP INTO ALPHA CENTAURI` is deployable. `RESET WAR` clears momentum/ledger; state persists under `voidfront3d.war.v2`.
- **War map refit:** header momentum meter with split Aegis/Crimson front bar, homeworld cards with `WAR CONVOYS → ALPHA CENTAURI` flow tags, highlighted `PERPETUAL WAR` battlefield card with battle ledger and gradient CTA, inward corridor footer `SOL → ALPHA CENTAURI ← NIDUS`, updated per-system 3D labels, split Alpha war arcs + flak flashes + 8 clashing pickets, both convoy corridors pointing into Alpha.
- **Massive armadas:** roster expanded to **40 capitals per side** — 5 Sovereigns, 10 Bulwarks, 25 Lancers — with 160 instanced escorts per side. **Five reserve convoys per side**, 8 ships each (1S/2B/5L), warp in at 33/26/19/12/6 living ships: maximum 80 capitals + 160 escorts per side (160 capitals, 320 escorts total).
- **Long-range warfare:** weapon ranges raised to 1,000 / 1,400 / 1,900 world units (optimal 800/1,120/1,520), order radius and clamps expanded (`VISUAL_SCALE = 14`, `SPACE_RADIUS = 2400`, `MAX_SHIP_RADIUS = 2050`), movement speeds and projectile speeds tuned for stand-off fleet gunnery. First salvos open across a 700+ unit gap.
- **Warp-in from both home systems:** every ship now flies a quadratic Bézier warp corridor from off-screen home entry through its flank rift aperture (world x = ±1030) and fans into formation. Larger lower persistent rifts, per-ship warp stretch/wake, curved fan-out streams, lancers arriving first; five reinforcement convoys boost the home rift and stream through the same gate.
- **New scale hierarchy + rendering:** class model scales ×1.24 / ×1.48 / ×1.98; FleetView fully instanced (merged role meshes per class/team + instanced plumes/cores, capacities 12/24/56) with instanced selection markers, billboard health bars (viewport-culled), and four instanced 420-slot projectile buckets rendered as tapered additive spindle bolts with per-shot variation. Swarm raised to 160/side in two draw calls.
- **Combat/visual polish:** closer battle camera `(0, 1180, 1530)` with diagonal fleet echelon, gas giant moved up/out of the firing corridor to `(1450, -700, -2550)`, brighter copper/steel hulls with low emissive lift, layered clustered additive fire chunks + flash + shockwave explosions, larger debris, fewer/crisper colored tracers, larger persistent arrival portals for capitals only.
- **QA/docs:** 12 Node tests (40v40 and long-range firing, gate-thread warps, 5-wave/160-ship battle, constant-battlefield momentum caps and Alpha-only rule, codec). `scripts/verify.mjs` rewritten for the new flow and passing with 0 browser errors (theater → warp straddle → arrival → mouse select/group/focus/move → live explosion → reinforcement → outcome/momentum → after-map → reload persistence → reset → restart/back → mobile). Docs screenshots refreshed; old Sol/Nidus theme images removed.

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
