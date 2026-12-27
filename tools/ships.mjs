// Authoring geometry uses the same right-handed +X bow, +Y up convention as the game.
// This is an offline tool. The distributable contains ordinary, independently editable GLBs.
import * as T from 'three'
import { shipLines } from '../src/render/ship-lines.js'
import { admiralty } from './admiralty.mjs'
import { brood } from './brood.mjs'
import { bake } from './occlusion.mjs'
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js'
import { Document, NodeIO, Logger } from '@gltf-transform/core'
import { dedup, prune, weld } from '@gltf-transform/functions'
import { readFile, mkdir, writeFile } from 'node:fs/promises'

const PI = Math.PI
const palettes = {
  keel: 0x172332,
  shadow: 0x0b121b,
  plate: 0x697e8c,
  armor: 0xb4c3ce,
  white: 0xe5e5da,
  copper: 0xaf6542,
  ochre: 0xe88b2e,
  steel: 0x354857,
  basalt: 0x70665f,
  red: 0xe04226,
  scale: 0x4a3849,
  bone: 0xa47c69,
  chitin: 0x211b2b,
  obsidian: 0x131020,
  jade: 0x2b595f,
  paint: 0x1383cb,
  glass: 0x102c40,
  hazard: 0xff6726,
  core: 0x42bfff,
  window: 0xffecbd,
  vent: 0x598fff,
}
const light = ['window', 'core', 'vent', 'hazard']
const side = [-1, 1]
const V = T.Vector3
let seed = 0
const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
let groups, engines
function start() {
  groups = new Map()
  engines = []
  seed = 177
}
function geom(g, color, xyz = [0, 0, 0], rotation = [0, 0, 0]) {
  g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...rotation)))
  g.translate(...xyz)
  if (!g.attributes.normal) g.computeVertexNormals()
  if (!groups.has(color)) groups.set(color, [])
  groups.get(color).push(g)
}
function box(x, y, z, l, h, w, c, r) {
  geom(new T.BoxGeometry(l, h, w), c, [x, y, z], r)
}
function nozzle(x, y, z, rad, alien = false) {
  engines.push([x - rad * 0.22, y, z, rad])
  cylinder(x + rad * 0.9, y, z, rad * 1.38, rad * 2.35, 'x', alien ? 'chitin' : 'keel', 12)
  cylinder(x + rad * 0.15, y, z, rad * 1.2, rad * 0.6, 'x', alien ? 'bone' : 'plate', 12)
  cylinder(x, y, z, rad, rad * 0.55, 'x', 'shadow', 16)
  cylinder(x - rad * 0.18, y, z, rad * 0.83, rad * 0.3, 'x', 'core', 16)
  cylinder(x - rad * 0.24, y, z, rad * 0.63, rad * 0.24, 'x', 'window', 16)
}
function cylinder(x, y, z, radius, len, axis, col, n = 8, end = radius) {
  geom(
    new T.CylinderGeometry(end, radius, len, n),
    col,
    [x, y, z],
    axis === 'x' ? [0, 0, -PI / 2] : axis === 'z' ? [PI / 2, 0, 0] : [0, 0, 0],
  )
}
function band(x, y, z, radius, width, axis, col, n = 48) {
  geom(
    new T.TorusGeometry(radius, width, 6, n),
    col,
    [x, y, z],
    axis === 'x' ? [0, PI / 2, 0] : axis === 'y' ? [PI / 2, 0, 0] : [0, 0, 0],
  )
}
function orb(x, y, z, rx, ry, rz, col) {
  geom(new T.SphereGeometry(1, 14, 8).scale(rx, ry, rz), col, [x, y, z])
}
// Each station is [x, half-width, half-height, vertical offset, lateral offset].
// The bevels are deliberately wide enough to catch highlights at a distance.
function loft(stations, material, chamfer = 0.36) {
  const verts = [],
    faces = []
  for (const [x, w, h, y = 0, z = 0] of stations) {
    const k = 1 - chamfer
    for (const [u, v] of [
      [1, k],
      [k, 1],
      [-k, 1],
      [-1, k],
      [-1, -k],
      [-k, -1],
      [k, -1],
      [1, -k],
    ])
      verts.push(x, y + h * u, z + w * v)
  }
  for (let j = 0; j < stations.length - 1; j++)
    for (let i = 0; i < 8; i++) {
      const a = j * 8 + i,
        b = j * 8 + ((i + 1) % 8)
      faces.push(a, b, b + 8, a, b + 8, a + 8)
    }
  const end = (stations.length - 1) * 8
  for (let i = 1; i < 7; i++) faces.push(0, i + 1, i, end, end + i, end + i + 1)
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  g.setIndex(faces)
  geom(g.toNonIndexed(), material)
}
function plate(x, y, z, l, h, w, col) {
  loft(
    [
      [x - l * 0.5, w * 0.38, h * 0.42, y, z],
      [x - l * 0.42, w * 0.5, h * 0.5, y, z],
      [x + l * 0.38, w * 0.5, h * 0.5, y, z],
      [x + l * 0.5, w * 0.38, h * 0.38, y, z],
    ],
    col,
  )
}
function turret(x, y, z, r, sign = 1) {
  cylinder(x, y, z, r, r * 0.56, 'y', 'shadow', 10)
  cylinder(x, y + sign * r * 0.4, z, r * 0.9, r * 0.68, 'y', 'steel', 10, r * 0.66)
  box(x, y + sign * r * 0.78, z, r * 1.08, r * 0.15, r * 0.92, 'armor')
  for (const s of side) {
    cylinder(
      x + r * 1.35,
      y + sign * r * 0.48,
      z + r * s * 0.33,
      r * 0.135,
      r * 2.1,
      'x',
      'plate',
      6,
    )
    cylinder(
      x + r * 2.3,
      y + sign * r * 0.48,
      z + r * s * 0.33,
      r * 0.178,
      r * 0.43,
      'x',
      'keel',
      6,
    )
  }
}
function deck(x, y, z, length, width, amount) {
  for (let j = 0; j < amount; j++) {
    const r = random()
    box(
      x + (random() - 0.5) * length,
      y,
      z + (random() - 0.5) * width,
      0.38 + r * 1.68,
      0.2 + random() * 0.8,
      0.35 + random() * 0.44,
      ['steel', 'keel', 'plate', 'armor'][j % 4],
    )
  }
}
function radiator(x, y, z, n, size, paint) {
  box(x, y, z, size * n, size * 0.62, size * 4, 'shadow')
  for (let j = 0; j < n; j++)
    box(
      x + size * (j - (n - 1) / 2),
      y + size * 0.14,
      z,
      size * 0.38,
      size * 0.7,
      size * 3.6,
      paint,
    )
}
const shop = { loft, plate, box, cylinder, nozzle, turret, radiator, deck, band, orb }
function strix() {
  shipLines('scout-4', loft)
  for (const s of side) {
    const z = 28 * s
    // Deep chin intake and a large split exhaust in each wing.
    nozzle(-34, 1.6, z, 3.65)
    cylinder(-23, 2, z, 5.5, 17, 'x', 'keel', 12)
    for (let i = 0; i < 4; i++)
      cylinder(-30 + i * 2, 2, z, 5.95, 1.2, 'x', i === 2 ? 'paint' : 'steel', 12)
    plate(-6, 7.46, z, 17.3, 2.17, 8.1, 'armor')
    plate(0, 8.43, z, 3.2, 0.76, 7.51, 'paint')
    plate(-3.44, 8.43, z, 1.54, 0.73, 7.51, 'paint')
    radiator(-10, 8.63, z, 6, 1.07, 'steel')
    cylinder(10.6, 1.98, s * 26.6, 3.56, 5.5, 'x', 'steel')
    cylinder(13.6, 1.98, s * 26.6, 2.74, 0.6, 'x', 'shadow')
    for (let i = 0; i < 3; i++) box(14.1, 0.62 + i * 1.32, s * 26.6, 0.5, 0.44, 4.13, 'plate')
    loft(
      [
        [-31, 0.56, 1.2, 12, s * 36],
        [-23, 1, 5, 8, s * 34],
        [-9, 1.8, 3.2, 4, s * 32],
        [0, 1, 1.6, 2.72, s * 30],
      ],
      'steel',
    )
    box(-24, 9, 35 * s, 4.31, 0.56, 1.3, 'core', [s * 0.3, 0, 0])
    // A pair of large removable rounds under each wing.
    for (let i = 0; i < 2; i++) {
      const rail = s * (10.1 + 5.8 * i)
      cylinder(5, -7.41, rail, 2.9, 37, 'x', 'steel')
      cylinder(12, -7.41, rail, 2.86, 24, 'x', 'armor')
      cylinder(23, -7.41, rail, 2.98, 2.78, 'x', 'ochre')
      cylinder(26, -7.41, rail, 2.88, 4, 'x', 'plate', 8, 0.75)
      cylinder(28.12, -7.41, rail, 0.63, 0.49, 'x', 'hazard')
    }
    loft(
      [
        [-12, 1, 1, 4, 17 * s],
        [4, 4, 3.1, 5, 13 * s],
        [19, 2, 1.1, 4, 10 * s],
      ],
      'armor',
    )
    plate(-3, 5.47, 13 * s, 7, 2.1, 4.43, 'paint')
    plate(24, 3.63, s * 6.05, 11, 2.73, 3.1, 'armor')
    box(-23.2, 3, 44 * s, 2.71, 1.08, 1.63, s < 0 ? 'hazard' : 'core')
  }
  nozzle(-26, 0, 0, 4.9)
  plate(-6, 6, 0, 19, 4, 16, 'plate')
  loft(
    [
      [-15, 6, 3, 8],
      [4, 4.18, 6, 8],
      [17, 3.45, 4, 7],
      [23, 3, 1, 5],
    ],
    'glass',
  )
  plate(-6, 12.41, 0, 4.2, 1.24, 8.12, 'steel')
  box(28, 1.4, 0, 8.11, 1.86, 7, 'paint')
  box(34, 0.33, 0, 0.47, 0.72, 4.2, 'window')
}

function saucer(kind) {
  const tall = kind === 8
  const r = tall ? 32 : kind < 2 ? 25 : 38
  orb(0, 0, 0, 43, 9, r, 'plate')
  orb(0, 0, 0, 40, 12, r * 0.86, 'keel')
  for (const s of side) {
    cylinder(0, s * 7, 0, r * 0.63, 4.8, 'y', 'armor', 32, r * 0.57)
    band(0, 9 * s, 0, r * 0.62, 0.76, 'y', 'core')
    band(0, 9 * s, 0, r * 0.48, 0.45, 'y', 'paint')
    orb(-4, s * 9, 0, 11, 7.1, r * 0.32, 'glass')
    orb(-4, s * 10, 0, 8, 6.3, r * 0.21, 'core')
    nozzle(-32, 0, s * r * 0.59, 4)
  }
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * 2 * PI
    box(42 * Math.cos(a), 0, r * Math.sin(a), 3, 2.45, 6, i % 3 ? 'paint' : 'core', [0, -a, 0])
    if (i % 4 === 0) turret(27 * Math.cos(a), 8.5, r * 0.63 * Math.sin(a), 1.75)
  }
  if (tall) band(-4, 0, 0, 40, 2, 'x', 'plate')
}
async function kit(name, colorMap = {}, rot = 0) {
  const data = await readFile('tools/kenney/' + name + '.obj', 'utf8')
  const obj = new OBJLoader().parse(data.replace(/^usemap.*$/gm, ''))
  obj.rotateY(rot)
  obj.updateMatrixWorld()
  const bounds = new T.Box3().setFromObject(obj),
    size = bounds.getSize(new V())
  const c = bounds.getCenter(new V()),
    scale = 96 / Math.max(size.x, size.z)
  obj.traverse((o) => {
    if (!o.isMesh) return
    const g = o.geometry
    g.applyMatrix4(o.matrixWorld).translate(-c.x, -c.y, -c.z).scale(scale, scale, scale)
    const entries = g.groups.length
      ? g.groups
      : [{ start: 0, count: g.attributes.position.count, materialIndex: 0 }]
    for (const { start, count, materialIndex } of entries) {
      const mat = (o.material[materialIndex] || o.material).name
      if (colorMap[mat] === null) continue
      const part = new T.BufferGeometry()
      for (const k of ['position', 'normal'])
        part.setAttribute(
          k,
          new T.Float32BufferAttribute(
            g.attributes[k].array.slice(start * 3, (start + count) * 3),
            3,
          ),
        )
      geom(part, colorMap[mat] || 'plate')
    }
  })
}
async function scout(num) {
  await kit(
    'spaceCraft' + num,
    { glass: 'glass', _defaultMat: 'armor', metal: 'paint', pipe: 'keel' },
    -PI / 2,
  )
  for (const group of groups.values())
    for (const g of group) g.scale(0.82, 0.76, 0.74).translate(-1, 2, 0)
  if (num === 4) {
    for (const group of groups.values())
      for (const g of group) g.scale(0.52, 0.56, 0.51).translate(2, 1.4, 0)
    strix()
    return
  }
  const width = [0, 13, 14, 9, 23, 7, 18][num]
  for (const s of side) {
    nozzle(-41, -2, s * width, 4)
    cylinder(19, -3, s * width, 1.7, 32, 'x', 'steel')
    cylinder(37, -3, s * width, 1.3, 12, 'x', 'plate')
    box(6, -1, s * width, 9, 1, 4, 'core')
  }
  for (const s of side) {
    const reach = s * (num === 4 || num === 6 ? 47 : 37)
    loft(
      [
        [-43, 1, 0.7, 1, reach],
        [-16, 14, 2.4, 1, reach * 0.68],
        [5, 11, 3.1, 1, reach * 0.42],
        [29, 3, 2, 1, s * 7],
      ],
      'steel',
    )
    loft(
      [
        [-35, 1, 1, 2, reach * 0.92],
        [-19, 9, 2, 3, reach * 0.69],
        [11, 8, 2.1, 4, reach * 0.38],
        [24, 1, 1.2, 3, s * 7],
      ],
      'plate',
    )
    loft(
      [
        [-32, 1.1, 0.8, 4, reach * 0.89],
        [-19, 3, 1.3, 5, reach * 0.71],
        [9, 1.8, 1.7, 5, s * 12],
      ],
      'paint',
    )
    loft(
      [
        [-40, 0.8, 1.2, 18, s * (width + 5)],
        [-27, 1.6, 5.7, 11, s * (width + 2)],
        [-17, 2.1, 4, 6, s * width],
        [-7, 1.1, 2, 4, s * width],
      ],
      'keel',
    )
    box(-22, 7.6, s * width, 5, 1, 2, 'window')
    for (let i = 0; i < 5; i++)
      plate(-29 + i * 8, 4.6, s * width, 7.5, 4, 9, i === 2 ? 'paint' : 'steel')
    cylinder(6, 3, s * (width + 5), 1.6, 45, 'x', 'keel')
    cylinder(25, 3, s * (width + 5), 0.8, 13, 'x', 'armor')
    cylinder(31, 3, s * (width + 5), 1.05, 2, 'x', 'paint')
    plate(-32, 1, s * width, 13, 12, 13, 'steel')
    radiator(-21, 7.3, s * width, 6, 1.52, 'keel')
  }
  loft(
    [
      [-34, 7, 4, 3],
      [-15, 11, 8, 5],
      [9, 7.2, 7.1, 6],
      [29, 6.5, 4.1, 4],
      [49, 2.5, 1.5, 1],
    ],
    'steel',
  )
  loft(
    [
      [0, 4.3, 4.4, 9],
      [10, 5.8, 6.5, 8],
      [21, 3.7, 4.7, 6],
      [25, 1.4, 2.5, 5],
    ],
    'glass',
  )
  loft(
    [
      [17, 1, 2, 7],
      [29, 2.2, 2.3, 7],
      [48, 0.7, 1, 2],
    ],
    'paint',
  )
  plate(-16, -3, 0, 57, 8, 2 * width + 5, 'keel')
  plate(-13, 1, 0, 39, 10, 14, 'plate')
  plate(7, 5, 0, 18, 5, 10, 'glass')
  radiator(-18, 12, 0, 7, 2, 'steel')
}
function station() {
  // The two original crossing rings remain readable from orbit. A double
  // pressure hull, dry docks, trusses and masts give them a human scale.
  const radial = (a, r, y, l, h, width, color, turn = 0) =>
    box(Math.cos(a) * r, y, Math.sin(a) * r, l, h, width, color, [0, -a, turn])
  band(0, 0, 0, 34, 1.26, 'x', 'steel', 80)
  band(0, 0, 0, 35.2, 0.25, 'x', 'paint', 80)
  band(0, 0, 0, 32.5, 0.49, 'x', 'keel', 80)
  for (let i = 0; i < 32; i++) {
    const a = (2 * PI * i) / 32
    const cap = (x, r, l, h, w, c) =>
      box(x, Math.cos(a) * r, Math.sin(a) * r, l, h, w, c, [a, 0, 0])
    cap(0, 34.8, 3.48, 1.9, 5.68, i % 4 ? 'plate' : 'armor')
    cap(0, 35.68, 2.4, 0.66, 4.2, 'keel')
    for (const side of [-1, 1])
      cap(1.79 * side, 34.42, 0.14, 0.41, 4.76, i % 3 ? 'window' : 'paint')
    if (i % 4 === 0) {
      cap(0, 35, 5.2, 3, 3.1, 'steel')
      cap(0, 36.58, 2, 0.25, 0.7, 'hazard')
    }
  }
  cylinder(0, 0, 0, 9, 56, 'y', 'keel', 24)
  cylinder(0, 0, 0, 10.1, 22, 'y', 'steel', 20)
  for (const s of side) {
    const hub = (height, r, l, c) => cylinder(0, s * height, 0, r, l, 'y', c, 24)
    hub(3, 11.4, 4.5, 'keel')
    hub(7.5, 11, 1.8, 'paint')
    hub(11.8, 16.2, 4.2, 'steel')
    hub(13.4, 16.47, 0.28, 'core')
    hub(15.68, 12, 4.81, 'plate')
    hub(18.51, 10, 0.62, 'shadow')
    hub(19, 10.18, 0.22, 'window')
    hub(20.2, 10.5, 1.29, 'armor')
    hub(25, 6.5, 10, 'steel')
    hub(28.6, 6.84, 0.55, 'paint')
    hub(30, 4.7, 3.6, 'plate')
    hub(31.8, 3, 0.61, 'vent')
    band(0, s * 3.6, 0, 33.7, 1.38, 'y', 'keel', 76)
    band(0, s * 3.66, 0, 35.05, 0.27, 'y', 'core', 76)
    band(0, s * 4.26, 0, 32, 0.42, 'y', 'plate', 76)
    for (let i = 0; i < 24; i++) {
      const a = (i * PI) / 12
      const block = (r, y, l, h, w, c) => radial(a, r, s * y, l, h, w, c)
      block(12.65, 15, 5.1, 3, 2.86, i % 3 ? 'plate' : 'armor')
      block(15.4, 14.61, 0.48, 2.33, 2.31, 'keel')
      block(15.74, 14.43, 0.21, 0.23, 1.68, i % 4 ? 'window' : 'core')
      block(9.64, 24.2, 1.61, 6.32, 1.62, 'plate')
      if (i % 2 === 0) block(10.58, 23.5, 0.28, 3.2, 1.05, 'paint')
      if (i % 3 === 0) {
        block(21.64, 3.14, 24, 1.66, 2.4, 'steel')
        radial(a, 22.7, s * 7.72, 19.8, 1.03, 1.2, 'plate', -s * 0.4)
        block(21, 4.04, 11, 0.34, 0.41, 'core')
        block(33.1, 2.78, 7.45, 6, 6.32, 'steel')
        block(33.1, 6.54, 6.1, 1.78, 5.6, 'armor')
        block(36.91, 2.8, 0.47, 4.3, 5.15, 'shadow')
        block(37.24, 2.84, 0.15, 3.61, 3.63, 'paint')
        block(37.38, 4.1, 0.35, 0.34, 2.91, 'core')
        block(33.2, 7.67, 2.61, 0.6, 3.7, 'keel')
        block(32.9, 10, 0.32, 4.16, 0.32, 'plate')
        block(32.9, 12.14, 0.48, 0.48, 0.48, 'hazard')
      } else {
        block(33.1, 4.12, 3.92, 2.86, 7.5, i % 2 ? 'plate' : 'steel')
        block(35.12, 4.12, 0.34, 1.52, 6.69, 'glass')
        for (let j = 0; j < 6; j++)
          radial(a + (j - 2.5) * 0.029, 35.38, s * 4.0, 0.25, 0.32, 0.53, j % 4 ? 'window' : 'core')
        block(33, 5.81, 2.9, 0.68, 4.62, i % 4 ? 'armor' : 'paint')
      }
      if (i % 6 === 1) {
        block(12.5, 16, 0.62, 9.93, 0.62, 'steel')
        block(12.5, 22, 0.19, 5.12, 0.19, 'plate')
        block(12.5, 24.6, 0.37, 0.37, 0.37, 'hazard')
      }
    }
  }
}
const io = new NodeIO()
const manifest = {}
async function save(name, recipe, credit = 'Voidfront') {
  start()
  await recipe()
  const doc = new Document()
  doc.setLogger(new Logger(Logger.Verbosity.ERROR))
  const buffer = doc.createBuffer()
  const mesh = doc.createMesh(name)
  const scene = doc.createScene('Hangar')
  const bounds = new T.Box3()
  for (const [, group] of groups)
    for (const g of group) {
      g.computeBoundingBox()
      bounds.union(g.boundingBox)
    }
  const c = bounds.getCenter(new V())
  const size = bounds.getSize(new V()),
    scale = 2 / Math.max(size.x, size.y, size.z)
  let triangles = 0
  const sections = []
  for (const [key, group] of groups) {
    const positions = [],
      normals = []
    for (const g of group) {
      const flat = g.index ? g.toNonIndexed() : g
      flat.translate(-c.x, -c.y, -c.z).scale(scale, scale, scale)
      positions.push(...flat.attributes.position.array)
      normals.push(...flat.attributes.normal.array)
    }
    sections.push({ key, positions, normals })
  }
  bake(sections)
  for (const { key, positions, normals, occlusion } of sections) {
    const color = new T.Color(palettes[key]).toArray()
    const mat = doc
      .createMaterial(key)
      .setBaseColorFactor([...color, 1])
      .setMetallicFactor(0.48)
      .setRoughnessFactor(0.51)
    if (light.includes(key)) mat.setEmissiveFactor(color)
    const prim = doc.createPrimitive().setMaterial(mat)
    const attribute = (array, name) =>
      doc.createAccessor(name).setType('VEC3').setArray(new Float32Array(array)).setBuffer(buffer)
    prim.setAttribute('POSITION', attribute(positions, 'position'))
    prim.setAttribute('NORMAL', attribute(normals, 'normal'))
    if (!light.includes(key) && key !== 'paint') {
      const shade = doc
        .createAccessor('occlusion')
        .setType('VEC3')
        .setNormalized(true)
        .setArray(occlusion)
        .setBuffer(buffer)
      prim.setAttribute('COLOR_0', shade)
    }
    triangles += positions.length / 9
    mesh.addPrimitive(prim)
  }
  scene.addChild(doc.createNode(name).setMesh(mesh))
  doc.getRoot().getAsset().copyright = credit
  await doc.transform(weld(), dedup(), prune())
  const path = 'ships/' + name + '.glb'
  await io.write('assets/' + path, doc)
  manifest[name] = {
    file: path,
    engines: engines.map(([x, y, z, r]) =>
      [x - c.x, y - c.y, z - c.z, r].map((n) => Number((n * scale).toFixed(4))),
    ),
  }
  console.log(name, triangles, 'triangles')
}
await mkdir('assets/ships', { recursive: true })
for (let i = 1; i <= 6; i++)
  await save('scout-' + i, () => scout(i), 'Kenney (CC0), additions by Voidfront')
for (let i = 2; i < 10; i++) await save('aegis-' + i, () => admiralty(i, shop))
for (let i = 0; i < 10; i++) await save('hive-' + i, () => brood(i, shop))
for (const i of [0, 4, 8]) await save('lens-' + i, () => saucer(i))
await save('station', station)
async function gate() {
  // Keep the Space Kit frame. Replace the solid portal face with an open throat,
  // field coils and radially mounted capacitors. The runtime adds moving plasma.
  await kit('portal', { metal: 'steel', portal: null, _defaultMat: 'plate' }, PI / 2)
  const y = 1.512
  for (const x of [-4.5, 7.22]) {
    band(x, y, 0, 31.5, 2.15, 'x', 'keel', 48)
    band(x, y, 0, 29.6, 0.68, 'x', 'core', 48)
    band(x + Math.sign(x) * 1.86, y, 0, 31.5, 0.54, 'x', 'paint', 48)
  }
  for (let i = 0; i < 12; i++) {
    const a = (i * PI) / 6
    const section = (x, r, l, h, w, color) =>
      box(x, y + r * Math.cos(a), r * Math.sin(a), l, h, w, color, [a, 0, 0])
    section(-1, 34, 18, 6.4, 7.3, 'keel')
    section(-1, 31.1, 11, 1.45, 5.6, 'copper')
    for (const sign of side) {
      section(sign * 7.42, 36.7, 4.71, 1.31, 4.91, 'steel')
      section(sign * 7.42, 37.51, 3.4, 0.53, 3.35, 'plate')
      section(sign * 8.95, 38.53, 0.27, 2.61, 0.27, 'armor')
      section(sign * 8.95, 39.93, 0.46, 0.46, 0.46, 'hazard')
      for (let j = 0; j < 5; j++) {
        section(sign * (0.92 + j * 1.03), 37.38, 0.45, 1.53, 6.41, 'plate')
        section(sign * (0.92 + j * 1.03), 38.21, 0.31, 0.15, 2.71, 'core')
      }
    }
    if (i % 3 === 0) {
      section(0, 42, 17, 15, 7.5, 'steel')
      section(0, 48.5, 13, 4, 6.1, 'armor')
      section(0, 49.9, 10, 1.2, 3.6, 'paint')
      for (const sign of side) {
        section(sign * 11, 42, 7, 9, 5.5, 'plate')
        section(sign * 14.5, 42, 0.8, 5.6, 2.2, 'core')
      }
    }
    for (const sign of side) {
      section(sign * 10.5, 34.4, 4, 7, 6.2, 'armor')
      section(sign * 12.5, 34.1, 0.8, 5, 4.9, 'keel')
      section(sign * 13, 34.1, 0.4, 1.6, 3.2, 'core')
    }
  }
}
await save('gate', gate, 'Kenney (CC0), additions by Voidfront')
// Preserve the outline of the source rock, then erode its surface at three
// scales. Shared edge samples get the same displacement across OBJ seams.
async function asteroid() {
  await kit('meteorFull')
  const source = [...groups.values()].flat()
  groups.clear()
  const vertices = []
  const pits = Array.from({ length: 23 }, (_, i) => {
    const z = 2 * random() - 1
    const d = Math.sqrt(1 - z * z)
    const a = random() * 2 * PI
    return [new V(Math.cos(a) * d, Math.sin(a) * d, z), i < 4 ? 0.35 : 0.085 + 0.185 * random()]
  })
  function rock(p) {
    const h = p.length() / 48
    const u = p.clone().normalize()
    const { x, y, z } = u
    const ridges = (f) =>
      Math.sin(f * (x + 0.62 * z)) *
      Math.cos(f * (y - 0.45 * x) + 2.4) *
      Math.sin(f * (z + 0.36 * y) + 0.83)
    let r = 0.74 + 0.26 * h + 0.18 * ridges(3) + 0.082 * ridges(8.1) + 0.048 * ridges(16)
    for (const [axis, width] of pits) {
      const t = u.distanceTo(axis) / width
      if (t < 1.5)
        r += width * (0.13 * Math.exp(-17 * (t - 1) ** 2) - 0.46 * Math.max(0, 1 - t * t))
    }
    vertices.push(x * r * 1.22, y * r * 0.86, z * r)
  }
  function divide(a, b, c, level) {
    if (!level) {
      rock(a)
      rock(b)
      rock(c)
      return
    }
    const mid = (a, b) => a.clone().lerp(b, 0.5)
    const ab = mid(a, b),
      bc = mid(b, c),
      ca = mid(c, a)
    divide(a, ab, ca, level - 1)
    divide(ab, b, bc, level - 1)
    divide(ca, bc, c, level - 1)
    divide(ab, bc, ca, level - 1)
  }
  for (const part of source) {
    const p = part.attributes.position
    const at = (i) => new V().fromBufferAttribute(p, i)
    for (let i = 0; i < p.count; i += 3) divide(at(i), at(i + 1), at(i + 2), 2)
  }
  const mesh = new T.BufferGeometry()
  mesh.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geom(mesh, 'basalt')
}
await save('asteroid', asteroid, 'Kenney (CC0), sculpted by Voidfront')
await writeFile('assets/models.json', JSON.stringify(manifest, null, 2) + '\n')
