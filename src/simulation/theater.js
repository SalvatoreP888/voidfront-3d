import { fleet } from '../catalog.js'

export const scales = [2048, 8192, 16384, 32768, 65536, 100000, 150000, 250000]
export const systemNames = ['Sol', 'Alpha Centauri', 'Nidus Expanse']
export const phases = [
  'Muster',
  'Spooling drives',
  'Warp to gate',
  'Clearing gate',
  'Underway',
  'Destroyed',
]
export const MUSTER = 0,
  SPOOL = 1,
  WARP = 2,
  DROP = 3,
  LIVE = 4,
  DEAD = 5
// The theater uses x along the jump route, y along the front, z for altitude.
// Only the leg from the home system to its own Centauri gate uses warp.
// Normal drive speeds are in world units per simulation second.
// One sustained formation speed in Centauri, even for a cross-system
// diversion. A ship can only cross the gate plane under warp from home.
export const cruiseSpeed = 220
// Opening shots cover the full gate exit and turn onto each course.
export const departureSequence = 35
export const warDuration = 2880
export const waveInterval = 480
export const warBounds = [360000, 272000, 32768]
export const gateX = 288000
export const homeGate = 68000
// Keep the station model below the navigation marker and approach lane.
export const stationDrop = 370
export const frontStep = 49200
export const frontOrder = [3, 4, 5, 6, 1, 7, 8, 9, 10]
export const depots = [11, 12, 13, 14]
export const depotFor = (side, y) => 11 + 2 * side + (y > 0 ? 1 : 0)
export const frontNames = [
  'West Gate',
  'Concord',
  'East Gate',
  'Proxima',
  'Janus',
  'Meridian',
  'Pelagos',
  'Haven',
  'Lagrange',
  'Keystone',
  'Farpoint',
  'Aster',
  'Thalassa',
  'Caelum',
  'Borealis',
]
// Keplerian diagrams are compressed for play. A body's starting coordinates
// and its orbital plane share the same origin as the actual yards and battles.
export const systems = [
  {
    star: 'Sun',
    color: 0xffdb9a,
    size: 11600,
    origin: [-71800, -61600, -18800],
    bodies: [
      // name, map, radius, x, y, z, optional atmosphere
      ['Mercury', 'mercury', 1140, -80700, -92200, -12200],
      ['Venus', 'venus', 2600, -118200, -42400, -10200, 0xffab52],
      ['Earth', 'earth', 4900, -63000, 7200, -5780, 0x3599ff],
      ['Mars', 'mars', 2100, -25000, 30400, -9400, 0xff7241],
      ['Ceres', 'ceres', 886, -180800, -4000, -13600],
      ['Jupiter', 'jupiter', 9700, 14200, -185400, -22800, 0xffb476],
      ['Saturn', 'saturn', 8100, -151200, 117600, -18800, 0xffce8a],
      ['Uranus', 'uranus', 4720, -244400, -225000, -23200, 0x8ef1ff],
      ['Neptune', 'neptune', 4380, 159200, 113200, -12800, 0x457dff],
    ],
  },
  {
    star: 'Alpha Centauri A',
    color: 0xffcb88,
    size: 16200,
    origin: [-106000, -69200, -30000],
    bodies: [
      ['Alpha Centauri B', 'sun', 10400, 125200, 68600, -23400, 0xff9a41],
      ['Proxima Centauri', 'sun', 6150, -50400, -218000, -26000, 0xfd502c],
      ['Janus', 'mercury', 4450, -40400, -146600, -21800],
      ['Pelagos', 'pelagos', 6420, 15000, -53600, -13600, 0x3ef4ff],
      ['Haven', 'venus', 5200, -20700, 55600, -17600, 0xff8140],
      ['Keystone', 'keystone', 8900, 46800, 152300, -18200, 0x4bace3],
      ['Thalassa', 'neptune', 6840, -188800, 94600, -22800, 0x589aff],
      ['Caelum', 'saturn', 8100, 168000, -118000, -21400, 0xffc288],
      ['Orpheus', 'ceres', 4750, 39000, 207600, -16600, 0xf78858],
    ],
  },
  {
    star: 'Nidus Prime',
    color: 0xff6935,
    size: 12220,
    origin: [79000, -61800, -19400],
    bodies: [
      ['Chrysalis', 'venus', 2420, 100800, -90600, -13400, 0xff5538],
      ['The Nidus', 'nidus', 5600, 63400, 7000, -6540, 0xff5524],
      ['Cinder', 'mercury', 1960, 149800, 6400, -11600, 0xff7733],
      ['Veil', 'neptune', 7060, 25200, 53000, -17200, 0xb260ff],
      ['Ossuary', 'ceres', 3360, 163600, -217800, -15400],
      ['The Maw', 'keystone', 9960, 95000, 165600, -19800, 0xc54fff],
    ],
  },
]
export const bases = [
  [
    ['Gaia Shield', -62400, 15600, 30],
    ['Lunar Forge', -70600, 13800, 1340],
    ['Venus Relay', -114000, -42600, 2460],
    ['Mars Bastion', -22600, 35200, 1140],
    ['Ceres Citadel', -172200, -1200, 2540],
    ['Sol Transit Gate', homeGate, 0, 0],
    ['Jovian Aegis', 13400, -178200, 3100],
    ['Titan Wall', -144600, 110200, -4360],
    ['Kuiper Yard', 147800, 112000, 2070],
  ],
  [
    ['West Gate', -gateX, 0, 0],
    ['Centauri Concord', 0, 0, 0],
    ['East Gate', gateX, 0, 0],
    ['Proxima Watch', -25600, -4 * frontStep, -7600],
    ['Janus Relay', -39600, -3 * frontStep, -2600],
    ['Meridian Belt', -16800, -2 * frontStep, 8400],
    ['Pelagos Reach', 15200, -frontStep, 3500],
    ['Haven Anchorage', -20600, frontStep, -3600],
    ['Lagrange Spire', 14800, 2 * frontStep, -8200],
    ['Keystone Ring', 42400, 3 * frontStep, 7100],
    ['Farpoint Array', 30800, 4 * frontStep, 1900],
    // Supply depots in high orbit. The first pair serve Sol, the others Nidus.
    ['Aster Depot', -136800, -97200, 23200],
    ['Thalassa Port', -182400, 97600, 22600],
    ['Caelum Harbor', 177600, -110000, 22400],
    ['Borealis Base', 133200, 78400, 23600],
  ],
  [
    ['Outer Nidus Gate', -homeGate, 0, 0],
    ['Chitin Foundry', 63600, 16400, 1420],
    ['Maw Relay', 92200, 157200, -2980],
    ['Brood Cradle', 69200, 14600, -720],
    ['Obelisk Redoubt', 136800, 114000, 2240],
    ['Nidus Watch', 95400, -83800, 2960],
    ['Cinder Yard', 143000, 9200, 2380],
    ['Hive Spire', 26600, 48600, -380],
    ['Rift Relay', 157000, -192400, -2320],
  ],
]
// Fighters take the remaining berths after each class is assigned. All
// compositions share the same command structure and reinforcement rules.
export const fleetMixes = [
  { name: 'Combined arms', ratios: [0, 0.066, 0.075, 0.04, 0.032, 0.016, 0.008, 0, 0.004, 0.009] },
  { name: 'Fighter swarm', ratios: [0, 0.032, 0.032, 0.015, 0.012, 0.006, 0.005, 0, 0.002, 0.004] },
  { name: 'Carrier groups', ratios: [0, 0.088, 0.076, 0.036, 0.028, 0.01, 0.024, 0, 0.003, 0.005] },
  { name: 'Battle line', ratios: [0, 0.044, 0.09, 0.064, 0.07, 0.05, 0.006, 0, 0.008, 0.018] },
]

export function armada(size, mix = 0) {
  const counts = fleetMixes[mix].ratios.map((f) => Math.floor(size * f))
  counts[7] = Math.min(size, size >= 16384 ? 9 : size >= 4096 ? 5 : size >= 512 ? 3 : 1)
  counts[0] = size - counts.reduce((a, b) => a + b, 0)
  return counts
}

// Derive the selection from the roster so imported and edited fleets
// need no extra save field. A mix changes only the stock berths.
const sum = (counts) => counts.reduce((a, b) => a + b, 0)
export function fleetMix(f) {
  const size = sum(f.counts)
  return size
    ? fleetMixes.findIndex((_, m) => armada(size, m).every((n, k) => f.counts[k] === n))
    : -1
}
export function setFleetMix(f, mix) {
  if (fleetMixes[mix]) f.counts = armada(sum(f.counts), mix)
}
export function resizeFleet(f, size) {
  const mix = fleetMix(f)
  const counts = mix < 0 ? f.counts : [sum(f.counts)]
  const rows = [...counts, ...f.custom.map((entry) => entry.count)]
  let left = sum(rows)
  if (!left) {
    f.counts = armada(size)
    return
  }
  // Keep at least one of each selected design when scaling down. Apportion
  // the smallest rows first so a rare hull never gets rounded away.
  const slots = rows
    .map((_, i) => i)
    .filter((i) => rows[i] > 0)
    .sort((a, b) => rows[a] - rows[b])
  for (const i of slots) {
    const n = rows[i]
    rows[i] = Math.max(1, Math.round((n * size) / left))
    size -= rows[i]
    left -= n
  }
  f.counts = mix < 0 ? rows.slice(0, counts.length) : armada(rows[0], mix)
  f.custom.forEach((entry, i) => {
    entry.count = rows[counts.length + i]
  })
}
export function campaign(size = scales[2]) {
  return {
    name: 'The Centauri War',
    seed: 52814,
    map: 0,
    mode: 3,
    fleets: [fleet(0, armada(size / 2), 0, 0, 2), fleet(8, armada(size / 2), 2, 0, 2)],
  }
}
