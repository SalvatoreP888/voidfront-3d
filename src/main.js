import './style.css'
import './war.css'
import './shipwatch.css'
import { observer, register, shipCamera, travelLabel, updateObserver } from './shipwatch.js'
import './cinema.css'
import './command.css'
import { planner } from './command.js'
import { timeline } from './timeline.js'
import { replayStep } from './simulation/journal.js'
import { activeFronts } from './simulation/fronts.js'
import { closingShot } from './render/director.js'
import { cinemaPanel, epiloguePanel, stamp } from './cinema.js'
import { War, flightVersion } from './simulation/war.js'
import { radar, selectContact } from './front-map.js'
import {
  resizeFleet,
  setFleetMix,
  campaign,
  scales,
  systemNames,
  frontNames,
  warDuration,
  waveInterval,
  departureSequence,
} from './simulation/theater.js'
import {
  briefing,
  shipTotals,
  battlePlan,
  renderChart,
  clearChart,
  fmt,
  routeBar,
  updateRoute,
  labels,
  warMap,
} from './theater-ui.js'
import { shipAt, live } from './render/camera.js'
import { flightOrders } from './render/flights.js'
import { persist, retrieve } from './storage.js'
import { ClipRecorder } from './clip.js'
import { Sound, channels } from './audio.js'
import { assetLibrary } from './library.js'
import { workshop } from './workshop.js'
import {
  stock,
  classes,
  stats,
  validate,
  factions,
  perks,
  parts,
  center,
  scenes,
  total,
  value,
  roster,
  validConfig,
  teams,
  doctrines,
  formations,
  modes,
} from './catalog.js'
import { Battle, DT } from './battle.js'
import { View, preview, cap } from './view.js'
import {
  logo,
  icon,
  esc,
  button,
  tool,
  primary,
  choose,
  time,
  sideLabel,
  stripe,
  libraryTitle,
  fileOut,
  download,
  read,
  write,
} from './interface.js'

const $ = (selector) => document.querySelector(selector)
const app = $('#app'),
  dialog = $('#dialog'),
  canvas = $('#space'),
  view = new View(canvas)
const audio = new Sound()
const recorder = new ClipRecorder(audio, toast)
let loading = false,
  skipping = false,
  lastPaint = -Infinity
let warSetup = campaign(read('scale', 16384))
view.onLoss = (lost) => {
  if (lost) {
    paused = true
    clearBacklog()
  }
  toast(lost ? 'Graphics interrupted · battle paused' : 'Graphics restored · press Play')
  if (page === 'battle') hud()
}
const library = assetLibrary({ modal, toast, view, audio })
const prefs = read('prefs', { speed: 30, guides: false, cam: 'Director' })
const trailModes = ['Adaptive', 'Sparse', 'Off']
const names = factions.map((f) => f.name),
  speeds = [1, 10, 15, 30, 60, 120, 240]
let page = 'home',
  scenario = 0,
  config = structuredClone(scenes[0]),
  blueprints = read('designs', []),
  setups = read('fleets', []),
  history = read('history', [])
let draft = stock(0, 4),
  brush = 'armor',
  side = 0
let b = null,
  paused = false,
  speed = prefs.speed,
  hidden = false,
  order = '',
  team = 0,
  notice,
  trial = false
let announced = 0
let playback = null,
  recording = null,
  cursor = 0,
  carry = 0,
  focusSystem = '',
  camNames = ['Director', 'Fleet']
function toast(text) {
  const active = dialog.open ? dialog : document.body
  const box = $('#toast')
  active.append(box)
  box.textContent = text
  $('#toast').classList.add('visible')
  clearTimeout(notice)
  notice = setTimeout(() => box.classList.remove('visible'), 2600)
}
let releaseRoom = null
let releaseWorkshop = null
function releaseDialogContent() {
  releaseRoom?.()
  releaseRoom = null
  releaseWorkshop?.()
  releaseWorkshop = null
}
dialog.addEventListener('close', () => {
  if (dialog.open) return
  releaseDialogContent()
  document.body.append($('#toast'))
  if (page !== 'campaign') clearChart()
})
function modal(title, content) {
  clearBacklog()
  releaseDialogContent()
  dialog.setAttribute('aria-label', title)
  if (page !== 'campaign' && title !== 'War map') clearChart()
  if ($('#toast').parentElement === dialog) document.body.append($('#toast'))
  dialog.innerHTML = `<header><h2>${title}</h2>${tool('close', 'Close')}</header><article>${content}</article>`
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
}
function show(name) {
  if (name !== 'battle') audio.stop()
  else view.still = null
  if (name !== 'campaign') clearChart()
  if (name === 'home' && config.mode === 3) warSetup = structuredClone(config)
  view.keys.clear()
  touches.clear()
  drag = null
  dialog.close()
  page = name
  document.body.dataset.page = name
  document.title =
    'Voidfront 2 • ' +
    {
      home: 'Fleet Warfare',
      campaign: 'Three-system war',
      battle: 'Live battle',
      yard: 'Shipyard',
      records: 'Battle records',
      studio: 'Fleet studio',
      stage: 'Stage battle',
    }[name]
  app.className = ''
  app.scrollTop = 0
  ;({ home, stage, studio, yard, records, campaign: setupWar, battle: hud })[name]()
}
function home() {
  const save = (b && !b.result) || read('battle', null)
  app.innerHTML = `<div class="haze"></div><div class="embers"></div>
 <section class="title">
 ${logo}<div class="tag"><i></i>FLEET WARFARE<i></i></div>
 <nav>${primary('campaign', 'Three-system war', 'battle')}
 ${save ? button('resume', 'Resume battle', 'play') : ''}
 ${button('stage', 'Skirmishes', 'focus')}${button('studio', 'Fleet studio', 'fleet')}${button('yard', 'Shipyard', 'yard')}${button('records', 'Battle records', 'log')}${button('settings', 'Settings', 'settings')}</nav></section>
 <footer class="homefoot">${tool('sound', audio.enabled ? 'Mute' : 'Enable audio', audio.enabled ? 'sound' : 'mute')}${tool('full', 'Fullscreen')}${button('help', 'Field guide', 'help', 'quiet')}${button('assets', 'Asset library', 'yard', 'quiet')}<span class="grow"></span><span class="ver">${stripe} V 0.6.1</span></footer>`
  const sparks = $('.embers')
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
    for (let i = 0; i < 27; i++) {
      const p = document.createElement('i')
      p.style.cssText =
        'left:' +
        Math.random() * 100 +
        '%;top:' +
        Math.random() * 100 +
        '%;animation-delay:-' +
        Math.random() * 17 +
        's'
      sparks.append(p)
    }
}
const seedField = () =>
  `<label>Battle seed<div class="row"><input data-key="seed" aria-label="Battle seed" type="number" min="0" max="4294967295" required value="${config.seed}">${tool('shuffle', 'Randomize seed')}</div></label>`
function setupWar() {
  app.innerHTML = briefing(config, seedField())
  renderChart()
}
function stage() {
  config = structuredClone(scenes[scenario])
  app.innerHTML =
    libraryTitle('Skirmishes', button('custom', 'Custom battle', 'settings', 'quiet')) +
    `
 <section class="container encounters">
 <div class="list"><div class="eyebrow">${stripe} Encounter archive</div>
 ${scenes.map((s, i) => button('scene-' + i, `<small>0${i + 1}</small><span>${s.name}</span>${icon('next')}`, '', scenario === i ? 'active' : '')).join('')}</div>
 <div class="brief"><div class="eyebrow">${systemNames[config.map]} &nbsp; / &nbsp; ${modes[config.mode]}</div>
 <h2>${config.name}</h2><p>${config.description}</p>
 <div class="versus">${config.fleets.map((f, i) => `<div style="--side:${teams[i]}"><canvas id="preview${i}" width="640" height="350"></canvas><h3>${names[f.faction]}</h3><small>${total(f)} ships</small>${choose('Doctrine', 'stance' + i, doctrines, f.stance)}</div>`).join('')}</div>
 <div class="actions">${seedField()}${primary('launch', 'Launch battle', 'play')}</div>
 </div></section>`
  config.fleets.forEach((f, i) =>
    preview(
      $('#preview' + i),
      roster(f).sort((a, b) => stats(b.bp).cost - stats(a.bp).cost)[0].bp,
      !!i,
    ),
  )
}
function studio() {
  const f = config.fleets[side],
    faction = factions[f.faction]
  const rows = [...f.counts.map((count, k) => ({ count, bp: stock(f.faction, k) })), ...f.custom]
  app.innerHTML =
    libraryTitle(
      'Fleet studio',
      button('loadSetup', 'Load', 'log', 'quiet') + button('saveSetup', 'Save', 'save', 'quiet'),
    ) +
    `
 <section class="container studio">
 <div class="col">
 <div class="row tabs">${config.fleets.map((fleet, i) => button('side-' + i, `<small>${sideLabel(i)} fleet</small><b>${names[fleet.faction]}</b><span id="count${i}">${total(fleet)} ships · ${value(fleet)} pts</span>`, '', side === i ? 'active' : '', `style="--side:${teams[i]}"`)).join('')}</div>
 <div class="row fields">${choose('Faction', 'faction', names, f.faction)}${choose('Formation', 'formation', formations, f.formation)}${choose('Doctrine', 'stance', doctrines, f.stance)}</div>
 <div class="row compact"><small>${perks[faction.perk]}</small><div class="grow"></div>${button('clear', 'Clear fleet', '', 'quiet')}</div>
 <div class="roster">${rows.map(({ bp, count }, i) => `<div class="shiprow"><canvas id="ship${i}" width="174" height="94"></canvas><strong>${i < 10 ? classes[i] : esc(bp.name)}</strong><small>${stats(bp).cost} pts</small>${tool('dec-' + i, 'Remove ' + esc(bp.name), 'minus')}<input data-key="count${i}" type="number" min="0" max="${config.mode === 3 ? 125000 : 512}" aria-label="${esc(bp.name)} ships" value="${count}">${tool('inc-' + i, 'Add ' + esc(bp.name), 'plus')}</div>`).join('')}</div>
 ${button('customShip', 'Add shipyard design', 'plus', 'wide')}</div>
 <div class="col params"><div class="eyebrow">${stripe} Battle setup</div>
 ${choose('Victory condition', 'mode', modes, config.mode)}<p>${['Eliminate every hostile vessel.', 'Hold the three fronts. Reach 850 points or destroy the opposing fleet.', 'Destroy the most valuable ship in the enemy starting fleet.', 'Muster at Sol and Nidus. Hold both gates and Concord, win on orbital control or destroy the enemy fleet.'][config.mode]}</p>
 ${config.mode === 3 ? button('warSetup', 'War overview', 'focus') : choose('Star system', 'map', systemNames, config.map)}
 ${choose(sideLabel(side) + ' reinforcement waves', 'waves', ['None', '1 wave', '2 waves', '3 waves'], f.waves)}
 ${seedField()}<small>Up to ${config.mode === 3 ? '125,000' : '512'} starting ships per fleet. Waves deploy every ${config.mode === 3 ? waveInterval : 30} simulation seconds.</small>
 ${primary('launch', 'Launch battle', 'play')}</div>
 </section>`
  rows.forEach(({ bp }, i) => preview($('#ship' + i), bp))
}
function qty(i, n) {
  const f = config.fleets[side]
  n = cap(Math.floor(n) || 0, 0, config.mode === 3 ? 125000 : 512)
  if (i < 10) f.counts[i] = n
  else f.custom[i - 10].count = n
  $('#count' + side).textContent = total(f) + ' ships · ' + value(f) + ' pts'
  return n
}
function yard() {
  const st = stats(draft)
  app.innerHTML =
    libraryTitle(
      'Shipyard',
      button('loadDesign', 'Library', 'log', 'quiet') +
        button('saveDesign', 'Save', 'save', 'quiet'),
    ) +
    `
 <section class="container yard">
 <div class="row fields"><label>Design name<input data-key="name" value="${esc(draft.name)}" maxlength="28" placeholder="Name your design"></label>
 ${choose('Stock faction', 'yardFaction', names, draft.faction)}${choose('Stock hull', 'kind', classes, draft.kind)}
 ${button('resetHull', 'Reset', 'replay')}${button('blank', 'New', 'plus')}</div>
 <div class="yardbody">
 <div class="col">
 <div class="row blueprint-row"><div class="eyebrow">${stripe} Assembly &nbsp; / &nbsp; Bow →</div><span class="grow"></span>${button('workshop', '3D editor', 'cube')}</div>
 <div id="grid">${draft.grid.map((k, i) => `<button aria-label="${k ? parts[k][0] : 'Empty'} at ${(i % 15) + 1},${Math.floor(i / 15) + 1}" data-act="cell-${i}" title="${k ? parts[k][0] : 'Empty'}" style="--part:${k ? parts[k][2] : 'transparent'}" class="${k ? 'filled' : ''}">${k ? parts[k][1] : ''}</button>`).join('')}</div>
 <div class="row hull-style"><small class="${validate(draft) ? 'warning' : ''}">${validate(draft) || 'All systems connected'} · ${st.cost} pts</small><span class="grow"></span>${choose('Hull style', 'hullStyle', ['Class model', 'Modular'], +!!draft.modular)}</div>
 <div class="stats"><canvas id="ship" width="370" height="160"></canvas><div>Hull<b>${Math.ceil(st.hull)}</b></div><div>Shield<b>${st.shield}</b></div><div>Speed<b>${Math.floor(st.speed)}</b></div><div>Guns<b>${st.guns.length}</b></div></div>
 </div>
 <div class="col"><div class="eyebrow">Components</div>
 <div class="palette">${Object.entries(parts)
   .filter(([k]) => k !== 'bridge')
   .map(([k, [label, code, color]]) =>
     button(
       'brush-' + k,
       `<b style="color:${color}">${code}</b>${label}`,
       '',
       brush === k ? 'active' : '',
     ),
   )
   .join('')}${button('brush-erase', 'Erase', 'trash', brush === 'erase' ? 'active' : '')}</div>
 <p>${parts[brush]?.[3] || 'Remove a part from the hull'}. Click a cell to fit. Right-click to remove.</p>
 <div class="row">${button('exportDesign', 'Export')}${primary('trial', 'Test flight', 'play')}</div>
 </div></div></section>`
  preview($('#ship'), draft)
}
function records() {
  app.innerHTML =
    libraryTitle('Battle records') +
    `<section class="container records"><div class="eyebrow">${stripe} Engagement history</div>
 ${history.length ? history.map((h, i) => `<div class="entry"><div><small>${esc(h.date)} · ${time(h.tick)}</small><h3>${esc(h.config.name)}</h3>${h.config.fleets.map((f) => names[f.faction]).join(' vs ')}</div><strong style="color:${teams[h.winner] || 'white'}">${h.winner === null ? 'Draw' : sideLabel(h.winner) + ' victory'}</strong>${button('replay-' + i, 'Replay', 'replay')}</div>`).join('') : '<p>Complete a battle to review the result and replay your orders here.</p>'}</section>`
}
function settings() {
  modal(
    'Settings',
    `<div class="col">${choose('Starting camera', 'cam', camNames, camNames.indexOf(prefs.cam))}${choose(
      'Mission clock',
      'defaultSpeed',
      speeds.map((n) => n + '×' + (n === 30 ? ' · Cinematic' : '')),
      speeds.indexOf(prefs.speed),
    )}${choose('Tactical overlay', 'defaultGuides', ['Off', 'On'], +prefs.guides)}${button('sound', audio.enabled ? 'Audio on' : 'Audio off', audio.enabled ? 'sound' : 'mute')}${Object.entries(
      channels,
    )
      .map(
        ([key, label]) =>
          `<label class="volume">${label}<input type="range" min="0" max="100" data-key="mix-${key}" value="${audio.mix[key]}"></label>`,
      )
      .join('')}
  ${choose('Graphics', 'quality', ['Automatic', 'Performance', 'High'], prefs.quality || 0)}
  ${choose('War tracers · T', 'trails', trailModes, prefs.trails || 0)}
  ${choose('Front radar · R', 'radar', ['Off', 'On'], +(prefs.radar !== false))}
  ${choose('Performance meter', 'meter', ['Off', 'On'], +!!prefs.meter)}
  ${choose('Camera effects', 'motion', ['Full', 'Reduced'], +(prefs.reduced ?? view.reduced))}
  ${button('assets', 'Asset library', 'yard')}${button('full', 'Fullscreen', 'full')}</div>`,
  )
}
function help() {
  modal(
    'Field guide',
    `<h3>Three-system war</h3><p>Sol and Nidus assemble their fleets and enter Alpha Centauri from opposite gates. Nine sectors form a moving front. Sol can warp only to West Gate. Nidus can warp only to East Gate. From each ring, all wings fly to their sectors under normal power. First fire typically takes about 23 real minutes at 30×. A stronger line pushes the enemy away from a relay. Watch for raids on the four high-orbit supply stations. Every wave must cross its own gate. After emergence, even flagship groups and reinforcements travel under normal power. A friendly depot boosts shield and energy recharge on that flank by 20%.</p>
 <h3>Fleet mix</h3><p>Choose each side on the briefing. Fighter swarm sends the most pilots into the first exchange. Choose Carrier groups to launch more flights on the approach. Battle line brings more cruisers and battleships for sustained broadsides. Combined arms is the default. Equal numbers can have very different firepower. Edit rosters lets you set individual counts. Changing the stock mix leaves your custom designs aboard.</p>
 <h3>Taking territory</h3><p>Hold your gate to capture Concord and hold Concord to take the far gate. Hold both gates and Concord together for five mission minutes (10 seconds at 30×), eliminate the enemy, or lead on points at ${time(warDuration * 60)} on the war clock. Every 30 mission seconds, Concord earns three points and each gate, relay and supply station earns one.</p>
 <h3>Ship cameras</h3><p>Press 4 to browse both fleets and ride with a living ship of any class. Press U to cycle through flagships. A flagship on station boosts its side’s line pressure in that sector by 12%. The radar marks this bonus with a flag next to the pressure percentage. Multiple flagships give the same bonus. Press I to follow a fighter flight. Press it again to switch sides. Each flight forms up around its leader and takes turns making attack runs. If the leader falls, a wingman takes over. Press V for the Director.</p>
 <h3>Follow the fighting</h3><p>Press N for the next active battle, or click a contact on the radar. Press 2 to see the whole battlefield and select a sector. C follows a ship in that fight. Blue and orange counts show ships on station. The pressure percentages on the radar account for remaining hull, shields, distance from the line and doctrine. The line takes time to respond. Arrows on the war map show which side is advancing. M opens the full map. T cycles adaptive, sparse and disabled weapon trails in wars. R hides the radar.</p>
 <h3>Cinema</h3><p>Press L or select Watch in cinema on the war briefing. The Director follows the invasion from Earth orbit through the jump, then chooses a firing ship and its opponent at each cut. Move the pointer or tap for playback controls. Dynamic speed eases into close passes. The approach in Alpha Centauri stays at or below 30×. Steady speed holds 30×. Space pauses, and Escape or L returns to your current battle speed. Reduced camera effects disable speed changes and bank. Once fighting starts, choose a sector to keep the Director there, press N for the next battle or V to include every front. X changes the angle during the crossing and in battle. Press K for a clean PNG, including when paused.</p>
 <h3>Record a clip</h3><p>In cinema on a supported browser, press Shift + R to play and start a recording. Press it again to save. Clips include the game sound if enabled when you start. The picture is clean of controls and labels. Pausing, leaving cinema or reaching 60 seconds also saves the clip. Use the save icon in cinema to download the last clip again. Recording runs at your device’s speed.</p>
 <h3>Command map · B</h3><p>Drag from one station to another or choose an origin and target from the lists. Commit whole wings along a direct route or send them above or below the front. The map estimates arrival on the mission clock. Join front returns control to the fleet on arrival. Hold station keeps the wings there until released. Send &amp; follow rides with the lead ship.</p>
 <h3>Battle timeline · Y</h3><p>Choose an event or drag the time slider to review the front and surviving fleets. Tap a sector or use the list to focus the replay there. Watch from here replays the original orders through the Director. Events with a play icon let you watch a torpedo run or a flagship’s last stand from the lead-up to the hit. You can also select a lost flagship in the Fleet register. Take command rewinds to a paused fleet view and discards later orders. Save first to keep a separate copy.</p>
 <h3>Choose your view</h3><p>Use 1, 2, 3 for Sol, Alpha Centauri and Nidus. While ships are in transit, choose Ride jump to travel with one. Select a stronghold to center the camera there. Drag to orbit, right-drag or Shift-drag to pan, and scroll or pinch to zoom. After dragging, use WASD to move and Q or E to change altitude. Double-click a ship to follow it, or press C for a chase view. Press C again to look over the deck, or use Z to go straight there. Press G for labels. In Fleet view, select a planet or press O to enter orbit. Press F to return. Director follows the opening jump, then switches between combat and wide views.</p>
 <h3>Skirmishes</h3><p>Watch two autonomous fleets fight, or command either side. Use Fleet studio for custom lineups and Shipyard to fit components around the bridge. In the 3D editor, drag to orbit and click to fit a part. Fit hull uses that model in flight. Export GLB saves an editable 3D file.</p>
 <h3>Control time and view</h3><p>Space pauses. 30× targets 30 mission seconds per real second. Press P for measured frame rate, actual mission speed and ships in view. Press F for fleet view, V for Director, L for cinema, H for a clean view with no overlays, or press J for a time lapse of the crossing. Every ship still flies the whole route. Press J again to cancel, or wait for the first shot to resume normal playback. On touch screens use the zoom buttons or pinch.</p>
 <h3>Command</h3><p>Click a ship to inspect it. Select a fighter and choose Flight or press Shift + I to command its flight. Wing selects the whole formation. Shift-click to select more on that side. Choose Move, adjust the altitude slider and click a destination in space. The vertical line previews the climb or descent. Target lets you focus fire on an enemy. Right-click also sends an order. Auto releases your orders. Reinforce sends the whole wing to defend a site. Choose Automatic there to return it to the moving front. Fleet orders let you direct about a third of your wings to a priority objective, change doctrine and deploy reserves.</p>
 <h3>Skirmish victory</h3><p>Eliminate the opposing side, kill its marked flagship in Flagship hunt, or hold strongholds in Conquest. Each fully held site earns one point per simulation second. Select ships and use Sail to defend a friendly stronghold under normal power. Battles end after 90 mission minutes. Ties use surviving hull and shields in open space, or points in Conquest.</p>
 <h3>Save & replay</h3><p>Use the battle menu to save a snapshot in this browser. Completed matches record their starting fleets, seed and orders. Replay repeats your commands. Issue a different order to take over.</p>
 <h3>Asset credits</h3><p>Kenney · Space Kit and Sci-Fi Sounds. Charlie · Explosion Alpha. StumpyStrust · Space Skyboxes. All CC0. Planet maps by <a href="https://www.solarsystemscope.com/textures/" target="_blank" rel="noopener">Solar System Scope</a> under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>, combined and relit in game. See Asset library for sources.</p>`,
  )
}
function followOrder(op) {
  if (!live(b, op.leader)) return toast('No lead ship available')
  hidden = view.film = false
  view.selected = []
  view.destination = null
  order = ''
  view.lock(b, op.leader, true)
  view.tracking = op.id
  view.snap = true
  hud()
}
function resumeHere(past, source, front, moment) {
  return enter(
    past,
    {
      playback: source?.orders,
      cursor: past.orders.length,
      recording: source,
      speed,
      trial,
      branch: !source,
      front,
      moment,
    },
    null,
    trial,
    !!source,
  )
}
async function enter(next, save = null, record = null, test = false, film = false) {
  if (loading) return
  loading = true
  dialog.close()
  audio.reset()
  document.body.classList.add('loading')
  try {
    await view.load(next, prefs.quality || 0)
    b = next
    announced = b.events?.length ?? 0
    renderedTick = -1
    lastLead = 0
    trial = save?.trial ?? test
    playback = save?.playback ?? record
    cursor = save?.cursor ?? 0
    paused = !!save && !film
    recording = save?.recording ?? null
    carry = 0
    order = ''
    skipping = false
    hidden = view.film = film && !!b.war
    speed = save?.speed || prefs.speed
    view.mode = view.film ? 'Director' : save?.branch ? 'Fleet' : prefs.cam
    view.reduced = prefs.reduced ?? matchMedia('(prefers-reduced-motion:reduce)').matches
    view.guides = prefs.guides
    view.trails = prefs.trails || 0
    view.radar = prefs.radar !== false
    if (b.war && (view.mode === 'Fleet' || save))
      view.system = b.firstArrival.some((n) => n >= 0) ? 1 : 0
    if (b.war && save?.front >= 0) {
      if (view.film) view.cut(b, save.front)
      else if (b.firstArrival.some((t) => t >= 0)) view.sector(b, save.front)
    }
    if (view.film && save?.moment) view.moment = save.moment
    show('battle')
    if (view.fallback && !hidden) toast('WebGL unavailable · Using simplified 3D graphics')
    view.draw(b, 0)
    if (view.film) stamp(view, b)
    refresh()
    previous = performance.now()
  } catch (error) {
    console.error(error)
    toast(error.message || 'Could not start the 3D renderer')
    show('home')
  } finally {
    loading = false
    document.body.classList.remove('loading')
  }
}
function launch(c, record = null, test = false, film = false) {
  if (!validConfig(c))
    return toast(
      'Use 1–' + (c.mode === 3 ? '125,000' : '512') + ' ships per side and a valid seed.',
    )
  return enter(c.mode === 3 ? new War(c) : new Battle(c), null, record, test, film)
}
async function saveBattle() {
  const snapshot = { state: b.snapshot(), playback, cursor, trial, speed, recording }
  try {
    if (b.war) {
      await persist('war', snapshot)
      if (!write('battle', { war: true })) throw Error()
    } else if (!write('battle', snapshot)) throw Error()
    toast('Battle saved in this browser')
    dialog.close()
  } catch {
    toast('Storage full or unavailable. Battle kept in memory.')
  }
}
async function resume() {
  if (b && !b.result) {
    if (view.battle !== b) return enter(b, { trial, playback, cursor, speed, recording })
    carry = 0
    order = ''
    skipping = false
    hidden = view.film = false
    paused = true
    show('battle')
    return
  }
  try {
    let data = read('battle', null)
    if (data?.war) data = await retrieve('war')
    if (!data) return toast('No saved battle')
    const migrated = data.state.war && data.state.flightVersion !== flightVersion
    await enter(data.state.war ? War.restore(data.state) : Battle.restore(data.state), data)
    if (migrated) toast('Earlier save restored · Normal-space sailing enabled')
  } catch {
    toast('Unable to load that save')
  }
}
function hud() {
  app.classList.toggle('war', !!b.war)
  app.classList.toggle('film', view.film)
  if (hidden) {
    app.innerHTML = view.film
      ? cinemaPanel(paused, prefs.ramp !== false, audio.enabled, view.reduced, recorder.controls())
      : tool('cinema', 'Show controls', 'cinema', 'exit')
    if (view.film) recorder.refresh()
    return
  }
  app.innerHTML = `<div class="top">${tool('menu', 'Battle menu')}
 ${[0, 1].map((i) => `${i ? '<div class="clock"><small id="pace"></small><b id="time"></b></div>' : ''}<button class="team" data-act="orders-${i}" style="--side:${teams[i]}"><span>${names[b.config.fleets[i].faction]}</span><div class="strength"><strong id="fleet${i}"></strong>${b.war ? `<small id="points${i}"></small>` : ''}</div><i id="bar${i}"></i></button>`).join('')}
 ${tool('sound', audio.enabled ? 'Mute' : 'Enable audio', audio.enabled ? 'sound' : 'mute')}</div>
 ${b.war ? routeBar() + observer() : ''}
 <div id="tags"></div><div id="status"></div>
 <div id="meter" aria-label="Performance meter" hidden></div>
 <div class="zoom">${tool('zoomIn', 'Zoom in', 'plus')}${tool('zoomOut', 'Zoom out', 'minus')}${b.war ? tool('cycle', 'Next active battle (N)', 'battle') : ''}${tool('guides', 'Tactical overlay', 'focus', view.guides ? 'active' : '')}${b.war ? tool('film', 'Watch in cinema (L)', 'cinema') : tool('cinema', 'Hide controls (H)', 'cinema')}</div>
 <aside id="selection"></aside>
 <div class="bar">
 ${tool('pause', paused ? 'Play' : 'Pause', paused ? 'play' : 'pause', 'accent')}
 <select data-key="speed" aria-label="Playback speed">${speeds.map((n) => `<option value="${n}" ${speed === n ? 'selected' : ''}>${n}×</option>`).join('')}</select>
 ${button('director', '<span>Director</span>', 'cinema', view.mode === 'Director' ? 'active' : '', 'aria-label="Director"')}${button('fleet', '<span>Fleet view</span>', 'fleet', view.mode === 'Fleet' ? 'active' : '', 'aria-label="Fleet view"')}
 ${tool('chase', 'Chase camera', 'chase', view.mode === 'Chase' ? 'active' : '')}${b.war ? tool('contact', 'Time lapse to first fire (J)', 'next') : ''}${button('orders-0', '<span>Orders</span>', 'battle', '', 'aria-label="Orders"')}${tool('chronicle', b.war ? 'Battle timeline (Y)' : 'Battle chronicle', 'log')}</div>`
  selection()
  refresh()
}
function selected() {
  const out = []
  for (const id of view.selected) {
    if (live(b, id)) out.push(shipAt(b, id))
    if (out.length === 24) break
  }
  return out
}
function coordinateOrder(s) {
  const range = b.war ? b.depth : Math.floor(b.height * 0.54)
  if (!view.destination) {
    const floor = b.war && s.system !== 1 ? 0 : Math.round(s.z)
    view.destination = { floor, altitude: floor, x: innerWidth / 2, y: innerHeight / 2 }
  }
  const z = view.destination.altitude
  return `<label class="height-order">Altitude <input type="range" min="${-range}" max="${range}" value="${z}" data-key="altitude"><output>${fmt(z)}</output></label>`
}
function selection() {
  const s = selected()[0],
    el = $('#selection')
  if (!s || order !== 'move') view.destination = null
  if (!el) return
  if (!s) {
    el.innerHTML = ''
    order = ''
    return
  }
  const flight =
    b.war && b.a.flight[s.id] && view.selected.length === 1
      ? button('flight', 'Flight', '', '', 'title="Select this fighter’s flight (Shift + I)"')
      : ''
  el.style.setProperty('--side', teams[s.side])
  el.innerHTML = `<div class="row"><strong>${view.selected.length > 1 ? fmt(view.selected.length) + ' selected' : esc(s.name)}</strong><small>${view.selected.length > 1 ? 'Lead · ' + esc(s.name) : classes[s.bp.kind]}</small><span class="grow"></span>${tool('clearSelect', 'Deselect', 'close')}</div>
 <small id="state"></small>${b.war ? '<small id="fire-solution" hidden></small>' : ''}${order === 'move' ? coordinateOrder(s) : ''}<div class="row mini">
 ${button('follow', 'Follow')}${flight}${b.war ? button('wing', 'Wing') + button('redirect', 'Reinforce') : ''}${button('systems', 'Systems')}${button('move', 'Move', '', order === 'move' ? 'active' : '')}${button('attack', 'Target', '', order === 'attack' ? 'active' : '')}${b.wide ? button('transfer', 'Sail') : ''}${button('hold', 'Hold')}${button('auto', 'Auto')}</div>`
}
function refresh() {
  if (hidden || !$('#time')) return
  if (b.war) {
    updateRoute(b, view, skipping)
    updateObserver(b, view, skipping)
    for (; announced < b.events.length; announced++) {
      const e = b.events[announced]
      if (e.priority && b.tick - e.tick < 210) toast(e.text)
    }
  }
  if (view.selected.length) {
    const previous = view.selected
    const alive = previous.filter((id) => live(b, id))
    if (alive.length !== previous.length) {
      view.selected = alive
      selection()
    }
  }
  for (const i of [0, 1]) {
    $('#fleet' + i).textContent = fmt(b.count[i]) + (b.wide ? ' · ' + b.score[i] + ' pts' : '')
    if (b.war) $('#points' + i).textContent = fmt(b.score[i]) + ' pts'
    $('#bar' + i).style.width = (b.count[i] / b.deployed[i]) * 100 + '%'
  }
  $('#time').textContent = time(b.tick)
  $('#pace').textContent = paused
    ? 'Paused'
    : skipping
      ? 'Time lapse'
      : playback
        ? 'Replay'
        : b.war
          ? 'War clock'
          : modes[b.config.mode]
  for (const mode of [...camNames, 'Chase'])
    document
      .querySelector('[data-act="' + mode.toLowerCase() + '"]')
      ?.classList.toggle('active', view.mode === mode)
  if (b.war) {
    const chase = $('[data-act=chase]')
    const caption = view.mode === 'Chase' && !view.deck ? 'Deck camera (C)' : 'Chase camera (C)'
    if (chase && chase.title !== caption) {
      chase.title = caption
      chase.setAttribute('aria-label', caption)
    }
  }
  const s = selected()[0]
  if (s && $('#state'))
    $('#state').textContent =
      'Hull ' +
      Math.ceil((s.hull / s.d.hull) * 100) +
      '% · Shield ' +
      Math.ceil(s.shield) +
      ' · ' +
      s.decision +
      (b.war ? ' · ' + frontNames[s.sector] : '')
  else if ($('#state')) selection()
  const solution = $('#fire-solution')
  if (solution) {
    const enemy = s && b.target(s.id)
    solution.hidden = !enemy
    if (enemy) {
      solution.style.color = teams[1 - s.side]
      const armament = !enemy.working
        ? 'Guns offline'
        : !enemy.inRange
          ? 'Out of range'
          : enemy.inRange + '/' + enemy.working + ' guns in range'
      solution.textContent =
        (enemy.focused ? 'Priority ' : 'Target ') + enemy.name + ' · ' + armament
    }
  }
  const following = $('#selection [data-act=follow]')
  if (following)
    following.classList.toggle('active', view.mode === 'Follow' && view.follow === s?.id)
  $('#status').textContent = order
    ? (order === 'move' ? 'Choose a destination' : 'Choose an enemy vessel') + ' · Esc to cancel'
    : view.mode === 'Wreck'
      ? view.loss.name + ' destroyed' + (view.front >= 0 ? ' · ' + frontNames[view.front] : '')
      : view.mode === 'Orbit'
        ? 'Orbiting ' + view.body.name
        : view.mode === 'Follow'
          ? (b.war && travelLabel(b, view)) ||
            'Following ' + (shipAt(b, view.follow)?.name || 'ship')
          : !b.war && b.tick < 245
            ? 'Drag to orbit · Select a ship to command'
            : ''
}
function transfer() {
  const group = selected(),
    leader = group[0]
  if (!leader) return
  const available = group.filter((s) => b.canTransfer(s))
  const destinations = b.nodes
    .map((n, i) =>
      n.control === (leader.side ? 1 : -1)
        ? button('destination-' + i, n.name, 'focus', '', available.length ? '' : 'disabled')
        : '',
    )
    .join('')
  modal(
    'Sail to stronghold',
    `<p>${available.length} of ${group.length} ships ready. Ships fly under normal power and can fight along the way. Losing the stronghold, reactor or drives interrupts the order.</p>
 <div class="readout">${destinations || 'No strongholds under control'}</div>`,
  )
}
function orders() {
  const f = b.config.fleets[team]
  modal(
    'Fleet orders',
    `<div class="col"><div class="row tabs">${b.config.fleets.map((v, i) => button('orders-' + i, esc(names[v.faction]), '', team === i ? 'active' : '', `style="--side:${teams[i]}"`)).join('')}</div>
 ${choose('Doctrine', 'live', doctrines, b.stance[team])}<p>${['Keep a firing line and flank with light craft.', 'Close the gap. Withdraw only at critical damage.', 'Engage at longer range and disengage earlier.'][b.stance[team]]}</p>
 ${
   b.war
     ? `${choose('Priority objective · one third of wings', 'objective', ['Automatic', ...b.nodes.map((n) => n.name)], b.objective[team] + 1)}${button('plan-' + team, 'Dispatch wings', 'route')}${button('jumpNow', 'Launch to gate', 'next', '', b.traffic[team][team * 2] ? '' : 'disabled')}
 <div class="fronts">${b.nodes
   .slice(0, 3)
   .map(
     (n) =>
       `<span style="color:${n.owner ? teams[(n.owner + 1) / 2] : 'white'}">${n.name}<b>${Math.abs(Math.round(n.control * 100))}%</b></span>`,
   )
   .join('')}</div>
 <small>${b.score[team]} points · ${fmt(b.traffic[team][3])} in transit · ${time(b.hold[team] * 60).slice(3)} / 05:00 held</small>`
     : ''
 }
 ${button('selectAll', 'Select ' + fmt(b.count[team]) + ' ships', 'fleet')}${button('flag', 'Follow command ship', 'focus', '', '' + (!live(b, b.war ? b.commandShip(team) : b.flag[team]) ? 'disabled' : ''))}
 ${button('reserve', 'Deploy reserves · ' + b.reserves[team] + ' left', 'plus', '', b.reserves[team] ? '' : 'disabled')}
 <small>${formations[f.formation]} · ${Math.floor(b.damage[team])} damage inflicted</small></div>`,
  )
}
function inspect() {
  const s = selected()[0]
  if (!s) return
  modal(
    esc(s.name),
    `<p>${names[s.bp.faction]} · ${classes[s.bp.kind]} · ${s.kills} kills</p>
 ${button('cutaway', '3D component cutaway', 'cube')}<div class="sysgrid">${s.bp.grid.map((k, i) => `<i title="${k ? parts[k][0] : ''}" style="background:${k ? (s.hp[i] > 0 ? parts[k][2] : '#533438') : 'transparent'};opacity:${s.hp[i] ? Math.max(0.45, s.hp[i] / s.d.hp[i]) : 1}">${k && s.hp[i] > 0 ? parts[k][1] : ''}</i>`).join('')}</div>
 <div class="readout">${[
   ['Hull', Math.ceil(s.hull) + ' / ' + Math.ceil(s.d.hull)],
   ['Shield', Math.ceil(s.shield) + ' / ' + s.maxShield],
   ['Weapons', s.d.guns.filter((i) => s.hp[i] > 0).length + ' / ' + s.d.guns.length],
   ['Energy', Math.floor(s.energy) + '%'],
   ['Reactor', Math.round(s.power * 100) + '%'],
   ['Drives', Math.round(s.engine * 100) + '%'],
 ]
   .map(([k, v]) => `<div>${k}<b>${v}</b></div>`)
   .join('')}</div>
 <p>${s.decision} · ${Math.round(s.damage)} damage inflicted</p>${choose('Priority for next attack', 'focus', ['Hull', 'Weapons', 'Engines', 'Reactors', 'Shields'], 0)}
 ${button('attack', 'Choose target', 'focus', 'wide')}`,
  )
  focusSystem = ''
}
function endBattle() {
  const r = b.result
  if (!playback) {
    history.unshift({
      ...r,
      config: b.config,
      orders: b.orders,
      date: new Date().toLocaleDateString(),
    })
    history = history.slice(0, 20)
    if (!write('history', history)) toast('History kept in memory only')
  }
  if (b.war && view.film) {
    view.director()
    view.shot = null
    view.ending = closingShot(b)
    view.draw(b, 0, 0, true)
    app.innerHTML = '<div class="matte" aria-hidden="true"></div>'
    audio.conclude(r.winner)
    modal('Battle outcome', epiloguePanel(b, view))
    dialog.querySelector('[data-act=report]').focus({ preventScroll: true })
    return
  }
  showReport()
}
function showReport() {
  view.ending = null
  hidden = view.film = false
  audio.stop()
  hud()
  afterAction()
}
function closeDialog() {
  if (page === 'battle' && b.result) {
    if (view.ending) showReport()
    else if (dialog.querySelector('.timeline')) afterAction()
    else show(trial ? 'yard' : 'home')
  } else dialog.close()
}
function afterAction() {
  const r = b.result
  const star = b.war ? b.star() : b.ships.reduce((a, b) => (a.damage >= b.damage ? a : b))
  modal(
    'After action',
    `<div class="eyebrow">${time(b.tick)} · ${r.reason}</div>
 <h2 style="color:${teams[r.winner] || 'white'}">${r.winner === null ? 'Draw' : names[b.config.fleets[r.winner].faction] + ' victory'}</h2>
 ${[0, 1].map((i) => `<p>${names[b.config.fleets[i].faction]}<br>${b.count[i]} survivors · ${b.deployed[i] - b.count[i]} lost · ${Math.round(b.damage[i])} damage</p>`).join('')}
 ${b.war ? `<p>Control points · ${b.score.join(' / ')}<br>Wing transfers · ${b.transfers.join(' / ')}</p>` : ''}
 <p>Most damage · ${esc(star.name)} (${sideLabel(star.side)}) · ${star.kills} kills</p>
 <div class="col">${b.war ? button('timeline', 'Battle timeline', 'log') : ''}${primary('again', 'Replay battle', 'replay')}${button('edit', 'Edit fleets', 'fleet')}${button(trial ? 'yard' : 'home', trial ? 'Back to shipyard' : 'Main menu', 'back')}</div>`,
  )
}
function battleMenu() {
  modal(
    'Battle menu',
    `<div class="eyebrow">${esc(b.config.name)} · ${b.config.seed}</div><div class="col">${primary('close', 'Return to battle', 'play')}${b.war ? button('film', 'Watch in cinema', 'cinema') + button('ships', 'Fleet register', 'register') + button('plan', 'Command map', 'route') + button('timeline', 'Battle timeline', 'log') : ''}${button('photo', 'Save clean frame', 'photo')}${button('snapshot', 'Save battle', 'save')}${button('settings', 'Settings', 'settings')}${button('restart', 'Restart from seed', 'replay')}${button('edit', 'Edit fleets', 'fleet')}${button('help', 'Field guide', 'help')}${button('home', 'Main menu', 'back')}</div>`,
  )
}
function issue(cmd) {
  if (!finishBatch()) return
  if (playback) {
    playback = recording = null
    toast('Replay ended. You have command.')
  }
  if (b.war && cmd.ids?.length > 96) {
    const first = shipAt(b, cmd.ids[0])
    if (first && cmd.ids.length === b.count[first.side]) {
      cmd.side = first.side
      delete cmd.ids
    }
  }
  const result = b.command(cmd)
  order = ''
  selection()
  refresh()
  return result
}
function blueprintsDialog(which) {
  const list = which === 'setup' ? setups : blueprints
  modal(
    which === 'setup' ? 'Saved fleets' : 'Design library',
    `<div class="col">${list.map((x, i) => `<div class="row">${button(which + '-' + i, esc(x.name), '', 'grow')}${tool('remove' + which + '-' + i, 'Delete ' + esc(x.name), 'trash')}</div>`).join('') || '<p>No saved entries yet.</p>'}
 ${which === 'add' ? button('yard', 'Open shipyard', 'yard') : button('import', 'Import file', 'log')}
 ${which === 'setup' ? button('exportSetup', 'Export current setup', 'save') : ''}</div>`,
  )
}
function keep(key, list, item) {
  const i = list.findIndex((x) => x.name === item.name)
  if (i !== -1) list[i] = structuredClone(item)
  else list.push(structuredClone(item))
  toast(write(key, list) ? 'Saved ' + item.name : 'Saved in memory only')
}
function nameSetup() {
  modal(
    'Save fleets',
    `<label>Setup name<input id="label" maxlength="40" value="${esc(config.name)}"></label>${button('saveNamed', 'Save', 'save', 'wide')}`,
  )
}
function editCell(i, erase = false) {
  if (i === center) return toast('The bridge is fixed at the center')
  const y = app.scrollTop
  draft.grid[i] = erase || brush === 'erase' ? null : brush
  yard()
  app.scrollTop = y
}
let capturing = false
async function savePhoto() {
  if (capturing || page !== 'battle') return
  const matte = $('.matte')
  const crop = matte ? parseFloat(getComputedStyle(matte).borderTopWidth) : 0
  const name = 'Voidfront-2-' + time(b.tick).replaceAll(':', '-') + '.png'
  capturing = true
  try {
    const ready = view.photo(b, crop)
    previous = performance.now()
    download(await ready, name)
    toast('Frame saved · ' + name)
  } catch (error) {
    console.error(error)
    toast('Could not capture this frame')
  } finally {
    capturing = false
  }
}
function action(act) {
  const [a, n] = act.split('-'),
    i = Number(n)
  const f = config.fleets[side]
  if (loading) return
  const selectedIds = () => view.selected.filter((id) => live(b, id))
  if (
    page === 'battle' &&
    !['photo', 'sound', 'cut', 'ramp', 'clip', 'saveClip'].includes(a) &&
    !finishBatch()
  )
    return
  if (a === 'assets') {
    library.command(n)
    return
  }
  if (!['sound', 'photo', 'clip', 'saveClip'].includes(a))
    audio.beep(['close', 'home', 'menu'].includes(a))
  switch (a) {
    case 'close':
      closeDialog()
      break
    case 'home':
      if (page === 'battle' && !b.result) paused = true
      show('home')
      break
    case 'campaign':
      config = structuredClone(warSetup)
      show('campaign')
      break
    case 'warSetup':
      show('campaign')
      break
    case 'scale':
      config.fleets.forEach((fleet) => resizeFleet(fleet, scales[i] / 2))
      write('scale', scales[i])
      setupWar()
      break
    case 'stage':
      if (config.mode === 3) warSetup = structuredClone(config)
      show(a)
      break
    case 'yard':
    case 'records':
    case 'studio':
      show(a)
      break
    case 'custom':
      show('studio')
      break
    case 'scene':
      scenario = i
      stage()
      break
    case 'settings':
      settings()
      break
    case 'help':
      help()
      break
    case 'sound':
      audio.toggle()
      if (page === 'home') home()
      if (page === 'battle') hud()
      if (dialog.open) settings()
      break
    case 'full':
      Promise.resolve(
        document.fullscreenElement
          ? document.exitFullscreen()
          : document.documentElement.requestFullscreen?.(),
      ).catch(() => toast('Fullscreen unavailable'))
      break
    case 'shuffle':
      config.seed = Math.floor(Math.random() * 4294967296)
      $('[data-key="seed"]').value = config.seed
      break
    case 'watch':
      launch(config, null, false, true)
      break
    case 'launch':
      launch(config)
      break
    case 'resume':
      resume()
      break
    case 'side':
      side = i
      studio()
      break
    case 'clear':
      f.counts.fill(0)
      f.custom = []
      studio()
      break
    case 'inc':
    case 'dec': {
      const el = $('[data-key="count' + i + '"]')
      el.value = qty(i, +el.value + (a === 'inc' ? 1 : -1))
      break
    }
    case 'loadSetup':
      blueprintsDialog('setup')
      break
    case 'setup':
      config = structuredClone(setups[i])
      show('studio')
      break
    case 'saveSetup':
      if (validConfig(config)) nameSetup()
      else toast('Check the seed and both fleets')
      break
    case 'saveNamed':
      if (!$('#label').value.trim()) return toast('Name this setup')
      config.name = $('#label').value.trim()
      keep('fleets', setups, config)
      dialog.close()
      break
    case 'exportSetup':
      if (validConfig(config)) fileOut(config, 'vf2-fleets')
      else toast('Check the setup')
      break
    case 'customShip':
      blueprintsDialog('add')
      break
    case 'add':
      if (f.custom.length >= 20) return toast('This fleet already has 20 custom designs')
      f.custom.push({ bp: structuredClone(blueprints[i]), count: 1 })
      show('studio')
      break
    case 'loadDesign':
      blueprintsDialog('design')
      break
    case 'design':
      draft = structuredClone(blueprints[i])
      show('yard')
      break
    case 'removedesign':
    case 'removeadd':
    case 'removesetup': {
      const isSetup = a === 'removesetup',
        list = isSetup ? setups : blueprints
      if (!confirm('Delete ' + list[i].name + '?')) return
      list.splice(i, 1)
      write(isSetup ? 'fleets' : 'designs', list)
      blueprintsDialog(a.slice(6))
      break
    }
    case 'saveDesign':
    case 'trial':
    case 'exportDesign':
      if (validate(draft)) return toast(validate(draft))
      if (a === 'saveDesign') keep('designs', blueprints, draft)
      else if (a === 'exportDesign') fileOut(draft, 'vf2-design')
      else {
        const c = structuredClone(scenes[0])
        c.name = 'Flight trial'
        c.fleets.forEach((v) => v.counts.fill(0))
        c.fleets[0].faction = draft.faction
        c.fleets[0].custom = [{ bp: structuredClone(draft), count: 1 }]
        c.fleets[1].counts[draft.kind] = 1
        launch(c, null, true)
      }
      break
    case 'import':
      $('#file').click()
      break
    case 'cutaway': {
      const ship = selected()[0]
      if (ship)
        releaseWorkshop = workshop({ bp: ship.bp, hp: ship.hp, modal, toast, back: inspect })
      break
    }
    case 'workshop':
      releaseWorkshop = workshop({
        bp: draft,
        brush,
        modal,
        toast,
        apply: (design) => {
          const y = app.scrollTop
          draft = design
          dialog.close()
          yard()
          app.scrollTop = y
        },
      })
      break
    case 'cell':
      editCell(i)
      break
    case 'brush':
      brush = n
      yard()
      break
    case 'resetHull':
      draft = stock(draft.faction, draft.kind)
      yard()
      break
    case 'blank':
      draft.grid.fill(null)
      draft.grid[center] = 'bridge'
      draft.name = 'New hull'
      yard()
      break
    case 'replay':
      launch(history[i].config, history[i].orders)
      break
    case 'menu':
      if (b.result) show('home')
      else battleMenu()
      break
    case 'restart':
      launch(b.config, null, trial)
      break
    case 'report':
      showReport()
      break
    case 'rewatch':
      launch(b.config, b.orders, trial, true)
      break
    case 'again':
      launch(b.config, b.orders, trial)
      break
    case 'edit':
      config = structuredClone(b.config)
      show('studio')
      break
    case 'snapshot':
      saveBattle()
      break
    case 'pause':
      skipping = false
      paused = !paused
      clearBacklog()
      hud()
      break
    case 'plan':
      if (!b.war || b.result) return
      releaseRoom = planner(b, Number.isInteger(i) ? i : team, {
        modal,
        issue,
        toast,
        view,
        follow: followOrder,
      })
      break
    case 'map': {
      if (!b.war) return
      modal('War map', warMap(b))
      const chart = $('#strategic-radar')
      const observer = new ResizeObserver(() => radar(chart, b, view.front, true))
      observer.observe(chart)
      releaseRoom = () => observer.disconnect()
      renderChart()
      break
    }
    case 'orbit': {
      const bodies = view.space.groups.get(view.system)?.items
      if (!b.war || !bodies) return
      const target = Number.isInteger(i)
        ? i
        : view.mode === 'Orbit'
          ? (bodies.indexOf(view.body) + 1) % bodies.length
          : 0
      if (bodies[target]) view.observe(bodies[target])
      else view.manual(view.system)
      refresh()
      break
    }
    case 'clip':
      if (!view.film || b.result) return
      if (recorder.job) recorder.stop()
      else if (!recorder.available) toast('Clip recording is unavailable in this browser')
      else if (recorder.start(b.tick)) {
        if (paused) {
          paused = false
          hud()
        }
        showCinemaControls()
      }
      break
    case 'saveClip':
      recorder.save()
      break
    case 'photo':
      savePhoto()
      break
    case 'cut':
      if (!b.war || (b.contact < 0 && b.tick < b.a.enter[b.flag[0]] + 60 * departureSequence))
        return
      view.cut(b)
      showCinemaControls()
      refresh()
      break
    case 'cycle':
    case 'nextFront':
      if (!b.war) return
      if (b.contact < 0 && b.tick >= b.a.enter[b.flag[0]] + 60 * departureSequence) {
        view.cut(b)
        refresh()
        break
      }
      if (view.film && b.contact >= 0) {
        const fronts = activeFronts(b)
        if (fronts.length) view.cut(b, fronts[(fronts.indexOf(view.front) + 1) % fronts.length])
        else view.cut(b, -1)
        showCinemaControls()
        break
      }
      view.nextFront(b)
      refresh()
      break
    case 'trails':
      if (!b.war) return
      prefs.trails = view.trails = (view.trails + 1) % trailModes.length
      view.still = null
      toast('War tracers · ' + trailModes[view.trails])
      write('prefs', prefs)
      break
    case 'radar':
      if (!b.war) return
      prefs.radar = view.radar = !view.radar
      toast(view.radar ? 'Front radar on' : 'Front radar off')
      write('prefs', prefs)
      refresh()
      break
    case 'sector':
      if (!b.war) return
      dialog.close()
      if (view.film && b.contact >= 0) {
        view.cut(b, i)
        break
      }
      view.sector(b, i)
      refresh()
      break
    case 'front': {
      if (!b.war) return
      dialog.close()
      const n = b.nodes[i]
      view.waypoint(1, n.x, n.y, n.z, 5650)
      refresh()
      break
    }
    case 'transit': {
      if (!b.war) return
      dialog.close()
      let id = -1
      for (let j = 0; j < b.n; j++)
        if (b.a.system[j] === i + 3 && (id < 0 || b.a.r[j] > b.a.r[id])) id = j
      if (id >= 0) view.lock(b, id, true)
      else view.manual(1)
      refresh()
      break
    }
    case 'system':
      if (!b.war) return
      dialog.close()
      view.manual(i)
      order = ''
      selection()
      refresh()
      break
    case 'contact':
      if (!b.war || b.contact >= 0) return
      skipping = !skipping
      if (skipping) {
        view.manual(1)
        view.snap = true
        view.selected = []
        order = ''
      } else if (view.film) view.director()
      paused = false
      carry = 0
      hud()
      break
    case 'jumpNow':
      issue({ kind: 'jumpNow', side: team })
      dialog.close()
      break
    case 'director':
    case 'fleet':
      if (a === 'director') view.director()
      else if (b.war) view.manual(view.system)
      else view.mode = 'Fleet'
      refresh()
      break
    case 'ships':
      if (b.war && !b.result) releaseRoom = register(b, modal, view.fleet.models)
      break
    case 'ride':
    case 'squadron':
    case 'flagships': {
      if (!b.war || b.result) return
      dialog.close()
      if (!shipCamera(b, view, a, i)) {
        toast(a === 'flagships' ? 'No active flagships' : 'No active fighters')
        return
      }
      order = ''
      skipping = false
      hud()
      break
    }
    case 'deck':
    case 'chase': {
      const following =
        b.war && (view.mode === 'Chase' || view.mode === 'Follow') && live(b, view.follow)
      const deck = b.war && (a === 'deck' || (following && view.mode === 'Chase' && !view.deck))
      let id = selectedIds()[0] ?? (following ? view.follow : undefined)
      if (id === undefined) {
        id = live(b, view.subject) ? view.subject : view.directorId(b, view.system === 2 ? 1 : 0)
        if (!live(b, id)) id = view.directorId(b, 1)
      }
      if (live(b, id)) {
        const tracking = view.tracking && view.follow === id ? view.tracking : 0
        // Changing the angle should keep the same ship, even after a
        // manual orbit or deselecting the group that brought us here.
        const flight = following && id === view.follow && !!view.division
        view.lock(b, id, true, deck, flight)
        view.tracking = tracking
        if (!hidden && deck) toast('Deck camera · C for chase')
      }
      refresh()
      break
    }
    case 'zoomIn':
    case 'zoomOut':
      view.zoom(innerWidth / 2, innerHeight / 2, a === 'zoomIn' ? 1.35 : 1 / 1.35)
      break
    case 'meter':
      prefs.meter = !prefs.meter
      write('prefs', prefs)
      break
    case 'guides':
      view.guides = !view.guides
      hud()
      break
    case 'ramp':
      prefs.ramp = prefs.ramp === false
      write('prefs', prefs)
      hud()
      break
    case 'film':
      if (!b.war || b.result) return
      dialog.close()
      if (view.film && view.pinnedFront >= 0) view.director()
      clearBacklog()
      view.film = !view.film
      hidden = view.film
      if (hidden) {
        view.destination = null
        view.selected = []
        order = ''
        if (view.mode !== 'Director') view.director(view.mode === 'Front' ? view.front : -1)
        if (navigator.maxTouchPoints > 0) showCinemaControls()
      }
      view.still = null
      hud()
      break
    case 'cinema':
      if (view.film && view.pinnedFront >= 0) view.director()
      view.film = false
      hidden = !hidden
      if (hidden) {
        view.destination = null
        order = ''
        if (navigator.maxTouchPoints > 0) showCinemaControls()
      }
      hud()
      break
    case 'clearSelect':
      view.selected = []
      order = ''
      selection()
      break
    case 'orders':
      team = i
      orders()
      break
    case 'reserve':
      issue({ kind: 'reserve', side: team })
      dialog.close()
      break
    case 'flag':
      view.selected = [b.war ? b.commandShip(team) : b.flag[team]]
      selection()
      dialog.close()
      action('follow')
      break
    case 'follow': {
      const id = selected()[0]?.id
      if (id !== undefined) {
        const formation =
          b.war &&
          b.a.flight[id] &&
          view.selected.length > 1 &&
          view.selected.every((i) => b.a.flight[i] === b.a.flight[id])
        view.lock(b, id, false, false, formation)
      }
      break
    }
    case 'flight': {
      if (!b.war || b.result || hidden) return
      const manual = view.mode === 'Follow' || view.mode === 'Chase'
      const id = selectedIds()[0] ?? (manual ? view.follow : view.subject)
      const ids = flightOrders(b, id)
      if (!ids.length) {
        toast('Select or follow a fighter first · I')
        break
      }
      view.selected = ids
      order = ''
      selection()
      refresh()
      break
    }
    case 'wing': {
      const ship = selected()[0]
      if (!ship || !b.war) return
      view.selected = b.ids(ship.side, ship.wing)
      order = ''
      selection()
      break
    }
    case 'redirect': {
      if (!b.war || !selected().length) return
      const wings = new Set(selectedIds().map((id) => b.a.wing[id]))
      modal(
        'Reinforce',
        `<p>Send ${wings.size} selected wing${wings.size === 1 ? '' : 's'} to hold a station. Automatic returns the wings to fleet command.</p>
        <div class="routes">${b.nodes.map((n, i) => button('reinforce-' + i, n.name, '', '', `style="color:${n.owner ? teams[(n.owner + 1) / 2] : 'white'}"`)).join('')}${button('release', 'Automatic', 'replay')}</div>`,
      )
      break
    }
    case 'release':
    case 'reinforce': {
      if (!b.war || !selected().length) return
      const wings = new Set(selectedIds().map((id) => b.a.wing[id]))
      const ids = b.ids(selected()[0].side).filter((id) => wings.has(b.a.wing[id]))
      issue({ kind: 'reinforce', ids, value: a === 'release' ? -1 : i })
      dialog.close()
      toast(a === 'release' ? 'Wings returned to fleet command' : 'Reinforcing ' + b.nodes[i].name)
      break
    }
    case 'selectAll':
      view.selected = b.war
        ? b.ids(team)
        : b.ships.filter((s) => s.side === team && s.dead === null).map((s) => s.id)
      dialog.close()
      order = ''
      selection()
      break
    case 'timeline':
    case 'loss':
    case 'chronicle':
      if (b.war) {
        releaseRoom = timeline(b, {
          modal,
          toast,
          open: resumeHere,
          recording,
          playback,
          loss: a === 'loss' ? i : null,
        })
        break
      }
      modal(
        'Battle chronicle',
        b.log
          .map(
            (x) =>
              `<p style="color:${teams[x.side] || 'white'}"><small>${time(x.tick)}</small> &nbsp; ${esc(x.text)}</p>`,
          )
          .join(''),
      )
      break
    case 'systems':
      inspect()
      break
    case 'transfer':
      transfer()
      break
    case 'destination':
      issue({ kind: 'transfer', ids: selectedIds(), value: i })
      dialog.close()
      toast('Underway to ' + b.nodes[i].name)
      break
    case 'auto':
      issue({ kind: 'auto', ids: selectedIds() })
      break
    case 'hold':
      if (b.war) issue({ kind: 'hold', ids: selectedIds() })
      else
        for (const id of selectedIds()) {
          const s = b.ships[id]
          issue({ kind: 'hold', value: { x: s.x, y: s.y, z: s.z }, ids: [id] })
        }
      break
    case 'move':
    case 'attack':
      if (!dialog.open) focusSystem = ''
      dialog.close()
      order = order === a ? '' : a
      if (
        order === 'move' &&
        b.war &&
        view.system === 1 &&
        view.distance < 1100 &&
        view.mode !== 'Free'
      ) {
        const s = selected()[0]
        if (s) view.waypoint(1, s.x, s.y, s.z, 3200)
      }
      if (order && b.war && view.system !== 1) {
        view.manual(1)
        toast(
          order === 'move'
            ? 'Choose a waypoint at Alpha Centauri'
            : 'Choose an enemy at Alpha Centauri',
        )
      }
      selection()
      refresh()
      break
  }
}
document.addEventListener('click', (e) => {
  const button = e.target.closest('button')
  // A pointer click followed by Space is a request to toggle playback.
  // Retain normal keyboard activation when the player tabs to a button.
  if (page === 'battle' && e.detail && button === document.activeElement && !dialog.open)
    button.blur()
  if (!dialog.open && e.target.closest('dialog')) return
  if (e.target.matches('.radar')) return action('sector-' + selectContact(e.target, e))
  const key = e.target.closest('[data-act]')?.dataset.act
  if (key) action(key)
})
document.addEventListener('input', (e) => {
  const el = e.target,
    k = el.dataset.key
  if (!k || k === 'module') return
  if (k.startsWith('asset-')) {
    library.select(k.slice(6), el.value)
    return
  }
  if (k.startsWith('mix-')) {
    audio.set(k.slice(4), Number(el.value))
    return
  }
  const n = Number(el.value),
    f = config.fleets[side]
  if (k === 'altitude') {
    if (view.destination) view.destination.altitude = n
    el.nextElementSibling.textContent = fmt(n)
    return
  }
  if (k === 'seed') {
    config.seed = el.validity.valid ? n : -1
    return
  }
  if (k === 'name') {
    draft.name = el.value
    return
  }
  if (k.startsWith('count')) {
    const num = qty(+k.slice(5), n)
    if (el.value !== '' && n !== num) el.value = num
    return
  }
  if (/^fleetMix[01]$/.test(k)) {
    setFleetMix(config.fleets[Number(k.at(-1))], n)
    $('.scale p').innerHTML = shipTotals(config)
    return
  }
  if (/^(nation|formation|waves|stance)[01]$/.test(k)) {
    const field = k.slice(0, -1)
    const side = Number(k.at(-1))
    const fleet = config.fleets[side]
    fleet[field === 'nation' ? 'faction' : field] = n
    const plan = $('#plan' + side)
    if (plan) plan.textContent = battlePlan(fleet)
    return
  }
  switch (k) {
    case 'stance':
    case 'formation':
    case 'waves':
      f[k] = n
      break
    case 'map':
    case 'mode':
      config[k] = n
      studio()
      break
    case 'faction':
      f.faction = n
      studio()
      break
    case 'hullStyle':
      draft.modular = !!n
      yard()
      break
    case 'kind':
    case 'yardFaction':
      draft = stock(k === 'kind' ? draft.faction : n, k === 'kind' ? n : draft.kind)
      yard()
      break
    case 'trails':
      prefs.trails = view.trails = n
      view.still = null
      break
    case 'radar':
      prefs.radar = view.radar = !!n
      break
    case 'filmFront':
      el.blur()
      if (view.film) view.cut(b, n)
      showCinemaControls()
      return
    case 'orbit':
      el.blur()
      if (n < 0) action('system-' + view.system)
      else action('orbit-' + n)
      return
    case 'objective':
      issue({ kind: 'objective', side: team, value: n - 1 })
      orders()
      break
    case 'meter':
      prefs.meter = Boolean(n)
      break
    case 'motion':
      view.reduced = prefs.reduced = Boolean(n)
      break
    case 'quality':
      prefs.quality = n
      if (page === 'battle') {
        loading = true
        el.disabled = true
        view
          .configure(b, n)
          .catch((e) => toast(e.message))
          .finally(() => {
            loading = false
            el.disabled = false
          })
      }
      break
    case 'cam':
      prefs.cam = camNames[n]
      break
    case 'defaultSpeed':
      prefs.speed = speeds[n]
      break
    case 'defaultGuides':
      prefs.guides = !!n
      break
    case 'speed':
      if (speed !== n) clearBacklog()
      speed = n
      el.blur()
      break
    case 'focus':
      focusSystem = ['', 'guns', 'drive', 'core', 'shield'][n]
      break
    case 'live':
      issue({ kind: 'stance', side: team, value: n })
      orders()
      break
  }
  write('prefs', prefs)
})
$('#file').addEventListener('change', async (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file || file.size > 1500000) return toast('Choose a file smaller than 1.5 MB')
  try {
    const obj = JSON.parse(await file.text())
    if (page === 'yard' && !validate(obj)) {
      draft = obj
      show('yard')
    } else if (page === 'studio' && validConfig(obj)) {
      config = obj
      show('studio')
    } else throw Error()
  } catch {
    toast('Invalid Voidfront 2 file')
  }
})
document.addEventListener('contextmenu', (e) => {
  if (e.target === canvas) e.preventDefault()
  const cell = e.target.closest('#grid button')
  if (cell) {
    e.preventDefault()
    editCell(+cell.dataset.act.split('-')[1], true)
  }
})
dialog.addEventListener('cancel', (e) => {
  if (page === 'battle' && b.result) {
    e.preventDefault()
    closeDialog()
  }
})
window.addEventListener('keydown', (e) => {
  // Chromium can keep focus on a closed dialog's submit button until
  // the next paint. Space must never repeat the order that just closed it.
  if (!dialog.open && e.target.closest('dialog')) e.target.blur()
  const room = { KeyB: '.command-room', KeyY: '.timeline', KeyM: '.war-map' }[e.code]
  if (
    dialog.open &&
    room &&
    dialog.querySelector(room) &&
    !e.repeat &&
    !e.target.closest('select,input')
  ) {
    closeDialog()
    return
  }
  if (
    dialog.open &&
    view.ending &&
    page === 'battle' &&
    e.code === 'Space' &&
    !e.repeat &&
    !e.target.closest('button')
  ) {
    e.preventDefault()
    showReport()
    return
  }
  if (
    dialog.open ||
    e.target.closest('select,input') ||
    e.repeat ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey
  )
    return
  if (page !== 'battle') {
    if (e.key === 'Escape') show('home')
    return
  }
  if (
    e.code === 'Space' &&
    e.target.tagName === 'BUTTON' &&
    e.target === document.activeElement &&
    e.target.matches(':focus-visible')
  )
    return
  if (
    (view.mode === 'Free' || view.mode === 'Wreck') &&
    ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ShiftLeft'].includes(e.code)
  ) {
    view.mode = 'Free'
    view.keys.add(e.code)
    return
  }
  const a = {
    Digit1: 'system-0',
    Digit2: 'system-1',
    Digit3: 'system-2',
    Digit4: 'ships',
    KeyI: e.shiftKey ? 'flight' : 'squadron',
    KeyU: 'flagships',
    KeyC: 'chase',
    KeyZ: 'deck',
    KeyJ: 'contact',
    KeyN: 'nextFront',
    KeyO: 'orbit',
    KeyT: 'trails',
    KeyR: view.film && e.shiftKey ? 'clip' : 'radar',
    KeyM: 'map',
    KeyB: 'plan',
    KeyY: 'timeline',
    KeyV: 'director',
    Space: 'pause',
    KeyF: 'fleet',
    KeyD: 'director',
    KeyH: 'cinema',
    KeyL: 'film',
    KeyK: 'photo',
    KeyX: 'cut',
    KeyG: 'guides',
    KeyP: 'meter',
    Equal: 'zoomIn',
    Minus: 'zoomOut',
    Escape: hidden ? 'cinema' : order || view.selected.length ? 'clearSelect' : 'menu',
  }[e.code]
  if (a) {
    e.preventDefault()
    action(a)
  }
})
window.addEventListener('keyup', (e) => view.keys.delete(e.code))
window.addEventListener('blur', () => {
  view.keys.clear()
  audio.stop()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    clearBacklog()
    audio.stop()
    recorder.stop()
  }
  previous = performance.now()
})
let activityTimer
function showCinemaControls() {
  if (!hidden || page !== 'battle') return
  clearTimeout(activityTimer)
  document.body.classList.add('interacting')
  activityTimer = setTimeout(() => document.body.classList.remove('interacting'), 1700)
}
document.addEventListener('pointermove', showCinemaControls)
document.addEventListener('pointerdown', showCinemaControls)
let drag = null
const touches = new Map()
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault()
    view.zoom(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015))
  },
  { passive: false },
)
canvas.onpointerleave = () => {
  view.hover = view.pointer = null
}
canvas.onpointerdown = (e) => {
  view.hover = view.pointer = null
  canvas.setPointerCapture(e.pointerId)
  touches.set(e.pointerId, e)
  drag = { x: e.clientX, y: e.clientY, moved: touches.size > 1 }
}
canvas.onpointermove = (e) => {
  if (view.destination) {
    view.destination.x = e.clientX
    view.destination.y = e.clientY
  }
  if (!drag) {
    view.pointer = { x: e.clientX, y: e.clientY }
    return
  }
  const dx = e.clientX - drag.x,
    dy = e.clientY - drag.y
  if (touches.size === 2) {
    const [a, o] = [...touches.values()],
      other = a.pointerId === e.pointerId ? o : a
    const start = Math.hypot(a.clientX - o.clientX, a.clientY - o.clientY)
    const end = Math.hypot(e.clientX - other.clientX, e.clientY - other.clientY)
    if (start > 0 && end > 0)
      view.zoom((other.clientX + e.clientX) / 2, (other.clientY + e.clientY) / 2, end / start)
  } else if (drag.moved || Math.hypot(dx, dy) > 4) {
    view.orbit(dx, dy, e.shiftKey || e.buttons === 2 || e.buttons === 4)
    drag = { x: e.clientX, y: e.clientY, moved: true }
  }
  touches.set(e.pointerId, e)
}
canvas.onpointercancel = () => {
  touches.clear()
  drag = null
}
canvas.onpointerup = (e) => {
  touches.delete(e.pointerId)
  if (touches.size) {
    const t = [...touches.values()][0]
    drag = { x: t.clientX, y: t.clientY, moved: true }
    return
  }
  const moved = drag?.moved
  drag = null
  if (moved || hidden) return
  const target = view.pick(b, e.clientX, e.clientY)
  const group = selected(),
    ids = view.selected.filter((id) => live(b, id))
  if (group.length && (order || e.button === 2)) {
    if (b.war && view.system !== 1)
      return toast('Give movement and targeting orders at Alpha Centauri')
    if (order === 'attack' || (!order && target)) {
      if (!target || target.side === group[0].side) return toast('Choose an enemy ship')
      issue({ kind: 'attack', ids, value: { id: target.id, system: focusSystem } })
    } else
      issue({
        kind: 'move',
        ids,
        value: view.movePoint(e.clientX, e.clientY, b, group[0]),
      })
  } else {
    if (target && e.shiftKey && group[0]?.side === target.side)
      view.selected = ids.includes(target.id)
        ? ids.filter((i) => i !== target.id)
        : [...ids, target.id]
    else view.selected = target ? [target.id] : []
    selection()
  }
}
canvas.ondblclick = () => action('follow')
let previous = performance.now(),
  lastHud = 0
function step(until = Infinity) {
  if (playback) cursor = replayStep(b, playback, cursor, until)
  else b.step(until)
  return !b.engine?.pending
}

// At the largest presets the cost of a single 50 ms tick can exceed a
// refresh interval. Let input and rendering run between flight batches.
// Continue consuming time already credited by the renderer. Each message
// yields back to the browser before starting the next block, so a slow GPU
// cannot limit the entire war to one physics tick per frame.
const batches = new MessageChannel()
let posted = false
let lastLead = 0
let renderedTick = -1
function scheduleBatch() {
  if (posted) return
  posted = true
  batches.port2.postMessage(null)
}
// Fast-forward independently of the GPU. Long crossings yield between short
// blocks so J, pause and the menu remain interruptible. Run every order and
// every physics tick up to and including the first actual shot.
function advanceToContact() {
  const until = performance.now() + 14
  do step()
  while (b.contact < 0 && !b.result && performance.now() < until)
  if (b.contact < 0 && !b.result) return scheduleBatch()
  skipping = false
  view.director()
  view.snap = true
  lastHud = -Infinity
  previous = performance.now()
}
batches.port1.onmessage = () => {
  posted = false
  if (!b || paused || page !== 'battle' || loading || dialog.open || view.lost || document.hidden)
    return
  if (skipping) {
    advanceToContact()
    if (b.result) endBattle()
    return
  }
  if (!b.war || b.result || (!b.engine.pending && carry < b.stepSize)) return
  const until = performance.now() + (view.software ? 12 : 8)
  do {
    if (!step(largeBattle() ? until : Infinity)) return scheduleBatch()
    carry = Math.max(0, carry - b.stepSize)
    if (b.result) return endBattle()
  } while (carry >= b.stepSize && performance.now() < until)
  if (carry >= b.stepSize) scheduleBatch()
}
// A pause, modal or rate change cancels accumulated time from the previous
// rate. An already-started tick must still finish before we can issue orders.
function clearBacklog() {
  if (b?.war) carry = b.engine.pending ? b.stepSize : 0
}
function largeBattle() {
  return b.war && b.contact >= 0 && b.count[0] + b.count[1] >= 63000
}
function finishBatch() {
  if (!b?.engine?.pending) return true
  step()
  carry = Math.max(0, carry - b.stepSize)
  if (b.result) endBattle()
  return !b.result
}
function visualLead(delta) {
  const job = b.engine?.pending
  let lead = Math.min(carry, delta)
  if (job) {
    // The flight pass works on separate buffers. Continue moving the
    // committed positions smoothly until the next complete pose is ready.
    job.base ??= renderedTick === b.tick ? lastLead : 0
    lead = job.base + (delta - job.base) * (job.next / job.n)
  }
  if (paused || skipping || b.result) lead = 0
  renderedTick = b.tick
  return (lastLead = lead)
}
// Use the raw animation interval here. The simulation intentionally limits its
// catch-up budget on slow machines and the selected speed is only a target.
let meter = null
function measure(now) {
  if (!prefs.meter || hidden) {
    if (meter) meter.el.hidden = true
    meter = null
    return
  }
  if (!meter?.el.isConnected) {
    const el = $('#meter')
    if (!el) return
    meter = { el, start: now, tick: b.tick, frames: 0 }
    el.hidden = false
    el.textContent = 'Measuring…'
  }
  const dt = (now - meter.start) / 1000
  const count =
    fmt(view.fleet.inView) +
    ' in view' +
    (b.war ? ' · ' + view.fleet.fireControl.count + ' tracers' : '')
  if (paused || skipping) {
    const caption = (paused ? 'Paused' : 'Advancing') + ' · ' + count
    if (meter.el.textContent !== caption) meter.el.textContent = caption
  } else if (dt < 0.9) {
    meter.frames++
    return
  } else {
    const fps = (meter.frames / dt).toFixed(1)
    const pace = ((b.tick - meter.tick) / (2 * dt)).toFixed(1)
    meter.el.textContent = `${fps} FPS · ${pace}× actual · ${count}`
  }
  meter.start = now
  meter.tick = b.tick
  meter.frames = 1
}
function frame(now) {
  const elapsed = Math.max(0, (now - previous) * 0.001)
  const dt = Math.min(0.23, elapsed)
  previous = now
  if (page === 'battle' && dialog.open && view.ending && !loading && !view.lost) {
    const shot = view.ending
    const moving = !view.reduced && shot.u < 1
    shot.u = moving ? Math.min(1, shot.u + dt / 8.5) : 1
    if (moving || view.width !== innerWidth || view.height !== innerHeight)
      view.draw(b, dt, 0, true)
  }
  if (page === 'battle' && !dialog.open && !loading && !view.lost) {
    const delta = b.stepSize || DT
    if (b.war) {
      b.subject = view.mode === 'Follow' || view.mode === 'Chase' ? view.follow : view.subject
      b.selected = view.selected[0] ?? -1
    }
    if (!paused && !b.result) {
      if (skipping) {
        if (!posted) advanceToContact()
      } else {
        const ramp = view.film && view.mode === 'Director' && !view.reduced && prefs.ramp !== false
        const rate = view.film ? (ramp ? view.tempo : 1) : speed / 30
        // A slow software renderer can stall on the GPU long after the
        // physics has caught up. Credit the elapsed time separately from
        // the camera's smoothing interval, with a cap on discontinuities.
        const clock = b.war && view.software ? Math.min(0.38, elapsed) : dt
        carry = Math.min(0.55, carry + clock * rate)
        let ticks = 0
        const batch = largeBattle()
        // On a slow device, give pending work a portion of each actual
        // frame interval too. The browser may post only one task per paint.
        const budget = batch
          ? Math.min(view.software ? 44 : 32, Math.max(10, dt * 250))
          : b.war
            ? 36
            : 60
        const until = performance.now() + budget
        while (carry >= delta && ticks++ < 40 && !b.result) {
          if (!step(batch ? until : Infinity)) {
            scheduleBatch()
            break
          }
          carry -= delta
          if (performance.now() > until) {
            if (b.war && !b.result && carry >= delta) scheduleBatch()
            break
          }
        }
      }
      if (b.result) endBattle()
    }
    if (view.tracking) {
      const op = b.operations[view.tracking - 1]
      if (view.mode !== 'Chase' || !op || op.end != null) view.tracking = 0
      else if (!live(b, view.follow) && live(b, op.leader)) {
        if (!hidden) toast('Lead ship lost · Now following ' + shipAt(b, op.leader).name)
        view.lock(b, op.leader, true, view.deck)
        view.tracking = op.id
        view.snap = true
      }
    }
    const chartInterval = view.software ? 520 : 100
    if (!view.ending && (!skipping || now - lastPaint >= chartInterval)) {
      view.draw(b, dt, visualLead(delta), paused)
      if (!hidden) labels(b, view)
      else if (view.film) stamp(view, b)
      lastPaint = now
    }
    if (now - lastHud > 130) {
      if (view.pointer && !hidden && !dialog.open)
        view.hover = view.pick(b, view.pointer.x, view.pointer.y)?.id
      refresh()
      lastHud = now
    }
    if (prefs.meter || meter) measure(now)
  } else if (meter) {
    meter.el.hidden = true
    meter = null
  }
  if (recorder.job) {
    if (
      page !== 'battle' ||
      loading ||
      view.lost ||
      !view.film ||
      paused ||
      skipping ||
      dialog.open ||
      b.result
    )
      recorder.stop()
    else recorder.frame(canvas, now)
  }
  audio.update(
    b,
    view,
    page === 'battle' && b && !loading && !paused && !skipping && !dialog.open && !b.result,
  )
  requestAnimationFrame(frame)
}
show('home')
requestAnimationFrame(frame)
