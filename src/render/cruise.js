import * as T from 'three'
import { shipLines } from './ship-lines.js'

const tints = {
  armor: [0.49, 0.04],
  steel: [0.108, 0.02],
  plate: [0.252, 0.08],
  keel: [0.06],
  glass: [0.04],
  chitin: [[0.016, 0.011, 0.029], 0.035],
  scale: [[0.102, 0.066, 0.12], 0.031],
  bone: [[0.32, 0.177, 0.124], 0.025],
  paint: [0.16, 0.9],
  bronze: [[0.94, 0.29, 0.034]],
  amber: [[0.93, 0.5, 0.22], 0, 1.35],
  obsidian: [[0.009, 0.006, 0.023]],
  blue: [0.26, 0.9, 0.48],
  light: [0.65, 0.03, 0.33],
  core: [0.26, 0.98, 1.05],
}

// Instanced secondary meshes keep a recognizable shape between the GLB and
// point-sprite distances. Closed hulls with a top and underside support full orbit.
export function cruiseHull(key, tiny = false) {
  const plan = key.split('-')[0]
  const positions = [],
    color = [],
    surface = []
  function face(a, b, c, value, paint = 0, hot = 0) {
    positions.push(...a, ...b, ...c)
    for (let j = 0; j < 3; j++) {
      if (Array.isArray(value)) color.push(...value)
      else color.push(value * 0.75, value * 0.83, value)
      surface.push(paint, hot, 0)
    }
  }
  // Beveled armor and a shaded underside keep even a forty-pixel
  // cruiser from reading as a featureless rectangular prism.
  function tube(segments, value, paint = 0, hot = 0, trim = false) {
    const k = plan === 'hive' ? 0.42 : 0.67
    const shape = trim
      ? [
          [1, 1],
          [-1, 1],
          [-1, -1],
          [1, -1],
        ]
      : [
          [k, 1],
          [-k, 1],
          [-1, k],
          [-1, -k],
          [-k, -1],
          [k, -1],
          [1, -k],
          [1, k],
        ]
    const rings = segments.map(([x, w, h, z = 0, y = 0]) =>
      shape.map(([v, u]) => [x, y + h * v, z + w * u]),
    )
    const shaded = (amount) =>
      Array.isArray(value) ? value.map((v) => v * amount) : value * amount
    const a = rings[0],
      b = rings.at(-1)
    for (let i = 1; i < shape.length - 1; i++) {
      face(a[0], a[i + 1], a[i], shaded(0.56), paint, hot)
      face(b[0], b[i], b[i + 1], value, paint, hot)
    }
    for (let j = 1; j < rings.length; j++)
      for (let i = 0; i < shape.length; i++) {
        const A = rings[j - 1],
          B = rings[j],
          next = (i + 1) % shape.length
        const tint = shaded(0.76 + 0.16 * (shape[i][0] + shape[next][0]))
        face(A[i], A[next], B[i], tint, paint, hot)
        face(B[i], A[next], B[next], tint, paint, hot)
      }
  }
  function block(x, y, z, l, h, w, material) {
    const [v, p, f] = tints[material]
    tube(
      [
        [(x - l / 2) / 50, w / 100, h / 100, z / 50, y / 50],
        [(x + l / 2) / 50, w / 100, h / 100, z / 50, y / 50],
      ],
      v,
      p,
      f,
      true,
    )
  }
  if (plan === 'relay') {
    // Match the silhouette of the full, counter-braced station even with the
    // performance preset. Two crossed orbital rings surround the axial dock.
    const pieces = [
      [new T.TorusGeometry(0.91, 0.059, 4, 20).rotateX(Math.PI * 0.5), 0.34, 0.32, 0],
      [new T.TorusGeometry(0.9, 0.038, 4, 20), 0.36, 0.89, 0.32],
      [new T.CylinderGeometry(0.29, 0.29, 1.37, 8), 0.17, 0.12, 0],
      [new T.CylinderGeometry(0.5, 0.5, 0.38, 10), 0.46, 0.02, 0],
      [new T.CylinderGeometry(0.51, 0.51, 0.12, 10), 0.18, 0.93, 0.72],
      [new T.BoxGeometry(1.85, 0.12, 0.14), 0.36, 0.14, 0],
      [new T.BoxGeometry(0.14, 0.12, 1.85), 0.36, 0.14, 0],
    ]
    for (const [g, shade, paint, hot] of pieces) {
      const a = g.attributes.position.array
      for (const j of g.index.array) {
        positions.push(a[j * 3], a[j * 3 + 1], a[j * 3 + 2])
        color.push(shade * 0.75, shade * 0.83, shade)
        surface.push(paint, hot, 0)
      }
      g.dispose()
    }
  } else if (plan === 'lens') {
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6,
        b = ((i + 1) * Math.PI) / 6
      const u = [Math.cos(a), 0, Math.sin(a) * 0.79],
        v = [Math.cos(b), 0, Math.sin(b) * 0.79]
      face(u, v, [0, -0.24, 0], 0.23, 0.23)
      face(v, u, [0, 0.23, 0], 0.29, i % 3 === 0 ? 0.78 : 0.12)
    }
    tube(
      [
        [-0.36, 0.19, 0.17],
        [-0.17, 0.25, 0.31],
        [0.27, 0.17, 0.16],
      ],
      0.094,
      0.12,
    )
  } else {
    const part = (path, color) => {
      const stations = path.map(([x, w, h, y = 0, z = 0]) => [
        x / 50,
        w / 50,
        h / 50,
        z / 50,
        y / 50,
      ])
      if (!tiny) return tube(stations, ...tints[color])
      // A closed, faceted low-detail hull for each subassembly. Keeping
      // the separate rails, nacelles and outriggers makes negative space
      // survive the transition to the smallest instanced level.
      const [value, paint = 0, hot = 0] = tints[color]
      const ridge = stations.map(([x, w, h, z, y]) => [
        [x, y + h, z],
        [x, y, z + w],
        [x, y - h, z],
        [x, y, z - w],
      ])
      const last = ridge.at(-1)
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4
        const a = ridge[0][i]
        const b = ridge[0][j]
        const end = last[i]
        const mid = ridge[Math.floor((ridge.length - 1) / 2)]
        const c = mid[i],
          d = mid[j]
        if (ridge.length > 2) {
          face(a, b, c, value, paint, hot)
          face(c, b, d, value, paint, hot)
        }
        face(c, d, end, value, paint, hot)
        face(end, d, last[j], value, paint, hot)
      }
      face(ridge[0][2], ridge[0][1], ridge[0][0], value, paint, hot)
      face(ridge[0][0], ridge[0][3], ridge[0][2], value, paint, hot)
      face(last[0], last[1], last[2], value, paint, hot)
      face(last[2], last[3], last[0], value, paint, hot)
    }
    shipLines(key.includes('-') ? key : key + '-4', part, tiny ? () => {} : part)
    if (!tiny) accents(key, block)
    if (key === 'hive-7') {
      const hoop = new T.TorusGeometry(0.74, 0.048, 4, tiny ? 12 : 24)
        .rotateY(Math.PI / 2)
        .translate(-0.28, 0, 0)
      const vertices = hoop.attributes.position
      const at = (j) => [vertices.getX(j), vertices.getY(j), vertices.getZ(j)]
      const triangles = hoop.index.array
      for (let k = 0; k < triangles.length; k += 3)
        face(at(triangles[k]), at(triangles[k + 1]), at(triangles[k + 2]), 0.09, 0.44, 0.2)
      hoop.dispose()
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('hullColor', new T.Float32BufferAttribute(color, 3))
  g.setAttribute('surface', new T.Float32BufferAttribute(surface, 3))
  g.computeVertexNormals()
  return g
}

// Small, high-contrast details at the same landmarks as the full models.
// Keep this level cheap enough for whole flotillas in the medium lens.
function accents(key, plate) {
  const [family, number] = key.split('-')
  const k = +number
  for (const s of [-1, 1]) {
    if (family === 'hive') {
      const [length, aspect, base, level, top, tip] = [
        [41, 3, -8, 6, 2, 16],
        [34, 7, -7, 12, 2, 26],
        [41, 5, -7, 10, 2, 24],
        [32, 6, -6, 8, 2, 21],
        [47, 8, -4, 10, 2, 29],
        [58, 10, -5, 12, -5, 34],
        [51, 12, -4, 15, -4, 34],
        [57, 10, -9, 14, -3, 25],
        [42, 19, 0, 22, 1, 34],
        [48, 7, -21, 9, 1, 12],
      ][k]
      plate(tip, top, s * aspect * 0.56, k === 9 ? 36 : 7, k === 0 ? 1.7 : 3.3, 3.1, 'amber')
      plate(base, level, aspect * s, length, 2.2, 3.7, 'obsidian')
      plate(base, level + 0.42, aspect * s, length * 0.74, 1.87, 1.64, 'blue')
      if (k > 0)
        for (let j = 0; j < 3; j++) {
          const x = base + (j - 1) * length * 0.31
          plate(
            x,
            level - 1.33 - 1.3 * Math.abs(j - 1),
            s * (aspect + 3),
            length * 0.216,
            3.8,
            6.6,
            'bone',
          )
        }
      if (k === 6) plate(-10, -18, 14 * s, 18, 6, 5, 'amber')
      if (k === 8) plate(0, 1, 31 * s, 36, 8, 5, 'bone')
      if (k === 5 || k === 7) plate(-4, 0, 21 * s, 31, 7, 5, 'obsidian')
    } else if (family === 'scout') {
      const pod = k === 4 ? 28 : 14
      plate(-18, 4, pod * s, 27, 5, 9, 'steel')
      plate(-12, 7, pod * s, 5.6, 1.3, 9.1, 'paint')
      if (k === 4) plate(12, -6, 13 * s, 24, 4.8, 7, 'armor')
    } else if (family === 'aegis') {
      if (k === 6) {
        plate(0, 8, 24 * s, 91, 1.8, 14, 'keel')
        plate(-6, 9, 24 * s, 47, 0.8, 0.88, 'light')
        plate(29, 9, 24 * s, 13, 0.9, 1.33, 'bronze')
        plate(-12, 1, 34 * s, 41, 4, 1, 'blue')
      } else if (k === 3) {
        plate(35, 7, 16 * s, 10, 3, 13, 'light')
        plate(34, 9, 16 * s, 5, 1.1, 13, 'paint')
        plate(45, 0, 15 * s, 2.1, 4.7, 10, 'keel')
      } else if (k === 8) {
        plate(0, 12, 28 * s, 23, 6, 11, 'armor')
        plate(0, 15, 28 * s, 12, 3, 12, 'paint')
        plate(1, 19, 13 * s, 32, 3.1, 9, 'steel')
      } else if (k === 9) {
        for (let j = 0; j < 5; j++) plate(j * 11 - 13, 0, s * 9, 4, 11, 12, 'steel')
      } else {
        const [x, y, z, l] =
          k === 2
            ? [-22, 6, 17, 18]
            : k === 4
              ? [-14, 8.5, 15, 36]
              : k === 5
                ? [-9, 11, 21, 54]
                : [-3, 8, 13, 60]
        plate(x, y, s * z, l, 3.2, 7, 'plate')
        plate(x - 0.29 * l, y + 0.85, s * z, l * 0.16, 5.2, 9, k === 7 ? 'bronze' : 'paint')
        plate(x, 0, s * (z + 6), l, 5.3, 2.43, 'steel')
        plate(x, 0.4, s * (z + 7.21), l * 0.82, 0.88, 1.3, 'light')
        if (k === 7) plate(x + 0.36 * l, y, s * z, 6, 6, 9, 'bronze')
      }
    }
  }
  if (family === 'aegis' && k !== 8) {
    const height = [0, 0, 17, 14, 16, 24, 20, 19, 0, 10][k]
    plate(k === 7 ? -18 : -13, height, 0, 12, 4.4, 10, 'steel')
    plate(k === 7 ? -18 : -13, height + 2.54, 0, 7, 2.6, 7.8, 'armor')
    if (k !== 9 && k !== 6)
      for (let j = 0; j < (k === 5 ? 3 : 2); j++) {
        plate(11 + j * 11, (k === 5 ? 14 : k === 2 ? 6 : 8) - j, 0, 6.5, 3.5, 7.21, 'keel')
      }
  }
}
