import { classes, factions, teams } from './catalog.js'
import { button, esc, icon } from './interface.js'
import { DEAD, LIVE, frontNames } from './simulation/theater.js'
import { flightLead, flightMembers, flightSubject, nextFlag, routeTo } from './render/flights.js'
import { preview } from './render/models.js'
import { compareHulls } from './compare.js'

const fmt = new Intl.NumberFormat('en-US')
const locked = (view) => view.mode === 'Follow' || view.mode === 'Chase'
const watching = (view) =>
  locked(view) ? view.follow : view.mode === 'Director' ? view.subject : -1

export function observer() {
  return `<aside id="observer" aria-label="Ship cameras">
    <button data-act="ships" aria-label="Browse both fleets (4)" title="Browse both fleets (4)">
      <span><small>SHIP CAMERAS</small><strong>Fleet register</strong><i></i></span>${icon('register')}
    </button>
    <button id="flight-select" data-act="flight" title="Select this flight (Shift + I)" aria-label="Select this flight (Shift + I)" hidden>
      ${icon('flight')}<span>Select flight</span><em aria-hidden="true"></em>
    </button>
    <div>${button('squadron', 'Fighters <kbd>I</kbd>', 'flight', '', 'title="Follow a fighter flight (I)"')}${button('flagships', 'Flagships <kbd>U</kbd>', 'flagship', '', 'title="Cycle flagships (U)"')}</div>
  </aside>`
}

// Hull lamps occupy the same positions for the lifetime of a flight.
// Keep a blank lamp when a fighter is lost so a casualty is visible.
function pilots(w, ids, button) {
  const { a } = w
  const lights = button.querySelector('em')
  const lead = flightLead(w, ids[0])
  if (lights.childElementCount !== ids.length)
    lights.replaceChildren(...ids.map(() => document.createElement('b')))
  let count = 0
  for (const [j, id] of ids.entries()) {
    const lamp = lights.children[j]
    const alive = a.phase[id] !== DEAD
    if (alive) count++
    const hp = alive ? a.hull[id] / w.templates[a.type[id]].hull : 0
    lamp.style.setProperty('--health', Math.ceil(hp * 100) + '%')
    lamp.className = id === lead ? 'leader' : ''
  }
  const label = `Select flight · ${count} of ${ids.length} fighters active (Shift + I)`
  if (button.title !== label) {
    button.title = label
    button.setAttribute('aria-label', label)
  }
}

export function updateObserver(w, view, advancing) {
  const el = document.getElementById('observer')
  if (!el) return
  el.hidden = advancing || !!view.selected.length || view.mode === 'Orbit'
  if (el.hidden) return
  const id = watching(view)
  const a = w.a
  const valid = id >= 0 && id < w.n
  const choose = el.querySelector('#flight-select')
  const riding = valid && locked(view) && a.flight[id] && a.phase[id] !== DEAD
  choose.hidden = !riding
  if (riding) pilots(w, flightMembers(w, id, true), choose)
  let role = 'Ship cameras',
    name = 'Fleet register',
    detail = 'Browse both fleets'
  if (valid) {
    const d = w.templates[a.type[id]]
    const fighter = a.flight[id] > 0
    const group =
      fighter &&
      ((view.division && locked(view)) || (view.mode === 'Director' && view.shot?.members))
    const count = group ? flightMembers(w, id).length : 0
    role = count ? 'Fighter flight' : classes[d.bp.kind]
    name = count ? d.bp.name + ' · ' + count + ' in flight' : w.name(id)
    const active = a.phase[id] === LIVE
    detail =
      active && w.tick - a.fireAt[id] < 100
        ? a.kills[id] +
          (a.kills[id] === 1 ? ' kill' : ' kills') +
          ' · ' +
          Math.ceil((a.hull[id] * 100) / d.hull) +
          '% hull'
        : w.activity(id)
    if (active && riding) {
      const target = w.target(view.division ? flightLead(w, id) : id)
      if (target) detail = `Target · ${target.name} · ${fmt.format(Math.round(target.range))}`
    }
    if (active && !a.order[id] && w.contact < 0)
      detail += ' → ' + frontNames[w.wings[a.group[id]].site]
  }
  el.style.setProperty('--signal', valid ? teams[a.side[id]] : '#bccfdf')
  for (const [selector, value] of [
    ['small', role],
    ['strong', name],
    ['i', detail],
  ]) {
    const node = el.querySelector(selector)
    if (node.textContent !== value) node.textContent = value
  }
}

export function travelLabel(w, view) {
  const i = watching(view)
  if (i < 0 || w.a.order[i]) return ''
  const route = routeTo(w, i)
  if (!route || route.remaining < 2800) return ''
  return route.name + ' · ' + fmt.format(Math.round(route.remaining / 100) * 100) + ' to go'
}

export function shipCamera(w, view, kind, id) {
  const current = locked(view) ? view.follow : -1
  const side = current < 0 ? 0 : 1 - w.a.side[current]
  if (kind === 'squadron') {
    id = flightSubject(w, side, -1, current)
    if (id < 0) id = flightSubject(w, -1, -1, current)
    if (id < 0) id = flightSubject(w, -1)
  } else if (kind === 'flagships') id = nextFlag(w, current)
  if (!Number.isInteger(id) || id < 0 || id >= w.n || w.a.phase[id] === DEAD) return false
  view.selected = []
  view.destination = null
  view.lock(w, id, !!w.a.flight[id], false, !!w.a.flight[id])
  view.snap = true
  return true
}

// Take a census while the dialog is open and the clock is held. Each link
// refers to an individual live actor. Never create a display-only unit.
export function register(w, modal, models) {
  const { a } = w
  const rows = w.templates.map((d, id) => ({
    id,
    d,
    count: 0,
    total: 0,
    best: -Infinity,
    pick: -1,
  }))
  const groups = [new Map(), new Map()]
  for (let i = 0; i < w.n; i++) {
    const d = w.templates[a.type[i]]
    const fleet = groups[a.side[i]]
    const key = d.bp.modular ? a.type[i] : d.bp.kind
    if (!fleet.has(key)) fleet.set(key, rows[a.type[i]])
    const row = fleet.get(key)
    row.total++
    if (a.phase[i] === DEAD) continue
    row.count++
    const score =
      a.hull[i] / d.hull +
      (a.phase[i] === LIVE ? 3 : 0) +
      (a.target[i] >= 0 ? 1 : 0) +
      (w.tick - a.fireAt[i] < 90 ? 2 : 0) +
      (a.lead[i] === i ? 1 : 0) +
      Math.min(3, a.kills[i] * 0.3)
    if (score > row.best) {
      row.best = score
      row.pick = i
    }
  }
  const losses = new Map()
  if (!w.legacy)
    for (const e of w.events) if (e.camera?.kind === 'Loss') losses.set(e.camera.hero, e)
  const markup = groups
    .map((fleet, side) => {
      const ships = [...fleet.values()].sort((x, y) => x.d.bp.kind - y.d.bp.kind)
      const flagships = w.flagships[side]
      return `<section style="--signal:${teams[side]}">
      <h3>${esc(factions[w.config.fleets[side].faction].name)}<span>${fmt.format(w.count[side])} active</span></h3>
      <div class="register-classes">${ships
        .map(
          ({
            d,
            id,
            pick,
            count,
            total,
          }) => `<button data-act="ride-${pick}" ${count ? '' : 'disabled'}>
        <canvas data-type="${id}" width="216" height="112" aria-hidden="true"></canvas>
        <span><b>${esc(d.bp.name)}</b><small>${classes[d.bp.kind]}</small></span>
        <em>${fmt.format(count)}<small>of ${fmt.format(total)}</small></em>
      </button>`,
        )
        .join('')}</div>
      ${
        flagships.length
          ? `<h4>Command ships</h4>
      <div class="flag-roll">${flagships
        .slice(0, 24)
        .map((i) => {
          const loss = losses.get(i)
          const label = w.name(i)
          const sector = loss?.sector ?? w.wings[a.group[i]].site
          const status = loss
            ? 'Replay'
            : a.phase[i] === DEAD
              ? 'Lost'
              : Math.ceil((a.hull[i] * 100) / w.templates[a.type[i]].hull) + '%'
          const action = loss ? 'loss-' + i : 'ride-' + i
          const hint = loss ? 'Review the loss of ' + label : 'Ride with ' + label
          return `<button data-act="${action}" title="${esc(hint)}" ${!loss && a.phase[i] === DEAD ? 'disabled' : ''}>
              ${icon(loss ? 'play' : 'flagship')}<b>${esc(label)}</b><span>${frontNames[sector]}</span>
              <small>${status}</small>
            </button>`
        })
        .join('')}</div>`
          : ''
      }
    </section>`
    })
    .join('')
  modal(
    'Fleet register',
    `<div class="roster-pane"><div class="register-options"><p class="register-hint">Pick a hull to follow it in battle. <kbd>I</kbd> switches fighter flights, <kbd>U</kbd> cycles command ships and <kbd>V</kbd> restores the Director.</p><button id="compare-hulls">${icon('measure')} Compare sizes</button></div><div class="register">${markup}</div></div><div class="compare-pane" hidden></div>`,
  )
  const roster = document.querySelector('.roster-pane')
  const compare = document.querySelector('.compare-pane')
  const toggle = document.getElementById('compare-hulls')
  let release
  toggle.onclick = () => {
    roster.hidden = true
    compare.hidden = false
    release = compareHulls(compare, groups, models)
    const back = document.getElementById('return-roster')
    back.focus()
    back.onclick = () => {
      release()
      release = null
      compare.hidden = true
      compare.replaceChildren()
      roster.hidden = false
      toggle.focus()
    }
  }
  for (const canvas of document.querySelectorAll('.register canvas'))
    preview(
      canvas,
      w.templates[+canvas.dataset.type].bp,
      !!canvas.closest('.register section + section'),
    )
  return () => release?.()
}
