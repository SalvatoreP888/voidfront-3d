// Lengths in world units. Durations in simulation seconds (30 mission seconds).
export const teams = ['#5adeff', '#ff8155']
export const doctrines = ['Balanced', 'Aggressive', 'Defensive']
export const formations = ['Spearhead', 'Line', 'Pincer']
export const modes = ['Elimination', 'Conquest', 'Flagship hunt', 'Three-system war']
export const factions = [
  // display name, hull plan, trim, primary armament, signature engineering
  ['Terran Aegis', 0, '#73ceff', 'gun', 'Armor'],
  ['Martian Compact', 1, '#ff6946', 'rail', 'Gunnery'],
  ['Helios Combine', 2, '#ffc748', 'plasma', 'Power'],
  ['Nomad Flotilla', 3, '#5ee9ce', 'flak', 'Speed'],
  ['Gilded Covenant', 4, '#ffd889', 'beam', 'Armor'],
  ['Aurora Covenant', 5, '#bc99ff', 'ion', 'Shield'],
  ['The Militia', 2, '#e0be74', 'flak', 'Gunnery'],
  ['Starfleet Concord', 3, '#adcbff', 'beam', 'Shield'],
  ['Xenohive', 6, '#c0fa77', 'acid', 'Speed'],
  ['Machine Intelligence', 7, '#41ebca', 'rail', 'Plating'],
  ['Reaver Clans', 5, '#ff704c', 'missile', 'Speed'],
  ['Void Choir', 4, '#d5a2ff', 'ion', 'Power'],
  ['Crystalline Swarm', 1, '#4bfff8', 'beam', 'Speed'],
  ['Pirate Freebooters', 2, '#ff5252', 'missile', 'Gunnery'],
  ['The Ancients', 4, '#ffe19c', 'rail', 'Shield'],
  ['Veyra Visitors', 8, '#cea1ff', 'lens', 'Shield'],
  ['Stormglass Assembly', 5, '#689bff', 'arc', 'Power'],
  ['Meridian Loom', 3, '#ff8962', 'rail', 'Speed'],
  ['Inertial Court', 8, '#ffb255', 'ion', 'Armor'],
  ['Frontier Defense Command', 0, '#9db8ed', 'missile', 'Armor'],
  ['Prismatic Synod', 8, '#9d91ff', 'beam', 'Power'],
  ['Obsidian Dominion', 2, '#ff4747', 'plasma', 'Armor'],
  ['Free Worlds Coalition', 0, '#44e3e6', 'ion', 'Speed'],
  ['Sporehost Communion', 6, '#e6d966', 'acid', 'Armor'],
  ['Assimilation Conclave', 7, '#5bf2a1', 'arc', 'Gunnery'],
  ['The Grave Tide', 6, '#87cac0', 'lens', 'Power'],
].map(([name, shape, color, weapon, perk], id) => ({ id, name, shape, color, weapon, perk }))
export const perks = {
  Speed: '25% faster engines',
  Armor: '25% stronger hull',
  Plating: 'Shield mass becomes armor',
  Gunnery: '18% more firepower',
  Power: '40% faster recharge',
  Shield: '40% more shield capacity',
}
export const weapons = {
  gun: ['Autocannon', 8, 0.78, 375, 510, 'Rapid kinetic rounds'],
  rail: ['Railgun', 34, 3.2, 520, 900, 'Long-range armor punch'],
  missile: ['Torpedo', 28, 3.1, 490, 190, 'Homing warhead'],
  beam: ['Lance', 17, 1.85, 365, 0, 'Instant laser strike'],
  ion: ['Ion cannon', 7, 1, 410, 370, 'Triple shield damage'],
  plasma: ['Plasma', 22, 1.95, 350, 275, 'Starts hull fires'],
  lens: ['Lens disc', 13, 1.4, 410, 285, 'Guided energy disc'],
  acid: ['Spore pod', 9, 1.55, 345, 234, 'Corrodes plating'],
  arc: ['Arc coil', 14, 1.75, 305, 0, 'Chains to nearby ships'],
  flak: ['Scattergun', 4, 0.95, 280, 470, 'Three short-range rounds'],
}
export const parts = {
  bridge: ['Bridge', 'B', '#fcfeff', 'Command center. Losing it destroys the ship.'],
  armor: ['Armor', 'A', '#8a9bae', 'Reinforced structural plating'],
  drive: ['Drive', 'D', '#63beff', 'Thrust and maneuvering'],
  core: ['Reactor', 'R', '#ffcd5e', 'Charges guns, shields and bays'],
  shield: ['Shield', 'S', '#78edce', 'Absorbs incoming fire, slowly regenerates'],
  bay: ['Hangar', 'H', '#b798fd', 'Launches fighters. In war, each bay deploys a flight of eight.'],
  repair: ['Repair', '+', '#aeec7a', 'Repairs damaged components'],
  ...Object.fromEntries(
    Object.entries(weapons).map(([key, [name, , , , , desc]], i) => [
      key,
      [name, '0123456789'[i], '#ff965e', desc],
    ]),
  ),
}
export const classes = [
  'Fighter',
  'Bomber',
  'Frigate',
  'Destroyer',
  'Cruiser',
  'Battleship',
  'Carrier',
  'Flagship',
  'Bastion',
  'Spear',
]
export const titles = [
  'Kite',
  'Strix',
  'Vigil',
  'Saber',
  'Meridian',
  'Apex',
  'Haven',
  'Sovereign',
  'Rampart',
  'Arrow',
]
export const hiveTitles = [
  'Wisp',
  'Venom',
  'Claw',
  'Scythe',
  'Manta',
  'Behemoth',
  'Broodmother',
  'Matriarch',
  'Carapace',
  'Stinger',
]
export const GW = 15,
  GH = 9,
  center = 67
export function stock(faction, kind) {
  const f = factions[faction],
    grid = Array(GW * GH).fill(null)
  const put = (x, y, v = 'armor') => {
    grid[center + x + y * GW] = v
  }
  const half = [1, 2, 3, 4, 5, 6, 6, 7, 5, 7][kind]
  const spread = [1, 1, 2, 2, 3, 3, 4, 4, 4, 2][kind]
  const width = kind < 2 ? 0 : f.shape
  for (let x = -half; x <= half; x++) {
    const u = x / half
    const n = [
      1 - Math.max(0, u + 0.1) * 0.8,
      1 - Math.abs(u + 0.35) * 0.63,
      0.97 - 0.28 * Math.abs(u),
      0.94 - 0.64 * Math.abs(u + 0.2),
      1 - Math.abs(u) * 0.85,
      1 - 0.45 * Math.abs(u),
      0.88 - 0.26 * Math.cos(u * 7) - 0.4 * Math.abs(u),
      Math.abs(x) % 3 === 1 ? 1 : 0.52,
      Math.sqrt(1 - u * u),
    ][width]
    const rows = Math.max(0, Math.round(n * spread))
    for (let y = -rows; y <= rows; y++) put(x, y)
  }
  for (const sign of [-1, 1]) {
    if (width === 3 || width === 5)
      for (let x = -half; x <= (width === 5 ? half : 1); x++)
        put(x, sign * spread, x === -half ? 'drive' : 'armor')
    if (width === 5 || width === 3) for (let i = 1; i < spread; i++) put(0, sign * i)
    if (width === 4 && kind >= 3) {
      for (let i = 1; i < half - 1; i++) put(-i, 0, i > 1 ? 'core' : 'shield')
    }
    if (kind >= 2) {
      put(-1, sign, 'shield')
      put(-2, sign, 'drive')
      put(1, sign, kind === 6 ? 'bay' : f.weapon)
    }
    if (kind >= 4) {
      put(0, 2 * sign, kind === 6 ? 'bay' : 'core')
      put(-1, 2 * sign, kind === 8 ? 'shield' : 'armor')
      put(1, 2 * sign, kind === 9 ? 'armor' : kind === 6 ? 'shield' : 'gun')
      put(-3, sign, 'drive')
    }
    if (kind >= 5 && kind !== 9) {
      put(2, sign, kind === 6 ? 'armor' : 'rail')
      put(-2, 2 * sign, 'shield')
      put(0, 3 * sign, kind === 7 ? 'bay' : kind === 8 ? 'repair' : 'armor')
      put(-2, sign, 'repair')
    }
  }
  put(-half, 0, 'drive')
  put(0, 0, 'bridge')
  put(-1, 0, 'core')
  if (kind === 0) {
    put(0, 1, 'drive')
    put(0, -1, 'drive')
  }
  put(1, 0, kind === 1 ? 'missile' : f.weapon)
  if (kind === 1) put(0, 1, 'shield')
  if (kind >= 3) put(2, 0, kind === 9 ? 'rail' : kind === 6 ? 'flak' : 'missile')
  if (kind >= 5) put(3, 0, kind === 9 ? 'rail' : f.weapon)
  if (kind >= 2) put(-2, 0, 'core')
  return { faction, kind, name: (f.shape === 6 ? hiveTitles : titles)[kind], grid }
}
// Only components with a four-way path to the bridge stay aboard.
export function connected(grid, hp) {
  const seen = new Set(),
    q = [center]
  for (let i = 0; i < q.length; i++) {
    const j = q[i]
    if (!grid[j] || seen.has(j) || (hp && hp[j] <= 0)) continue
    seen.add(j)
    q.push(j + GW, j - GW)
    if (j % GW) q.push(j - 1)
    if (j % GW < GW - 1) q.push(j + 1)
  }
  return seen
}
export function validate(bp) {
  if (
    !bp ||
    !Number.isInteger(bp.faction) ||
    !factions[bp.faction] ||
    (bp.modular !== undefined && typeof bp.modular !== 'boolean') ||
    !Number.isInteger(bp.kind) ||
    !classes[bp.kind] ||
    typeof bp.name !== 'string' ||
    !bp.name.trim() ||
    bp.name.length > 28 ||
    !Array.isArray(bp.grid) ||
    bp.grid.length !== GW * GH ||
    bp.grid[center] !== 'bridge' ||
    bp.grid.some(
      (k, i) =>
        k !== null &&
        (typeof k !== 'string' || !Object.hasOwn(parts, k) || (k === 'bridge' && i !== center)),
    )
  )
    return 'Invalid design'
  if (bp.grid.filter(Boolean).length !== connected(bp.grid).size)
    return 'Connect all parts to the bridge'
  for (const k of ['core', 'drive'])
    if (!bp.grid.includes(k)) return 'Add a ' + parts[k][0].toLowerCase()
  if (!bp.grid.some((k) => weapons[k])) return 'Add a weapon'
  return ''
}
export function stats(bp) {
  const f = factions[bp.faction],
    items = [],
    hp = [],
    guns = []
  let size = 0,
    radius = 0
  bp.grid.forEach((k, i) => {
    if (!k) return
    items.push(i)
    if (weapons[k]) guns.push(i)
    const mass = k === 'armor' ? 2 : 1
    size += mass
    hp[i] =
      (k === 'bridge'
        ? 50
        : k === 'armor'
          ? 32
          : k === 'shield' && f.perk === 'Plating'
            ? 70
            : 19) * (f.perk === 'Armor' ? 1.25 : 1)
    radius = Math.max(radius, Math.hypot((i % GW) - 7, Math.floor(i / GW) - 4))
  })
  const count = (k) => bp.grid.filter((v) => v === k).length
  const cells = items.length,
    scale = cells < 12 ? 4 : cells < 28 ? 6 : 8
  const speed =
    Math.min(185, 40 + (240 * count('drive')) / size ** 0.78) * (f.perk === 'Speed' ? 1.25 : 1)
  const shield = f.perk === 'Plating' ? 0 : count('shield') * (f.perk === 'Shield' ? 132 : 94)
  const hull = hp.reduce((n, h) => n + h, 0)
  const range = Math.max(0, ...guns.map((i) => weapons[bp.grid[i]][3]))
  const cost = Math.round((hull + shield) / 35 + guns.length * 6 + count('bay') * 20)
  return {
    items,
    hp,
    guns,
    range,
    scale,
    speed,
    shield,
    hull,
    r: (radius + 0.65) * scale,
    drives: count('drive'),
    cores: count('core'),
    bays: count('bay'),
    repair: count('repair'),
    cost,
  }
}
export const fleet = (faction, counts, formation = 0, stance = 0, waves = 0) => ({
  faction,
  counts: [...counts, ...Array(10 - counts.length).fill(0)],
  formation,
  stance,
  waves,
  custom: [],
})
function scene(name, description, seed, map, mode, a, b) {
  return { name, description, seed, map, mode, fleets: [a, b] }
}
export const scenes = [
  scene(
    'First contact',
    'Aegis battle lines face the guided discs of the Veyra Visitors.',
    71942,
    0,
    0,
    fleet(0, [12, 4, 4, 2, 1, 0, 0, 1]),
    fleet(15, [12, 4, 4, 2, 1, 0, 0, 1], 2),
  ),
  scene(
    'Against the swarm',
    'Four ancient warships stand against a relentless Xenohive brood.',
    82013,
    1,
    0,
    fleet(14, [0, 0, 0, 0, 0, 1, 0, 1, 1, 1], 1, 2),
    fleet(8, [20, 5, 2], 2, 1),
  ),
  scene(
    'Scrap & steel',
    'Volunteer gunships close in on a machine foundry and its escort.',
    26088,
    2,
    0,
    fleet(6, [13, 5, 3, 1, 1], 2, 1),
    fleet(9, [10, 2, 2, 1, 0, 0, 1], 1),
  ),
  scene(
    'The long siege',
    'Seize linked strongholds across three fronts. Reinforcements arrive in waves.',
    88201,
    0,
    1,
    fleet(19, [18, 6, 6, 4, 3, 1, 1, 1], 1, 0, 2),
    fleet(21, [16, 6, 7, 4, 3, 2, 1, 1], 2, 1, 2),
  ),
  scene(
    'Crownfall',
    'A race to destroy the enemy command ship. Protect your flagship.',
    11902,
    1,
    2,
    fleet(16, [8, 3, 3, 2, 1, 0, 0, 1], 0, 1),
    fleet(5, [9, 3, 4, 1, 1, 0, 0, 1], 2, 2),
  ),
  scene(
    'Grand armada',
    'A thousand ships clash in a single sector. Use fleet view for the full battle.',
    1024,
    2,
    0,
    ...[0, 1].map((f, i) => fleet(f, [394, 60, 32, 16, 8, 1, 0, 1], i)),
  ),
]
export const roster = (fleet) =>
  [
    ...fleet.counts.map((count, k) => ({ bp: stock(fleet.faction, k), count })),
    ...fleet.custom,
  ].filter((x) => x.count > 0)
export const total = (f) =>
  f.counts.reduce((a, b) => a + b, 0) + f.custom.reduce((a, b) => a + b.count, 0)
export const value = (f) => roster(f).reduce((a, r) => a + r.count * stats(r.bp).cost, 0)
export function validConfig(c) {
  const maxShips = c?.mode === 3 ? 125000 : 512
  const int = (n, max) => Number.isInteger(n) && n >= 0 && n <= max
  return (
    c &&
    typeof c.name === 'string' &&
    c.name.length <= 50 &&
    int(c.seed, 4294967295) &&
    int(c.map, 2) &&
    int(c.mode, 3) &&
    Array.isArray(c.fleets) &&
    c.fleets.length === 2 &&
    c.fleets.every(
      (f) =>
        f &&
        int(f.faction, 25) &&
        int(f.stance, 2) &&
        int(f.formation, 2) &&
        int(f.waves, 3) &&
        Array.isArray(f.counts) &&
        f.counts.length === 10 &&
        f.counts.every((n) => int(n, maxShips)) &&
        Array.isArray(f.custom) &&
        f.custom.length <= 20 &&
        f.custom.every((x) => x && int(x.count, maxShips) && !validate(x.bp)) &&
        total(f) > 0 &&
        total(f) <= maxShips,
    )
  )
}
