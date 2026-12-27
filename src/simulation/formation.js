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
export function attackSlot(a, i, group) {
  const flight = a.flight[i]
  let position = flight ? group.flights.get(flight) : undefined
  if (position === undefined) {
    position = group.count++
    if (flight) group.flights.set(flight, position)
  }
  const layer = Math.floor(Math.cbrt(27 + position / 3))
  const file = position - 3 * (layer ** 3 - 27)
  const radius = 113 * Math.sqrt(file)
  const angle = position * (Math.PI * (3 - Math.sqrt(5)))
  a.dx[i] = (layer - 3) * 244
  a.dy[i] = Math.cos(angle) * radius
  a.dz[i] = Math.sin(angle) * radius
  if (flight) {
    const [x, y, z] = echelon[a.file[i]]
    a.dx[i] -= x
    a.dy[i] += y
    a.dz[i] += z
  }
}

// One berth per fighter flight. A single selected fighter still moves to
// the exact waypoint. A partial section retains its own relative spacing.
export function moveSlots(war, ids, point) {
  const { a } = war
  const flights = new Map()
  let count = 0
  for (const i of ids) {
    const flight = a.flight[i]
    if (!flight) count++
    else if (!flights.has(flight)) flights.set(flight, { index: count++, origin: i })
  }
  const columns = Math.ceil(Math.cbrt(count * 1.8))
  const decks = Math.ceil(count / (columns * columns))
  const rows = Math.min(columns, Math.ceil(count / columns))
  const width = Math.min(columns, count)
  const place = (origin, limit, padding) =>
    Math.min(limit - padding, Math.max(-limit + padding, origin))
  // Leave the full span of one flight free at the edge even when a
  // selection started with the outermost fighter of a V.
  const margin = count === ids.length ? 0 : 1
  const x = place(point.x, war.span, (decks - 1) * 121 + margin * 52)
  const y = place(point.y, war.height, (width - 1) * 120 + margin * 84)
  const z = place(point.z || 0, war.depth, (rows - 1) * 113 + margin * 19)
  let slot = 0
  for (const i of ids) {
    const formation = flights.get(a.flight[i])
    const anchor = formation?.origin ?? i
    const j = formation?.index ?? slot
    if (anchor === i) slot++
    a.dx[i] =
      x +
      (Math.floor(j / (columns * columns)) - (decks - 1) * 0.5) * 242 +
      (a.slotX[i] - a.slotX[anchor])
    a.dy[i] = y + ((j % columns) - (width - 1) * 0.5) * 240 + (a.slotY[i] - a.slotY[anchor])
    a.dz[i] =
      z +
      ((Math.floor(j / columns) % columns) - (rows - 1) * 0.5) * 226 +
      (a.slotZ[i] - a.slotZ[anchor])
  }
}

// Two four-ship elements fly as one section. The first fighter is the
// permanent flight identifier. Command passes to a surviving wingman.
export const sectionSize = 8
const echelon = [
  [0, 0, 0],
  [-13, -14, 2],
  [-13, 14, 2],
  [-27, -28, 5],
  [-27, 28, 5],
  [-41, -42, 9],
  [-41, 42, 9],
  [-52, 0, -10],
]
export function fileFighter(a, i, first, file, x, y, z) {
  const v = echelon[file]
  a.flight[i] = first + 1
  a.lead[i] = first
  a.file[i] = file
  a.slotX[i] = x + v[0] * (1 - 2 * a.side[i])
  a.slotY[i] = y + v[1]
  a.slotZ[i] = z + v[2]
}

const priority = [0, 1, 2, 3, 4, 6, 7, 8, 5, 4]
export function formRanks(war, start, end) {
  const { a } = war
  const { pitch } = stations(war.strength)
  const sign = 1 - 2 * a.side[start]
  const ids = Array.from({ length: end - start }, (_, i) => start + i)
  const role = (i) => priority[war.templates[a.type[i]].bp.kind]
  ids.sort((i, j) => role(i) - role(j))
  const first = ids.findIndex((i) => role(i) > 0)
  const light = first < 0 ? ids.length : first
  const flights = Math.ceil(light / sectionSize)
  const escort = role(start) === 8 && flights > 1
  // Share the last partial flight across the others to avoid lone stragglers.
  for (let k = 0; k < flights; k++) {
    const base = Math.floor((k * light) / flights)
    const limit = Math.floor(((k + 1) * light) / flights)
    const columns = Math.min(5, flights)
    const row = Math.floor(k / columns)
    const file = (k % columns) - (Math.min(columns, flights - row * columns) - 1) / 2
    const level = row - (Math.ceil(flights / columns) - 1) / 2
    const guard = escort && k === 0
    const x = guard ? -sign * 327 : sign * (476 - Math.abs(file) * 53 - row * 103)
    const y = guard ? -sign * 319 : (file * 1.39 + (row % 2) * 0.31) * pitch
    const z = guard ? 141 : (level * 1.21 + (k % 2 ? 0.32 : -0.32)) * pitch
    for (let j = base; j < limit; j++) fileFighter(a, ids[j], ids[base], j - base, x, y, z)
  }
  // Heavy ships have larger dedicated berths aft. A command ship occupies
  // the center of the rear rank and is screened on both beams.
  const line = ids.slice(light)
  const flagship = line.findIndex((i) => role(i) === 8)
  const heavy = line.findIndex((i) => role(i) >= 5)
  function rank(begin, finish, step, back) {
    const n = finish - begin
    const columns = Math.min(n, Math.ceil(Math.sqrt(n * 2)))
    for (let j = 0; j < n; j++) {
      const i = line[begin + j]
      const deck = Math.floor(j / columns)
      const width = Math.min(columns, n - deck * columns)
      const file = (j % columns) - (width - 1) / 2
      const tier = deck - (Math.ceil(n / columns) - 1) / 2
      a.slotX[i] = sign * (back - Math.abs(file) * 48 - deck * 72 + (j % 2) * 52)
      a.slotY[i] = (file + (deck % 2) * 0.24) * step
      a.slotZ[i] = (tier + (j % 2 ? 0.18 : -0.18)) * step * 0.91
    }
  }
  const main = heavy < 0 ? line.length : heavy
  const flags = flagship < 0 ? line.length : flagship
  const split = Math.ceil(main / 2)
  rank(0, split, pitch * 1.12, 149)
  rank(split, main, pitch * 1.36, -88)
  rank(main, flags, Math.max(425, pitch * 1.68), -436)
  rank(flags, line.length, 820, -548)
  if (flags < line.length) {
    for (let j = 0; j < flags; j++) {
      const i = line[j]
      const x = a.slotX[i] * sign + 548
      // Reserve the flagship's turning circle. Split the aft rank onto
      // the two beams, leaving the bridge and the escort flight a lane.
      const clearance = 375 + a.r[i] * 1.21
      const edge = Math.sqrt(Math.max(0, clearance ** 2 - x * x - a.slotZ[i] ** 2))
      if (Math.abs(a.slotY[i]) < edge) a.slotY[i] = (a.slotY[i] < 0 ? -1 : 1) * (edge + 34)
    }
  }
}

// A ring can admit an entire wing, but not every wing through the same
// piece of the aperture. Use concentric hexagons of lanes. At stress-test
// scales the next rank waits for the preceding one to sail clear.
const lanes = [[0, 0]]
for (let r = 1; r <= 5; r++) {
  for (let k = 0; k < r; k++) {
    for (let j = 0; j < 6; j++) {
      const angle = (j * Math.PI) / 3
      const next = angle + Math.PI / 3
      lanes.push([
        (r - k) * Math.cos(angle) + k * Math.cos(next),
        (r - k) * Math.sin(angle) + k * Math.sin(next),
      ])
    }
  }
}

// Fold each fore/aft rank onto an open strip of the gate. Allocate the
// biggest ships first and treat a fighter section as a single berth.
function aperture(a, start, end, sign) {
  const berths = []
  for (let i = start; i < end; i++) {
    if (a.file[i]) continue
    berths.push({ i, y: a.slotY[i], r: a.flight[i] ? 67 : a.r[i] * 1.15 + 42 })
  }
  berths.sort((a, b) => b.r - a.r)
  for (let j = 0; j < berths.length; j++) {
    const seat = berths[j]
    const i = seat.i
    const fold = a.slotX[i] * sign * 0.69
    for (let k = 0; ; k++) {
      const shift = Math.ceil(k / 2) * (k % 2 ? 72 : -72)
      seat.z = a.slotZ[i] + fold + shift
      let clear = true
      for (let h = 0; h < j; h++) {
        const other = berths[h]
        if ((other.y - seat.y) ** 2 + (other.z - seat.z) ** 2 < (seat.r + other.r) ** 2) {
          clear = false
          break
        }
      }
      if (clear) {
        a.rallyX[i] = fold + shift
        break
      }
    }
  }
  for (let i = start; i < end; i++) {
    if (!a.file[i]) continue
    const lead = a.flight[i] - 1
    a.rallyX[i] = a.rallyX[lead] + sign * (a.slotX[i] - a.slotX[lead]) * 0.69
  }
}

export function muster(war, start, end, wing, count, yard, initial) {
  const { a, tick } = war
  const side = a.side[start]
  const sign = 1 - 2 * side
  const channels = Math.min(lanes.length, count)
  const lane = wing % channels
  const layer = Math.floor(wing / channels)
  const [u, v] = lanes[lane]
  const small = wingSize(war.strength[side]) < 40
  const y = u * (small ? 2170 : 2850)
  const z = v * (small ? 1880 : 2490)
  const angle = Math.atan2(v, u)
  const at = initial && !wing
  const heading = war.config.fleets[side].formation - 1
  const along = heading * Math.abs(y) * 0.096 + (at ? 0 : Math.sin(angle) * 263)
  const delay = wing * Math.min(0.4, Math.max(14 / channels, 35 / count))
  aperture(a, start, end, sign)
  const leave = tick + Math.round(60 * ((initial ? 8.4 : 6.6) + delay))
  const enter = leave + 252
  for (let i = start; i < end; i++) {
    a.rallyY[i] = a.slotY[i] + y
    // Project fore/aft ranks onto separate lanes of the aperture. Every
    // bow leaves warp on the same plane, including the rear command rank.
    a.rallyZ[i] = a.slotZ[i] + z + a.rallyX[i]
    war.gateRadius[side] = Math.max(
      war.gateRadius[side],
      Math.ceil((Math.hypot(a.rallyY[i], a.rallyZ[i]) + a.r[i] + 420) / 0.55),
    )
    a.escort[i] = Number(at)
    a.x[i] = a.startX[i] = yard[1] + a.slotX[i] + sign * (along - layer * 2180)
    a.y[i] = a.startY[i] = yard[2] + a.slotY[i] + y * 1.6
    a.z[i] = a.startZ[i] = yard[3] + a.slotZ[i] + z * 1.6 + 1850
    a.vx[i] = sign * 125
    a.origin[i] = tick
    a.wing[i] = start
    a.leave[i] = leave
    a.enter[i] = enter
    a.ready[i] = enter + 56 + Math.floor(war.rand() * 34)
  }
  return enter + 57
}
