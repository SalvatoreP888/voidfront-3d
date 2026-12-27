// A division sails in parallel ranks, with the light screen out in front,
// the gun line behind it and the flag, carriers and heavy batteries astern.
// One common lattice per theater keeps opposing stations in the same waters
// even when the player fields two very differently sized fleets.
export const WING_SIZE = 96
export const wingSize = (strength) => Math.min(WING_SIZE, Math.max(1, Math.ceil(strength / 68)))

function layout(n) {
  const ranks = n < 8 ? 1 : n < 14 ? 2 : 3
  const count = Math.ceil(n / ranks)
  const columns = Math.ceil(Math.sqrt(count * 2))
  return { ranks, count, columns, decks: Math.ceil(count / columns) }
}

// Keep the full wing footprint at normal scale. Larger battles occupy more
// of the sector, then add relief echelons behind the line as it fills up.
const layouts = new Map()
export function stations(strength) {
  const largest = Math.max(...strength)
  const { columns, decks } = layout(wingSize(largest))
  const pitch = Math.round(Math.max(184, 314 * Math.min(1, (12288 / largest) ** 0.22)))
  const width = Math.max(1420, (columns + 1.1) * pitch)
  const height = Math.max(960, (decks + 0.9) * pitch)
  const key = width + '/' + height
  if (layouts.has(key)) return layouts.get(key)
  const sites = []
  // Fill the center first, then alternating flanks and tiers above and below.
  // Surround each post with a buffer for a turn or an incoming replacement.
  for (let row = -10; row <= 10; row++) {
    for (let col = -7; col <= 7; col++) {
      const y = (col + (row % 2) * 0.34) * width
      const z = row * height
      if (y ** 2 + z ** 2 > 9000 ** 2) continue
      sites.push({ y, z, cost: y ** 2 + (z * 1.58) ** 2 })
    }
  }
  sites.sort((a, b) => a.cost - b.cost)
  const result = { sites, pitch, width, height }
  layouts.set(key, result)
  return result
}

// A focus-fire order uses the waypoint columns for offsets relative to the
// target. Fill a disk from the center out. Larger orders add progressively
// wider ranks behind it so a fleet cannot pile into the first wing's slots.
export function attackSlot(a, i, position) {
  const layer = Math.floor(Math.cbrt(27 + position / 3))
  const file = position - 3 * (layer ** 3 - 27)
  const radius = 113 * Math.sqrt(file)
  const angle = position * (Math.PI * (3 - Math.sqrt(5)))
  a.dx[i] = (layer - 3) * 244
  a.dy[i] = Math.cos(angle) * radius
  a.dz[i] = Math.sin(angle) * radius
}

const priority = [0, 2, 1, 3, 4, 5, 8, 7, 6, 4]
export function formRanks(war, start, end) {
  const { a } = war
  const { pitch } = stations(war.strength)
  const n = end - start
  const { ranks, count, columns } = layout(n)
  const sign = 1 - 2 * a.side[start]
  const ids = Array.from({ length: n }, (_, i) => start + i)
  const role = (i) => priority[war.templates[a.type[i]].bp.kind]
  ids.sort((i, j) => role(i) - role(j))
  for (let pos = 0; pos < n; pos++) {
    const i = ids[pos]
    const rank = Math.floor(pos / count)
    const deck = Math.floor((pos % count) / columns)
    const col = (pos % count) % columns
    const members = Math.min(count, n - rank * count)
    const width = Math.min(columns, members - deck * columns)
    // Alternate files and stagger the guns so the ships have clear arcs.
    const file = col - (width - 1) / 2 + (((deck + rank) % 2) - 0.5) * 0.34
    const tier = deck - (Math.ceil(members / columns) - 1) / 2
    const back = rank - (ranks - 1) / 2
    a.slotX[i] = sign * (-back * 248 - Math.abs(file) * 12 + tier * 17)
    a.slotY[i] = file * pitch
    a.slotZ[i] = (tier + ((col % 2) - 0.5) * 0.18 + back * 0.23) * pitch
  }
}
