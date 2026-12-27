// Shipyard lofts shared by the GLB baker and the two instanced flight meshes.
// Stations run aft to bow [x, half beam, half height, elevation, lateral offset].
// A detail loft can be omitted below 15 pixels without changing the outline.
export function shipLines(key, loft, detail = loft) {
  const [family, index] = key.split('-')
  const k = +index
  function pair(material, path, make = loft) {
    make(path, material)
    make(
      path.map(([x, w, h, y, z]) => [x, w, h, y, -z]),
      material,
    )
  }
  if (family === 'scout') {
    // Kenney interceptors and bombers use the same nose-forward convention.
    if (k === 4) {
      // Strix. A flying wing folds around two outboard engine pods,
      // with an armored belly and torpedoes under the inner panels.
      loft(
        [
          [-24, 6, 4],
          [-6, 12, 6],
          [16, 10, 6, 1],
          [34, 4, 2, 0],
        ],
        'steel',
      )
      pair('plate', [
        [-31, 1, 1, 1, 46],
        [-16, 15, 2, 1, 31],
        [0, 21, 3, 0, 23],
        [18, 11, 3, 0, 16],
        [28, 4, 2, 1, 8],
      ])
      pair('armor', [
        [-33, 4, 4, 1, 28],
        [-21, 5, 6, 2, 28],
        [4, 6, 6, 2, 27],
        [14, 4, 3, 0, 26],
      ])
      pair(
        'paint',
        [
          [-29, 1, 1, 1, 45],
          [-13, 5, 2, 2, 34],
          [9, 3, 2, 2, 27],
          [26, 1, 1, 2, 9],
        ],
        detail,
      )
      pair(
        'keel',
        [
          [-24, 3, 3, -4, 13],
          [-10, 6, 6, -5, 13],
          [16, 5, 4, -6, 13],
          [26, 2, 1, -6, 12],
        ],
        detail,
      )
      detail(
        [
          [-14, 6, 3, 5],
          [7, 5, 6, 6],
          [23, 4, 3, 5],
          [28, 2, 1, 3],
        ],
        'glass',
      )
      return
    }
    const heavy = k === 6
    loft(
      [
        [-39, 11, 8],
        [-9, 12, 13],
        [42, 4, 3],
      ],
      'armor',
    )
    pair(
      'plate',
      heavy
        ? [
            [-40, 8, 6, 0, 24],
            [-22, 13, 9, 0, 23],
            [2, 15, 6, 1, 18],
            [27, 5, 3, 0, 17],
          ]
        : [
            [-36, 18, 3, 0, 23],
            [-7, 13, 4, 1, 19],
            [23, 3, 1, 0, 6],
          ],
    )
    pair(
      'paint',
      [
        [-30, 3, 10, 7, 14],
        [-19, 2, 6, 9, 13],
        [8, 1, 2, 2, 9],
      ],
      detail,
    )
    detail(
      [
        [-10, 8, 4, 9],
        [8, 6, 5, 9],
        [21, 5, 2, 5],
      ],
      'glass',
    )
    return
  }
  if (family === 'aegis') {
    switch (k) {
      case 2: // Vigil, a fast picket with outrigger engines and a patrol mast.
        loft(
          [
            [-39, 7, 7],
            [-19, 9, 8],
            [18, 6, 5],
            [44, 2, 2],
          ],
          'armor',
        )
        pair('steel', [
          [-43, 6, 6, -1, 18],
          [-23, 7, 7, -1, 17],
          [-3, 5, 3, 0, 10],
          [11, 2, 2, 0, 7],
        ])
        pair(
          'plate',
          [
            [-28, 9, 1, 0, 11],
            [-15, 11, 3, 0, 12],
            [4, 5, 1, 0, 9],
          ],
          detail,
        )
        detail(
          [
            [-22, 2, 1, 10],
            [-13, 3, 9, 12],
            [4, 3, 1, 6],
          ],
          'plate',
        )
        break
      case 3: // Saber, a hammerhead torpedo destroyer.
        loft(
          [
            [-46, 13, 7],
            [-27, 16, 8],
            [-8, 8, 6],
            [35, 7, 5],
            [44, 4, 4],
          ],
          'plate',
        )
        loft(
          [
            [23, 11, 5],
            [29, 26, 7],
            [38, 27, 7],
            [46, 19, 4],
          ],
          'armor',
        )
        pair(
          'keel',
          [
            [-42, 6, 6, 0, 11],
            [-23, 7, 7, 0, 12],
            [9, 2, 4, 1, 8],
          ],
          detail,
        )
        detail(
          [
            [-21, 8, 6, 7],
            [-9, 6, 7, 8],
            [9, 3, 2, 7],
          ],
          'armor',
        )
        break
      case 4: // Meridian, a conventional armored cruiser.
        loft(
          [
            [-44, 13, 6],
            [-24, 17, 8],
            [14, 11, 6],
            [46, 4, 3],
          ],
          'armor',
        )
        pair('plate', [
          [-42, 4, 5, 1, 14],
          [-26, 5, 8, 1, 15],
          [14, 4, 5, 0, 10],
          [37, 1, 2, 1, 7],
        ])
        detail(
          [
            [-19, 7, 4, 8],
            [-6, 6, 8, 10],
            [17, 4, 2, 6],
          ],
          'plate',
        )
        break
      case 5: // Apex, thick dreadnought belt, sloped foredeck, high conning tower.
        loft(
          [
            [-46, 16, 9],
            [-29, 22, 12],
            [8, 19, 11],
            [35, 13, 9],
            [47, 12, 7],
          ],
          'steel',
        )
        pair('armor', [
          [-43, 5, 8, 1, 19],
          [-20, 7, 10, 1, 21],
          [20, 6, 9, 0, 17],
          [43, 3, 6, -1, 12],
        ])
        loft(
          [
            [-28, 10, 4, 13],
            [-18, 8, 9, 16],
            [-6, 7, 8, 15],
            [4, 8, 2, 10],
          ],
          'plate',
        )
        detail(
          [
            [-5, 11, 3, 11],
            [21, 9, 3, 10],
            [47, 8, 1, 7],
          ],
          'armor',
        )
        break
      case 6: // Haven, two open landing strips and a raised central island.
        loft(
          [
            [-42, 8, 6, -1],
            [-15, 12, 9, 1],
            [5, 10, 7, 0],
            [29, 4, 3, -2],
          ],
          'steel',
        )
        loft(
          [
            [-23, 28, 3, -1],
            [-14, 32, 5, -1],
            [7, 30, 4, -2],
            [15, 25, 2, -3],
          ],
          'plate',
        )
        pair('armor', [
          [-48, 7, 5, 0, 24],
          [-35, 10, 7, 0, 24],
          [32, 10, 6, 0, 24],
          [48, 8, 4, 1, 24],
        ])
        pair(
          'keel',
          [
            [-47, 6, 1, 6, 24],
            [-30, 7, 1, 7, 24],
            [47, 6, 1, 6, 24],
          ],
          detail,
        )
        detail(
          [
            [-24, 4, 3, 9],
            [-11, 6, 9, 12],
            [4, 6, 3, 7],
          ],
          'armor',
        )
        break
      case 7: // Sovereign, three cylindrical drive casings.
        loft(
          [
            [-47, 13, 6],
            [-30, 17, 9],
            [-1, 15, 7],
            [30, 10, 6],
            [51, 4, 3],
          ],
          'armor',
        )
        loft(
          [
            [-31, 6, 3, 7],
            [-20, 7, 10, 11],
            [-8, 5, 7, 10],
            [3, 6, 3, 7],
          ],
          'plate',
        )
        pair(
          'plate',
          [
            [-46, 5, 6, 0, 11],
            [-22, 7, 8, 0, 12],
            [18, 4, 5, 0, 12],
            [41, 2, 4, 0, 6],
          ],
          detail,
        )
        break
      case 8: // Rampart, a squat circular citadel with a lateral armor belt.
        loft(
          [
            [-36, 15, 7],
            [-25, 32, 10],
            [0, 45, 12],
            [26, 35, 9],
            [37, 18, 6],
          ],
          'steel',
        )
        loft(
          [
            [-28, 13, 6, 8],
            [-4, 26, 10, 9],
            [13, 21, 9, 9],
            [30, 10, 2, 8],
          ],
          'plate',
        )
        pair(
          'armor',
          [
            [-13, 6, 5, 0, 38],
            [0, 10, 9, 0, 39],
            [17, 5, 6, 0, 37],
          ],
          detail,
        )
        break
      case 9: // Arrow, a pair of full-length magnetic rails.
        loft(
          [
            [-50, 11, 7],
            [-36, 15, 7],
            [-22, 14, 6],
            [-4, 7, 3],
          ],
          'plate',
        )
        pair('armor', [
          [-45, 4, 5, 0, 10],
          [-22, 6, 7, 0, 10],
          [11, 4, 4, 0, 8],
          [50, 3, 3, 0, 7],
        ])
        pair(
          'core',
          [
            [-11, 0.5, 2, 0, 4],
            [49, 0.6, 1, 0, 4],
          ],
          detail,
        )
        detail(
          [
            [-46, 6, 6, 4],
            [-27, 8, 6, 5],
            [-10, 4, 3, 4],
          ],
          'steel',
        )
        break
    }
    return
  }

  // Hive carapaces. The lower ridges and internal core are incandescent.
  switch (k) {
    case 0: // Wisp, delta fins and a raised tail.
      loft(
        [
          [-36, 8, 7],
          [-17, 11, 10],
          [17, 7, 5],
          [46, 1, 1],
        ],
        'chitin',
      )
      pair('bone', [
        [-45, 1, 1, 9, 36],
        [-20, 14, 3, 4, 20],
        [5, 9, 5, 1, 15],
        [24, 2, 1, -1, 5],
      ])
      detail(
        [
          [-37, 3, 5, 4],
          [-12, 3, 9, 6],
          [31, 1, 1, 4],
        ],
        'paint',
      )
      break
    case 1: // Venom, a three-pod strike craft.
      loft(
        [
          [-39, 14, 11],
          [-8, 16, 14],
          [21, 11, 8],
          [39, 5, 6],
        ],
        'scale',
      )
      pair('chitin', [
        [-41, 4, 5, 1, 24],
        [-25, 9, 10, 0, 21],
        [15, 10, 8, -1, 21],
        [32, 2, 4, -3, 14],
      ])
      pair(
        'bone',
        [
          [-25, 4, 2, 1, 14],
          [-4, 10, 3, 9, 14],
          [28, 4, 2, -1, 9],
        ],
        detail,
      )
      break
    case 2: // Claw, forward-curving talons.
      loft(
        [
          [-39, 8, 8],
          [-17, 13, 11],
          [13, 10, 6],
          [30, 3, 3],
        ],
        'scale',
      )
      pair('bone', [
        [-30, 2, 2, 4, 11],
        [-6, 8, 7, 5, 20],
        [18, 5, 5, 0, 23],
        [45, 0.3, 1, -5, 10],
      ])
      break
    case 3: // Scythe, two arcs encompassing the prow.
      loft(
        [
          [-33, 9, 5],
          [-18, 15, 9],
          [16, 6, 5],
          [27, 2, 3],
        ],
        'chitin',
      )
      pair('scale', [
        [-24, 4, 4, -2, 13],
        [-9, 12, 7, 1, 24],
        [9, 14, 6, 2, 34],
        [29, 6, 3, 0, 37],
        [46, 1, 1, -7, 30],
      ])
      pair(
        'bone',
        [
          [-14, 5, 6, 1, 18],
          [4, 5, 6, 4, 28],
          [25, 3, 4, 3, 35],
          [44, 1, 1, -6, 31],
        ],
        detail,
      )
      break
    case 4: // Manta, swept membranes flanking a long caudal spine.
      loft(
        [
          [-46, 1, 2, 4],
          [-17, 9, 9, 1],
          [8, 13, 11],
          [30, 8, 5],
          [37, 2, 2],
        ],
        'scale',
      )
      pair('chitin', [
        [-24, 1, 1, 13, 49],
        [-5, 15, 4, 6, 30],
        [12, 17, 6, 0, 23],
        [30, 4, 3, -3, 10],
      ])
      pair(
        'bone',
        [
          [-23, 1, 1, 13, 49],
          [7, 5, 3, 5, 30],
          [26, 6, 3, 0, 18],
          [33, 2, 1, -3, 6],
        ],
        detail,
      )
      break
    case 5: // Behemoth, deep keel, steep dorsal blade and underbite.
      loft(
        [
          [-45, 10, 10, -3],
          [-24, 19, 15, -2],
          [9, 16, 14, -3],
          [35, 12, 10, -7],
          [49, 6, 4, -10],
        ],
        'chitin',
      )
      loft(
        [
          [-40, 3, 1, 34],
          [-23, 7, 16, 18],
          [-3, 9, 14, 9],
          [31, 6, 3, 3],
        ],
        'scale',
      )
      pair('bone', [
        [-30, 3, 3, -4, 12],
        [-16, 7, 10, 0, 17],
        [19, 6, 7, -1, 16],
        [48, 1, 1, -5, 10],
      ])
      break
    case 6: // Broodmother, twin broods below a canopy of shell.
      loft(
        [
          [-44, 8, 7, 6],
          [-15, 18, 13, 9],
          [8, 19, 12, 7],
          [41, 5, 5, 0],
        ],
        'scale',
      )
      pair('chitin', [
        [-36, 3, 4, 6, 11],
        [-19, 10, 9, 4, 20],
        [0, 10, 9, 4, 25],
        [26, 7, 6, -2, 27],
        [42, 1, 2, -11, 21],
      ])
      pair('paint', [
        [-31, 4, 6, -4, 12],
        [-18, 10, 12, -9, 14],
        [2, 11, 11, -11, 14],
        [18, 4, 4, -6, 13],
      ])
      break
    case 7: // Matriarch, an immense crown and six swept spines.
      loft(
        [
          [-46, 6, 8],
          [-32, 12, 13],
          [-9, 14, 15],
          [9, 9, 10],
          [37, 2, 3],
        ],
        'chitin',
      )
      pair('scale', [
        [-38, 3, 2, 6, 8],
        [-20, 8, 10, 8, 18],
        [-1, 7, 9, 7, 22],
        [33, 4, 4, 1, 24],
        [53, 0.5, 0.5, -4, 18],
      ])
      pair('bone', [
        [-24, 2, 3, -7, 9],
        [2, 6, 7, -13, 18],
        [23, 4, 5, -16, 20],
        [48, 0.5, 0.5, -19, 15],
      ])
      loft(
        [
          [-37, 1, 1, 39],
          [-26, 6, 14, 18],
          [-7, 7, 12, 10],
          [37, 1, 1, 11],
        ],
        'scale',
      )
      loft(
        [
          [-35, 1, 1, -35],
          [-21, 6, 11, -17],
          [3, 6, 9, -8],
          [41, 1, 1, -9],
        ],
        'scale',
      )
      break
    case 8: // Carapace, a bristling seed pod.
      loft(
        [
          [-43, 9, 9],
          [-28, 23, 21],
          [-6, 31, 26],
          [18, 28, 20],
          [39, 9, 8],
        ],
        'scale',
      )
      pair('chitin', [
        [-21, 4, 4, 0, 20],
        [4, 11, 13, 0, 29],
        [30, 5, 7, 0, 26],
        [44, 1, 1, 0, 18],
      ])
      break
    case 9: // Stinger, a long articulated proboscis with barbs.
      loft(
        [
          [-47, 9, 5],
          [-31, 13, 10],
          [-13, 10, 9],
          [0, 5, 5],
          [50, 1, 1],
        ],
        'bone',
      )
      pair('scale', [
        [-50, 1, 2, 1, 20],
        [-26, 6, 9, 0, 15],
        [0, 6, 4, 0, 10],
        [27, 0.5, 1, 0, 5],
      ])
      detail(
        [
          [-19, 2, 4, 4],
          [9, 3, 3, 4],
          [49, 1, 1, 1],
        ],
        'core',
      )
      break
  }
}
