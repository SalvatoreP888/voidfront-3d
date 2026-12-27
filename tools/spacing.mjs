// Compare the same opening in this checkout or another local Voidfront build.
// Use the real 3D positions on the committed tick, independent of visibility.
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const size = Number(process.argv[2] ?? 16384)
const here = pathToFileURL(resolve(process.argv[3] ?? '.', 'src', 'simulation') + '/')
const { War } = await import(new URL('war.js', here))
const { campaign, DEAD, LIVE, scales } = await import(new URL('theater.js', here))
if (!scales.includes(size)) throw Error('Choose a starting strength from ' + scales.join(', '))
const w = new War(campaign(size))
const { a } = w

// A k-d tree per side gives an exact nearest neighbour without an all-pairs
// scan at the 250,000 preset. Skip the query ship in its own fleet.
function tree(ids, depth = 0) {
  if (!ids.length) return null
  const axis = axes[depth % 3]
  ids.sort((i, j) => axis[i] - axis[j])
  const mid = ids.length >> 1
  return {
    id: ids[mid],
    axis,
    left: tree(ids.slice(0, mid), depth + 1),
    right: tree(ids.slice(mid + 1), depth + 1),
  }
}
function nearest(node, i, best = Infinity) {
  if (!node) return best
  const { id, axis, left, right } = node
  const split = axis[i] - axis[id]
  if (id !== i)
    best = Math.min(
      best,
      (a.x[i] - a.x[id]) ** 2 + (a.y[i] - a.y[id]) ** 2 + (a.z[i] - a.z[id]) ** 2,
    )
  best = nearest(split < 0 ? left : right, i, best)
  return split * split < best ? nearest(split < 0 ? right : left, i, best) : best
}
function median(values) {
  if (!values.length) return null
  values.sort((x, y) => x - y)
  return (values[(values.length - 1) >> 1] + values[values.length >> 1]) / 2
}
function advance(t) {
  while (w.tick < t * 60 && !w.result) w.step()
  if (w.tick !== t * 60) throw Error('War ended before the sample')
}
function survivors() {
  let count = 0
  for (let i = 0; i < size; i++) if (a.phase[i] !== DEAD) count++
  return count
}
advance(30)
// Wing launches can reallocate the WASM position buffers during advance.
const axes = [a.x, a.y, a.z]
const sides = [[], []]
for (let i = 0; i < w.n; i++) if (a.phase[i] === LIVE) sides[a.side[i]].push(i)
const trees = sides.map((ids) => tree(ids))
const allies = [],
  enemies = [],
  speed = []
for (const side of [0, 1]) {
  for (const i of sides[side]) {
    const site = w.nodes[w.wings[a.group[i]].site]
    if (Math.hypot(a.x[i] - site.line, a.y[i] - site.y, a.z[i] - site.z) >= 11100) continue
    const d = nearest(trees[1 - side], i, 2700 ** 2)
    if (d < 2700 ** 2) {
      enemies.push(Math.sqrt(d))
      const ally = nearest(trees[side], i)
      if (Number.isFinite(ally)) allies.push(Math.sqrt(ally))
    }
    const j = a.target[i]
    if (
      w.templates[a.type[i]].bp.kind < 2 ||
      w.tick - a.fireAt[i] >= 84 ||
      j < 0 ||
      a.phase[j] !== LIVE
    )
      continue
    const range = Math.hypot(a.x[i] - a.x[j], a.y[i] - a.y[j], a.z[i] - a.z[j])
    if (range > 0 && range < 3000) speed.push(Math.hypot(a.vx[i], a.vy[i], a.vz[i]))
  }
}
const report = {
  seed: w.config.seed,
  startingShips: size,
  firstFire: w.contact / 60,
  at30Seconds: {
    activeSample: enemies.length,
    medianNearestAlly: median(allies),
    medianNearestEnemy: median(enemies),
    enemyWithin300: enemies.filter((d) => d < 300).length,
    allyWithin100: allies.filter((d) => d < 100).length,
    firingShipSample: speed.length,
    medianFiringShipSpeed: median(speed),
  },
}
advance(45)
report.originalShipsAliveAt45 = survivors()
advance(60)
report.originalShipsAliveAt60 = survivors()
console.log(JSON.stringify(report, null, 2))
