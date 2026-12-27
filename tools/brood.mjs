import { shipLines } from '../src/render/ship-lines.js'

// Nidus vessels grow around a luminous ventral nerve. Segmented scales,
// tapered vanes and exposed brood cells give them a different construction
// from the Aegis ships even when seen in silhouette.
export function brood(k, shop) {
  const { loft, band, orb, box, cylinder, nozzle } = shop
  const pair = [-1, 1]
  const tau = Math.PI * 2
  shipLines('hive-' + k, (path, c) => loft(path, c, 0.56))
  function eye(x, y, z, r) {
    orb(x, y, z, r * 1.21, r * 0.86, r, 'obsidian')
    orb(x + r * 0.67, y + r * 0.15, z, r * 0.79, r * 0.66, r * 0.87, 'core')
    orb(x + r * 1.31, y + r * 0.17, z, r * 0.23, r * 0.33, r * 0.43, 'window')
  }
  function pulse(x, y, z, r) {
    nozzle(x, y, z, r, true)
    for (const s of pair) {
      loft(
        [
          [x - 3 * r, 0.1 * r, 0.1 * r, y + r * 1.8 * s, z],
          [x + 0.37 * r, 0.75 * r, 0.27 * r, y + s * 1.51 * r, z],
          [x + 1.8 * r, 1.05 * r, 0.64 * r, y + s * r * 1.56, z],
          [x + 5.64 * r, r, 0.5 * r, y + 0.85 * r * s, z],
        ],
        'scale',
      )
    }
  }
  // Overlapping plates on a curved carapace. The orange slit belongs to the
  // exposed trailing edge, with a second bevel wrapping around the underside.
  function scale(x, y, z, l, h, w, color = 'bone', dir = 1) {
    loft(
      [
        [x - l * 0.57, w * 0.12, h * 0.08, y + h * 0.69 * dir, z],
        [x - l * 0.11, w * 0.83, h * 0.72, y + h * 0.31 * dir, z],
        [x + l * 0.17, w, h * 0.84, y, z],
        [x + l * 0.52, w * 0.59, h * 0.62, y - h * 0.36 * dir, z],
      ],
      color,
      0.54,
    )
    loft(
      [
        [x - l * 0.41, w * 0.04, h * 0.02, y + h * 0.9 * dir, z],
        [x - l * 0.09, w * 0.08, h * 0.07, y + h * 1.04 * dir, z],
        [x + l * 0.29, w * 0.05, h * 0.04, y + h * 0.63 * dir, z],
      ],
      'core',
    )
  }
  function ribs(n, start, end, profile, glow = true) {
    for (let j = 0; j < n; j++) {
      const t = j / (n - 1),
        x = start + t * (end - start)
      const [r, y] = profile(t)
      cylinder(x, y, 0, r, 3.16, 'x', j % 3 ? 'chitin' : 'scale', 12, r * 0.88)
      if (glow) cylinder(x - 1.19, y, 0, r * 1.014, 0.44, 'x', 'core', 12)
    }
  }
  function quill(x, y, z, end, dy, dz, r) {
    loft(
      [
        [x, r, r, y, z],
        [x + (end - x) * 0.31, r * 0.76, r * 0.86, y + dy * 0.27, z + dz * 0.38],
        [end, r * 0.04, r * 0.04, y + dy, z + dz],
      ],
      'bone',
      0.5,
    )
  }
  switch (k) {
    case 0:
      pulse(-42, 0, 0, 4.85)
      for (const s of pair) {
        loft(
          [
            [-42, 0.47, 0.51, 8.97, s * 35],
            [-17, 3, 5, 3, s * 20],
            [19, 1, 1, 0, s * 8],
          ],
          'scale',
        )
        loft(
          [
            [-41, 0.4, 0.2, 9, s * 35],
            [-16, 1.2, 0.9, 6.8, s * 21],
            [14, 0.7, 0.3, 2.7, s * 9],
          ],
          'core',
        )
        scale(-9, 6.2, s * 8.3, 24, 3.1, 4.6, 'scale')
        eye(15, 2, s * 6, 2.66)
        quill(1, -2, s * 10, 32, -3, s * 0.81, 2.3)
      }
      eye(5, 8, 0, 5.71)
      quill(-20, 7, 0, -38, 14, 0, 5)
      break
    case 1:
      pulse(-45, 0, 0, 6.47)
      ribs(6, -31, 12, (t) => [14.86 - t * 1.63, 0])
      for (const s of pair) {
        pulse(-43, 0, s * 23, 4.3)
        for (let j = 0; j < 4; j++) {
          const x = -25 + j * 11
          scale(x, 7.3, s * 21, 16, 4.25, 8, j === 1 ? 'bone' : 'scale')
          orb(x, -5, s * 25, 4.1, 5.1, 6.7, 'paint')
          orb(x, -7, s * 28, 2.3, 2.9, 3.2, 'core')
        }
        eye(26, 2, s * 14, 4.4)
        quill(19, -4, s * 15, 47, -2, -s * 8, 4.5)
      }
      scale(-9, 12.2, 0, 32, 5, 10, 'scale')
      eye(35, 0, 0, 5.63)
      break
    case 2:
      pulse(-43, 0, 0, 5.87)
      ribs(7, -29, 9, (t) => [12.1 + Math.sin(t * 3.1) * 2.27 - 3 * t, 0])
      for (let i = 0; i < 5; i++)
        scale(i * 9 - 25, 10.4 - i * 0.87, 0, 15, 4.2, 7.1, i % 3 ? 'scale' : 'bone')
      for (const s of pair) {
        for (let j = 0; j < 4; j++) {
          const x = -14 + 9 * j
          scale(x, 10.1 - j * 1.39, s * (18 + 1.54 * j), 14, 4.51, 5.7, 'chitin')
          eye(x, 4.3 - j * 1.12, s * (23.5 + 1.14 * j), 2.52)
        }
        loft(
          [
            [-28, 0.33, 1.2, 3, s * 11],
            [-8, 0.89, 2, 4, s * 12],
            [18, 1.25, 2, -1, s * 18],
            [44, 0.18, 0.33, -5, s * 10],
          ],
          'core',
        )
        quill(14, -0.7, s * 24, 40, -9, s * 1.2, 2.4)
      }
      eye(24, 1, 0, 4.86)
      break
    case 3:
      pulse(-39, 0, 0, 6.2)
      ribs(5, -21, 10, (t) => [14 - t * 4, 0])
      for (const s of pair) {
        // Swept cutting edge with exposed conduits along the outer curve.
        loft(
          [
            [-16, 0.82, 1, 2, s * 24],
            [-6, 1.5, 2.1, 1, s * 37],
            [9, 1.2, 2, 2, s * 48],
            [28, 0.81, 1.8, 0, s * 43],
            [45, 0.15, 0.2, -7, s * 30],
          ],
          'core',
        )
        for (let j = 0; j < 5; j++) {
          const x = j * 8 - 13
          const z = (20 + 20 * Math.sin((j / 4) * 1.75)) * s
          scale(x, 7.35 - Math.abs(j - 2) * 0.77, z, 12, 3.47, 6.39, j % 3 ? 'scale' : 'bone')
          scale(x, -5 + s * 0.2, z, 12, 3, 6, 'chitin', -1)
        }
        eye(13, 2, 10 * s, 3.3)
        quill(9, 2, 25 * s, 28, -7, -6 * s, 4.29)
      }
      for (let j = 0; j < 4; j++) scale(-20 + j * 9, 8.9 - j * 0.94, 0, 17, 4.75, 9 - j, 'chitin')
      break
    case 4:
      pulse(-24, 0, 0, 4.68)
      for (const s of pair) {
        pulse(-14, 0, s * 9, 3.11)
        for (let j = 0; j < 8; j++) {
          const z = (12 + j * 4) * s
          const x = 19 - j * 4.26
          const y = 4 + j * 1.02
          loft(
            [
              [x - 18, 0.1, 0.1, y - 4, z - 3 * s],
              [x - 2, 2.6, 2.1, y, z],
              [x + 9, 1.53, 1.91, y - 3.48, z + 3 * s],
            ],
            j % 3 ? 'scale' : 'bone',
          )
          loft(
            [
              [x - 16, 0.09, 0.1, y - 3.5, z - 3 * s],
              [x - 2, 0.35, 0.33, y + 2.12, z],
              [x + 8, 0.22, 0.33, y - 1.21, z + 3 * s],
            ],
            'core',
          )
        }
        for (let i = 0; i < 3; i++) eye(22 + i * 3, 1, s * (11.4 - i * 2.7), 2.34)
        quill(-5, 3, s * 21, -33, 3, 6 * s, 3.1)
        for (let j = 0; j < 5; j++)
          scale(2 + 4 * j, -4.81, (18 + j) * s, 14, 3.91, 6.2, 'scale', -1)
      }
      for (let i = 0; i < 6; i++)
        scale(i * 8 - 21, 7.7 + Math.sin(i * 0.62) * 3, 0, 13, 4.2, 6 + i * 0.5, 'scale')
      break
    case 5:
      pulse(-51, -4, 0, 6.26)
      ribs(8, -33, 16, (t) => [17.8 + Math.sin(3.4 * t) * 1.52, -2])
      for (const s of pair) {
        pulse(-40, -5, 12 * s, 4.31)
        for (let j = 0; j < 7; j++) {
          const x = -27 + j * 9,
            h = Math.sin(j * 0.65)
          scale(x, 5 + h * 3, 17 * s, 16, 6.12, 7.4, j % 4 ? 'scale' : 'bone')
          scale(x, -12 - h * 2, 14 * s, 16, 5.12, 7.59, 'chitin', -1)
          eye(x - 1, -2, 21 * s, 2.52)
        }
        for (let j = 0; j < 5; j++) {
          quill(-23 + j * 8, 12 - j * 1.55, 5 * s, -38 + j * 9, 18.2 - j * 2.61, 0, 3.45)
        }
        eye(30, -2, s * 10, 3.7)
      }
      for (let j = 0; j < 6; j++)
        scale(-26 + 8 * j, 30 - 4.31 * j, 0, 17, 5.2, 5.9, j % 3 ? 'chitin' : 'scale')
      eye(45, -9, 0, 5.41)
      break
    case 6:
      pulse(-47, 5, 0, 6.16)
      for (const s of pair) {
        pulse(-35, 5, s * 13, 5.3)
        for (let j = 0; j < 6; j++) {
          const x = j * 9 - 28
          scale(x, 15.42 - j * 0.61, s * (9 + j * 2.94), 18, 6.71, 9.42, j % 3 ? 'chitin' : 'scale')
          const z = s * (14 + Math.sin(j * 0.62) * 3.6)
          // Translucent-looking, ribbed incubators cupped in a bone cage.
          orb(x, -9, z, 6.64, 11.97, 10.49, 'chitin')
          orb(x, -9, z + s * 1.91, 5.53, 10.97, 10.61, 'paint')
          orb(x, -11, z + s * 8.56, 3.18, 5.28, 4.21, 'core')
          loft(
            [
              [x - 3, 3.4, 2.1, 1, s * 22],
              [x - 1, 2.8, 6, -6, z + s * 10],
              [x + 1, 2.1, 3, -17, z + s * 8],
              [x + 4, 1, 1, -22, z],
            ],
            'bone',
          )
        }
        for (let j = 0; j < 4; j++) eye(17 + j * 4, 3.2 - j * 1.31, s * (19 - j * 3.71), 3.24)
      }
      for (let i = 0; i < 7; i++)
        scale(-33 + i * 10.3, 18.43 - Math.abs(i - 2) * 2.71, 0, 17, 5.43, 9.82, 'scale')
      break
    case 7:
      matriarch()
      break
    case 8:
      pulse(-46, 0, 0, 6.94)
      ribs(8, -30, 21, (t) => [25 + 7 * Math.sin(3.6 * t), 0])
      for (let j = 0; j < 12; j++) {
        const angle = (j * tau) / 12
        const y = Math.cos(angle),
          z = Math.sin(angle)
        for (let l = 0; l < 5; l++) {
          const x = -29 + l * 12,
            r = 21 + Math.sin(l * 0.7) * 7
          const w = 9.6
          const points = [
            [x - 11, 1, 1, y * (r + 7), z * (r + 7)],
            [x - 1, w, w, y * r, z * r],
            [x + 8, 6, 6, y * (r - 2), z * (r - 2)],
          ]
          loft(points, l === 2 ? 'bone' : (l + j) % 3 ? 'chitin' : 'scale', 0.58)
          if (l === 3) eye(x, y * (r + 8), z * (r + 8), 2.31)
        }
        quill(13, 21 * y, 21 * z, 40, 7 * y, 7 * z, 4.01)
      }
      eye(33, 0, 0, 9.71)
      break
    case 9:
      pulse(-50, 0, 0, 5.71)
      ribs(8, -40, -5, (t) => [13.2 - 4 * t, 0])
      for (let j = 0; j < 10; j++) {
        const x = 1 + j * 4.63,
          r = 6.82 - 0.51 * j
        cylinder(x, 0, 0, r, 3.56, 'x', 'scale', 9, r - 1)
        cylinder(x - 0.61, 0, 0, r * 1.04, 0.48, 'x', 'core', 9)
      }
      for (const s of pair) {
        pulse(-39, 0, 16 * s, 2.95)
        for (let j = 0; j < 6; j++) {
          const x = -31 + j * 8
          scale(
            x,
            6.7 - 0.55 * j,
            s * (15 - j * 1.1),
            14.3,
            4.73 - j * 0.43,
            5.91,
            j % 2 ? 'chitin' : 'scale',
          )
        }
        quill(10, 0, 6 * s, 41, 1.6, 3 * s, 1.81)
        eye(-2, -1, 10.1 * s, 2.74)
      }
      break
  }

  function matriarch() {
    // A broken crown: structural segments grow out from the four primary
    // vanes. The inner ring is a continuous vein lit by the nest's core.
    pulse(-51, 0, 0, 6.3)
    for (const s of pair) {
      pulse(-37, 2, 12 * s, 4.13)
      pulse(-33, -9, 6.3 * s, 3.15)
      for (let j = 0; j < 9; j++) {
        const x = -24 + 8.1 * j
        const z = (17 + Math.sin(j * 0.37) * 5.47) * s
        scale(
          x,
          14.1 - j * 1.83,
          z,
          15.7,
          6.36 - j * 0.48,
          6.86 - j * 0.47,
          j % 3 ? 'scale' : 'bone',
        )
        scale(x - 0.2, 2.1 - j * 1.26, z, 13.8, 3.53, 5.77 - j * 0.34, 'chitin', -1)
        if (j < 7) {
          eye(x, 6.7 - j * 1.27, z + 5.6 * s, 2.31 - j * 0.117)
          scale(
            x + 4,
            -13.7 - j * 0.88,
            z * 0.83,
            15.65,
            5.91 - j * 0.32,
            6.83 - j * 0.48,
            'scale',
            -1,
          )
        }
      }
      quill(-14, 4, s * 22, 26, 7, 16 * s, 3.61)
      quill(-6, 6, s * 20, 31, 14, 9 * s, 2.54)
      quill(-7, -9, s * 15, 34, -16, 6 * s, 3.37)
    }
    band(-12, 0, 0, 36.5, 2.27, 'x', 'chitin', 56)
    band(-9.87, 0, 0, 36.37, 0.84, 'x', 'core', 56)
    band(-13, 0, 0, 33.58, 0.72, 'x', 'bone', 56)
    band(-10.99, 0, 0, 31.8, 0.41, 'x', 'hazard', 56)
    for (let i = 0; i < 28; i++) {
      const angle = (i * tau) / 28
      const y = Math.cos(angle),
        z = Math.sin(angle)
      const point = (r) => [y * r, z * r]
      const high = i % 7 === 0
      const radius = high ? 45 : 39
      loft(
        [
          [-29 - (i % 3) * 2, 0.3, 0.3, ...point(radius + 2)],
          [-17, 4.5, 4.5, ...point(radius - 0.7)],
          [-12, 4.2, 4.2, ...point(37.9)],
          [-5, 1, 1, ...point(36.2)],
        ],
        i % 3 ? 'scale' : 'bone',
        0.46,
      )
      if (i % 7 === 0) {
        loft(
          [
            [-26, 2, 2, ...point(12)],
            [-19, 5.4, 5.4, ...point(25)],
            [-13, 5, 5, ...point(38)],
            [-3, 1.6, 1.6, ...point(43)],
          ],
          'scale',
        )
      }
      box(-9.2, 35.62 * y, 35.62 * z, 1.09, 4.41, 0.48, 'chitin', [angle, 0, 0])
      eye(-9.91, y * 39, z * 39, high ? 2.85 : 1.34)
    }
    for (let j = 0; j < 8; j++) {
      scale(-22 + j * 7.63, 26.4 - 2.13 * j, 0, 13, 4.65, 4.12, 'chitin')
      scale(-18 + j * 7.51, -23.6 + 2.12 * j, 0, 13, 4.25, 4.41, 'chitin', -1)
    }
    ribs(6, -34, -4, (t) => [13 + Math.sin(t * 2) * 2, 0])
    orb(12, 0, 0, 14, 11, 11, 'obsidian')
    orb(21, 0, 0, 8.8, 8.83, 8.83, 'core')
    band(19.2, 0, 0, 9.7, 1.24, 'x', 'bone', 26)
    band(24, 0, 0, 8.2, 0.86, 'x', 'chitin', 24)
    eye(28, 0, 0, 4.62)
  }
}
