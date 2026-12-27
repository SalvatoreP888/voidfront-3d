# Playing Voidfront 2 · 0.6.1

[Play the current build](https://salvatorep888.github.io/voidfront-3d/) · [Controls](README.md) · [Earlier playtest](https://github.com/SalvatoreP888/voidfront-3d/blob/16a1f0d57fdff70f209708f824a664063d6fbeca/PLAYTEST.md)

### Follow one ship from its yard

Launch a three-system war with 16,384 ships, Combined arms on both sides and seed 52814. Press **U** to stay with Sovereign, or again to follow Matriarch. The first ships arrive at 00:06:18 on the mission clock. They emerge in the plane of their own gate, move ahead under idle thrust, unfold their ranks and turn toward their orders. Watch the distance count down. **2** gives the full chart. **J** starts or stops a time lapse of that same journey.

The previous build accelerated ships out of the ring, then sent them toward battle at up to about 4,000 units per simulation second. A long plume made them look like they had jumped again. The new gate exit speed is 42. Formations sail at about 210 to 215 with a hard transit limit of 220, including during a diversion to the opposite gate. A fighter can accelerate locally in a dogfight or leave a moving flight deck. The only interstellar destinations are West Gate for Sol and East Gate for Nidus. Conquest now has a **Sail** order for friendly strongholds.

| Measured in the default war | 0.6.1 |
| --- | ---: |
| First fire, seconds from launch | 1,360.05 |
| First fire at the target 30× rate | 22 min 40 s |
| First fire on the mission clock | 11:20:01 |
| Ships in Centauri shortly after contact | 23,300 |
| Main sectors with exchanges | 9 of 9 |
| Main sectors exchanging fire at once, peak | 7 |
| Wings reassigned by fleet command, blue / orange | 159 / 156 |
| Points at the 24-hour ceasefire, blue / orange | 16,407 / 16,546 |

The result was close. At 2,048 ships on the same seed, Terran Aegis instead held all three strongholds at 23:11:00. Ordering Defensive before departure changed that outcome to a Xenohive win on points.

### How the crossing was checked

I watched both gate exits and the outward turn in Chromium. The first pass crowded ships together around the ring. I separated departure lanes and kept early-launch orders from compressing the queue. The system view now plots wing positions without long streaks. Captains wait for the main formation and incoming opposition before peeling away from a new sector.

The test in [passage.test.js](test/passage.test.js) samples every ship's 3D coordinates at every 50 ms step from muster to first fire in a 512-ship war. It checks the gate plane and aperture, departure side, travel limit, carrier position at local launch and both reinforcement waves. Other tests send manual orders to far gates and captured depots, resume mid-flight, and check for priority targets, carrier launches, weapons fire and pressure changes after arrival.

The measurements and timestamps below describe the previous release.

## Previous release · 0.6.0

[Play in the browser](https://salvatorep888.github.io/voidfront-3d/) · [Illustrated fleet guide](docs/playtest/armada-field-guide.pdf) · [Controls and build instructions](README.md) · [Previous playtest](https://github.com/SalvatoreP888/voidfront-3d/blob/7bfa40a69fc40528b857a4c48fddad13ef3cd098/PLAYTEST.md)

**Start a three-system war and let the Director stay with the first wave.** At about 00:29:15 on the war clock, two columns fan out on opposite sides of the stars. At 00:39:00 a pair of Kites is rolling off a Haven. The first gun fires at Concord just after 00:44:10. Slow to 15×, press **I** for the fighter screen and **U** to look back at the same war from a flagship. **J** advances through the crossing if you have already seen it.

![A Terran ship passes between the camera and Pelagos with a Hive line beyond the rings](docs/playtest/salvo.jpg)

## What got in the way

| Impact | How to see it | Change and retest |
| --- | --- | --- |
| High | Send reserves to an objective beyond Concord after taking a forward position. A late wave could emerge much closer to its destination than the first wave. | Each faction now has exactly one arrival gate. I tracked individual ships from both yards, ordered an early jump, changed objectives and sent ships to the far end. Everyone entered on the home side. Each subsequent move consumed flight time. |
| High | Watch a fighter from behind, then follow a capital. The old size ratio was only about 8 to 1. Both tended to shoot from similar distances. | The flagship is now about 154 fighter lengths. Fighters fly staggered attack passes, bank, regroup and take over if a leader dies. Median target range for fighters fell 48%. The gun line kept its range. |
| High | Zoom out from a model. The same few outlines used to stand in for different ship classes. | I checked the 20 default hulls in the register and at both intermediate detail levels. **4 → Compare sizes** shows actual scale, with a separate detail view when a model would be too small to identify. |
| Medium | After following a fighter, the group control selected the entire wing. The formation was hard to command directly. | **Shift + I** or **Select flight** now selects the surviving pilots. I issued orders, released the group and checked the leadership handoff. A blank bar marks a lost fighter. |
| Medium | Expanding the crossing made the old automatic camera linger on empty space. Tiny distant planets still cost as much geometry as close views. | The camera now rides actual convoys, fighter formations, carrier launches and flagships. In a wide WebGL test at 17 simulation seconds, reducing distant geometry took the scene from about 379,000 to 30,000 triangles with the same 13,248 ships in view. |
| Medium | Go to a gun-camera close-up as a fighter dies. The fighter could vanish just before its explosion. | A 28-unit cutoff hid the first flash on a ship only 16 units from the camera. Effects on the tracked ship now use its own hull size. The camera follows the fragments, then widens toward another pilot or the nearest exchange. |
| Medium | Pick a command ship loss from the timeline. A replay starting on the event can miss the attack. | **Watch loss** starts six simulation seconds before the loss. **Watch strike** starts 2.75 seconds before a bomber fires. I checked that both show the actual ships at the event and keep the original orders. |

![Kite and Sovereign at a common scale, with an enlarged view of the Kite](docs/playtest/comparison.jpg)

## Matched runs

Both runs started with 16,384 ships on seed 52814 and the default fleets and doctrines. The first shot is measured from muster. Positions come from the simulation, independent of camera angle and graphics quality. World units are game distances. At a sustained 30× each simulation second corresponds to 30 seconds on the war clock.

| Measurement | 0.5.0 | 0.6.0 |
| --- | ---: | ---: |
| Fighters at muster, both sides | 9,608 | 12,286 |
| Flagships at muster, both sides | 2 | 10 |
| Kite hull points | 237.5 | 34 |
| Kite length | 16.5 | 4.1 |
| Sovereign length | 139.4 | 634.3 |
| First fire, simulation seconds | 22.35 | 88.35 |
| Median fighter target range | 923.2 | 479.1 |
| Median warship target range | 1,271.3 | 1,272.2 |
| Median spacing to nearest allied warship | 301.9 | 315.7 |
| Median fighter distance from flight leader | No flights | 44.6 |

For the range and spacing measurements, round the first shot up to the next whole second and advance 28 more seconds. The two samples are at 51 and 117 seconds. Count ships near their assigned front. Target ranges use ships that fired in the preceding 1.4 seconds and still have a live target. There were 931 fighters and 1,069 larger warships in the new range sample. Bombers are excluded from both. Warship spacing uses the closest allied ship of frigate size or above. This avoids counting the tight gaps between wingmen as evidence that capital ships are bunching up.

![Separate routes from the two gates to the nine main fronts](docs/playtest/approach.jpg)

## Following a battle

The first exchanges spread from Concord to Pelagos and Haven, with the outermost battles starting later. In the new 16,384-ship run, all nine main sectors had both sides firing by 00:55:48. I could tell where reinforcements were going from the route arrows on **M**. The system camera was more useful for watching the distance close. The scope and **N** made it easier to find a fight once the lines met.

At this size the tiny pilots disappear into drive lights at system distance. The biggest difference in the close shots is how many of them fit alongside one capital. Use **Z** for a deck camera, **V** to go back to the automatic cuts, and **H** for a clean view. A tight camera can lose a fighter behind a ship. The flight view follows a surviving pilot after a loss.

## What the small ships do

![Kites running down a moving Haven’s flight deck](docs/playtest/deck-launch.jpg)

At 00:58:30 in the default war, 8,460 of 9,325 wingmen were within 90 units of their leader. Fighters had scored 2,214 kills. Both navies had already lost 6,652 fighters between them, against 19 bombers and no frigates or larger ships. All ten command ships were still afloat. Fighter losses matter because an exposed gun line invites a concentrated torpedo attack.

A Xenohive command ship, Devourer, came under torpedo attack at 02:03:55 and went down at 02:13:57. Watch the front after that loss. At the three-hour ceasefire the Aegis had 1,715 survivors against 2,091 Xenohive ships, yet won on control points, 2,071 to 1,742.

For a faster rewind, try 2,048 ships on the same seed. Let the simulation reach the final minutes. Press **Y** and pick the attack on Aurora, or open **4** and choose **Replay** next to Resolute to see the loss at Keystone. In a completed war, open **Battle timeline** on the report. The images below come from these two replays.

| Torpedo run on Aurora | Resolute breaks up at Keystone |
| --- | --- |
| ![A Venom closes on Aurora](docs/playtest/bomber.jpg) | ![The command ship separates into tumbling sections](docs/playtest/resolute.jpg) |

## Fleet choices

I ran all 16 pairings of the four fleet mixes with 2,048 starting ships on seed 52814. All nine main sectors saw both sides fire in every pairing. First fire fell between 86.85 and 89.70 simulation seconds. At 117 seconds, the median distance between a warship and its nearest allied warship ranged from 288 units with two battle lines to 443 with two fighter swarms. This check included every surviving frigate or larger ship in all three systems.

In both swaps of Fighter swarm against Battle line the heavy fleet won. A swarm fills the sky with pilots early, but the lighter ships struggle to finish a fortified line by themselves. With Carrier groups on both sides, 890 new fighters had launched from hangars by 120 seconds. I checked the position of every new pilot against its actual launch ship.

I repeated the mirror matches at 16,384 ships. With two battle lines, 818 battleships left the shipyards. At 117 seconds, the median spacing was 296 units and no allied pair of warships was closer than 100. The two carrier groups launched 7,112 extra fighters by 120 seconds. Two swarms sent 14,612 fighters from the home systems at muster.

I also ran the default Combined arms fleets to completion on seeds 52814, 14479, 67251, 128 and 908 at 2,048, 8,192 and 16,384 ships. Terran Aegis won eight of the fifteen, Xenohive seven. These are sample outcomes. A different doctrine, roster or player order can change the result.

## Quarter-million preset

![Centauri system view during the 250,000-ship browser test, with combat from Proxima Watch to Farpoint](docs/playtest/system.jpg)

## Verification

- I sampled the default Director camera every 0.15 simulation seconds until ceasefire, at 1440 × 810 and 390 × 844. The 90 shots covered 29 kinds of camera view. I found no tracked living ship outside the frame in the exterior views. This measures framing. Another hull can still briefly block the view.
- I reopened the [Blender project](assets/README.md#export-the-two-fleets), verified the sizes in both scenes and exported each of the 20 models individually. I checked the orientation, geometry, faction colors and emissive materials through the game’s GLB loader. I installed Kite and Matriarch in the asset library, reloaded the local game and restored the stock assets.
- Chromium runs covered offline launch, changing systems, riding the jump, zoom and orbit, the map and radar, targeting, ordering a wing, fighter controls, comparing models, saving, reloading and replay.
- A 100,000-ship browser run reached 120,316 ships in Centauri with carriers and reinforcements. I counted nine sectors occupied by both sides and restored the paused battle at its saved clock and strength.
- With the 250,000 preset in Chromium, I paused at 00:54:31 with **267,434** ships in Centauri. All nine main sectors contained both fleets. I checked the map, order preview, timeline and cinema, then saved and reloaded at exactly that clock and fleet strength.
- The separate 250,000 simulation ran to victory at 02:35:30. It peaked at **281,734** ships in Centauri at 00:51:13. The busiest moment had 14 simultaneous exchanges. Xenohive won by holding both gates and Concord for five mission minutes.
- I loaded a live 0.5.0 save on the expanded chart, resumed combat, saved again and reopened that second save. Legacy timelines start from the import. Replaying an old seed starts a new war under current rules.
- Phone-sized Chromium viewports covered touch orders, drag and pinch, portrait and landscape, and the software fallback with WebGL disabled. They do not establish performance on a physical phone.
- Chromium in this environment uses CPU graphics. Smooth real-time playback at the largest sizes depends on the device. **P** shows the achieved frame rate and mission speed. The largest presets are stress tests. Start at 16,384 or try 2,048 on a slower machine.

## Reproduce

```sh
npm ci
npm run build
npm run lint
npm run format:check
npm test
CHROME_BIN=/usr/bin/chromium npm run test:browser
CHROME_BIN=/usr/bin/chromium npm run test:scale
npm run measure:spacing -- 16384
npm run measure:spacing -- 16384 /path/to/v0.5.0
BENCHMARK_JSON=war.json npm run benchmark -- 250000 360
```

The benchmark counts real ships and recent fire, including combat away from the camera. It runs without a renderer. Screenshots in this report come from the 3D game. [Asset credits](assets/licenses/README.md) include Solar System Scope planetary textures and Kenney source meshes.
