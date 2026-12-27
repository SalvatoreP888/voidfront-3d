import { LIVE, DROP } from './theater.js'

// Keep a tactical trace, not full actor snapshots. Each contact uses a single
// word (15-bit x, 15-bit y and faction). Long crossings retain more widely spaced samples.
function trace(w) {
  const a = w.a,
    step = Math.max(1, Math.ceil(w.n / 2048))
  const points = new Uint32Array(Math.ceil(w.n / step))
  let j = 0
  for (let i = 0; i < w.n; i += step) {
    if (a.phase[i] !== LIVE && a.phase[i] !== DROP) continue
    const x = Math.round((a.x[i] / w.span + 1) * 16383.5)
    const y = Math.round((a.y[i] / w.height + 1) * 16383.5)
    points[j++] = x | (y << 15) | (a.side[i] << 30)
  }
  return points.slice(0, j)
}
const columns = 9
export function sample(w) {
  const sectors = new Int32Array(w.nodes.length * columns)
  for (const n of w.nodes)
    sectors.set(
      [
        Math.round(n.line),
        n.owner,
        Math.round(n.control * 100),
        n.last,
        ...n.presence,
        ...n.firing,
        Math.round(n.velocity),
      ],
      n.id * columns,
    )
  return {
    tick: w.tick,
    sectors,
    tracks: trace(w),
    firstArrival: w.firstArrival.slice(),
    score: w.score.slice(),
    count: w.count.slice(),
    traffic: w.traffic.map((row) => row.slice()),
    hold: w.hold.slice(),
  }
}
export function remember(w) {
  const log = w.timeline
  if (log.at(-1)?.tick === w.tick) log.pop()
  log.push(sample(w))
}
export function historical(w, frame) {
  const nodes = w.nodes.map((n, i) => {
    const k = i * columns,
      t = frame.sectors
    return {
      ...n,
      line: t[k],
      owner: t[k + 1],
      control: t[k + 2] / 100,
      last: t[k + 3],
      presence: [t[k + 4], t[k + 5]],
      firing: [t[k + 6], t[k + 7]],
      velocity: t[k + 8],
    }
  })
  return {
    ...frame,
    nodes,
    n: 0,
    span: w.span,
    height: w.height,
    firstArrival: frame.firstArrival ?? w.firstArrival.map((t) => (t > frame.tick ? -1 : t)),
  }
}
// Apply orders exactly when the simulation originally received them. The
// destination tick is open to new orders, including replacements for an order
// made on the very tick where the viewer takes command.
export function replayStep(w, orders, cursor, until = Infinity) {
  while (cursor < orders.length && orders[cursor].tick === w.tick)
    w.command(orders[cursor++].action)
  w.step(until)
  return cursor
}
export function rewind(w, orders, tick, until = Infinity) {
  let cursor = w.orders.length
  w.effects = w.tick >= tick - 186
  while (w.tick < tick && !w.result) {
    if (!w.effects && w.tick >= tick - 186) w.effects = true
    cursor = replayStep(w, orders, cursor)
    if (performance.now() >= until) break
  }
  if (w.tick >= tick || w.result) {
    w.effects = true
    return true
  }
  return false
}

// A highlighted event replays from a short lead-in. The tactical branch
// stays on the time the player actually selected on the chart.
export function highlight(event, earliest) {
  if (!event?.camera) return null
  const { kind, hero, enemy } = event.camera
  const tick = event.tick
  const from = Math.max(earliest, tick - (kind === 'Loss' ? 360 : 165))
  return { kind, hero, enemy, tick, from, front: event.sector }
}
