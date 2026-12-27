import { esc, icon, stripe, time } from './interface.js'
import { teams, factions } from './catalog.js'
import { War } from './simulation/war.js'
import { historical, sample, rewind, highlight } from './simulation/journal.js'
import { frontNames } from './simulation/theater.js'
import { radar, selectContact } from './front-map.js'

const formatter = new Intl.NumberFormat('en-US')
const fmt = (n) => formatter.format(n)
const control = (id, title, mark, extra = '') =>
  `<button type="button" data-seek="${id}" ${extra}>${icon(mark)}${title}</button>`

// Rewind from seed, retaining the original order tape while watching it.
// Never change the live battle until the new one is ready to replace it.
export function timeline(w, api) {
  const { modal, open, toast, recording, playback } = api
  const frames = w.timeline.slice()
  if (frames.at(-1)?.tick === w.tick) frames.pop()
  frames.push(sample(w))
  const source =
    recording && recording.tick > w.tick
      ? recording
      : {
          frames,
          tick: w.tick,
          events: w.events,
          orders: playback ?? w.orders,
          finished: !!w.result,
        }
  const history = source.frames
  const start = history[0].tick
  const end = source.tick
  const legacy = w.legacy
  let index = 0
  while (index < history.length - 1 && history[index].tick < w.tick) index++
  // A completed war opens just before the final exchange.
  if (w.result && index > 0) index = Math.max(0, index - 5)
  const events = source.events.filter((e) => e.tick >= start).reverse()
  modal(
    'Battle timeline',
    `<section class="timeline">
    <div class="nav-map">
      <div class="plot-head"><div class="eyebrow">${stripe} Alpha Centauri</div>
      <select id="history-focus" aria-label="Which front to follow" title="Follow this front in the replay"><option value="-1">All fronts</option>${frontNames.map((name, i) => `<option value="${i}">${name}</option>`).join('')}</select>
      <span id="clock-read"></span></div>
      <div class="tactical-chart"><canvas id="history-chart" aria-label="Territorial control at the selected time"></canvas></div>
      <div class="ship-stats">${w.config.fleets.map((f, i) => `<div style="--side:${teams[i]}"><span>${esc(factions[f.faction].name)}</span><strong></strong><small></small></div>`).join('')}</div>
      <div class="graph"><svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"></svg>
      <i></i></div>
      <input type="range" class="scrub" aria-label="Battle time" min="0" step="1" max="${history.length - 1}" value="${index}" ${history.length === 1 ? 'disabled' : ''}>
      <div class="plot-head"><span>${time(start)}</span><span id="tally"></span><span>${time(end)}</span></div>
    </div>
    <div class="history-panel">
      <div class="plot-head"><h3>Events</h3><span>${fmt(events.length)}</span></div>
      <div class="event-scroll">${events.map((e, i) => `<button data-event="${i}" ${e.camera && !legacy ? 'data-camera="' + e.camera.kind + '"' : ''} style="--side:${teams[e.side] || '#f5e4c1'}"><time>${time(e.tick)}</time><span>${e.camera && !legacy ? icon('play') : ''}${esc(e.text)}</span></button>`).join('')}</div>
      <div class="chart-actions">
        <p>${legacy ? 'This war started in an earlier release. The map covers the time since you resumed. Start a new war to rewind.' : 'Watch replays your orders. Take command pauses here and lets you change what happens next.'}</p>
        <div class="scrub-buttons">${control('watch', 'Watch from here', 'cinema')}${control('branch', 'Take command', 'fleet')}</div>
        <div class="rewind-progress" hidden><label>Rebuilding battle <output></output></label><progress max="1"></progress>${control('cancel', 'Cancel', 'close')}</div>
      </div>
    </div>
  </section>`,
  )
  const dialog = document.getElementById('dialog')
  const root = dialog.querySelector('.timeline')
  const get = (s) => root.querySelector(s)
  const ring = get('#history-chart'),
    svg = get('.graph svg')
  const progress = get('.rewind-progress'),
    play = get('.scrub-buttons'),
    scrub = get('.scrub')
  const blocks = [...root.querySelectorAll('.ship-stats div')]
  const list = get('.event-scroll')
  const axis = get('.graph i')
  let selected = null,
    moment = null,
    map,
    job = 0
  const last = Math.max(1, end - start)
  const high = Math.max(1, ...history.map((frame) => Math.max(...frame.count)))
  const low = Math.min(high * 0.94, ...history.map((frame) => Math.min(...frame.count)))
  svg.innerHTML = teams
    .map((c, i) => {
      const points = history.map((f) =>
        [(1000 * (f.tick - start)) / last, 94 - (88 * (f.count[i] - low)) / (high - low)].join(','),
      )
      return `<polyline fill="none" points="${points.join(' ')}" vector-effect="non-scaling-stroke" stroke="${c}" stroke-width="1.8" ${i ? 'stroke-dasharray="6 4"' : ''}/>`
    })
    .join('')
  const focus = get('#history-focus')
  const draw = () => radar(ring, map, Number(focus.value), true)
  focus.oninput = () => select(index)
  ring.onclick = (e) => {
    if (!progress.hidden) return
    const value = selectContact(ring, e)
    focus.value = +focus.value === value ? '-1' : String(value)
    select(index)
  }
  function select(i, marker = null, scroll = true) {
    index = i
    scrub.value = i
    const f = history[i]
    map = historical(w, f)
    const offset = (f.tick - start) / last
    scrub.setAttribute('aria-valuetext', time(f.tick))
    axis.style.left = offset * 100 + '%'
    // Range inputs reserve half the thumb width on both sides.
    axis.style.transform = `translateX(${(0.5 - offset) * 15}px)`
    get('#clock-read').textContent = time(f.tick) + (f.tick === w.tick ? ' · Current' : ' · Review')
    const fronts = map.nodes.filter((n) => map.tick - n.last < 120).length
    get('#tally').textContent = fronts
      ? fronts + ' active ' + (fronts === 1 ? 'front' : 'fronts')
      : map.firstArrival.some((t) => t >= 0)
        ? 'In theater'
        : 'Muster & transit'
    for (const [side, row] of blocks.entries()) {
      row.querySelector('strong').textContent = fmt(f.count[side]) + ' ships'
      row.querySelector('small').textContent = fmt(f.score[side]) + ' pts'
    }
    const k = marker ?? events.findIndex((e) => e.tick <= f.tick)
    selected?.removeAttribute('aria-current')
    selected = list.children[k]
    if (selected) {
      selected.setAttribute('aria-current', 'true')
      if (scroll) list.scrollTop = selected.offsetTop - list.clientHeight * 0.4
    }
    const final = source.finished && f.tick === end
    moment = legacy || marker === null ? null : highlight(events[marker], start)
    const watch = get('[data-seek=watch]')
    watch.disabled = !!legacy || (final && !moment)
    get('[data-seek=branch]').disabled = !!legacy || final
    watch.lastChild.textContent = moment
      ? moment.kind === 'Loss'
        ? 'Watch loss'
        : 'Watch strike'
      : 'Watch from here'
    if (!legacy)
      get('.chart-actions p').textContent = moment
        ? `Replay the ${moment.kind === 'Loss' ? 'last stand' : 'torpedo run'} from ${time(moment.from)}.${final ? '' : ' Take command at ' + time(f.tick) + '.'}`
        : final
          ? 'The war is over at this point. Select an earlier moment to replay the final exchange.'
          : 'Watch replays your orders. Take command pauses here and lets you change what happens next.'
    draw()
  }
  function closest(t) {
    let k = 0
    while (k < history.length - 1 && history[k + 1].tick <= t) k++
    return k
  }
  svg.onclick = (e) => {
    if (progress.hidden) {
      const r = svg.getBoundingClientRect()
      select(closest(start + ((e.clientX - r.left) * last) / r.width))
    }
  }
  scrub.oninput = () => select(+scrub.value)
  function busy(on) {
    scrub.disabled = on || history.length === 1
    list.inert = on
    focus.disabled = on
    progress.hidden = !on
    play.hidden = on
  }
  async function load(movie) {
    const token = ++job
    const reel = movie ? moment : null
    const tick = reel?.from ?? history[index].tick
    const valid = () => job === token && dialog.open && root.isConnected
    const advance = (at) => {
      get('progress').value = at / Math.max(tick, 1)
      get('output').textContent = time(at) + ' / ' + time(tick)
    }
    busy(true)
    advance(0)
    try {
      await new Promise(requestAnimationFrame)
      if (!valid()) return
      const past = new War(w.config)
      while (!rewind(past, source.orders, tick, performance.now() + 30)) {
        advance(past.tick)
        await new Promise(requestAnimationFrame)
        if (!valid()) return
      }
      if (!valid()) return
      await open(past, movie ? source : null, +focus.value, reel)
    } catch (e) {
      if (valid()) {
        busy(false)
        toast('Could not rewind. Your battle is still here.')
        console.error(e)
      }
    }
  }
  root.onclick = (e) => {
    const key = e.target.closest('[data-seek]')?.dataset.seek
    if (key === 'cancel') {
      job++
      busy(false)
    } else if (!progress.hidden) return
    else if (key === 'watch' || key === 'branch') load(key === 'watch')
    else {
      const event = e.target.closest('[data-event]')
      if (event) {
        const k = +event.dataset.event
        focus.value = String(events[k].sector ?? -1)
        select(closest(events[k].tick), k, false)
      }
    }
  }
  const loss =
    api.loss == null
      ? -1
      : events.findIndex((e) => e.camera?.kind === 'Loss' && e.camera.hero === api.loss)
  if (loss >= 0) {
    focus.value = String(events[loss].sector)
    select(closest(events[loss].tick), loss)
  } else select(index)
  const observer = new ResizeObserver(draw)
  observer.observe(ring)
  return () => {
    job++
    observer.disconnect()
  }
}
