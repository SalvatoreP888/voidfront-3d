// Run the actual deterministic simulation. Timing here excludes rendering.
import { writeFileSync } from 'node:fs'
import { War } from '../src/simulation/war.js'
import { campaign, frontOrder, depots, warDuration } from '../src/simulation/theater.js'

const size = Number(process.argv[2] || 16384)
const stop = Number(process.argv[3] || warDuration)
const then = performance.now()
const w = new War(campaign(size))
console.log(size + ' individual ships in ' + Math.round(performance.now() - then) + ' ms')
const start = performance.now()
let activeAtPeak = 0,
  peakEffects = 0,
  peakShots = 0
let elapsed = 0,
  peak = { count: 0 },
  max = 0,
  longest = 0,
  concurrent = 0,
  fronts = 0,
  frontWidth = 0
const contested = new Set()
const extent = w.nodes.map((n) => [n.x, n.x])
for (let i = 1; i <= stop * 20 && !w.result; i++) {
  const t0 = performance.now()
  w.step()
  const cost = performance.now() - t0
  max = Math.max(max, cost)
  elapsed += cost
  peakEffects = Math.max(peakEffects, w.fx.length)
  peakShots = Math.max(peakShots, w.cast.length)
  const count = w.traffic[0][1] + w.traffic[1][1]
  if (count > peak.count) {
    activeAtPeak = w.nodes.filter((n) => n.firing.every(Boolean)).length
    peak = {
      count,
      step: i,
      shots: w.cast.length,
      time: w.tick / 60,
      teams: w.count.slice(),
      inSystem: w.traffic.map((s) => s[1]),
    }
  }
  // The sector census is updated at 5 Hz. Count only stations with living
  // ships from both sides that have fired within the last 1.4 seconds.
  if (i % 4 === 0) {
    const engaged = w.nodes.filter((n) => n.firing[0] && n.firing[1])
    for (const n of engaged) contested.add(n.id)
    const line = engaged.filter((n) => frontOrder.includes(n.id))
    const width = line.length
      ? Math.max(...line.map((n) => n.y)) - Math.min(...line.map((n) => n.y))
      : 0
    if (engaged.length > concurrent) {
      concurrent = engaged.length
      longest = w.tick / 60
    }
    fronts = Math.max(fronts, line.length)
    frontWidth = Math.max(frontWidth, width)
    for (const n of w.nodes) {
      extent[n.id][0] = Math.min(extent[n.id][0], n.line)
      extent[n.id][1] = Math.max(extent[n.id][1], n.line)
    }
  }
  if (i % 200 === 0 || w.result) {
    console.log(
      i / 20 + 's',
      w.count.join('/'),
      w.traffic.map((v) => v.join(',')).join(' | '),
      w.nodes.map((n) => n.control.toFixed(1)).join(' '),
      w.cast.length,
      'salvos',
      w.nodes.filter((n) => n.firing.every(Boolean)).length,
      'exchanges',
      w.transfers.join('/'),
      'wing transfers',
      (elapsed / i).toFixed(2) + ' ms/step',
    )
  }
}
const elapsedSeconds = Number(((performance.now() - start) / 1000).toFixed(3))
const report = {
  ...peak,
  initial: w.strength[0] + w.strength[1],
  firstFireSeconds: w.contact < 0 ? null : w.contact / 60,
  simulatedSeconds: w.tick / 60,
  elapsedSeconds,
  peakStepMs: Number(max.toFixed(2)),
  exchangesAtPeak: activeAtPeak,
  peakVisualEffects: peakEffects,
  peakVisibleSalvos: peakShots,
  seed: w.config.seed,
  contact: w.contact < 0 ? null : w.contact / 3,
  after: w.contact < 0 ? null : peak.time - w.contact / 60,
  simultaneousExchanges: concurrent,
  firstAt: longest,
  simultaneousSectors: fronts,
  sectorSpan: frontWidth,
  contestedDepots: depots.filter((id) => contested.has(id)).map((id) => w.nodes[id].name),
  lineExcursions: frontOrder.map((id) => ({
    name: w.nodes[id].name,
    min: Math.round(extent[id][0] - w.nodes[id].x),
    max: Math.round(extent[id][1] - w.nodes[id].x),
  })),
  transfers: w.transfers,
  score: w.score,
  survivors: w.count,
  result: w.result,
}
console.log(
  'First fire at',
  w.contact < 0 ? 'none' : w.contact / 60,
  'seconds. Peak in Centauri',
  peak.count,
  'at',
  peak.time,
  's.',
  w.result,
  'elapsed',
  elapsedSeconds,
  'max step',
  max.toFixed(2),
)
console.log(
  'Concurrent exchanges',
  concurrent,
  'at',
  longest,
  's. Main sectors',
  fronts,
  'spanning',
  frontWidth,
  'units. Supply stations raided',
  report.contestedDepots.length,
)
if (process.env.BENCHMARK_JSON)
  writeFileSync(process.env.BENCHMARK_JSON, JSON.stringify(report, null, 2) + '\n')
