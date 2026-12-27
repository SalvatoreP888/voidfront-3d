import { icon, time, stripe } from './interface.js'
import { teams, factions } from './catalog.js'
import { frontNames, systemNames } from './simulation/theater.js'
import { staging, routes, routePlan, engaged } from './simulation/operations.js'
import { bluePressure, supplyBlock } from './simulation/fronts.js'
import { radar, selectContact } from './front-map.js'

const number = new Intl.NumberFormat('en-US')
const fmt = (x) => number.format(x)
const wingCount = (num) => fmt(num) + (num === 1 ? ' wing' : ' wings')
const mapButton = (cmd, text, mark = '') =>
  `<button data-plot="${cmd}">${mark ? icon(mark) : ''}${text}</button>`
const metric = (id, text) =>
  `<div><strong data-result="${id}"></strong><small>${text}</small></div>`
const where = (op) =>
  op.state === 'holding'
    ? 'Holding'
    : !op.ready
      ? 'Muster'
      : !op.passed
        ? routes[op.path]
        : 'In flight'
const list = (w) => w.operations.filter(engaged)

export function planner(w, side, api) {
  const { modal, issue, follow, toast, view } = api
  modal(
    'Command map',
    `<section class="command-room">
    <div class="nav-map">
      <div class="plot-head"><div class="eyebrow">${stripe} Alpha Centauri</div><span>${time(w.tick)} · Paused</span></div>
      <div class="tactical-chart"><canvas id="order-chart" aria-label="Choose a departure sector and a destination on the map. The same choices are available in the lists."></canvas></div>
      <div class="map-key"><span><i></i>Station</span><span><i></i>In combat</span><span><i></i>Planned route</span></div>
      <div class="operations"><div class="plot-head"><h3>Active orders</h3><span id="orders-count"></span></div><div class="movements"></div></div>
    </div>
    <div class="dispatch">
      <div class="row tabs">${w.config.fleets.map((f, i) => mapButton('side' + i, factions[f.faction].name)).join('')}</div>
      <div class="endpoints">
       <label>From<select id="departure" aria-label="Departure"></select></label>
       <label>To<select id="arrival" aria-label="Destination"></select></label>
      </div>
      <div class="pick-point">
        ${mapButton('pickFrom', 'Pick origin', 'focus')}
        ${mapButton('pickTo', 'Pick target', 'focus')}
      </div>
      <div class="order-sheet">
        <div class="plot-head"><h3 id="order-size"></h3><span id="order-limit"></span></div>
        <input type="range" id="wing-count" aria-label="Wings to send" min="1" step="1" value="1">
        <div class="order-data">${metric('sent', 'Departing')}${metric('left', 'Staying')}${metric('eta', 'Arrival')}</div>
        <div id="origin-note"></div>
      </div>
      <div class="endpoints">
        <label>Route<select id="flight-path">${routes.map((s, i) => `<option value="${i}">${s}</option>`).join('')}</select></label>
        <label>On arrival<select id="hold-post"><option value="0">Join front</option><option value="1">Hold station</option></select></label>
      </div>
      <div id="destination-note"></div>
      <div class="commit">${mapButton('send', 'Send wings', 'fleet')}${mapButton('watch', 'Send & follow', 'chase')}</div>
    </div>
  </section>`,
  )
  const dialog = document.getElementById('dialog')
  const room = dialog.querySelector('.command-room')
  const get = (id) => room.querySelector('#' + id)
  const plot = (name) => room.querySelector('[data-plot="' + name + '"]')
  const chart = get('order-chart')
  const departure = get('departure'),
    arrival = get('arrival'),
    range = get('wing-count')
  const path = get('flight-path'),
    hold = get('hold-post')
  let sources,
    from,
    to,
    choosing = 'to',
    plan,
    order
  const update = (id, x) => (room.querySelector('[data-result="' + id + '"]').textContent = x)
  function showMovements() {
    const ops = list(w)
    get('orders-count').textContent = fmt(ops.length)
    const finished = w.operations
      .filter((op) => !engaged(op))
      .sort((a, b) => b.end - a.end)
      .slice(0, 3)
    const reports = finished
      .map((op) => {
        const outcome =
          op.state === 'joined'
            ? 'Rejoined front'
            : op.state === 'released'
              ? 'Released'
              : 'Dispersed'
        return `<div class="dispatch-report" style="--fleet:${teams[op.side]}">
        <strong>${frontNames[op.from]} → ${frontNames[op.to]}</strong>
        <small>${outcome} · ${time(op.end)}</small></div>`
      })
      .join('')
    const active = ops.length
      ? ops
          .map(
            (op) => `
      <div style="--fleet:${teams[op.side]}">
      <div><strong>${frontNames[op.from]} → ${frontNames[op.to]}</strong>
      <small>${where(op)} · ${fmt(op.alive)} ships</small></div>
      ${mapButton('track' + op.id, 'Follow', 'chase')}${mapButton('free' + op.id, 'Release')}</div>`,
          )
          .join('')
      : '<p>No wings under direct command. The fleet will keep defending the line.</p>'
    room.querySelector('.movements').innerHTML =
      active + (reports ? '<p>Recent orders</p>' + reports : '')
  }
  function draw() {
    radar(chart, w, choosing === 'from' ? from : to, true, plan)
  }
  function preview() {
    const s = sources[from],
      n = w.nodes[to]
    const count = s?.ready.length || 0
    const wings = Math.min(count, +range.value)
    const ready = count > 0
    order = { from, to, wings, path: +path.value, hold: !!+hold.value }
    plan = ready ? routePlan(w, side, s, order) : null
    plot('pickFrom').classList.toggle('active', choosing === 'from')
    plot('pickTo').classList.toggle('active', choosing === 'to')
    range.disabled = count < 2
    get('order-size').textContent = wingCount(wings)
    get('order-limit').textContent = fmt(count) + ' available'
    update('sent', fmt(plan?.ships || 0))
    update('left', fmt(plan?.left ?? s?.present ?? 0))
    update('eta', plan ? '≈ ' + time(plan.eta) : '—')
    get('origin-note').textContent = !ready
      ? 'No free wings on station. Wait for the fleet to arrive or release an order.'
      : s.waiting
        ? 'Assembling in ' + systemNames[side * 2] + '. Orders take effect on arrival at the gate.'
        : 'Only ready wings can leave. Ships with separate orders keep them.'
    const enemy = n.presence[1 - side]
    const friendly = n.presence[side]
    const blue = bluePressure(w, n)
    const pressure =
      blue === null || !friendly || !enemy
        ? ''
        : `<p title="Hull, shields, distance to the line and doctrine">Line pressure · <b style="color:${teams[0]}">Blue ${blue}%</b> / <b style="color:${teams[1]}">Orange ${100 - blue}%</b></p>`
    const needs = supplyBlock(w.nodes, side, to)
    const note =
      needs >= 0
        ? `Ships can engage here. Secure ${frontNames[needs]} first to capture this site.`
        : order.hold
          ? 'Guard the relay until released.'
          : 'Reinforce the moving line, then rejoin fleet command.'
    get('destination-note').innerHTML =
      `<div><strong>${n.name}</strong><span>${n.owner === 0 ? 'Unclaimed' : n.owner === side * 2 - 1 ? 'Friendly' : 'Hostile'}</span></div>
      <p><b style="color:${teams[side]}">${fmt(friendly)} friendly</b> · <b style="color:${teams[1 - side]}">${fmt(enemy)} hostile</b> on station</p>${pressure}
      <p class="${needs >= 0 ? 'supply-warning' : ''}">${note}</p>`
    for (const cmd of ['send', 'watch']) plot(cmd).disabled = !plan
    draw()
  }
  function choices(reset = false) {
    if (!sources[from]?.ready.length)
      from = sources.slice().sort((a, b) => b.mobile - a.mobile)[0].id
    if (to === from || !w.nodes[to]) to = from === 1 ? (side ? 0 : 2) : 1
    departure.innerHTML = w.nodes
      .map((n) => {
        const count = sources[n.id].ready.length
        return `<option value="${n.id}" ${count ? '' : 'disabled'}>${frontNames[n.id]} · ${count}</option>`
      })
      .join('')
    arrival.innerHTML = w.nodes
      .map((n) => `<option value="${n.id}" ${n.id === from ? 'disabled' : ''}>${n.name}</option>`)
      .join('')
    departure.value = String(from)
    arrival.value = String(to)
    const total = sources[from].ready.length
    range.max = String(Math.max(1, total))
    if (reset) range.value = String(Math.max(1, Math.min(3, Math.round(total * 0.2))))
    for (const id of [0, 1]) {
      const el = plot('side' + id)
      el.style.setProperty('--side', teams[id])
      el.classList.toggle('active', id === side)
      el.setAttribute('aria-pressed', String(id === side))
    }
    room.style.setProperty('--fleet', teams[side])
    preview()
  }
  function team(i) {
    side = i
    sources = staging(w, side)
    from = view.front
    to = from !== 1 ? 1 : undefined
    choosing = 'to'
    choices(true)
    showMovements()
  }
  function select(fromId, toId) {
    if (!sources[fromId]?.ready.length) return toast('No ready wings at that post')
    const reset = from !== fromId
    from = fromId
    to = toId
    choosing = 'to'
    choices(reset)
  }
  departure.oninput = () => select(+departure.value, to)
  arrival.oninput = () => select(from, +arrival.value)
  path.oninput = hold.oninput = range.oninput = preview
  let drag
  chart.onpointerdown = (event) => {
    chart.setPointerCapture(event.pointerId)
    drag = { x: event.clientX, y: event.clientY, from: selectContact(chart, event) }
  }
  chart.onpointerup = (event) => {
    if (!drag) return
    const point = selectContact(chart, event)
    const moved = Math.hypot(drag.x - event.clientX, drag.y - event.clientY) > 10
    if (moved && point !== drag.from) select(drag.from, point)
    else if (choosing === 'from' || point === from) select(point, to)
    else if (point !== from) select(from, point)
    drag = null
  }
  chart.onpointercancel = () => {
    drag = null
  }
  room.onclick = (event) => {
    if (!dialog.open || !room.isConnected) return
    const key = event.target.closest('[data-plot]')?.dataset.plot
    if (!key) return
    if (key.startsWith('side')) return team(+key.at(-1))
    if (key === 'pickFrom' || key === 'pickTo') {
      choosing = key === 'pickFrom' ? 'from' : 'to'
      preview()
      return
    }
    if (key.startsWith('free')) {
      const id = +key.slice(4)
      issue({ kind: 'recall', side: w.operations[id - 1].side, value: id })
      sources = staging(w, side)
      showMovements()
      choices()
      return
    }
    if (key.startsWith('track')) {
      const op = w.operations[Number(key.slice(5)) - 1]
      dialog.close()
      follow(op)
      return
    }
    if (!plan || (key !== 'send' && key !== 'watch')) return
    const op = issue({ kind: 'dispatch', side, value: order })
    if (!op) return toast('The flight is no longer available')
    dialog.close()
    if (key === 'watch') follow(op)
    toast(fmt(op.ships) + ' ships dispatched to ' + w.nodes[op.to].name)
  }
  team(side)
  const observer = new ResizeObserver(draw)
  observer.observe(chart)
  return () => observer.disconnect()
}
