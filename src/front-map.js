import * as T from 'three'
import {
  frontOrder,
  frontNames,
  gateX,
  depots,
  LIVE,
  DROP,
  stationDrop,
} from './simulation/theater.js'
import { engaged } from './simulation/operations.js'
import { activeFronts, bluePressure, closestFront } from './simulation/fronts.js'
import { teams } from './catalog.js'
import { button } from './interface.js'

const formatter = new Intl.NumberFormat('en-US')
const fmt = (n) => formatter.format(n)
const p = new T.Vector3()
const white = '#edf5ff'
const paint = (n) => (n.owner ? teams[(n.owner + 1) / 2] : white)
const hot = (war, n) => war.tick - n.last < 120
const width = gateX * 2.28
const height = 476000
const plots = new WeakMap()
const sites = [...frontOrder, 0, 2, ...depots]

export function tacticalHUD() {
  return `<div id="vectors" hidden><canvas></canvas>${sites
    .map((id) => button('sector-' + id, `<span>${frontNames[id]}</span><i></i>`, '', 'sector-pin'))
    .join('')}</div>
    <section id="scope" hidden>
      <button data-act="nextFront" title="Cycle active battles (N)"><strong></strong><small></small></button>
      <canvas class="radar" aria-label="Live Alpha Centauri front. Click a battle to follow it."></canvas>
      <div class="local-counts"><span></span><small>On station</small><span></span></div>
      <div class="local-counts pressure" title="Based on hull, shields, distance, doctrine and flagship support" hidden><span></span><small>Pressure</small><span></span></div>
    </section>`
}

function panel(canvas, w, h) {
  const ctx = canvas.getContext('2d')
  const scale = Math.max(1.5, Math.min(2, window.devicePixelRatio))
  if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) {
    canvas.width = Math.round(w * scale)
    canvas.height = Math.round(h * scale)
  }
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  ctx.clearRect(0, 0, w, h)
  return ctx
}

const dot = (ctx, x, y, r, c) => {
  ctx.fillStyle = c
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
}
function polygon(ctx, points) {
  ctx.beginPath()
  ctx.moveTo(...points[0])
  for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i])
  ctx.closePath()
}
function line(ctx, x, y, X, Y, c) {
  ctx.strokeStyle = c
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(X, Y)
  ctx.stroke()
}

// Connect the actual per-sector line. The border bends with each local push.
// The map and the projected tactical overlay use the same world coordinates.
function boundary(ctx, war, project, small) {
  const nodes = frontOrder.map((id) => war.nodes[id])
  const trace = (offset) => {
    const result = []
    for (const n of nodes) result.push(project(n.line + offset, n.y, n.z))
    return result
  }
  const path = trace(0)
  const gap = small ? 3300 : 3680
  ctx.save()
  for (let side = 0; side < 2; side++) {
    const sign = side === 0 ? -1 : 1
    const shoulder = trace(sign * gap)
    if (small) {
      const edge = nodes.map((n) => project((sign * width) / 2, n.y, n.z))
      polygon(ctx, [...path, ...edge.reverse()])
      ctx.fillStyle = teams[side] + '0b'
      ctx.fill()
    }
    polygon(ctx, [...path, ...shoulder.reverse()])
    ctx.fillStyle = teams[side] + (small ? '57' : '43')
    ctx.fill()
  }
  ctx.setLineDash(small ? [2, 3] : [4, 5])
  ctx.beginPath()
  ctx.moveTo(...path[0])
  for (const pos of path.slice(1)) ctx.lineTo(...pos)
  ctx.strokeStyle = '#eeeff0a3'
  ctx.lineWidth = small ? 0.74 : 1
  ctx.stroke()
  ctx.restore()
}

// Draw an order on the same projection as the planets and the ships.
// The point on an active line comes from the live group centroid.
function track(ctx, war, project, op, large, preview = false) {
  const dest = war.nodes[op.to]
  const target = [op.hold ? dest.x : dest.line, dest.y, dest.z]
  const p = ([x, y, z]) => project(x, y, z)
  const start = p(op.origin),
    end = p(target)
  const via = op.via ? p(op.via) : null
  const color = preview ? '#fff5ce' : teams[op.side]
  const route = via ? [start, via, end] : [start, end]
  ctx.save()
  ctx.lineWidth = preview ? 2 : large ? 1.6 : 1.05
  ctx.shadowColor = color
  ctx.shadowBlur = large ? 5 : 0
  ctx.setLineDash(large ? [7, 5] : [3, 2])
  for (let i = 1; i < route.length; i++) line(ctx, ...route[i - 1], ...route[i], color)
  ctx.setLineDash([])
  if (via && large) {
    ctx.strokeStyle = color
    ctx.beginPath()
    ctx.arc(via[0], via[1], 5, 0, Math.PI * 2)
    ctx.stroke()
  }
  const origin = via ?? start
  const angle = Math.atan2(end[1] - origin[1], end[0] - origin[0])
  const q = large ? 10 : 5
  ctx.save()
  ctx.translate(end[0] - Math.cos(angle) * q, end[1] - Math.sin(angle) * q)
  ctx.rotate(angle)
  ctx.fillStyle = color
  polygon(ctx, [
    [0, 0],
    [-q, -q * 0.52],
    [-q * 0.73, 0],
    [-q, q * 0.52],
  ])
  ctx.fill()
  ctx.restore()
  if (preview) {
    for (const e of [start, end]) {
      ctx.strokeStyle = color
      ctx.beginPath()
      ctx.arc(e[0], e[1], 9, 0, Math.PI * 2)
      ctx.stroke()
    }
  } else {
    const point = p(op.center)
    dot(ctx, ...point, large ? 5 : 2.7, color)
    dot(ctx, ...point, large ? 2.5 : 1.1, white)
  }
  ctx.restore()
}
function routes(ctx, war, project, large, preview) {
  for (const op of war.operations || []) if (engaged(op)) track(ctx, war, project, op, large)
  if (preview) track(ctx, war, project, preview, true, true)
}

// Draw sampled live hulls rather than interpolating decorative routes. Ships
// leaving the line on a reinforcement order are visible during their flight.
export function radar(canvas, war, selected = -1, large = false, preview = null) {
  if (!canvas) return
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  if (!w || !h) return
  const ctx = panel(canvas, w, h)
  const project = (x, y) => [(0.5 + x / width) * w, (0.5 + y / height) * h]
  const contacts = []
  plots.set(canvas, contacts)
  ctx.lineWidth = 0.6
  for (let x = 0; x <= 12; x++) line(ctx, (x * w) / 12, 0, (x * w) / 12, h, '#92bad625')
  for (let y = 0; y <= 8; y++) line(ctx, 0, (y * h) / 8, w, (y * h) / 8, '#92bad625')
  if (war.firstArrival.some((t) => t >= 0)) boundary(ctx, war, project, true)
  ctx.setLineDash([3, 3])
  line(ctx, 0, h / 2, w, h / 2, '#8fb0c080')
  ctx.setLineDash([])
  if (war.contact < 0 && war.wings) {
    for (const side of [0, 1]) {
      const origin = war.nodes[side * 2]
      const target = war.nodes[selected]
      if (target && target.id !== 0 && target.id !== 2 && target.assigned[side]) {
        ctx.lineWidth = 1
        ctx.setLineDash([3, 3])
        line(
          ctx,
          ...project(origin.x, origin.y),
          ...project(target.line, target.y),
          teams[side] + '87',
        )
        ctx.setLineDash([])
      }
    }
  }
  const a = war.a
  const skip = Math.max(1, Math.ceil(war.n / (large ? 11200 : 4400)))
  for (let i = 0; i < war.n; i += skip) {
    if (a.phase[i] !== LIVE && a.phase[i] !== DROP) continue
    const x = (a.x[i] / width + 0.5) * w,
      y = (a.y[i] / height + 0.5) * h
    ctx.fillStyle = a.side[i] ? '#ff774d99' : '#4bd6ff99'
    ctx.fillRect(x, y, large ? 1.65 : 1.18, large ? 1.65 : 1.18)
  }
  if (war.tracks) {
    for (const p of war.tracks) {
      const x = ((p & 32767) / 16383.5 - 1) * war.span
      const y = (((p >> 15) & 32767) / 16383.5 - 1) * war.height
      ctx.fillStyle = teams[p >> 30] + 'c2'
      ctx.fillRect(...project(x, y), 2.1, 2.1)
    }
  }
  for (const id of depots) {
    const n = war.nodes[id]
    const gate = war.nodes[n.x < 0 ? 0 : 2]
    const supplied = n.owner === Math.sign(n.x)
    if (!supplied) continue
    ctx.setLineDash([2, 3])
    ctx.lineWidth = 0.85
    line(ctx, ...project(gate.x, gate.y), ...project(n.x, n.y), paint(n) + '85')
    ctx.setLineDash([])
  }
  routes(ctx, war, project, large, preview)
  for (const n of war.nodes) {
    const [x, y] = project(n.x, n.y)
    const [u, v] = project(n.line, n.y)
    const highlighted = n.id === selected
    const fight = hot(war, n)
    const c = paint(n)
    const r = large ? 3.8 : 2.45
    contacts.push([u, v, n.id], [x, y, n.id])
    if (Math.abs(x - u) > r * 2) line(ctx, x, y, u, v, (n.line > n.x ? teams[0] : teams[1]) + 'ab')
    ctx.lineWidth = 1.1
    ctx.strokeStyle = c
    ctx.fillStyle = '#021323'
    polygon(ctx, [
      [x - r, y],
      [x, y - r],
      [x + r, y],
      [x, y + r],
    ])
    ctx.fill()
    ctx.stroke()
    if (fight) {
      dot(ctx, u, v, r * 1.83, '#ffb96550')
      dot(ctx, u, v, r * 0.85, '#fff2c4')
    }
    if (large) {
      // Measure the actual text so a narrow display can keep the gate
      // and supply port labels on separate rows, clear of their markers.
      const small = w < 405
      const right = n.supply ? n.x < 0 : x > w * (small ? 0.5 : 0.55)
      ctx.font = w < 300 ? '600 12px Condensed, sans-serif' : '600 13px Condensed, sans-serif'
      ctx.textAlign = right ? 'right' : 'left'
      const length = ctx.measureText(frontNames[n.id]).width
      const edge = length + 5
      const tx = right ? Math.max(edge, Math.min(u, x) - 9) : Math.min(w - edge, Math.max(x, u) + 9)
      let ty = y + 4
      if (!small && (n.id === 0 || n.id === 2)) ty = y + 21
      if (n.supply && Math.abs(tx - x) < 6) ty = y + (y < h / 2 ? -8 : 17)
      ctx.lineWidth = 3.5
      ctx.strokeStyle = '#041120'
      ctx.strokeText(frontNames[n.id], tx, ty)
      ctx.fillStyle = c
      ctx.fillText(frontNames[n.id], tx, ty)
      contacts.push([tx + ((right ? -1 : 1) * length) / 2, ty - 5, n.id])
    }
    if (highlighted) {
      ctx.strokeStyle = white
      ctx.lineWidth = 1
      ctx.strokeRect(u - 7, v - 6, 14, 12)
    }
  }
}
export function selectContact(canvas, event) {
  const rect = canvas.getBoundingClientRect()
  const mx = event.clientX - rect.left,
    my = event.clientY - rect.top
  let best = Infinity,
    pick = 1
  for (const [x, y, id] of plots.get(canvas) || []) {
    const d2 = (x - mx) ** 2 + ((y - my) * 1.45) ** 2
    if (d2 < best) {
      best = d2
      pick = id
    }
  }
  return pick
}

export function updateScope(war, view, skipping) {
  const scope = document.getElementById('scope')
  if (!scope) return
  scope.hidden =
    skipping ||
    war.firstArrival.every((t) => t < 0) ||
    view.system !== 1 ||
    view.distance > 48000 ||
    !!view.selected.length ||
    view.radar === false
  const next = document.querySelector('[data-act="cycle"]')
  if (next) next.hidden = skipping || war.contact < 0
  if (skipping || view.system !== 1 || view.distance > 48000) return -1
  const { x, y, z } = view.focus
  const id =
    view.front >= 0 && (view.mode === 'Front' || view.mode === 'Director')
      ? view.front
      : closestFront(war, x, z, y)
  if (war.contact < 0) {
    if (!scope.hidden) {
      const ship = view.mode === 'Follow' || view.mode === 'Chase' ? view.follow : view.subject
      const group = war.wings[war.a.group[ship]]
      const current = group ? group.site : 1
      const title = scope.querySelector('button')
      title.dataset.act = 'map'
      title.title = 'Open the war map (M)'
      scope.querySelector('strong').textContent = frontNames[current]
      scope.querySelector('small').textContent = 'Approach'
      const counts = scope.querySelector('.local-counts')
      const pair = counts.querySelectorAll('span')
      counts.querySelector('small').textContent = 'Assigned'
      pair[0].textContent = fmt(war.nodes[current].assigned[0])
      pair[1].textContent = fmt(war.nodes[current].assigned[1])
      scope.querySelector('.pressure').hidden = true
      radar(scope.querySelector('canvas'), war, current)
    }
    return -1
  }
  if (scope.hidden) return id
  const title = scope.querySelector('button')
  title.dataset.act = 'nextFront'
  title.title = 'Cycle active battles (N)'
  scope.querySelector('.local-counts small').textContent = 'On station'
  const n = war.nodes[id]
  scope.querySelector('strong').textContent = frontNames[id]
  scope.querySelector('small').textContent = activeFronts(war).length + ' live · N ›'
  const pair = scope.querySelectorAll('.local-counts span')
  pair[0].textContent = fmt(n.presence[0])
  pair[1].textContent = fmt(n.presence[1])
  const share = bluePressure(war, n)
  const balance = scope.querySelector('.pressure')
  balance.hidden = share === null
  if (share !== null) {
    for (const side of [0, 1]) {
      const bonus = n.command[side] > 0
      pair[side + 2].classList.toggle('command-bonus', bonus)
      pair[side + 2].title = bonus ? 'Flagship on station · +12% pressure' : ''
    }
    pair[2].textContent = share + '%'
    pair[3].textContent = 100 - share + '%'
    balance.style.setProperty('--split', share + '%')
  }
  radar(scope.querySelector('canvas'), war, id)
  return id
}

export function strategicLayer(war, view) {
  const layer = document.getElementById('vectors')
  if (!layer) return
  const far = view.system === 1 && view.distance >= 190000 && view.pitch > 0.54 && !view.destination
  layer.hidden = !far
  if (!far) return
  const w = view.width,
    h = view.height
  const ctx = panel(layer.firstChild, w, h)
  function project(x, y, z) {
    p.set(x, z, y).project(view.camera)
    return [(1 + p.x) * w * 0.5, (1 - p.y) * h * 0.5]
  }
  const scale = Math.min(w / 1100, h / 760)
  const compact = w < 720 || h < 540
  const begun = war.firstArrival.some((t) => t >= 0)
  if (begun) boundary(ctx, war, project, false)
  if (view.guides || view.mode === 'Fleet') {
    for (const id of depots) {
      const n = war.nodes[id],
        gate = war.nodes[n.x < 0 ? 0 : 2]
      if (gate.owner !== Math.sign(n.x) || gate.owner !== n.owner) continue
      ctx.setLineDash([3, 6])
      line(ctx, ...project(gate.x, gate.y, 0), ...project(n.x, n.y, n.z), paint(n) + '75')
      ctx.setLineDash([])
    }
  }
  routes(ctx, war, project, true)
  const placed = []
  const list = layer.querySelectorAll('button')
  for (const [i, id] of sites.entries()) {
    const n = war.nodes[id]
    const control = paint(n),
      contact = hot(war, n)
    const [sx, sy] = project(n.x, n.y, n.z - stationDrop)
    const [x, y] = project(n.line, n.y, n.z)
    const gate = id === 0 || id === 2
    const r = gate ? 6 : 4
    if (x < 0 || x > w || y < 0 || y > h) {
      list[i].hidden = true
      continue
    }
    if (Math.hypot(sx - x, sy - y) > 13) {
      line(ctx, sx, sy, x, y, (n.line > n.x ? teams[0] : teams[1]) + 'b0')
    }
    ctx.lineWidth = 1.35
    ctx.strokeStyle = control
    polygon(ctx, [
      [sx - r, sy],
      [sx, sy - r],
      [sx + r, sy],
      [sx, sy + r],
    ])
    ctx.stroke()
    if (contact) {
      const pulse = view.reduced ? 0.5 : ((war.tick + id * 10) % 92) / 92
      ctx.strokeStyle = 'rgba(255,227,174,' + (0.67 - 0.48 * pulse) + ')'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      ctx.arc(x, y, (12 + 12 * pulse) * Math.max(0.65, scale), 0, Math.PI * 2)
      ctx.stroke()
    }
    const pin = list[i]
    const side = gate || n.supply ? Math.sign(n.x) : i % 2 === 0 ? -1 : 1
    const pad = compact ? 17 : Math.min(68, 44 * scale)
    const bw = compact ? 73 : 106
    const direction = x + side * (pad + bw + 8) < 0 || x + side * (pad + bw + 8) > w ? -side : side
    const bx = x + direction * pad - (direction < 0 ? bw : 0)
    const by = y + (gate ? 22 : 0)
    const blocked =
      (n.supply && !contact && !view.guides && (view.mode !== 'Fleet' || compact)) ||
      bx < 4 ||
      bx > w - bw - 6 ||
      by < (compact ? 118 : 123) ||
      by > h - (compact ? 111 : 133) ||
      placed.some(([u, v]) => Math.abs(bx - u) < bw + 5 && Math.abs(by - v) < (compact ? 23 : 26))
    pin.hidden = blocked
    if (blocked) continue
    placed.push([bx, by])
    line(ctx, x + direction * (r + 1), y, x + direction * pad, by, control + '8d')
    pin.style.transform = 'translate(' + Math.round(bx) + 'px,' + Math.round(by - 12) + 'px)'
    pin.style.setProperty('--side', control)
    pin.style.setProperty(
      '--split',
      (100 * n.presence[0]) / Math.max(1, n.presence[0] + n.presence[1]) + '%',
    )
    pin.lastChild.hidden = !contact
    const title = n.name + ' · ' + fmt(n.presence[0]) + ' vs ' + fmt(n.presence[1])
    if (pin.title !== title) pin.title = title
  }
}
