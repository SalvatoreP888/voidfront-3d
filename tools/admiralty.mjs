import { shipLines } from '../src/render/ship-lines.js'
import { sovereign } from './sovereign.mjs'

// Aegis naval architecture. Hull sections also generate the instanced
// flight meshes. Fit the individual ships with their own machinery.
export function admiralty(k, shop) {
  if (k === 7) return sovereign(shop)
  const { loft, plate, box, cylinder, nozzle, turret, radiator, deck, band } = shop
  const sides = [-1, 1]
  shipLines('aegis-' + k, loft)

  function exhaust(x, y, z, r) {
    nozzle(x, y, z, r)
    cylinder(x + 3 * r, y, z, 1.45 * r, 3.7 * r, 'x', 'steel', 12, 1.28 * r)
    for (let i = 0; i < 3; i++)
      cylinder(
        x + r * (1.48 + i * 0.69),
        y,
        z,
        r * (1.49 - i * 0.039),
        r * 0.17,
        'x',
        i === 1 ? 'copper' : 'keel',
        12,
      )
    for (let i = 0; i < 8; i++) {
      const turn = (i * Math.PI) / 4
      box(
        x + r * 2.39,
        y + r * 1.43 * Math.cos(turn),
        z + r * 1.43 * Math.sin(turn),
        r * 2.62,
        r * 0.17,
        r * 0.26,
        'plate',
        [turn, 0, 0],
      )
    }
  }
  // A stepped command island with a glass gallery and directional aerials.
  function bridge(x, y, z, r) {
    const b = (dx, dy, dz, l, h, w, c) =>
      box(x + dx * r, y + dy * r, z + dz * r, l * r, h * r, w * r, c)
    plate(x, y, z, 11 * r, 3.6 * r, 8.9 * r, 'steel')
    plate(x - r, y + 1.6 * r, z, 7.2 * r, 3.3 * r, 7.6 * r, 'armor')
    b(-1, 3, 0, 6.4, 0.85, 7.47, 'glass')
    b(-1, 3.57, 0, 6.8, 0.42, 7.96, 'plate')
    b(-1.7, 4.23, 0, 3.9, 1.1, 4.3, 'plate')
    b(-1.85, 4.82, 0, 2.44, 0.37, 3.75, 'white')
    b(-2.1, 5.8, 0, 0.47, 3.6, 0.53, 'steel')
    b(-2.1, 6.83, 0, 0.73, 0.29, 4.38, 'plate')
    for (let i = -4; i <= 4; i++) b(2.24, 3, i * 0.76, 0.09, 0.31, 0.47, i % 3 ? 'window' : 'core')
    for (const s of sides) {
      for (let i = 0; i < 5; i++)
        b(-3.4 + 1.18 * i, 3, s * 3.76, 0.7, 0.33, 0.13, i % 4 === 0 ? 'core' : 'window')
      b(-1.65, 5.17, s * 1.46, 0.19, 2.96, 0.2, 'armor')
      b(-1.65, 6.72, s * 1.46, 0.21, 0.23, 0.21, 'hazard')
      b(-4.2, 0.4, s * 4.03, 2.45, 2.63, 1.16, 'paint')
    }
  }
  function stripe(x, y, z, w) {
    for (const [pos, l] of [
      [0, 2.9],
      [-2.72, 0.77],
    ])
      box(x + pos, y, z, l, 0.29, w, 'paint')
  }
  // Cross-sections below continue through the deck to the underside.
  function belt(x, y, z, l, h, n, s) {
    box(x, y, z, l, h, 1.15, 'keel')
    for (let j = 0; j < n; j++) {
      const xx = x + (j - (n - 1) / 2) * (l / n)
      box(
        xx,
        y + 0.29 * h,
        z + s * 0.59,
        (l / n) * 0.88,
        h * 0.31,
        0.82,
        j % 5 === 2 ? 'paint' : 'plate',
      )
      box(xx, y - 0.34 * h, z + s * 0.56, (l / n) * 0.94, h * 0.24, 0.76, 'steel')
      for (let i = 0; i < 3; i++)
        box(
          xx + (((i - 1) * l) / n) * 0.24,
          y,
          z + 0.6 * s,
          (l / n) * 0.138,
          0.24,
          0.27,
          (i + j) % 3 ? 'window' : 'core',
        )
    }
  }
  // Short interlocking runs follow the taper instead of disappearing into
  // the hull. The waist carries transfer locks, windows and broadside guns.
  function casemate(x, y, z, l, h, s, index) {
    const wall = (dx, dy, dz, w, t, d, c) => box(x + dx, y + dy, z + dz * s, w, t, d, c)
    wall(0, 0, -1.18, l, h, 3.15, 'steel')
    wall(0, 0, 0.46, l * 0.93, h * 0.76, 0.44, 'shadow')
    for (const dir of sides) {
      wall(0, dir * h * 0.415, 0.63, l * 0.98, h * 0.19, 1.74, dir > 0 ? 'plate' : 'keel')
      wall(0, dir * h * 0.26, 0.61, l * 0.98, h * 0.086, 0.66, 'steel')
    }
    if (index % 3 === 1) {
      wall(0, 0, 0.63, l * 0.75, h * 0.79, 1.54, 'plate')
      wall(0, 0, 1.51, l * 0.63, h * 0.51, 0.39, 'shadow')
      for (let i = 0; i < 4; i++) {
        const dx = (i - 1.5) * l * 0.147
        cylinder(x + dx, y, z + 1.83 * s, 0.83, 2.43, 'z', 'steel', 8)
        cylinder(x + dx, y, z + 3.08 * s, 0.61, 0.18, 'z', 'shadow', 8)
        cylinder(x + dx, y, z + 3.19 * s, 0.28, 0.11, 'z', 'hazard', 6)
      }
    } else {
      for (let j = 0; j < 6; j++) {
        const dx = (j - 2.5) * l * 0.141
        wall(dx, 0, 0.73, l * 0.083, h * 0.064, 0.22, (j + index) % 4 ? 'window' : 'core')
        wall(dx, -h * 0.15, 0.72, l * 0.093, h * 0.045, 0.19, 'plate')
      }
    }
    wall(-0.46 * l, 0, 0.52, l * 0.076, h, 1.97, index % 3 === 1 ? 'paint' : 'armor')
  }
  switch (k) {
    case 2:
      exhaust(-45, 0, 0, 4.16)
      bridge(-13, 17, 0, 0.71)
      for (const s of sides) {
        exhaust(-48, -1, s * 18, 3.53)
        plate(-26, 5.6, s * 17, 17, 1.7, 8, 'armor')
        stripe(-26, 6.51, s * 17, 7.15)
        radiator(-17, 5.7, s * 16, 6, 0.86, 'plate')
        belt(-24, -0.7, 23.1 * s, 17, 5, 4, s)
        box(12, 3.5, s * 5.23, 23, 2.43, 1.6, 'paint', [0, s * 0.047, 0])
        cylinder(31, -0.4, s * 3.5, 1.38, 29, 'x', 'steel')
        cylinder(44, -0.4, s * 3.5, 1.6, 4.3, 'x', 'keel')
      }
      plate(12, 6.1, 0, 19, 1.45, 10.7, 'plate')
      deck(0, 7.8, 0, 6.3, 7, 11)
      turret(10, 6.9, 0, 3.2)
      turret(25, 4.3, 0, 2.45)
      turret(-6, -6, 0, 3.1, -1)
      break
    case 3:
      for (const s of sides) {
        exhaust(-50, 0, s * 8, 4.83)
        plate(-29, 8.4, s * 9, 20, 1.9, 9, 'armor')
        stripe(-32, 9.4, s * 9, 8)
        radiator(-24, 9.49, s * 9, 7, 0.66, 'steel')
        belt(-26, -0.6, s * 16.4, 21, 7, 5, s)
        plate(34, 7.4, s * 16, 12, 1.66, 14, 'white')
        box(35, 8.3, s * 15, 10, 0.31, 5, 'paint')
        turret(29, 7.71, s * 8, 2.86)
        turret(31, -6.36, s * 17, 3.5, -1)
        for (let i = 0; i < 4; i++) {
          const z = s * (6.1 + 5.35 * i)
          cylinder(42, -0.31, z, 2.58, 9.6, 'x', 'steel')
          cylinder(46.4, -0.31, z, 2.15, 1.3, 'x', 'shadow')
          cylinder(46.97, -0.31, z, 1.11, 0.28, 'x', 'hazard')
          cylinder(47.12, -0.31, z, 0.85, 0.26, 'x', 'steel')
        }
        belt(33, 0, 26.7 * s, 11.8, 6.2, 3, s)
      }
      bridge(-11, 13.65, 0, 0.94)
      deck(-4, 11.8, 0, 7, 7, 20)
      turret(12, 6.4, 0, 3.61)
      turret(-18, -7.31, 0, 3.38, -1)
      break
    case 4:
      exhaust(-49, 0, 0, 4.53)
      bridge(-8, 15, 0, 1.01)
      for (const s of sides) {
        exhaust(-48, -0.6, 11 * s, 3.88)
        for (const [j, [x, z]] of [
          [-33, 19.2],
          [-23, 20],
          [-13, 18.8],
          [-3, 17.14],
          [7, 15.66],
        ].entries())
          casemate(x, 0.12, z * s, 9.93, 6.24, s, j)
        box(-3, 6.51, s * 7.21, 16.2, 2.6, 2.46, 'steel')
        for (let i = 0; i < 6; i++) {
          const x = -33 + i * 11
          const z = (13.9 - 0.066 * (x + 33)) * s
          plate(x, 8.2 - 0.044 * (x + 33), z, 10.76, 2.5, 7.54, i % 3 ? 'armor' : 'plate')
          if (i === 1) stripe(x, 9.6, z, 7)
          if (i === 2 || i === 4) turret(x, 8.1 - 0.041 * (x + 33), z, 2.48)
          if (i % 2 === 0) radiator(x, -5.91, z, 7, 0.81, 'copper')
        }
        loft(
          [
            [0, 1.2, 2.3, 0, 16 * s],
            [12, 2.6, 3.2, 0, 13 * s],
            [44, 0.66, 1.2, 0, 6 * s],
          ],
          'paint',
        )
      }
      deck(-27, 8, 0, 18, 14, 37)
      turret(-23, 8, 0, 3.41)
      for (let i = 0; i < 3; i++) {
        turret(13 + i * 10, 7.2 - i * 0.94, 0, 3.19 - i * 0.21)
        turret(9 + i * 9, -5.2 + i * 0.46, 0, 3.07, -1)
      }
      break
    case 5:
      exhaust(-52, 0, 0, 6.2)
      bridge(-15, 23.5, 0, 1.34)
      for (const s of sides) {
        exhaust(-51, 0, s * 14.8, 5.1)
        for (const [j, [x, z]] of [
          [-35.2, 26.17],
          [-24, 28.32],
          [-12.8, 27.7],
          [-1.6, 26.29],
          [9.6, 24.91],
          [20.8, 23.49],
          [32, 19.93],
        ].entries()) {
          casemate(x, 0.69, z * s, 11.12, 10.64, s, j)
          plate(
            x,
            7.44,
            z * s - s * 1.86,
            10.91,
            3.58,
            6.23,
            j === 1 || j === 5 ? 'paint' : 'armor',
          )
          if (j === 1 || j === 4) box(x + 3.5, 0.88, (z + 2.24) * s, 0.71, 10.46, 0.97, 'ochre')
        }
        for (let j = 0; j < 4; j++) {
          const x = -24 + j * 4.62
          box(x, 18, 8.61 * s, 3.78, 6.33, 1.5, 'steel')
          box(x, 18, 9.32 * s, 2.52, 4.94, 0.91, j === 1 ? 'paint' : 'plate')
          box(x, 18, 9.88 * s, 2.52, 0.51, 0.48, 'window')
        }
        for (let i = 0; i < 6; i++) {
          const x = -37 + i * 13,
            z = s * (19.91 - 0.088 * (x + 28))
          plate(x, 10.1 - 0.033 * (x + 20), z, 12.6, 2.75, 10.8, i === 4 ? 'plate' : 'armor')
          if (i === 0 || i === 4) stripe(x, 11.9 - 0.033 * (x + 20), z, 10)
          if (i === 1 || i === 2) radiator(x, 11.78, z, 9, 0.89, 'steel')
          if (i >= 3) turret(x, 11.21 - i * 0.2, z, 3.24)
          turret(x, -8.8, z, 2.85, -1)
          plate(x, -5.1, z + s * 3, 11.37, 5.2, 6.8, 'plate')
        }
        for (let i = 0; i < 4; i++) {
          const z = s * (2.5 + i * 2.71)
          box(47, -4, z, 0.3, 2.4, 1.72, 'shadow')
          box(47.22, -3.82, z, 0.5, 0.33, 1.64, 'window')
        }
        cylinder(36, 1, 13 * s, 2.6, 28, 'x', 'steel')
        cylinder(48, 1, 13 * s, 2.69, 5, 'x', 'keel')
      }
      plate(-29, 14, 0, 14.6, 2, 16, 'armor')
      deck(-30, 15.1, 0, 14, 13, 31)
      for (let i = 0; i < 4; i++) {
        turret(3 + i * 11, 13.3 - 0.98 * i, 0, 4.5 - 0.31 * i)
        turret(-22 + i * 13, -11.4, 0, 3.76, -1)
      }
      break
    case 6:
      exhaust(-48, -1, 0, 4.64)
      bridge(-10, 18, 0, 1.13)
      for (const s of sides) {
        const z = 24 * s
        for (const beam of sides) exhaust(-52, 0, z + beam * 4.3, 2.71)
        // Long recessed runway, lifeboat apertures, edge beacons and
        // alternating approach bars give this hull a visible direction.
        box(0, 7.51, z, 93.4, 1.84, 18, 'plate')
        box(0, 8.47, z, 93.8, 0.19, 13.3, 'shadow')
        for (const edge of sides) {
          box(0, 8.62, z + edge * 6.1, 91.8, 0.13, 0.38, 'white')
          box(0, 8.69, z + edge * 7.61, 94, 0.98, 2.1, 'armor')
          for (let j = 0; j < 19; j++)
            box(j * 5 - 45, 9.24, z + edge * 7.38, 1.47, 0.24, 0.58, j < 4 ? 'hazard' : 'core')
        }
        for (let i = 0; i < 14; i++) box(i * 6.31 - 41, 8.61, z, 3.3, 0.18, 0.37, 'white')
        for (let i = 0; i < 6; i++) box(-43, 8.67, z + (i - 2.5) * 1.74, 5.87, 0.21, 0.98, 'white')
        for (let j = 0; j < 3; j++) {
          const x = 26 + j * 5
          for (const edge of sides)
            box(x, 8.71, z + edge * 2.41, 0.81, 0.19, 5.43, 'ochre', [0, -edge * 0.51, 0])
        }
        belt(0, 0, s * 33.9, 65, 8.1, 13, s)
        for (let i = 0; i < 5; i++) {
          const x = i * 15 - 30
          plate(x, -5.8, z, 14.71, 3.6, 13.71, 'steel')
          turret(x, -7.5, z, 2.78, -1)
          box(x, -0.55, z + 10 * s, 10, 2.5, 0.55, 'glass')
          box(x, 0.51, z + 10.3 * s, 8.5, 0.46, 0.28, 'core')
        }
        box(43, 1.5, z, 11, 6.3, 12.91, 'steel')
        box(48.65, 1.51, z, 0.6, 4.81, 11.32, 'shadow')
        box(49, 3.73, z, 0.22, 0.39, 10.1, 'core')
        turret(-21, 9.21, s * 11, 2.21)
        turret(0, 8.1, s * 9, 2.42)
      }
      for (const s of sides) {
        for (let i = 0; i < 5; i++) {
          const x = -19 + i * 4.03
          plate(x, 11.63 - i * 0.72, 5.19 * s, 3.63, 6.26, 2.49, 'steel')
          box(x, 12 - i * 0.72, 6.52 * s, 2.64, 4.33, 0.68, i === 1 ? 'paint' : 'plate')
          box(x, 11.8 - i * 0.72, 6.91 * s, 2.54, 0.41, 0.28, 'window')
        }
        for (let k = 0; k < 4; k++) {
          const x = -30.6 + k * 16.4
          box(x, 2.1, s * 34.06, 10.23, 2.36, 1.19, 'steel')
          box(x, 2.67, s * 34.72, 8.48, 0.29, 0.29, 'window')
        }
        for (const x of [-38, -34, 32]) box(x, -0.14, 33.4 * s, 2.76, 9.81, 2.9, 'paint')
      }
      stripe(15, 5.61, 0, 9)
      deck(-27, 8, 0, 13.1, 9, 17)
      break
    case 8:
      for (const j of [-1, 0, 1]) exhaust(-43, -0.72, j * 11.66, 4.08)
      for (const s of sides) {
        cylinder(1, 9 * s, 0, 30, 7, 'y', 'plate', 20)
        cylinder(1, 14 * s, 0, 24, 4, 'y', 'armor', 20)
        band(1, 15.94 * s, 0, 21, 0.49, 'y', 'paint', 28)
        cylinder(1, 17 * s, 0, 16.8, 4, 'y', 'steel', 14)
        for (let i = 0; i < 8; i++) {
          const angle = (i * Math.PI) / 4 + 0.18
          const x = Math.cos(angle),
            z = Math.sin(angle)
          turret(1 + x * 26, 12 * s, z * 26, 3.98, s)
          box(1 + x * 32, 9 * s, z * 32, 7, 3, 13, i % 2 ? 'paint' : 'armor', [0, -angle, 0])
          turret(1 + x * 14, 18 * s, z * 14, 2.75, s)
        }
        casemate(0, 0, 49 * s, 13.52, 9.1, s, 1)
        for (let i = -1; i <= 1; i++) {
          const z = (42 - 6.21 * Math.abs(i)) * s
          plate(15 * i, 0, z, 14.3, 14.31, 6.4, 'steel')
          if (i) casemate(i * 14.7, 0, z + 3.3 * s, 12.62, 8.3, s, i + 1)
        }
      }
      bridge(0, 19, 0, 1.23)
      break
    case 9:
      exhaust(-54, 0, 0, 4.18)
      bridge(-33, 10.2, 0, 0.84)
      deck(-22, 9.36, 0, 12, 10, 22)
      for (const s of sides) {
        exhaust(-52, 0, 10 * s, 3.61)
        turret(-24, 7.52, 11 * s, 2.75)
        stripe(-35, 7.39, 10 * s, 7)
        for (let j = 0; j < 12; j++) {
          const x = -12 + 5.21 * j
          const z = s * (9.8 - j * 0.26)
          const r = 5.4 - j * 0.21
          box(x, 0, z, 2.71, 2 * r + 0.71, 2 * r + 0.61, j % 3 ? 'steel' : 'plate')
          for (const up of sides)
            box(x, up * (r + 0.47), z - s * r * 0.36, 2.13, 0.4, r * 0.84, j % 4 ? 'paint' : 'core')
        }
        box(21, 0, 3.39 * s, 60, 2.93, 0.66, 'core')
        box(48, 0, 7.4 * s, 5.71, 6.68, 7.27, 'keel')
        box(50.92, 0, 7.4 * s, 0.33, 3.69, 3.72, 'plate')
      }
      break
  }
}
