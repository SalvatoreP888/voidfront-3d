import * as T from 'three'
import {
  frontNames,
  frontOrder,
  depots,
  bases,
  fleetMix,
  fleetMixes,
  scales,
  stationDrop,
  warDuration,
  systemNames,
} from './simulation/theater.js'
import { teams, total, roster, doctrines, factions, formations } from './catalog.js'
import { assetsReady } from './assets.js'
import { disposeTree, sphere } from './render/space.js'
import { studioRenderer } from './render/models.js'
import { button, choose, options, libraryTitle, primary, stripe, time, tool } from './interface.js'
import { shipAt, live } from './render/camera.js'
import { flightLead } from './render/flights.js'

import { travelLabel, passageInfo } from './shipwatch.js'
import { tacticalHUD, updateScope, strategicLayer } from './front-map.js'
import { activeFronts, advancingSide } from './simulation/fronts.js'

const format = new Intl.NumberFormat('en-US')
export const fmt = (n) => format.format(n)
const names = factions.map((f) => f.name)
const ports = ['West Gate', 'Concord', 'East Gate']
const color = (n) => (n.owner ? teams[(n.owner + 1) / 2] : neutral)
function orrery() {
  return `<div class="flightpaths"><i></i><i></i></div>
    <canvas width="1620" height="270" id="theater" aria-label="Sol and Nidus jump routes converge on Alpha Centauri"></canvas>`
}
const tactics = ['Hold gunnery range', 'Close to short range', 'Keep more distance']
const deployment = ['reinforce the center', 'cover the front', 'favor the flanks']
export function battlePlan(fleet) {
  return tactics[fleet.stance] + ' and ' + deployment[fleet.formation] + '.'
}
function mixChoice(f, i) {
  const mix = fleetMix(f)
  const label = f.custom.some((v) => v.count) ? 'Stock mix' : 'Fleet mix'
  const custom = mix === -1 ? '<option value="-1" selected disabled>Custom</option>' : ''
  return `<label class="fleet-mix">${label}<select data-key="fleetMix${i}" aria-label="${i ? 'East' : 'West'} Gate ${label.toLowerCase()}" ${f.counts.some(Boolean) ? '' : 'disabled'}>${custom}${options(
    fleetMixes.map((v) => v.name),
    mix,
  )}</select></label>`
}
export function shipTotals(config) {
  const hulls = config.fleets.flatMap(roster)
  const strength = (kind, label) => {
    const n = hulls.reduce((sum, row) => sum + (row.bp.kind === kind ? row.count : 0), 0)
    return fmt(n) + ' ' + label + (n === 1 ? '' : 's')
  }
  const size = config.fleets.reduce((n, f) => n + total(f), 0)
  return (
    strength(0, 'fighter') +
    ' · ' +
    strength(7, 'flagship') +
    '<br>' +
    strength(6, 'carrier') +
    ' · ' +
    strength(5, 'battleship') +
    (size >= 65536 ? '<br><span>Stress test · May run below real time.</span>' : '')
  )
}
export function briefing(config, seed) {
  const count = config.fleets.map(total)
  const ships = count[0] + count[1]
  return (
    libraryTitle(
      'Three-system war',
      button(
        'watch',
        '<span>Watch in cinema</span>',
        'cinema',
        'quiet watch-war',
        'aria-label="Watch in cinema" title="Watch in cinema"',
      ) + button('custom', 'Edit rosters', 'fleet', 'quiet'),
    ) +
    `<section class="container briefing">
    <div class="route">
      ${orrery()}
      <div class="systemnames">${systemNames.map((s, i) => `<div style="--side:${i === 1 ? '#fff2c1' : teams[i / 2]}"><small>${['Home system', 'Battlefield', 'Home system'][i]}</small><h3>${s}</h3></div>`).join('')}</div>
    </div>
    <div class="warfields">
      ${config.fleets
        .map(
          (f, i) => `<article style="--side:${teams[i]}">
        <div class="row"><b>${fmt(count[i])} ships</b><span class="grow"></span><small>${['West Gate', 'East Gate'][i]}</small></div>
        <div class="warchoices">${mixChoice(f, i)}${choose('Faction', 'nation' + i, names, f.faction)}${choose('Doctrine', 'stance' + i, doctrines, f.stance)}${choose('Formation', 'formation' + i, formations, f.formation)}${choose('Reinforcements', 'waves' + i, ['None', '1 wave', '2 waves', '3 waves'], f.waves)}</div>
      <p id="plan${i}" class="doctrine" aria-live="polite">${battlePlan(f)}</p></article>`,
        )
        .join('')}
      <div class="scale"><div class="eyebrow">${stripe} Starting strength</div><strong>${fmt(ships)}</strong><small>ships across both fleets</small>
      <div>${scales.map((value, i) => button('scale-' + i, fmt(value), '', ships === value ? 'active' : '', `aria-pressed="${ships === value}"`)).join('')}</div>
      <p aria-live="polite">${shipTotals(config)}</p></div>
    </div>
    <div class="actions"><p>Warp to your gate, then sail to battle. First fire in about 23 min at 30×.<br>Hold both gates and Concord for 5 mission minutes or lead at ${time(warDuration * 60)}.</p><span class="grow"></span>${seed}${primary('launch', 'Launch war', 'play')}</div>
  </section>`
  )
}
let chart
export function clearChart() {
  if (chart) {
    disposeTree(chart)
    chart = null
  }
}
export async function renderChart() {
  const canvas = document.querySelector('#theater')
  await assetsReady
  if (!canvas?.isConnected) return
  try {
    const { renderer } = studioRenderer()
    if (!chart) {
      const scene = (chart = new T.Scene())
      const bodies = [
        [sphere('earth', 0.74, 0x44acff), -3.88, 0, -2.1, 1],
        [sphere('sun', 0.46, 0xffb657, true), -0.26, 0.07, 0, 0],
        [sphere('sun', 0.24, 0xff8d2f, true), 0.55, -0.16, 0, 0],
        [sphere('nidus', 0.74, 0xff5b22), 3.88, 0, 0.27, -1],
      ]
      for (const [m, x, y, rotation, light] of bodies) {
        m.rotation.y = rotation
        m.material.uniforms.lightDir.value.set(light, 0.64, 0.24).normalize()
        m.position.set(x, y, 0)
        scene.add(m)
      }
    }
    const camera = new T.OrthographicCamera(-6, 6, 1, -1, 0.1, 110)
    camera.position.z = 11
    const ctx = canvas.getContext('2d')
    const draw = () => {
      if (!canvas.isConnected || !chart) return
      renderer.setSize(canvas.width, canvas.height, false)
      renderer.render(chart, camera)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(renderer.domElement, 0, 0)
    }
    const maps = chart.children.flatMap((m) =>
      Object.values(m.material.uniforms)
        .map((v) => v.value)
        .filter((t) => t?.isTexture && !t.image),
    )
    draw()
    if (maps.length) {
      const onload = () => {
        if (!canvas.isConnected) return
        if (maps.every((t) => t.image)) draw()
        else if (performance.now() - start < 8000) requestAnimationFrame(onload)
      }
      const start = performance.now()
      requestAnimationFrame(onload)
    }
  } catch {
    canvas.hidden = true
  }
}
export function routeBar() {
  return `${tacticalHUD()}<div class="systembar">${systemNames
    .map((name, i) =>
      button(
        'system-' + i,
        `<span>${name}</span><b id="sys${i}"></b>`,
        '',
        '',
        `aria-label="View ${name}"`,
      ),
    )
    .join('')}${tool('map', 'War map (M)', 'map')}${tool('plan', 'Command map (B)', 'route')}</div>
   <div id="phase"></div>
    <select data-key="orbit" id="orbit" aria-label="Focus on a planet or star" title="Visit an orbit (O)" hidden></select>
   <div id="territory" hidden>${ports
     .map((name, i) =>
       button(
         'front-' + i,
         `<i></i><span>${name}</span><b></b>`,
         '',
         '',
         `aria-label="Center on ${name}"`,
       ),
     )
     .join('')}</div>`
}
export function updateRoute(b, view, skipping) {
  const sector = updateScope(b, view, skipping)
  const $ = (id) => document.getElementById(id)
  const orbit = $('orbit')
  const bodies = view.space.groups.get(view.system)?.items
  orbit.hidden =
    skipping || !bodies || !['Orbit', 'Fleet'].includes(view.mode) || !!view.selected.length
  if (!orbit.hidden) {
    if (orbit.dataset.system !== String(view.system)) {
      orbit.dataset.system = String(view.system)
      orbit.innerHTML =
        '<option value="-1">System view</option>' +
        bodies.map((obj, i) => `<option value="${i}">${obj.name}</option>`).join('')
    }
    const aim = view.mode === 'Orbit' ? bodies.indexOf(view.body) : -1
    if (document.activeElement !== orbit) orbit.value = String(aim)
  }
  for (let i = 0; i < 3; i++) {
    const box = $('sys' + i)
    const count = b.traffic[0][i] + b.traffic[1][i]
    box.textContent = fmt(count)
    box.parentElement.classList.toggle('active', view.system === i)
    box.parentElement.title =
      systemNames[i] + ' · ' + fmt(b.traffic[0][i]) + ' vs ' + fmt(b.traffic[1][i])
  }
  const travel = b.traffic[0][3] + b.traffic[1][3]
  const control = $('territory')
  control.hidden = skipping || b.contact < 0
  if (!control.hidden) {
    for (let i = 0; i < 3; i++) {
      const n = b.nodes[i],
        el = control.children[i]
      el.style.setProperty('--side', color(n))
      el.style.setProperty('--progress', Math.abs(n.control) * 100 + '%')
      el.style.setProperty('--claim', n.control === 0 ? neutral : teams[Number(n.control > 0)])
      const progress = Math.abs(Math.round(n.control * 100))
      const claim = progress ? (n.control < 0 ? 'Blue' : 'Orange') : 'Neutral'
      el.lastChild.textContent = progress + '%'
      el.lastChild.style.color = progress ? 'var(--claim)' : ''
      el.setAttribute('aria-label', 'Center on ' + n.name + ' · ' + claim + ' ' + progress + '%')
      el.title =
        n.name +
        ' · ' +
        (n.owner ? names[b.config.fleets[(n.owner + 1) / 2].faction] : 'Contested') +
        ' · ' +
        claim +
        ' ' +
        progress +
        '%' +
        ' · ' +
        fmt(n.a) +
        ' vs ' +
        fmt(n.b)
    }
  }
  const passage = b.contact < 0 && !skipping && passageInfo(b, view)
  let label =
    passage?.label ||
    (b.firstArrival.some((x) => x >= 0)
      ? 'Normal space · Crossing Alpha Centauri'
      : travel
        ? fmt(travel) + ' warping to gates'
        : 'Fleets assembling')
  const phase = $('phase')
  phase.classList.toggle('sailing', passage?.fraction != null)
  if (passage?.fraction != null) {
    phase.style.setProperty('--progress', passage.fraction * 100 + '%')
    phase.style.setProperty('--signal', teams[passage.side])
  }
  if (b.contact >= 0) {
    const held = Math.max(...b.hold)
    const count = activeFronts(b).length
    const current = sector >= 0 ? frontNames[sector] : ''
    const wing =
      (view.mode === 'Follow' || view.mode === 'Chase') && live(b, view.follow)
        ? b.wings[b.a.group[view.follow]]
        : null
    const flight = wing?.operation ? b.operations[wing.operation - 1] : null
    if (held) {
      label =
        (b.hold[0] ? 'Blue' : 'Orange') +
        ' holds all three · ' +
        time(held * 60).slice(3) +
        ' / 05:00'
    } else if (flight?.state === 'crossing' && current) {
      const route =
        sector === flight.to ? 'Approaching ' + current : current + ' → ' + frontNames[flight.to]
      label =
        route +
        (b.tick < flight.eta
          ? ' · ETA ' + time(flight.eta)
          : sector === flight.to
            ? ''
            : ' · Arriving')
    } else if (current) {
      const n = b.nodes[sector]
      const total = n.firing[0] + n.firing[1]
      const advance = advancingSide(n)
      const status =
        b.tick - n.last > 120
          ? 'Standing by'
          : advance >= 0
            ? (advance === 0 ? 'Blue' : 'Orange') + ' advancing'
            : total
              ? fmt(total) + ' firing'
              : 'Regrouping'
      label = current + ' · ' + status
    } else {
      label = count + ' active fronts'
      if (travel) label += ' · ' + fmt(travel) + ' in transit'
    }
  }
  if (
    b.contact >= 0 &&
    !Math.max(...b.hold) &&
    !b.wings[b.a.group[view.follow]]?.operation &&
    (view.mode === 'Follow' || view.mode === 'Chase')
  )
    label = travelLabel(b, view) || label
  if (skipping)
    label = b.firstArrival.every((t) => t < 0)
      ? 'Time lapse · Launch to gates'
      : 'Time lapse · Normal space · J to stop'
  phase.textContent = label
  const skip = document.querySelector('[data-act="contact"]')
  if (skip) {
    skip.hidden = b.contact >= 0
    skip.classList.toggle('active', skipping)
    skip.title = skipping ? 'Stop time lapse (J)' : 'Time lapse to first fire (J)'
    skip.setAttribute('aria-label', skip.title)
    skip.setAttribute('aria-pressed', String(skipping))
  }
}
export function warMap(b) {
  return `<section class="war-map">
    <div class="map-tools"><div class="row"><small>Mission ${time(b.tick)}</small><small>Ceasefire ${time(warDuration * 60)}</small></div>
      <div class="row planning">${button('plan', 'Dispatch wings', 'route')}${button('timeline', 'Timeline', 'log')}</div>
    </div>
    <div class="map-body"><div>
    <div class="route">${orrery()}</div>
    <div class="mapstops">${systemNames
      .map((name, i) =>
        button(
          'system-' + i,
          `<span>${name}</span><b>${fmt(b.traffic[0][i] + b.traffic[1][i])}</b>`,
          '',
          '',
          `style="--side:${i === 1 ? neutral : teams[i / 2]}"`,
        ),
      )
      .join('')}</div>
    <div class="map-teams">${b.traffic
      .map(
        (counts, s) => `<div style="--side:${teams[s]}">
        <h3>${names[b.config.fleets[s].faction]}</h3>
        ${[
          ['Muster', counts[2 * s]],
          ['In transit', counts[3]],
          ['At front', counts[1]],
          ['Lost', b.deployed[s] - b.count[s]],
          ['Points', b.score[s]],
        ]
          .map(([key, count]) => `<p>${key}<b>${fmt(count)}</b></p>`)
          .join('')}
        <small>${b.reserves[s] ? fmt(b.waves[s]) + ' due ' + time(b.nextWave[s]) : 'No waves left'}</small>
        ${counts[3] ? button('transit-' + s, 'Ride jump', 'chase') : button('orders-' + s, 'Orders', 'battle')}
      </div>`,
      )
      .join('')}</div>
    <div class="eyebrow">${stripe} Victory route</div>
    <div class="mapstops">${b.nodes
      .slice(0, 3)
      .map((n, i) =>
        button(
          'front-' + i,
          `<span>${ports[i]}</span>
      <b>${Math.abs(Math.round(n.control * 100))}%</b><small>${fmt(n.a)} / ${fmt(n.b)}</small>`,
          '',
          '',
          `style="--side:${color(n)}"`,
        ),
      )
      .join('')}</div>
    <p>Hold both gates and Concord for 5 mission minutes or lead at ceasefire. Dashed routes show active supply lines.</p></div>
    <div class="map-theater"><div class="row"><h3>Alpha Centauri</h3><span class="grow"></span><small>${activeFronts(b).length} active fronts</small></div>
    <canvas id="strategic-radar" class="radar" aria-label="Alpha Centauri. Click a front to follow the battle."></canvas>
    <div class="maplist">
    ${frontOrder
      .concat(depots)
      .map((id) => {
        const n = b.nodes[id]
        const advance = b.tick - n.last < 120 ? advancingSide(n) : -1
        const report = advance < 0 ? '' : (advance ? 'Orange' : 'Blue') + ' advancing'
        const arrow = report
          ? `<i class="push side-${advance}" role="img" aria-label="${report}"></i>`
          : ''
        return button(
          'sector-' + id,
          `<strong>${frontNames[id]}${arrow}</strong>
      <span>${fmt(n.presence[0])}</span><span>${fmt(n.presence[1])}</span>`,
          '',
          '',
          `style="--side:${color(n)}" title="Follow ${n.name}${report ? ' · ' + report : ''}"`,
        )
      })
      .join('')}</div>
    <p>Select a sector to follow it. Arrows show which side is advancing.</p></div></div>
  </section>`
}
const p = new T.Vector3()
const neutral = '#dde8f4'
export function labels(b, view) {
  const container = document.getElementById('tags')
  if (!container) return
  if (b.war) strategicLayer(b, view)
  let used = 0
  const occupied = []
  const tag = (
    x,
    y,
    z,
    name,
    color,
    r = 0,
    drawRing = false,
    priority = false,
    body = -1,
    wing = false,
  ) => {
    p.set(x, y, z)
    const d = p.distanceTo(view.camera.position)
    const radius = Math.max(11, (view.height * r * 1.25) / d)
    if (radius > view.width * 0.43 && !priority) return
    p.project(view.camera)
    if (p.z >= 1 || p.z <= -1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1) return
    const px = (p.x + 1) * view.width * 0.5,
      py = (1 - p.y) * view.height * 0.5
    const dy = wing ? 5 : Math.min(radius, view.height * 0.34)
    const row = py + dy
    if (
      !wing &&
      !priority &&
      (row < 117 ||
        row > view.height - 103 ||
        occupied.some(([a, b]) => Math.abs(a - px) < 121 && Math.abs(b - row) < 27))
    )
      return
    if (!wing) occupied.push([px, row])
    let el = container.children[used++]
    if (!el) {
      el = document.createElement('div')
      el.innerHTML = '<span></span>'
      container.append(el)
    }
    el.style.display = ''
    el.className = wing ? 'wing-marker' : drawRing === 'sight' ? 'sight' : drawRing ? 'outline' : ''
    el.style.color = color
    el.style.width = el.style.height = dy * 2 + 'px'
    el.style.transform = 'translate(' + Math.round(px - dy) + 'px,' + Math.round(py - dy) + 'px)'
    if (el.firstChild.textContent !== name) el.firstChild.textContent = name
    if (body >= 0 && !view.destination) el.firstChild.dataset.act = 'orbit-' + body
    else if (el.firstChild.dataset.act) delete el.firstChild.dataset.act
  }
  const aim = view.selected[0]
  const priority = b.war && b.a.order[aim] === 3 ? b.a.target[aim] : -1
  const tracked = view.mode === 'Follow' || view.mode === 'Chase' ? view.follow : -1
  const focus = new Set([priority, aim, tracked, view.hover])
  // Keep full labels on the flagship, the selected target and hovered
  // contacts. Secondary ships get small underlines instead of twenty
  // intersecting rings and names on the same patch of sky.
  const target = new Set([...focus, ...view.selected.slice(0, 96)])
  for (const id of target) {
    if (!live(b, id)) continue
    const wing = !focus.has(id) && view.selected.length > 3
    const s = shipAt(b, id)
    if (!b.war || s.system === view.system) {
      const lead = view.fleet.lead
      tag(
        s.x + s.vx * lead,
        (s.z || 0) + (s.vz || 0) * lead,
        s.y + s.vy * lead,
        wing ? '' : id === priority ? 'Target · ' + s.name : s.name,
        teams[s.side],
        s.r || s.d.r,
        true,
        focus.has(id),
        -1,
        wing,
      )
    }
  }
  // A single, unambiguous target in the manual fighter camera. Keep the
  // Director and clean captures free of sights. Orders have their own tags.
  if (b.war && !view.selected.length && b.a.flight[tracked] && live(b, tracked)) {
    const a = b.a
    const lead = view.division ? flightLead(b, tracked) : tracked
    const enemy = a.target[lead]
    if (live(b, enemy) && enemy !== view.hover && a.system[enemy] === view.system) {
      const time = view.fleet.lead
      tag(
        a.x[enemy] + a.vx[enemy] * time,
        a.z[enemy] + a.vz[enemy] * time,
        a.y[enemy] + a.vy[enemy] * time,
        b.name(enemy),
        teams[a.side[enemy]],
        a.r[enemy],
        'sight',
      )
    }
  }
  const home = b.war && (view.system === 0 || view.system === 2) && view.mode === 'Fleet'
  if (home || view.guides) {
    if (home) {
      for (const [i, obj] of view.space.current.items.entries()) {
        if (obj.parent) continue
        const point = obj.mesh.getWorldPosition(p)
        tag(point.x, point.y, point.z, obj.name, neutral, obj.r, false, false, i)
      }
    }
    if (view.guides && b.war && view.system < 3 && (view.system !== 1 || view.distance < 190000)) {
      for (const [i, [name, x, y, z]] of bases[view.system].entries()) {
        const n = view.system === 1 ? b.nodes[i] : null
        const side = n ? (n.owner ? teams[(n.owner + 1) / 2] : neutral) : teams[view.system / 2]
        tag(
          x,
          z - stationDrop,
          y,
          name + (n ? '  ' + Math.round(Math.abs(n.control) * 100) + '%' : ''),
          side,
          name.includes('Gate') ? 254 : 126,
          true,
        )
      }
    }
    if (b.wide)
      for (const n of b.nodes)
        tag(
          n.x,
          -79,
          n.y,
          n.name,
          n.control === 0 ? neutral : teams[Number(n.control > 0)],
          45,
          true,
        )
    for (const [i, obj] of (view.space.current?.items || []).entries()) {
      if (home) continue
      if (b.war && view.system === 1 && view.distance >= 190000 && !obj.isStar) continue
      const point = obj.mesh.getWorldPosition(p)
      tag(
        point.x,
        point.y,
        point.z,
        obj.name,
        neutral,
        obj.r * view.space.current.group.scale.x,
        false,
        false,
        b.war ? i : -1,
      )
    }
  }
  for (let i = used; i < container.children.length; i++)
    container.children[i].style.display = 'none'
}
