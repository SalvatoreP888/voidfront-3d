import { fleet } from '../catalog.js'

export const scales = [2048, 8192, 16384, 32768, 65536, 100000, 150000, 250000]
export const systemNames = ['Sol', 'Alpha Centauri', 'Nidus Expanse']
export const phases = [
  'Muster',
  'Spooling drives',
  'In transit',
  'Emerging',
  'On station',
  'Destroyed',
]
export const MUSTER = 0,
  SPOOL = 1,
  WARP = 2,
  DROP = 3,
  LIVE = 4,
  DEAD = 5
// The theater uses x along the jump route, y along the front, z for altitude.
// Gates are over 140 heavy railgun ranges apart. Cruise before braking
// takes about 15 seconds across the system. Close fights use local thrust.
export const cruiseSpeed = 18750
export const warBounds = [180000, 136000, 32768]
export const gateX = 144000
export const homeGate = 68000
// Keep the station model below the navigation marker and approach lane.
export const stationDrop = 370
export const frontStep = 24600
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
    size: 10400,
    origin: [-53000, -34600, -30000],
    bodies: [
      ['Alpha Centauri B', 'sun', 6720, 62600, 34300, -23400, 0xff9a41],
      ['Proxima Centauri', 'sun', 4380, -32600, -113000, -26000, 0xfd502c],
      ['Janus', 'mercury', 2960, -20600, -72800, -21800],
      ['Pelagos', 'pelagos', 4680, 7400, -29000, -13600, 0x3ef4ff],
      ['Haven', 'venus', 3820, -10400, 31000, -17600, 0xff8140],
      ['Keystone', 'keystone', 7660, 25600, 78500, -18200, 0x4bace3],
      ['Thalassa', 'neptune', 4900, -97600, 45800, -22800, 0x589aff],
      ['Caelum', 'saturn', 7080, 79200, -63000, -21400, 0xffc288],
      ['Orpheus', 'ceres', 3380, 23600, 109200, -16600, 0xf78858],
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
    ['Proxima Watch', -12800, -4 * frontStep, -7600],
    ['Janus Relay', -19800, -3 * frontStep, -2600],
    ['Meridian Belt', -8400, -2 * frontStep, 8400],
    ['Pelagos Reach', 7600, -frontStep, 3500],
    ['Haven Anchorage', -10300, frontStep, -3600],
    ['Lagrange Spire', 7400, 2 * frontStep, -8200],
    ['Keystone Ring', 21200, 3 * frontStep, 7100],
    ['Farpoint Array', 15400, 4 * frontStep, 1900],
    // Supply depots in high orbit. The first pair serve Sol, the others Nidus.
    ['Aster Depot', -68400, -48600, 23200],
    ['Thalassa Port', -91200, 48800, 22600],
    ['Caelum Harbor', 88800, -55000, 22400],
    ['Borealis Base', 66600, 39200, 23600],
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
export function armada(size) {
  const counts = [0, 0.12, 0.145, 0.07, 0.045, 0.014, 0.004, 0, 0.004, 0.012].map((f) =>
    Math.floor(size * f),
  )
  counts[7] = 1
  counts[0] = size - counts.reduce((a, b) => a + b, 0)
  return counts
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
