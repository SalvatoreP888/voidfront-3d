// Terran command hull. The three drive housings, stepped island and two
// recognition bands are intended to read even in a backlit establishing shot.
export function sovereign({ loft, plate, box, cylinder, nozzle, turret, radiator, deck }) {
  const sides = [-1, 1]
  // An armoured spine links the three drive nacelles to a narrow bow.
  loft(
    [
      [-41, 14.4, 4.8, -0.74],
      [-28, 15.8, 7.6, -0.9],
      [-3, 14, 6.4, -0.68],
      [18, 11.8, 5.2, -0.43],
      [42, 7.5, 3.3, -0.34],
      [51, 4.2, 2.3, -0.03],
    ],
    'keel',
  )
  loft(
    [
      [-34, 9, 4.2, -4.2],
      [-8, 9.6, 3.8, -4.7],
      [29, 6.5, 2.6, -3.85],
      [47, 3.9, 1.1, -2.05],
    ],
    'steel',
  )
  plate(-3, -8.2, 0, 48, 1.53, 7.1, 'plate')
  for (let i = 0; i < 5; i++) turret(-23 + i * 10, -8.45, 0, 1.71, -1)

  // Recessed hot rings and longitudinal ribs around each pressure casing.
  for (const s of [-1, 0, 1]) {
    const z = s * 10.43
    const offset = s ? 1.83 : 0
    const y = s ? -0.37 : -1.42
    const rear = -48 + offset
    const r = s ? 3.49 : 3.98
    nozzle(rear, y, z, r)
    cylinder(rear + 4.28, y, z, r * 1.56, 6.64, 'x', 'steel', 16, r * 1.61)
    for (let i = 0; i < 3; i++)
      cylinder(rear + 1.37 + 2.13 * i, y, z, r * 1.61, 0.56, 'x', i === 1 ? 'copper' : 'keel', 16)
    for (let i = 0; i < 13; i++) {
      const turn = (Math.PI * 2 * i) / 13
      const yy = Math.cos(turn),
        zz = Math.sin(turn)
      box(rear + 4.37, y + yy * r * 1.53, z + zz * r * 1.53, 5.6, 0.52, 0.8, 'plate', [turn, 0, 0])
      box(
        rear + 0.52,
        y + yy * r * 1.17,
        z + zz * r * 1.17,
        0.75,
        0.37,
        0.38,
        i % 3 ? 'keel' : 'core',
        [turn, 0, 0],
      )
    }
    loft(
      [
        [rear + 4.1, 4.25, 5.4, y, z],
        [-37, 5.3, 7.28, 0.28, z],
        [-21, 5.65, 7.42, 0.36, z],
        [-5, 4.7, 5.95, 0.31, z * 0.91],
        [2, 2.62, 4.4, 0.52, z * 0.8],
      ],
      s ? 'armor' : 'plate',
      0.46,
    )
    for (let i = 0; i < 3; i++) {
      const x = -35.3 + i * 6.71
      plate(x, 7.59, z, 6.42, 1.68, 7.65, i === 0 ? 'plate' : 'armor')
      if (i === 1) radiator(x, 8.62, z, 7, 0.69, 'steel')
      if (i === 0) {
        box(x, 8.53, z, 2.47, 0.34, 7.14, 'paint')
        box(x - 1.84, 8.52, z, 0.41, 0.36, 6.94, 'paint')
      }
    }
    plate(-11.7, 7.26, z * 0.94, 10.5, 1.15, 6.1, 'plate')
    if (s) turret(-10.7, 7.94, z * 0.94, 2.13)
  }

  // Side-wall cutouts, lit docking bays and bolted service plates.
  for (const s of sides) {
    loft(
      [
        [-36, 2, 4.9, -0.6, s * 14.68],
        [-18, 2.1, 5.7, -0.5, s * 14.77],
        [9, 1.87, 4.38, -0.43, s * 12.1],
        [32, 1.7, 2.82, -0.46, s * 7.79],
        [47, 0.86, 2.49, -0.1, s * 5.48],
      ],
      'shadow',
    )
    for (let i = 0; i < 16; i++) {
      const x = -36.4 + i * 5.27
      const u = Math.max(0, (x + 18) / 64)
      const z = 16.96 - u * 4.61 - u * u * 3.58 - Math.max(0, x - 40) * 0.097
      const h = 6.7 - u * 4.48
      const color = i === 6 || i === 13 ? 'ochre' : i < 2 || i === 8 ? 'plate' : 'armor'
      for (const t of sides) {
        plate(x, t * (h * 0.63 + 0.7) - 0.43, s * (z - 1.47), 5.13, h * 0.79, 4.13, color)
        if (i === 6 || i === 13) {
          box(x - 1.8, t * (h * 0.63 + 0.68) - 0.43, s * (z + 0.63), 0.43, h * 0.67, 0.18, 'white')
        } else {
          box(x - 1.07, t * (h * 0.68 + 0.81) - 0.43, s * (z + 0.72), 1.98, 0.29, 0.27, 'steel')
        }
      }
      box(x, -0.56, s * (z - 0.56), 5.46, 2.77, 1.28, 'keel')
      box(x - 2.15, -0.48, s * (z + 0.13), 0.48, 3.9, 0.48, 'plate')
      for (let j = 0; j < 4; j++)
        box(x - 1.1 + j * 0.87, -0.13, s * (z + 0.25), 0.56, 0.18, 0.21, j % 3 ? 'window' : 'core')
      if (i < 14) {
        box(x, -0.95, s * (z + 0.13), 1.71, 0.14, 0.21, 'window')
        if (i === 6 || i === 13) box(x, -0.4, s * (z + 0.17), 2.88, 3.35, 0.49, 'ochre')
      }
    }
    // The broad stripes continue over the top armour, angling toward the bow.
    for (let i = 0; i < 8; i++) {
      const x = -3.4 + i * 6.56
      const w = 10.86 - i * 0.86
      const y = 6.2 - i * 0.49
      const z = s * (w * 0.5 + 2.71)
      plate(x, y, z, 6.42, 2.31, w, i === 4 ? 'white' : 'armor')
      if (i === 0 || i === 5) {
        box(x + 0.58, y + 1.153, z, 2.85, 0.16, w * 0.91, 'ochre', [0, s * 0.22, 0])
        box(x - 1.53, y + 1.16, z, 0.57, 0.15, w * 0.92, 'ochre', [0, s * 0.22, 0])
      } else {
        box(x - 0.94, y + 1.19, z, 2.55, 0.13, 0.48, 'plate')
        if (i % 2) turret(x, y + 1.28, z, 1.46)
      }
      plate(x + 1.27, -y + 0.15, s * (w * 0.49 + 1.41), 6.39, 1.88, w, 'plate')
    }
    box(41.3, 1.01, s * 5.63, 10.67, 1.45, 1.63, 'steel')
    cylinder(46, 0.2, s * 3.27, 0.74, 11.2, 'x', 'shadow')
    cylinder(51.74, 0.2, s * 3.27, 0.53, 0.62, 'x', 'core')
    for (let j = 0; j < 3; j++) plate(-19 + 4.5 * j, -6.7, s * 8.19, 3.84, 1.76, 4.48, 'steel')
  }

  // The command island faces forward. A black gap between each deck lets
  // the amber windows show below the overhanging roof of the next level.
  plate(-17, 8.1, 0, 26, 2.64, 11.3, 'steel')
  deck(-14, 9.61, 0, 21, 11.41, 36)
  for (let level = 0; level < 3; level++) {
    const y = 9.65 + level * 1.8,
      x = -14.1 - level * 1.68
    const width = 10.8 - level * 1.27,
      len = 15 - level * 3.1
    plate(x, y, 0, len, 1.4, width, 'plate')
    plate(x, y + 0.94, 0, len - 0.4, 1.02, width + 0.17, 'glass')
    plate(x, y + 1.49, 0, len + 1.8, 0.47, width + 1.36, 'armor')
    for (const s of sides) {
      for (let j = 1; j < 10; j++)
        box(
          x + len * (j * 0.092 - 0.46),
          y + 0.91,
          s * (width * 0.5 + 0.1),
          len * 0.065,
          0.35,
          0.21,
          j % 3 ? 'window' : 'core',
        )
      box(x + len * 0.467, y + 0.91, s * width * 0.184, 1.16, 0.39, width * 0.21, 'window')
      cylinder(x - len * 0.29, y + 1.06, s * (width * 0.5 + 0.56), 0.21, 2.22, 'y', 'steel', 6)
    }
  }
  plate(-17.74, 15.26, 0, 6.45, 0.92, 4.68, 'keel')
  for (const s of sides) {
    cylinder(-19.01, 16.66, s * 1.52, 0.34, 4.81, 'y', 'steel', 7)
    box(-19, 18.1, s * 1.52, 2.14, 0.47, 1.12, 'plate')
    cylinder(-19.01, 19.16, s * 1.52, 0.32, 0.69, 'y', 'hazard', 6)
    cylinder(-16.2, 16.24, s * 3.63, 0.19, 3.19, 'y', 'plate', 6)
  }
  cylinder(-18.7, 18.78, 0, 0.63, 7.1, 'y', 'keel', 8, 0.2)
  box(-18.6, 19.6, 0, 1.09, 0.58, 5.24, 'steel')
  box(-18.6, 22.31, 0, 0.45, 0.41, 0.45, 'hazard')
  // Main battery and communications trenches.
  for (let i = 0; i < 4; i++) {
    const x = 3 + i * 10.25,
      y = 6.45 - i * 0.85
    plate(x, y - 0.73, 0, 10.7, 2.41, 6.82, 'steel')
    turret(x, y + 0.64, 0, 2.58 - i * 0.16)
    radiator(x + 3.71, y + 0.64, 0, 4, 0.48, 'plate')
  }
  deck(-1.7, 7.41, 0, 7, 5.3, 17)
  radiator(-27.1, 9.22, 0, 5, 0.91, 'keel')
  plate(42.87, 2.11, 0, 14.95, 2.63, 7.5, 'armor')
  box(46.81, 3.56, 0, 6.32, 0.16, 3.28, 'paint')
}
