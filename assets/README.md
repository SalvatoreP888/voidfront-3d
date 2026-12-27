# Editing the Voidfront 2 library

For a quick experiment, use the in-game **Asset library**. Choose a slot and drag a file onto the preview, or use **Replace**. The game keeps local replacements in your current browser. For a change everyone receives, edit this directory and rebuild.

## Export the two fleets

Run `npm run export:ships` from the project root for a ZIP in `evidence/fleet-kit.zip` with one GLB per ship, a spreadsheet of physical dimensions and a JSON list of game slots and engine locations. The models are named for their ships in the Fleet register and the Asset library.

With Blender 4.3 or later installed, `npm run export:ships -- --blend` creates `evidence/fleet-kit-blender.zip`. Set `BLENDER_BIN` to the executable if it is outside your path. **01 Shipyard** arranges all twenty ships at a convenient editing size. **02 Game scale** shares their mesh data and uses combat dimensions. Changing the mesh in Edit Mode updates both scenes. The engine mounts are hidden, non-rendering guides.

![Twenty hulls in Blender with the Aegis on the left and the Xenohive on the right](../docs/playtest/shipyard.jpg)

Both navies face +X in the editor so the exported ships fly nose first. Keep the material names `paint` and `core` intact for the game’s faction colors. These materials are shared across hulls in Blender.

Select a single mesh in Shipyard. Export a binary glTF with **Selected Objects**, **Active Scene** and **+Y Up**. Test it in the Asset library. A change to a slot affects every faction using it.

## Swap a model

1. Choose **Asset library → Ship & station models** and the slot to customize. **Save copy** downloads the current model. For a new design, start with **Shipyard → 3D editor → Export GLB**.
2. Import the GLB into Blender or another glTF editor. Keep a static mesh with triangle faces. Apply transforms, check outward normals, and point the bow toward +X with +Y up in glTF coordinates. The in-game preview can rotate a replacement in quarter turns.
3. Export a binary glTF 2.0 file with geometry and textures embedded. Keep it under 8 MiB and 300,000 vertices for local replacement. A close-up model of a few thousand triangles is a good target. Avoid Draco, Meshopt, Basis, external files, skinning and animation. Use flat material colors or one shared base-color atlas. The runtime merges a model into one instanced draw and handles its lighting.
4. Try the file in the game first. For a permanent change, put it in `assets/ships/` and edit the corresponding `file` in [models.json](models.json). Ship positions are centered and normalized so that the longest dimension spans two units.
5. Set engine positions in the same normalized coordinates. Each entry is `[x, y, z, radius]`. Place them at the aft end, normally near x = −1. An optional `rotation` in degrees turns the geometry about +Y before centering. Supply engine coordinates after this rotation. A temporary browser replacement uses one default engine. Replacing the gate in the browser disables the stock energy field so custom apertures can have any shape. For a bundled gate, the aperture size and offset are in the landmarks method of `src/render/fleet.js`.
6. Run `npm run build` from the repository root and refresh. If you tested an override first, press **Reset** for that slot to reveal the new bundled asset.

A model slot looks like this inside the manifest.

```json
{
  "file": "ships/my-frigate.glb",
  "rotation": 0,
  "engines": [
    [-0.94, 0, -0.17, 0.065],
    [-0.94, 0, 0.17, 0.065]
  ]
}
```

The deck camera looks forward from slightly above the highest point on the model. Remove stray vertices and check the bridge height and gun clearance by mounting the ship with **Z** in a three-system war. A test flight checks the overall shape. Watch a large ship under fire to check how the runtime divides the actual hull mesh into wreckage.

The named materials `paint` and `core` receive faction colors. Emissive colors drive lit panels and windows. Generic materials keep their base colors. Height, weapon count, shielding, movement and damage come from the blueprint. Changing a mesh leaves those gameplay rules intact.

## Assign the model to a faction

[Catalog](catalog.json) maps each faction's `shape` index in `src/catalog.js` to a plan in `plans`. Each plan in `hulls` has ten model keys in the following order.

| Index | Class     | Index | Class      |
| ----- | --------- | ----- | ---------- |
| 0     | Fighter   | 5     | Battleship |
| 1     | Bomber    | 6     | Carrier    |
| 2     | Frigate   | 7     | Flagship   |
| 3     | Destroyer | 8     | Bastion    |
| 4     | Cruiser   | 9     | Spear      |

Replacing an existing key affects every class that shares it. To change just one assignment, add your own key to `models.json` and use it at the desired class index. For the middle-distance silhouette, start new keys with `aegis-`, `hive-`, `lens-` or `scout-`. Unrecognized prefixes use an Aegis silhouette. At close range the full GLB is visible. Modular ships take their visible geometry directly from their fitting grids.

The generator `npm run build:models` recreates the included hulls, stations and engine manifest from `tools/ships.mjs` and the CC0 source meshes in `tools/kenney`. This overwrites the generated files and manifest. Preserve custom changes before running it, or add a recipe to the generator itself. It is separate from the normal build. `tools/sovereign.mjs` builds the Terran flagship. The rest of the Terran line comes from `tools/admiralty.mjs` and the ten Hive models from `tools/brood.mjs`. Change `src/render/ship-lines.js` to edit the shared hull sections used by the baker and simplified ships in flight. `src/render/cruise.js` adds fittings to the simplified models. Use the Fleet register (4) to check both sets of hulls in a war. Fitting a replacement carrier leaves the launch rails at the stock positions. `tools/occlusion.mjs` bakes vertex shading into the generated models. Runtime lighting and instancing are in `src/render/models.js`. The gate’s energy field, rock surfaces and ship breakup effects are in `src/render/`.

## Change the environment or sound

The remaining sections of `catalog.json` point at ordinary image and audio files. All paths start inside this assets directory.

- **Planets** use 2:1 equirectangular maps. Earth uses separate daylight, cloud and city maps. Pelagos shares the animated cloud layer. The Nidus uses the red channel above roughly 70% for hot fissures on its night side. Keystone and The Maw share a map. To change any of those surfaces, replace its slot or edit the recipes in [tools/worlds.mjs](../tools/worlds.mjs). With FFmpeg and its WebP encoder installed, `npm run build:worlds` regenerates the three bundled WebP files. Normal builds use the checked-in textures.
- **Sky** uses six square cube faces at 2048 × 2048. The order is +X, −X, +Y, −Y, +Z, −Z. All six must have the same dimensions.
- **Effects** uses a transparent 4 × 4 atlas with 16 explosion frames, read left-to-right and top-to-bottom.
- **Audio** uses short recordings. Keep engine layers seamless for looping. Preview replacements and check the mix in **Settings**. Event routing, distance filtering, stereo motion and the compressor live in `src/audio.js`. The separately mixed score uses Web Audio synthesis in `src/score.js`. Its opening, approach, combat and victory phrases do not require additional sound files.

Use the extensions `.glb`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.ogg`, `.wav` or `.mp3`. The build embeds the selected files in the standalone HTML. Normal gameplay uses no third-party asset server.

## Sources

[Asset credits](licenses/README.md) link to each free pack and its license. Kenney Space Kit, Kenney Sci-Fi Sounds, Charlie's explosion atlas and StumpyStrust's skybox are CC0. Solar System Scope maps are CC BY 4.0. Retain the source and licensing credit for those maps, including in edited versions. Record the creator, link, license and edits for any additional third-party material you distribute.
