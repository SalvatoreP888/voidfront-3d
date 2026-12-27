// Export only the stock war. Neither the optional Blender step nor this
// script participates in building or running the browser game.
import { spawnSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { NodeIO, getBounds } from '@gltf-transform/core'
import { zipSync, strToU8 } from 'three/addons/libs/fflate.module.js'
import { classes, factions } from '../src/catalog.js'
import { War } from '../src/simulation/war.js'
import { campaign } from '../src/simulation/theater.js'

const dir = resolve('evidence/fleet-kit')
const withBlender = process.argv.includes('--blend')
const catalog = JSON.parse(await readFile('assets/catalog.json', 'utf8'))
const models = JSON.parse(await readFile('assets/models.json', 'utf8'))
const war = new War(campaign())
const io = new NodeIO()
const files = {}
const ships = []
const slots = new Set()
const table = ['Fleet,Ship,Class,Slot,Length,Beam,Height,Hull,Shield,Guns,Bays,File']
const rounded = (x) => +x.toFixed(4)
async function add(path, bytes) {
  const output = resolve(dir, path)
  await mkdir(resolve(output, '..'), { recursive: true })
  files[path] = typeof bytes === 'string' ? strToU8(bytes) : bytes
  await writeFile(output, files[path])
}

for (const d of war.templates) {
  const { faction, kind, name } = d.bp
  const fleet = factions[faction]
  const plan = catalog.plans[fleet.shape]
  const slot = catalog.hulls[plan][kind]
  if (slots.has(slot)) continue // carrier aircraft also have their own template
  slots.add(slot)
  const def = models[slot]
  const path =
    'Models/' + fleet.name + '/' + String(kind + 1).padStart(2, '0') + ' ' + name + '.glb'
  const raw = await readFile('assets/' + def.file)
  const gltf = await io.readBinary(raw)
  const { min, max } = getBounds(gltf.getRoot().listScenes()[0])
  const span = max.map((v, i) => v - min[i])
  if (def.rotation || span.some((v) => v <= 0 || !Number.isFinite(v)))
    throw Error('Check alignment for ' + slot)
  const scale = (2 * d.r) / Math.max(...span)
  const [length, height, beam] = span.map((x) => rounded(x * scale))
  const item = {
    fleet: fleet.name,
    plan,
    name,
    role: classes[kind],
    kind,
    slot,
    path,
    source: def.file,
    engines: def.engines,
    radius: d.r,
    length,
    beam,
    height,
    hull: rounded(d.hull),
    shield: rounded(d.shield),
    guns: d.battery.length,
    bays: d.bays,
  }
  ships.push(item)
  table.push(
    [
      item.fleet,
      name,
      item.role,
      slot,
      length,
      beam,
      height,
      item.hull,
      item.shield,
      item.guns,
      d.bays,
      path,
    ].join(','),
  )
  await add(path, raw)
}
if (ships.length !== classes.length * 2) throw Error('Incomplete fleet')
await add('Fleet.json', JSON.stringify(ships, null, 2) + '\n')
await add('Ships.csv', table.join('\r\n') + '\r\n')
await add('Kenney-Space-Kit.txt', await readFile('assets/licenses/Kenney-Space-Kit.txt'))
await add(
  'README.md',
  `# Voidfront 2 fleet kit

The Models folders contain the individual stock ships from both sides of the three-system war. Each binary glTF file contains one ship with materials. Ships.csv lists its class, loadout and physical dimensions in game units. Fleet.json includes the exact slot, combat radius and normalized engine positions.
${
  withBlender
    ? `
## Edit in Blender

Open Voidfront 2.blend in Blender 4.3 or later. The Shipyard scene puts all 20 ships within reach at a common display size. The Game scale scene uses the same mesh data at the sizes used in battle. Edit vertices in Edit Mode to update both scenes. To see the engine positions, enable the Engine mounts collection in the Shipyard outliner.

To export one model, select its mesh in Shipyard. Choose File → Export → glTF 2.0, GLB, Selected Objects and Active Scene. Leave +Y Up enabled. Both fleets point along +X in both scenes. Keep this orientation. The game uses the dimensions of your mesh to rescale the hull. The paint and core materials are shared across ships for faction colors. Select just the ship when exporting.
`
    : ''
}
## Fly a design

1. In the main menu open Asset library and choose Ship & station models.
2. Find the ship by name. Check the list of affected classes below the preview. A slot can be shared with other factions.
3. Drag the exported GLB onto the preview. Use a static mesh with a shared color atlas or material colors, under 8 MiB and 300,000 vertices. The bow points along +X and the ship's top along +Y in glTF, or +Z in Blender.
4. Launch a war, press 4, and choose that ship. Use Reset in the library to restore the original. Local changes stay in the browser.
5. For a permanent change in the source project, use the source path from Fleet.json under assets/. Adjust the matching engine positions in assets/models.json if necessary. Each row gives x, y, z and nozzle radius when the longest span of the centered hull is 2 units. Run npm run build.

## Credits

Kite and Strix include Kenney Space Kit models under CC0 with additions by Voidfront. The other fleet designs are original Voidfront geometry. The game applies faction paint, engine light and animated effects at runtime. See Kenney-Space-Kit.txt and the [asset guide](https://github.com/SalvatoreP888/voidfront-3d/blob/main/assets/README.md).
`,
)
if (withBlender) {
  const file = 'Voidfront 2.blend'
  const result = spawnSync(
    process.env.BLENDER_BIN || 'blender',
    [
      '--background',
      '--factory-startup',
      '--threads',
      '2',
      '--python-exit-code',
      '1',
      '--python',
      'tools/fleet_pack.py',
      '--',
      dir,
    ],
    { stdio: 'inherit' },
  )
  if (result.status !== 0) throw result.error || Error('Blender could not write the fleet scene')
  files[file] = await readFile(resolve(dir, file))
}
const zip = dir + (withBlender ? '-blender' : '') + '.zip'
await writeFile(zip, zipSync(files, { level: 6 }))
console.log('Packed ' + ships.length + ' editable ships in ' + zip)
