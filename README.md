# Voidfront 2 · 0.6.1

[Play Voidfront 2 on GitHub Pages](https://salvatorep888.github.io/voidfront-3d/) · [Fleet guide (PDF)](docs/playtest/armada-field-guide.pdf) · [Read the gate-to-battle playtest](PLAYTEST.md)

Voidfront 2 is a single-player, three-dimensional fleet warfare sandbox. Stage both fleets, watch the autonomous captains fight, and take command of either side at any time. Three.js renders the game in a browser with WebGL 2. The packaged **Voidfront-2.html** contains the game, models, maps, fonts, and audio. Open it directly in a current browser with WebAssembly. Hardware-accelerated WebGL 2 gives the best results. If WebGL is unavailable, the game draws the same 3D scene in software with simpler lighting and effects. The game runs offline.

![Fleets crossing Alpha Centauri in normal space](docs/playtest/approach.jpg)

## Watch the fleets meet

Choose **Three-system war → Launch war**. Each side starts with 8,192 ships. There are exactly two warp routes, **Sol → West Gate** and **Nidus → East Gate**. Both gates are in Alpha Centauri, 576,000 units apart. A ship reaches its gate at idle thrust, clears the ring in a launch lane, then turns for its post. Every sector, supply depot and far gate must be reached in normal space.

The first shot on the default seed takes **22 minutes 40 seconds at 30×** on hardware keeping up with the clock. Press **U** to ride a flagship and watch its remaining distance. Press **2** to watch both lines fan out. **J** runs a time lapse of the same crossing on the system chart. Press **J** again to stop early. Playback returns to the Director at the first shot.

- **4** opens the Fleet register. Pick a ship by class or name to ride with it. **Compare sizes** puts two hulls on the same scale. Drag either to turn both, or choose Side, Top, Bow or Quarter. On a phone, open **Battle menu → Fleet register**.
- **I** follows a fighter flight. Press it again to switch sides. The **Select flight** button shows a hull bar for each fighter. White marks the leader. A lost pilot leaves an empty bar. The brackets mark the leader’s current target. Each flight has up to eight fighters. The leader sets the course, wingmen share targets and the outside pair covers crossing ships. When the leader goes down a surviving pilot takes over.
- **U** cycles through the named flagships on both sides. Each commands a different wing. **Z** takes you to its deck.
- **V** returns to the Director. During the crossing, **X** changes the shot. After first fire, **N** moves to another active battle. **2** shows the whole system and **B** lets you dispatch a relief force.

The stock war starts with 12,286 fighters and 10 flagships. A Kite has 34 hull points and a quarter of its former radius. A Sovereign has a radius over 150 times the Kite's. Close passes, launch decks, fighter attack runs and broadside views all follow ships fighting in the simulation. Open the register while the war is running to see remaining hulls and command ships lost.

Each wing starts with up to 96 ships. Fighters screen the line, cruisers and other gunships hold their stations, and heavier vessels travel behind. Captains pull damaged ships back. **Balanced** holds gunnery range, **Aggressive** closes and **Defensive** leaves a wider gap. Try **15×** for the opening salvos.

## Watch in cinema

Choose **Three-system war → Watch in cinema** for the automatic camera and original adaptive score. The Director starts with the flagship above Earth, crosses to the opposing fleet in the Nidus Expanse and rides through the jump to Alpha Centauri. Close shots follow actual ships, incoming rounds, shield reactions and hull breakups. In a longer war, the Director can follow a reserve flight back into the system. The camera stays on an active sector between a broadside and its deck view. The shot order changes during a long battle, with priority given to moving fronts. Victory gets a final orbit around a surviving ship.

- **L** switches between the war interface and cinema. Move the pointer or tap to show playback controls. **Space** freezes the battle, even in the middle of a flyby. **Escape** returns to the normal camera controls and your previous speed.
- **Dynamic speed** varies the pace with the shot and caps the Centauri approach at 30×. **Steady speed** holds the 30× target. **Reduced camera effects** disables banking, shake, speed changes and the automatic deck and torpedo views.
- Once the first shots are fired, pick a sector from the cinema controls or press **N** for the next engagement. **X** changes the shot, even while paused. **V** lets the Director visit any front again. You can also press **L** from a sector view to follow that battle.
- **Z** puts the camera above a ship’s deck. Press **C** to change to an exterior chase or press **C** again to return to the deck. **H** hides the interface without changing the playback speed.
- **K** saves a high-resolution PNG with the interface removed. In cinema, **Shift + R** plays and records up to 60 seconds. Press it again, pause or leave cinema to finish and download. The save icon downloads your last clip again during this session. Recording requires browser support for canvas capture and MediaRecorder. The clip uses the device’s live frame rate up to 30 fps, crops to the picture and saves WebM or MP4. Enable sound before recording for a stereo mix. Only the game canvas and game audio are captured. There is no microphone or screen sharing.

## Fight the Centauri War

Choose **Three-system war → Launch war**. The default war starts with 8,192 ships on each side. The starting strength buttons range from 2,048 to 250,000 ships total. **Edit rosters** opens Fleet studio, where you can set unequal forces and mix in your own designs.

### Choose a fleet mix for each side

Try **Fighter swarm** against **Carrier groups** to watch the fighter screen take on fresh flights from the opposing carriers. Choose **Battle line** on both sides for a sustained exchange between heavy ships. Equal headcounts can have very different firepower.

The table gives starting numbers when both sides select the same mix at 16,384 ships. Each choice leaves ten named flagships in the opening fleets.

| Fleet mix | Fighters | Carriers | Battleships |
| --- | ---: | ---: | ---: |
| Combined arms | 12,286 | 130 | 262 |
| Fighter swarm | 14,612 | 80 | 98 |
| Carrier groups | 11,962 | 392 | 162 |
| Battle line | 10,646 | 98 | 818 |

Use **Edit rosters** for individual ship counts. Changing the mix reassigns stock ships only. Changing the starting strength scales each fleet to half of the chosen total and keeps at least one of every custom design you fielded.

### Follow the moving front

1. **Muster.** Sol gathers its forces at the blue shipyards. Nidus Expanse assembles the orange fleet. Director visits both systems and follows a real command ship through the jump. Press **M** to see ships in transit, losses, scores and the next waves. **Ride jump** follows a ship crossing the interstellar lane.
2. **Deploy.** Every departure from a home system ends at its own Centauri gate. Ships in transit cannot fire, take hits or capture territory. A manual order given before arrival sets the destination for the normal-space leg. Captains brake as they reach their battle stations.
3. **Read the line.** Press **2**. The line bends from Proxima Watch in the north to Farpoint Array in the south. The nine contested sectors span 393,600 units. Each station stays put as the fighting moves. Flashes indicate recent weapon fire. Diamonds show station ownership. The blue and orange strips show local ship counts as a proportion of all ships on station. Click a sector to follow its battle, press **N** for another active fight or click a contact on the radar. Select a stronghold on the bottom strip to look at the station itself. The war keeps running across all three systems.
4. **Commit a reserve.** Click a faction at the top. Change doctrine, launch early to the home fleet’s gate, deploy reserves or assign a priority objective. A priority redirects roughly a third of that fleet's wings and leaves screens elsewhere. To send a particular wing, select one of its ships and click **Reinforce**. Choose **Automatic** there to release a pinned wing.
5. **Cut supply.** Aster and Thalassa serve Sol. Caelum and Borealis serve Nidus. Holding the station that supplies a flank improves shield and energy recharge there by 20%. Even with Concord and both enemy depots captured, reserves must still sail from their own gate. Watch for detached raiders and incoming escorts high above the ecliptic.
6. **Win.** Hold your own gate to take Concord, then Concord to capture the far gate. Hold both gates and Concord together for five mission minutes (10 seconds at 30×), or eliminate the opposing force. At 24:00:00 on the mission clock, points decide. Every 30 mission seconds, Concord earns three points and every other site earns one. Surviving ships break a tie.

The front responds to ships physically present, their remaining hull and shielding, and each side's doctrine. On the local radar and the dispatch preview, **Pressure** shows how much of that combined strength belongs to each side. A group of damaged ships can outnumber the enemy and still lose ground. An incoming wing only exerts pressure after it arrives. A flagship on station increases its fleet’s local pressure by 12%. More flagships in the same sector give the same bonus. Captains cruise between sectors and slow for local combat. Every two simulation seconds, commanders can move some of their uncommitted wings from quiet or secure sectors to threats and openings. A flank can push deep into enemy territory while a depleted center falls back.

For a repeatable matchup, start at 2,048 ships with seed 52814. Watch the default fleets, then restart and set the Terran Aegis doctrine to **Defensive** before the jump. Compare the results in Battle records.

Each reserve wave adds 12% of starting strength, rounded up, and musters at the same home shipyards. Waves arrive at the yards every 480 simulation seconds (four mission hours), or earlier on command or when the side has no ships left. On final approach a working bay can launch a flight of up to eight fighters. Watch them accelerate in staggered pairs along the deck. For unusually dense carrier rosters the war also caps total fighter launches per side. These additional ships can take the active count above the starting strength.

### Dispatch a relief force

Open **Command map** with **B**. Choose a side, then drag from a station to a destination or select both from the lists. The preview shows the number of ships leaving and staying, the route, and the estimated arrival time on the mission clock. Direct flights take the shortest route. High orbit or Low orbit sends the wings over or under the front. **Send & follow** rides with the leader. Switch to the deck with **Z**.

**Join front** returns a wing to fleet command after it arrives. **Hold station** keeps it at the destination until you release it. Orders are recorded at the moment you send them. Opening the command map pauses the clock. The map shows active orders and the three latest completed dispatches. For a contested destination, the arrival message compares your side’s pressure when you gave the order with its pressure when the wings reached the line. Press **Y** to find the same report on the timeline. If a leader is destroyed during **Send & follow**, the camera can transfer to the new leader.

### Protect your flagships

A flagship on station adds 12% to local pressure. The bonus applies once per faction per sector. Use **4** to check a ship’s condition and follow it. A healthy fighter screen protects the gun line. After a scouting pass, wings can launch coordinated torpedo runs when fighters make up 60% or less of the opposing force in a sector. Bombers favor an exposed command ship, and nearby interceptors switch to the incoming bombers. The torpedoes travel through space before they hit. Use **Shift + I** to order a flight onto an attacker, or send a fresh wing with **B** before the screen thins.

### Replay a breakthrough

Press **Y** during a war, or choose **Battle timeline** from the report after the war. Move the slider or select an event to see where the line was, which sectors were firing and how many ships each side had left. The chart stores one sample per simulation second plus the current state. The map shows a sample of the ships in large battles.

Choose an engagement and **Watch from here** to replay the orders in cinema. Select an event with a play icon for **Watch strike** or **Watch loss**. The camera follows the bomber and its target, or the last six seconds of a flagship’s life. Selecting **Replay** beside a lost flagship in the register opens its timeline event.

**Take command** opens a paused fleet view at that time and discards later orders. Save first to keep the original branch. The game rebuilds the full simulation from its seed and commands, so long wars at high ship counts can take time to rewind. Cancel returns to the original battle.

## Controls

| Control                  | Action                                                                  |
| ------------------------ | ----------------------------------------------------------------------- |
| 1, 2, 3                  | View Sol, Alpha Centauri or Nidus Expanse                               |
| 4                        | Browse the Fleet register and ride with a live ship                     |
| I, U                     | Alternate fighter flights or cycle named flagships                      |
| Shift + I                | Select the surviving flight of the current fighter                      |
| M                        | Open or close the war map                                               |
| B, Y                     | Open the command map or battle timeline                                 |
| N                        | Follow the next active battle                                           |
| R                        | Toggle the front radar                                                  |
| O                        | Visit a planet or star, then cycle through the bodies in this system    |
| T                        | Switch war tracers between Adaptive, Sparse and Off                     |
| P                        | Show frame rate, actual mission speed, ships in view and tracer count   |
| Space                    | Pause and resume                                                        |
| J                        | Start or cancel the time lapse to first contact                          |
| F, V                     | Fleet view or Director                                                  |
| C, Z                     | Chase or ride the deck of a selected ship or camera subject             |
| L, X                     | Toggle cinema or cut to another shot                                    |
| K, Shift + R             | Save a clean PNG or start and stop a cinema clip                        |
| G, H                     | Toggle tactical labels or hide the interface                            |
| Drag                     | Orbit the current focus                                                 |
| Right drag or Shift-drag | Pan in the camera plane                                                 |
| Wheel, pinch, + or −     | Zoom                                                                    |
| W A S D, Q E             | In free flight, move horizontally or descend and climb                  |
| Click, Shift-click       | Select a ship, or add and remove ships on that side                     |
| Double-click             | Follow the selected ship                                                |
| Right-click              | Send a selected group to a waypoint or attack an enemy                  |
| Escape                   | Cancel an order, clear a selection, exit cinema or open the battle menu |

A selected ship shows its target and how many of its working guns can reach it. If you order a priority attack, the game reports when the target is destroyed. If the ship you are following is lost, the camera frames the breakup and widens to the local engagement. Drag, zoom or steer to interrupt the move.

Use **Flight** on a fighter to select up to eight pilots for a single move, hold or attack order. **Wing** selects the larger task group. **Reinforce** always dispatches the entire wing. **Move** exposes an altitude slider. Choose the height and click a destination. In a war these waypoints apply at Alpha Centauri. Large groups form up in separate slots and at multiple heights around the waypoint. **Hold** before the jump holds position after emergence. **Systems** shows the ship's remaining components, offers a 3D damage cutaway and sets a weapons, drive, reactor or shield priority for the next targeted attack. **Auto** releases manual orders.

Touch controls include orbit, pinch zoom, camera buttons, the war map and tap-to-order movement or targeting. Tap or move the pointer to reveal the return control in cinema mode. The keyboard shortcut V always selects Director. D also selects Director when the camera is outside free flight.

One simulation second represents 30 seconds on the mission clock. The selector targets 1×, 10×, 15×, 30×, 60×, 120× or 240× mission speed. At 30×, the simulation targets one simulation second per real second. A full war can last up to 24:00:00 on the mission clock, or 48 minutes at 30×. Slow down during close passes with the playback selector. If the device cannot keep up, the simulation takes longer to play through.

## Build and fly a ship

Use **Shipyard** to refit a stock ship or begin with a bare bridge. Install components along paths connected to the fixed bridge by cell edges. Each valid ship needs a reactor, a drive and a weapon.

- In **3D editor**, select a fitting tool, rotate the model by dragging, and click a socket to fit a component. Right-click to remove a part or choose Erase. The back arrow undoes a fitting. **Fit hull** applies the changes to the draft and enables its modular exterior. Closing the editor discards the pending edits.
- **Class model** uses the external model assigned to that faction and class. **Modular** builds the actual close-up ship from your component positions. **Test flight** stages a duel against the same class. **Save** makes the design available under **Fleet studio → Add shipyard design**.
- **Export GLB** in the editor writes a portable model for Blender or the Asset library. **Export** in the main Shipyard writes the playable design as JSON. A GLB holds the appearance. JSON retains the equipment and stats.

Fleet studio supports 26 factions, ten classes, three formations, three doctrines and up to 20 custom designs per side. Wars accept 1–125,000 starting ships per side. The separate skirmishes accept 1–512 per side. Save and export complete setups from Fleet studio.

## Replace the art and sound

Run `npm run export:ships` to collect all 20 warship designs as individual GLBs with a ship directory and engine positions. The optional [Blender export](assets/README.md#export-the-two-fleets) provides linked editing and actual-scale scenes. [See all twenty models in Blender](docs/playtest/shipyard.jpg).

Open **Asset library** from the main menu. Choose the type and slot, orbit the model or audition the sound, and use **Save copy**, **Replace** or **Reset**. In battle the library is read-only. You can also drag a file onto the slot's preview from your desktop. Changes are stored in this browser's IndexedDB, with an 8 MiB limit per replacement. No files are uploaded.

| Slot                            | Accepted replacement                                                                                                                                                                                    |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hull, asteroid, gate or station | Static uncompressed binary glTF 2.0, triangle meshes, embedded materials and up to one shared color texture. At most 300,000 vertices. +X forward, +Y up. Bow rotation adjusts the import in 90° steps. |
| Planet, stellar or cloud map    | 2:1 equirectangular JPEG, PNG or WebP, up to 4096 pixels wide                                                                                                                                           |
| Skybox                          | 2048 × 2048 JPEG, PNG or WebP for one of six cube faces                                                                                                                                                 |
| Burst                           | Square, transparent 4 × 4 explosion atlas                                                                                                                                                               |
| Audio                           | WAV, Ogg or MP3 sound effect from 25 ms to 20 seconds                                                                                                                                                   |

For a permanent change, see [the authoring guide](assets/README.md). The original capital ships, modular fittings and stations are made for Voidfront. The game also uses free assets from Kenney, Solar System Scope, Charlie and StumpyStrust. [Credits and licenses](assets/licenses/README.md) include source links and attribution requirements.

Settings provide separate master, engine and travel, combat, score and interface volume levels. Sound starts after user input. The game mixes 19 local effects using Web Audio, including stereo flybys, distance filtering, jump and impact layers and dynamic compression. The original Web Audio score uses synthesized strings, horns, percussion and mallets. It shifts with deployment, jump, combat and the result. Set **Adaptive score** to zero to keep only sound effects.

## Skirmishes, saves and replays

Six standalone encounters cover elimination, flagship hunting and conquest. **The long siege** has 21 local strongholds on three fronts. Select a group and press **Sail** to send it to a friendly stronghold with normal engines. Ships can fight along the route. Losing drives, power or the destination cancels the order. Reinforcements enter at their own rear edge. In Conquest, reach 850 points or eliminate the enemy. **Grand armada** starts 1,024 ships in one sector.

Use **Battle menu → Save battle**. Resume opens a paused match. One manual snapshot, saved designs, fleet setups, asset replacements, settings and up to 20 completed results live in the browser profile. Large war snapshots use IndexedDB with typed arrays and the pending shot queue. **Battle records** replays the seed and orders. Issue a different order to take over. Use the same browser profile and origin between sessions. Local file storage rules vary by browser.

Saved wars from v0.2 through v0.6.0 can resume. In-progress v0.6.0 voyages keep their coordinates and adopt the new speed limits. The timeline begins at the point you resume. Legacy matches cannot rewind because the older movement rules differ. Replaying a seed uses the current combat rules and can produce a different result from a previous version. The original Voidfront save format is separate.

## Performance

A 20 Hz war simulation with a Rust kernel compiled to WebAssembly tracks each ship's 3D position and velocity, wing, flight leader, launch deck, targeting, damage, drives, module health and weapon schedule. Spatial indexing bounds the target search. In large battles the browser can draw and respond to input between groups of ships. When the display is slow, the game also works through elapsed simulation time between frames. Pausing or changing speed clears the backlog after any tick already in progress. In open space, crews adjust their course twice a second while all positions advance at 20 Hz. Proximity, orders and damage restore tactical steering. The time lapse to first contact runs the same simulation independently of the display frame rate. Skirmishes use a separate 60 Hz simulation with swept projectile checks and direct hull contact. The two modes share the camera, materials, audio, editor and WebGL renderer.

Nearby ships use instanced 3D models. Middle distances use simpler hulls. Very distant ships use individual lights, with stable distance and density sampling to limit overdraw in close shots. Salvos, debris and effects have independent rendering budgets. These choices keep drawing cost bounded while the simulation resolves all ships and impacts. Solar distances, velocities, sizes and jump routes are compressed for play.

**Tracer density** only affects presentation. At close range, the renderer shows at most one projectile per side in each screen tile, with priority for the selected or followed ship. Sparse uses larger tiles and samples fewer rounds. Trails shorten as shells pass the camera. The system view suppresses gun tracers. The system view shows small position lights on a sample of wings. Turning tracers off still lets you see shield hits, fires and explosions.

Press **P** or turn on **Settings → Performance meter** to check speed on your device. The meter counts animation frames, actual mission seconds per second and individual ships in the camera frustum. Overlapping vessels can occlude one another.

Automatic graphics measure frame rate over short time intervals and adapt resolution and detail. Performance uses lighter geometry and sky rendering. High favors full resolution and denser effects. Select High before the first launch for multisampling on software WebGL. Pausing resolves a sharper frame after the camera settles. Presets from 65,536 through 250,000 are stress tests. These can run well below the requested speed, especially as the first salvos land. On slower hardware start with 2,048 or 8,192 ships. A WebGL 2 capable browser with hardware acceleration is recommended.

In a complete simulation-only run of seed 52814 with 250,000 starting ships, Alpha Centauri peaked at **281,734** active ships including carrier launches. Nine main sectors were fighting simultaneously across 393,600 units. The run reached 14 simultaneous exchanges when counting the gates and supply depots as well. All four supply stations saw action. These are simulation counts. The live meter reports graphics performance separately.

## Develop and verify

Use Node.js 24 and npm. The models and WebAssembly module are checked in. Only the JavaScript dependencies are needed for a normal build.

```sh
npm ci
npm run build
npm test
npm run lint
npm run format:check
CHROME_BIN=/usr/bin/chromium npm run test:browser
CHROME_BIN=/usr/bin/chromium npm run test:scale
npm run measure:spacing -- 16384
BENCHMARK_JSON=run.json npm run benchmark -- 250000 2880
npm start
```

The distributable is `dist/Voidfront-2.html`. The development server binds to loopback port 3000 or the port in `PORT`. Refresh after a successful automatic rebuild. Browser tests exercise the controls using a local server, disable networking between navigations and write screenshots under ignored `evidence/`. The offline check supplies just the packaged HTML from memory with Chromium already offline. It launches, saves and resumes a war while rejecting all other HTTP requests. Set `CHROME_BIN` if Chromium lives elsewhere. Tests use headless Chromium with SwiftShader. The optional **test:scale** is a high-memory test of the 250,000 preset, command map, timeline and a full save and reload. The touch tests exercise portrait and landscape controls, wing selection, dragging and pinch zoom in WebGL and software. The clip test uses the WebM encoder in Chromium. The playback test simulates a stalled display and checks step counts, interruption at 240×, pause and resuming at 1×.

For changes in `native/`, install Rust with `rustup target add wasm32-unknown-unknown`, run `npm run build:physics` and rebuild the game. The build compiles `native/lib.rs` with rustc and embeds the result in `src/simulation/kernel.js`. Commit the regenerated module with changes to the Rust source. The generator uses no Cargo dependencies.

The spacing check measures distances in three dimensions 28 seconds after the first whole second at or after first fire. It tracks fighters relative to their leaders, spacing between warships, engagement ranges, firing speeds and survivors from the original fleets. For a comparison with another checkout, pass its path after the starting strength. See [the playtest](PLAYTEST.md) for the sample rules and results.

The benchmark runs the simulation without rendering and accepts an optional second argument limiting simulated seconds. Set `BENCHMARK_JSON=run.json` for a report including peak traffic, changes in the line, wing transfers and the number of locations exchanging fire. The benchmark counts an exchange when living ships on both sides have fired within the last 1.4 simulation seconds in a sector. The HUD marks a recent battle for two seconds after either side fires. To produce a frame-by-frame gameplay clip with sound, install FFmpeg and run the following commands.

```sh
WIDTH=1440 FPS=24 SECONDS_TO_RECORD=150 npm run record -- --cinema --compact
SHIPS=250000 FPS=24 SECONDS_TO_RECORD=16 npm run record -- --contact --tour --compact
WIDTH=1600 FPS=10 SECONDS_TO_RECORD=90 npm run record -- --overview --compact
```

Use `--cinema` for the automatic Director with letterboxing, captions and short fades. Omit `--compact` for a high-bitrate master. Use `--contact` to begin at first fire. For a HUD demonstration, omit `--cinema` and use `--tour` for manual camera changes. The full tour accelerates the fleet overview to 120× and returns to 30× for a raid at Caelum Harbor. The separate `--overview` time-lapse keeps Alpha Centauri in frame for the whole war, with the game at 120× and the recording played at double speed. The recording tool drives the packaged HTML at a fixed animation interval and schedules its sound sources on an OfflineAudioContext. The output MP4, frame files, raw stereo data and timestamps are under `evidence/record-*`. Recording speed depends on the GPU. Encoded frame rate is independent of real-time performance.

## Code guide

| Path                                                                      | Responsibility                                                                                            |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `src/simulation/theater.js`, `war.js`                                     | Three systems, bases, deployment, jump phases, 3D navigation, combat, control and victory                 |
| `native/` and `src/simulation/engine.js`                                  | 3D navigation, transit, spatial grid, flight, weapons, impacts, visibility and batch scheduling           |
| `src/simulation/operations.js`, `src/command.js`                          | Wing orders, route planning, escort camera and dispatch controls                                          |
| `src/simulation/journal.js`, `src/timeline.js`                            | History, deterministic rewind and branching                                                               |
| `src/render/director.js`, `src/cinema.js`, `src/clip.js`                  | Shot selection, playback controls, victory orbit and recording                                            |
| `src/simulation/fronts.js`, `src/simulation/formation.js`                 | Ranks, wing assignments, local pressure, advances and redeployment                                        |
| `src/front-map.js`, `src/render/fire-control.js`                          | Radar, projected front and screen-space projectile limits                                                 |
| `src/catalog.js`, `src/battle.js`                                         | Factions, equipment, validation and the skirmish simulation                                               |
| `src/view.js`, `src/render/`                                              | Three.js renderer, camera, shader materials, models, planets, effects, detail levels and modular assembly |
| `src/main.js`, `src/shipwatch.js`, `src/theater-ui.js`, `src/workshop.js` | Controls, fleet register, war map, orders, hangar, cutaway, editing and export                            |
| `src/assets.js`, `src/library.js`, `src/audio.js`, `src/score.js`         | Local asset overrides, previews and positional sound                                                      |
| `build.js`, `tools/assets.js`, `tools/ships.mjs`, `tools/worlds.mjs`      | Offline packaging, model and planet generation                                                            |
