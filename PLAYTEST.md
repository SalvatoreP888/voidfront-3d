# Voidfront 2 playtest · 0.5.0

[Play the game](https://salvatorep888.github.io/voidfront-3d/) · [Illustrated report (PDF)](docs/playtest/voidfront-playtest.pdf) · [Controls and build instructions](README.md) · [Previous build](https://github.com/SalvatoreP888/voidfront-3d/tree/c96a2207233f5025145d3dcf78a03f023a6f7484)

**The best view of this war is along one battle line at 15×.** From Pelagos I could follow a blue ship, watch several batteries fire in sequence, then see the return fire hit the screen. From the whole system I could see the line bend, but I still needed the map to judge where to send help. The weakest part is understanding why one battle matters more than the eight others.

![Pelagos at 00:15:00 with both builds at the same camera distance. The new blue and orange lines hold a wider gap.](docs/playtest/pelagos.jpg)

## What happened while playing

I launched a three-system war, watched both fleets assemble and jump, took the camera off the Director, selected a ship in combat, issued wing orders, followed a relief flight, paused and looked back through the timeline. I also watched automatic cinema with sound, compared matched footage in two builds and tried the controls on phone-sized screens. These are observations from one tester using the game and repeatable browser runs. The counts below come from separate simulation runs.

| Severity | What I tried and saw                                                                                                                                            | Change and retest                                                                                                                                                                                                    |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Blocking | Launching on a browser without WebGL stopped at context creation.                                                                                               | A software renderer now uses the same positions, camera and ship meshes. I could launch, follow a ship and issue orders on that desktop. Lighting and effects are simpler.                                           |
| Critical | At 00:15:34 I sent a relief force from Concord to Janus, then pressed Space. The first click sent 292 ships. Space silently spent another 270 at the same tick. | Closed dialogs ignore pending clicks and release pointer focus. I repeated the sequence, saw one 297-ship order and watched the clock resume. A browser test checks the count.                                       |
| High     | Both sides ran through one another. Following an individual ship gave little sense of where the enemy was.                                                      | Wings form staggered ranks. Ships anticipate collisions, slow before firing, keep a gap and fall back when badly hit. Guns fire in sequence. Pelagos showed two distinct sides at the same camera distance and time. |
| High     | In chase view, Kite 06 disappeared over Concord. The view lingered in free flight on a planet with no explanation.                                              | The camera now names the loss, holds on the breakup, then widens to the local battle. I replayed the same destruction and checked that manual camera input interrupts the move.                                      |
| High     | I ordered Sovereign 01’s wing to attack Arrow 09. The wing lost ships, switched to Kite 58 and gave no clear signal that the original order had ended.          | Destroyed priority targets now get a notification. The inspector shows how many working guns are in range. A test covers saving and resuming during an attack.                                                       |
| Medium   | On a small screen, ship controls covered objectives and map labels crowded the line. On a laptop the relief buttons were easy to miss.                          | The phone controls move clear of the gates, map actions sit near the top and the compact command preview fits a 1280 × 720 viewport. I checked portrait, landscape, drag, tap and pinch in Chromium.                 |
| Medium   | The cut from Earth to another system was undermined by a second recognizable Earth. Overlapping impacts sounded like rapid clicks.                              | Pelagos, Keystone and Nidus have their own maps. Staggered batteries and a new mix make individual volleys easier to hear.                                                                                           |

## What changed on the line

Both runs use seed **52814**, the default fleets, Balanced doctrine and no player orders. The simulation advances 30 mission seconds per simulation second. At 00:15:00 both sides have made contact. Distances use 3D world coordinates, including ships outside the camera.

| Measurement · 16,384 starting ships                                            |         0.4.0 |      0.5.0 |
| ------------------------------------------------------------------------------ | ------------: | ---------: |
| First fire, simulation seconds                                                 |         21.05 |      22.35 |
| Ships sampled at 00:15:00                                                      |        13,639 |     14,895 |
| Median distance to closest ally                                                |           139 |        265 |
| Median distance to closest enemy                                               |           257 |        992 |
| Enemy closer than 300 units                                                    | 7,989 (58.6%) | 17 (0.11%) |
| Ally closer than 100 units                                                     | 3,652 (26.8%) |  8 (0.05%) |
| Median speed of ships firing, frigates and larger, units per simulation second |           617 |        128 |
| Starting ships alive at 00:22:30                                               |         8,928 |     11,510 |
| Starting ships alive at 00:30:00                                               |         5,496 |      9,136 |

The distance sample includes live ships less than 11,100 units from their assigned front and less than 2,700 from an enemy. Nearest neighbors are drawn from all live ships. The speed sample uses the same front radius, excludes fighters and bombers, and requires a live target within 3,000 units and fire within the preceding 1.4 simulation seconds. It includes 3,985 and 2,543 ships respectively. Survivor counts exclude later waves and carrier launches. These are two samples of the same scenario at the same clock times. Individual ships and the duration of contact differ between builds.

### Scale and movement

A complete default war reached nine main battles across 196,800 units, then 14 simultaneous exchanges including the supply stations and gates. Each side had to have fired locally within 1.4 simulation seconds to count. The Concord front moved up to 8,810 units toward Nidus while Lagrange moved up to 3,482 toward Sol during the war. The two gates are 288,000 units apart. At that zoom, even a substantial local advance looks small.

With 250,000 starting ships, the median distance to an enemy at 00:15:00 rose from **159 to 949**. The number within 300 units fell from 161,397 of 209,829 sampled ships (76.9%) to 402 of 229,943 (0.17%). In a complete 0.5.0 run, Alpha Centauri peaked at **251,526 active ships** including newly launched fighters. All four supply stations came under fire. The simulation took about five minutes to compute 210 simulation seconds on this shared machine without rendering. The browser stress test reached 251,022 ships in Alpha Centauri at 00:11:31, opened the command map, cinema and timeline, and restored the exact tick from a save. The highest presets are stress tests. For responsive camera work start at 2,048 or 8,192 ships on slower hardware.

### Sending help to Meridian

At **00:15:00** in the default war, Meridian had 449 blue ships against 1,137 orange. Pelagos, one sector away, had 1,388 blue against 712 orange. I compared the same war with and without sending help. The order at tick 1,800 was **Terran Aegis · Pelagos → Meridian · 3 wings · Direct · Join front**. It dispatched 291 ships.

| Mission clock | Without relief                                                      | With relief                                                            |
| ------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 00:15:36      | Meridian retreats                                                   | Relief arrives. Blue pressure at Meridian is up from 31% to 37%.       |
| 00:16:00      | Blue pressure at Meridian is 30%                                    | Blue pressure at Meridian is 42%                                       |
| 00:22:30      | Orange controls Meridian. Blue has advanced 2,596 units at Pelagos. | Meridian is still contested. Blue has advanced 2,064 units at Pelagos. |
| 00:25:00      | Orange controls Meridian                                            | Orange controls Meridian                                               |
| 01:45:00      | Blue wins 1,460 to 1,161                                            | Blue wins 1,461 to 1,097                                               |

The relief bought time, at the cost of momentum at Pelagos. I could see the arrival, but the game gave little feedback about its effect. Now the arrival message and timeline compare the ordering side’s pressure at dispatch and arrival. Other reinforcements, maneuvers and casualties also affect this reading.

### A decision worth trying

1. Launch a three-system war with **2,048 ships** and **seed 3000**. Leave both sides on Balanced. At ceasefire Terran Aegis lost **1,023 to 1,396**.
2. Start again with the same setup. Pause at muster, change Terran Aegis to **Defensive** and let the war run. In the simulation check, the order at tick zero changed the outcome to a Terran win, **1,574 to 1,222**. Later orders can change those numbers.
3. Compare the two timelines with **Y**. Use **N** to look at a local fight and **B** to inspect a contested destination. Pressure compares remaining hull and shields, distance to the line and doctrine. It changes as relief ships arrive. It does not predict the final score.

Across twelve 2,048-ship seeds Terran Aegis won five with Balanced and six with Defensive. This small check shows that a decision can change the result. It cannot establish overall faction balance.

## What still needs work

1. **Explaining a retreat.** Pressure and arrows tell me which way the line is moving. I still have to reconstruct the loss of a supply route or the diversion of an escort from the timeline. A concise cause tied to the affected sector would make the next order clearer.
2. **Staying with one story.** The Director keeps related shots together longer, but a cut to a different front can still interrupt a fight I care about. Selecting one sector in cinema helps. Picking one particular wing in a crowded moving formation remains fiddly.
3. **Showing scale at a distance.** The entire system is useful for orders. At that distance, depth and the speed of an advance are hard to judge. Try the sector camera before deciding how much fighting is happening. Performance on physical phones and discrete GPUs still needs testing.

## Reproduce the measurements

From the 0.5.0 checkout, with Node.js 24, install dependencies with `npm ci`. The second spacing argument can point at a clean older checkout. Use the same dependencies there if needed.

```sh
git worktree add --detach ../voidfront-baseline c96a220
npm run measure:spacing -- 16384 ../voidfront-baseline
npm run measure:spacing -- 16384
npm run measure:spacing -- 250000 ../voidfront-baseline
npm run measure:spacing -- 250000
BENCHMARK_JSON=war.json npm run benchmark -- 16384 210
BENCHMARK_JSON=stress.json npm run benchmark -- 250000 210
npm test
CHROME_BIN=/usr/bin/chromium npm run test:browser
CHROME_BIN=/usr/bin/chromium npm run test:scale
```

The map and combat tests are local to Chromium. WebGL tests use SwiftShader, and the software path is also tested with WebGL disabled. The paired footage follows each formation’s own center with the same camera angles, field of view and distance at matching times. The films use fixed frame intervals to show the intended motion. They do not measure live frame rate.
