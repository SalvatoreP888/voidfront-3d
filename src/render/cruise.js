import * as T from 'three'

// Instanced secondary meshes keep a recognizable shape between the GLB and
// point-sprite distances. Closed hulls with a top and underside support full orbit.
export function cruiseHull(plan) {
  const positions = [],
    color = [],
    surface = []
  function face(a, b, c, value, paint = 0, hot = 0) {
    positions.push(...a, ...b, ...c)
    for (let j = 0; j < 3; j++) {
      color.push(value * 0.75, value * 0.83, value)
      surface.push(paint, hot, 0)
    }
  }
  function tube(segments, value, paint = 0, hot = 0) {
    const rings = segments.map(([x, w, h, z = 0, y = 0]) => [
      [x, y + h, z + w],
      [x, y - h, z + w],
      [x, y - h, z - w],
      [x, y + h, z - w],
    ])
    const a = rings[0],
      b = rings.at(-1)
    face(a[2], a[1], a[0], value * 0.38, paint, hot)
    face(a[0], a[3], a[2], value * 0.38, paint, hot)
    face(b[0], b[1], b[2], value, paint, hot)
    face(b[2], b[3], b[0], value, paint, hot)
    for (let j = 1; j < rings.length; j++)
      for (let k = 0; k < 4; k++) {
        const prev = rings[j - 1],
          next = rings[j],
          l = (k + 1) % 4
        const shade = k === 3 ? 1 : k === 1 ? 0.4 : 0.64
        face(prev[k], prev[l], next[k], value * shade, paint, hot)
        face(next[k], prev[l], next[l], value * shade, paint, hot)
      }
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
  } else if (plan === 'hive') {
    tube(
      [
        [-0.83, 0.14, 0.08],
        [-0.46, 0.29, 0.17],
        [-0.04, 0.2, 0.25],
        [0.56, 0.158, 0.13],
        [0.94, 0.019, 0.012],
      ],
      0.105,
      0.084,
    )
    for (const s of [-1, 1]) {
      tube(
        [
          [-0.86, 0.01, 0.01, s * 0.36, 0.21],
          [-0.53, 0.14, 0.12, s * 0.21, 0.09],
          [0.24, 0.099, 0.05, s * 0.14, 0.16],
        ],
        0.18,
        0.1,
      )
      tube(
        [
          [-0.49, 0.19, 0.13, s * 0.31, 0],
          [0.11, 0.15, 0.09, s * 0.44, 0.024],
          [0.62, 0.063, 0.047, s * 0.39, 0],
          [1, 0.008, 0.013, s * 0.21, -0.04],
        ],
        0.082,
        0.15,
      )
      tube(
        [
          [-0.28, 0.04, 0.018, s * 0.49, 0.07],
          [0.28, 0.028, 0.027, s * 0.51, 0.082],
          [0.68, 0.009, 0.013, s * 0.41, 0.02],
        ],
        0.25,
        0.68,
        0.41,
      )
    }
  } else {
    const fast = plan === 'scout'
    tube(
      [
        [-0.9, 0.22, 0.08],
        [-0.44, 0.255, 0.145],
        [0.41, 0.134, 0.09],
        [0.98, 0.047, 0.048],
      ],
      0.16,
      0.026,
    )
    tube(
      [
        [-0.71, 0.14, 0.135],
        [-0.24, 0.107, 0.25],
        [0.37, 0.069, 0.11],
        [0.68, 0.04, 0.09],
      ],
      fast ? 0.035 : 0.295,
      0.036,
    )
    for (const s of [-1, 1]) {
      if (fast) {
        tube(
          [
            [-0.86, 0.08, 0.02, s * 0.56],
            [-0.6, 0.29, 0.054, s * 0.31],
            [0.34, 0.086, 0.037, s * 0.14],
          ],
          0.18,
          0.12,
        )
        tube(
          [
            [-0.89, 0.081, 0.085, s * 0.34],
            [-0.28, 0.066, 0.125, s * 0.29],
            [0.41, 0.021, 0.039, s * 0.16],
          ],
          0.07,
          0.2,
        )
      } else {
        tube(
          [
            [-0.91, 0.105, 0.11, s * 0.25],
            [-0.56, 0.124, 0.14, s * 0.27],
            [0.13, 0.117, 0.105, s * 0.19],
            [0.7, 0.06, 0.07, s * 0.119],
          ],
          0.315,
          0.044,
        )
        tube(
          [
            [-0.67, 0.023, 0.024, s * 0.383, 0.02],
            [-0.12, 0.023, 0.018, s * 0.34, 0.02],
            [0.38, 0.01, 0.02, s * 0.231, 0],
          ],
          0.14,
          0.77,
          0.18,
        )
        tube(
          [
            [-0.65, 0.035, 0.1, s * 0.18, 0.12],
            [-0.42, 0.025, 0.11, s * 0.18, 0.12],
            [0.31, 0.013, 0.05, s * 0.11, 0.1],
          ],
          0.061,
          0.069,
        )
      }
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('hullColor', new T.Float32BufferAttribute(color, 3))
  g.setAttribute('surface', new T.Float32BufferAttribute(surface, 3))
  g.computeVertexNormals()
  return g
}
