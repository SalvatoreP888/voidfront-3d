import * as T from 'three'
import { center, factions, GW, parts, weapons } from '../catalog.js'

// Shipyard coordinates are shared by geometry, picking, and the export. A socket
// has a forward axis (+X) and a port/starboard axis (+Z). +Y is up in Three.
export const pitchX = 1.26,
  pitchZ = 0.96
const tau = 2 * Math.PI
const paint = {
  keel: 0x273548,
  steel: 0x556578,
  blueSteel: 0x47637a,
  shadow: 0x111d2c,
  armor: 0xb5c4ce,
  ceramic: 0xe2e3d6,
  trim: 0x8a99a5,
  brass: 0xbd7533,
  plasma: 0xff7b32,
  beacon: 0xffd384,
  green: 0x5ef9b0,
  core: 0x99eaff,
  breach: 0x512b25,
  paint: 0x55bbff,
}
const hot = new Set(['core', 'beacon', 'plasma', 'green'])
const cube = new T.BoxGeometry(1, 1, 1)
const axle = new T.CylinderGeometry(1, 1, 1, 10)
const drum = axle.clone().rotateZ(-Math.PI / 2)
const lens = new T.SphereGeometry(1, 10, 6)
const ring = new T.TorusGeometry(0.84, 0.13, 4, 12).rotateX(Math.PI / 2)
const plain = new Map()
function plate(sloped) {
  if (plain.has(sloped)) return plain.get(sloped)
  const position = []
  const radius = (y, w) =>
    Array.from({ length: 8 }, (_, i) => {
      const x = [-0.78, 0.78, 1, 1, 0.78, -0.78, -1, -1][i],
        z = [1, 1, 0.7, -0.7, -1, -1, -0.7, 0.7][i]
      return [x * w, y, z * w * (sloped && x > 0 ? 0.68 : 1)]
    })
  // Chamfered octagonal ceramic panels with a beveled shoulder.
  const lower = radius(-0.5, 0.5),
    middle = radius(0.18, 0.5),
    upper = radius(0.5, 0.43)
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8
    for (const [lo, hi] of [
      [lower, middle],
      [middle, upper],
    ])
      position.push(...lo[i], ...lo[j], ...hi[i], ...hi[i], ...lo[j], ...hi[j])
    position.push(0, 0.5, 0, ...upper[i], ...upper[j], 0, -0.5, 0, ...lower[j], ...lower[i])
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  plain.set(sloped, g)
  return g
}
export function assembly(bp, hp) {
  const batches = new Map(),
    engines = []
  let x = 0,
    z = 0,
    slot = 0
  function add(shape, mat, dx, y, dz, w, h, d) {
    if (!batches.has(mat)) batches.set(mat, { positions: [], cells: [] })
    const { positions, cells } = batches.get(mat)
    const src = shape.attributes.position.array,
      index = shape.index?.array
    const count = index ? index.length : src.length / 3
    for (let j = 0; j < count; j++) {
      const a = (index ? index[j] : j) * 3
      positions.push(src[a] * w + x + dx, src[a + 1] * h + y, src[a + 2] * d + z + dz)
      if (j % 3 === 0) cells.push(slot)
    }
  }
  function block(mat, dx, y, dz, w, h, d) {
    add(cube, mat, dx, y, dz, w, h, d)
  }
  function tower(mat, y, r, h, dx = 0, dz = 0) {
    add(axle, mat, dx, y, dz, r, h, r)
  }
  function panel(mat, y, w, h, d, dx = 0, dz = 0, slope = false) {
    add(plate(slope), mat, dx, y, dz, w, h, d)
  }
  for (slot = 0; slot < bp.grid.length; slot++) {
    const k = bp.grid[slot]
    if (!k) continue
    const col = slot % GW,
      row = Math.floor(slot / GW)
    x = (col - 7) * pitchX
    z = (row - 4) * pitchZ
    const forward = col === 14 || !bp.grid[slot + 1]
    const port = !bp.grid[slot - GW],
      starboard = !bp.grid[slot + GW]
    const height = Math.max(0.28, 0.64 - 0.024 * Math.abs(x) - 0.055 * Math.abs(z))
    if (hp && hp[slot] <= 0) {
      panel('breach', -0.18, 1.1, 0.24, 0.77)
      block('plasma', 0.19, -0.03, -0.17, 0.38, 0.035, 0.06)
      continue
    }
    const top = height * 0.5
    // Structural spine and lower pressure hull.
    panel('keel', -0.06, 1.23, height + 0.12, 0.92, 0, 0, forward)
    panel('steel', -top - 0.09, 1.1, 0.14, 0.85, 0, 0, forward)
    if (!forward) block('keel', 0.57, -0.065, 0, 0.26, height * 0.62, 0.55)
    if (!port) block('keel', 0, -0.068, -0.49, 0.69, height * 0.65, 0.25)
    panel('blueSteel', top + 0.043, 1.16, 0.11, 0.89, 0, 0, forward)
    const t = top + 0.1
    if (k === 'armor') {
      const surface =
        (row + col) % 5 === 0
          ? 'trim'
          : Math.abs(row - 4) === 2 && col % 3 === 0
            ? 'paint'
            : 'armor'
      panel(surface, t + 0.076, forward ? 1.43 : 1.21, 0.22, 0.915, forward ? 0.12 : 0, 0, forward)
      block('trim', -0.26, t + 0.19, 0, 0.041, 0.023, 0.71)
      block('steel', 0.12, t + 0.19, 0.21, 0.34, 0.025, 0.044)
      if (forward) panel('steel', -0.044, 0.75, 0.18, 0.37, 0.64, 0, true)
    } else if (k === 'bridge') {
      panel('ceramic', t + 0.11, 1.25, 0.27, 0.89)
      panel('steel', t + 0.32, 0.86, 0.26, 0.68, -0.11)
      panel('core', t + 0.44, 0.69, 0.09, 0.68, -0.07)
      panel('ceramic', t + 0.53, 0.79, 0.13, 0.74, -0.12)
      for (const side of [-1, 1]) {
        tower('steel', t + 0.74, 0.027, 0.57, -0.36, side * 0.22)
        tower('beacon', t + 1.04, 0.035, 0.047, -0.36, side * 0.22)
      }
    } else if (k === 'drive') {
      add(drum, 'keel', -0.22, 0.042, 0, 0.81, 0.335, 0.335)
      add(drum, 'trim', -0.57, 0.04, 0, 0.22, 0.36, 0.36)
      add(drum, 'shadow', -0.69, 0.04, 0, 0.112, 0.306, 0.306)
      add(drum, 'core', -0.754, 0.04, 0, 0.073, 0.239, 0.239)
      engines.push([x - 0.794, 0.04, z, 0.221])
      panel('armor', t + 0.105, 0.96, 0.23, 0.89, 0.096)
      for (let j = 0; j < 5; j++)
        block('shadow', -0.19 + j * 0.135, t + 0.229, 0, 0.076, 0.04, 0.56)
      block('paint', 0.32, t + 0.242, 0, 0.108, 0.04, 0.57)
    } else if (k === 'core' || k === 'shield') {
      const shield = k === 'shield'
      tower('shadow', t + 0.11, 0.401, 0.22)
      tower('trim', t + 0.225, 0.346, 0.1)
      if (shield) {
        add(lens, 'paint', 0, t + 0.24, 0, 0.317, 0.252, 0.317)
        add(ring, 'green', 0, t + 0.258, 0, 0.365, 0.06, 0.365)
      } else {
        tower('keel', t + 0.33, 0.254, 0.22)
        tower('beacon', t + 0.453, 0.18, 0.05)
        for (let j = 0; j < 8; j++) {
          const theta = (tau * j) / 8
          tower('brass', t + 0.277, 0.058, 0.245, 0.3 * Math.sin(theta), 0.3 * Math.cos(theta))
        }
      }
    } else if (k === 'bay' || k === 'repair') {
      panel('shadow', t + 0.048, 1.14, 0.131, 0.865)
      if (k === 'bay') {
        for (const s of [-1, 1]) {
          block('trim', 0, t + 0.14, s * 0.34, 1.11, 0.11, 0.14)
          for (let j = 0; j < 4; j++)
            block('beacon', -0.42 + j * 0.28, t + 0.14, s * 0.211, 0.09, 0.026, 0.048)
        }
        block('steel', 0, t + 0.12, 0, 1.11, 0.034, 0.3)
      } else {
        block('green', 0, t + 0.121, 0, 0.65, 0.043, 0.143)
        block('green', 0, t + 0.123, 0, 0.143, 0.043, 0.56)
      }
    } else if (weapons[k]) {
      const long = k === 'rail' || k === 'beam'
      tower('shadow', t + 0.09, 0.37, 0.166)
      tower('trim', t + 0.234, 0.309, 0.18)
      panel('armor', t + 0.365, 0.6, 0.192, 0.543, -0.07)
      const color = k === 'ion' || k === 'arc' ? 'core' : k === 'acid' ? 'green' : 'plasma'
      if (k === 'missile' || k === 'flak') {
        for (let i = 0; i < 6; i++)
          tower(
            i === 2 ? color : 'shadow',
            t + 0.464,
            0.052,
            0.028,
            ((i % 3) - 1) * 0.135 - 0.07,
            i < 3 ? 0.092 : -0.092,
          )
      } else {
        const barrels = k === 'gun' || long ? [-0.115, 0.115] : [0]
        for (const s of barrels) {
          const len = long ? 0.98 : 0.58
          add(drum, 'keel', 0.1 + len / 2, t + 0.365, s, len, 0.069, 0.069)
          add(drum, 'steel', 0.1 + len, t + 0.365, s, 0.173, 0.089, 0.089)
          add(drum, color, 0.2 + len, t + 0.365, s, 0.027, 0.062, 0.062)
        }
      }
      block('paint', -0.18, t + 0.465, 0, 0.115, 0.035, 0.384)
    }
    if (port || starboard)
      for (const s of [-1, 1]) {
        if (s === -1 ? !port : !starboard) continue
        block('steel', 0, -0.014, s * 0.441, 0.846, 0.238, 0.077)
        for (let i = 0; i < 3; i++)
          block(
            i === 1 ? 'core' : 'beacon',
            -0.241 + i * 0.187,
            0.026,
            s * 0.484,
            0.106,
            0.05,
            0.022,
          )
      }
  }
  const ship = new T.Group()
  ship.name = bp.name
  for (const [key, batch] of batches) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(batch.positions, 3))
    g.computeVertexNormals()
    const color = key === 'paint' ? factions[bp.faction].color : paint[key]
    const material = new T.MeshStandardMaterial({
      name: key,
      color,
      roughness: 0.49,
      metalness: 0.33,
      emissive: hot.has(key) ? color : 0,
      emissiveIntensity: 0.79,
    })
    const mesh = new T.Mesh(g, material)
    mesh.name = key
    mesh.geometry.userData.cells = new Uint16Array(batch.cells)
    ship.add(mesh)
  }
  return { ship, engines }
}
export function releaseAssembly(ship) {
  ship.traverse((o) => {
    o.material?.dispose()
    o.geometry?.dispose()
  })
  ship.removeFromParent()
}
export function socketLabel(bp, id) {
  return (
    (bp.grid[id] ? parts[bp.grid[id]][0] : 'Empty') +
    ' · ' +
    ((id % GW) + 1) +
    ' / ' +
    (Math.floor(id / GW) + 1) +
    (id === center ? ' · Fixed' : '')
  )
}
