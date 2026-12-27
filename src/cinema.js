import { frontNames, departureSequence } from './simulation/theater.js'
import { factions, teams } from './catalog.js'
import { button, tool, time, esc } from './interface.js'

// Cinematic mode owns no simulation state. Leaving it restores the command
// HUD and the player's speed, even during a ramp or with a paused camera.
export function cinemaPanel(paused, ramp, sound, reduced, clipControls) {
  return `<div class="matte" aria-hidden="true"></div>
    <section id="location" aria-hidden="true"><div></div><strong></strong></section>
    <nav class="film-controls exit ${paused ? 'stopped' : ''}" aria-label="Cinema controls">
    ${tool('pause', paused ? 'Play' : 'Pause', paused ? 'play' : 'pause')}
    <small id="film-clock"></small>
    <select data-key="filmFront" aria-label="Follow a battle" title="Follow a battle (N). V returns to all fronts" hidden>
      <option value="-2" disabled>Manual camera</option>
      <option value="-1">All fronts</option>
      ${frontNames.map((name, i) => `<option value="${i}">${name}</option>`).join('')}
    </select>
    ${tool('cut', 'Next camera angle (X)', 'shuffle')}
    ${reduced ? '' : button('ramp', ramp ? 'Dynamic speed' : 'Steady speed', '', '', `aria-pressed="${ramp}"`)}
    ${tool('sound', sound ? 'Mute' : 'Enable audio', sound ? 'sound' : 'mute')}
    ${tool('photo', 'Save clean frame (K)', 'photo')}
    ${clipControls}
    ${tool('chronicle', 'Battle timeline (Y)', 'log')}
    ${tool('full', 'Fullscreen')}
    ${button('film', 'Exit cinema', 'close')}
    </nav>`
}
const captioned = new Set([
  'Departure',
  'Counterpart',
  'Arrival',
  'Approach',
  'Engagement',
  'Broadside',
  'Raid',
  'Screen',
  'Reserve',
  'Reentry',
  'Formation',
  'Command',
  'Armada',
  'Runway',
  'Launch',
  'Convoy',
  'Dogfight',
  'Strike',
  'Loss',
])
export function stamp(view, b) {
  const tag = document.getElementById('location')
  if (!tag) return
  const shot = view.shot
  const key = `${view.segment}|${view.descriptor}|${view.caption}`
  if (!shot || view.mode !== 'Director' || !view.caption || !captioned.has(shot.kind)) {
    tag.hidden = true
  } else {
    tag.hidden = false
    if (tag.dataset.cut !== key) {
      tag.dataset.cut = key
      tag.firstElementChild.textContent = view.descriptor
      tag.lastElementChild.textContent = view.caption
    }
    const alpha = Math.min(
      1,
      Math.max(0, (shot.u - 0.035) * 6.5),
      Math.max(0, (0.83 - shot.u) * 4.6),
    )
    tag.style.opacity = alpha
    if (!view.reduced) tag.style.transform = `translateX(${(alpha - 1) * 10}px)`
  }
  const selector = document.querySelector('[data-key=filmFront]')
  const cut = document.querySelector('.film-controls [data-act=cut]')
  cut.hidden = b.contact < 0 && b.tick < b.a.enter[b.flag[0]] + 60 * departureSequence
  selector.hidden = b.contact < 0
  if (!selector.hidden && document.activeElement !== selector) {
    const current = view.mode === 'Director' ? view.pinnedFront : -2
    if (+selector.value !== current) selector.value = String(current)
    if (selector.dataset.at !== String(Math.floor(b.tick / 60))) {
      selector.dataset.at = String(Math.floor(b.tick / 60))
      for (const n of b.nodes) {
        const option = selector.options[n.id + 2]
        const text = frontNames[n.id] + (b.tick - n.last < 120 ? ' · live' : '')
        if (option.text !== text) option.text = text
      }
    }
  }
  const el = document.getElementById('film-clock')
  const current = time(b.tick)
  if (el.textContent !== current) el.textContent = current
}

// The last frame remains a real 3D camera. The overlay just describes it.
export function epiloguePanel(w, view) {
  const { winner, reason } = w.result
  const subject = w.ship(view.ending.hero)
  const color = teams[winner] ?? '#e1f6ff'
  const title =
    winner === null ? 'Stalemate' : factions[w.config.fleets[winner].faction].name + ' victory'
  const caption = subject
    ? `<aside>${esc(subject.name)}<span>${subject.kills.toLocaleString('en-US')} ${subject.kills === 1 ? 'kill' : 'kills'}</span></aside>`
    : ''
  return `<section class="epilogue${view.reduced ? ' steady' : ''}" style="--victor: ${color}">
    <div>
      <div class="closing-label">Alpha Centauri · ${time(w.tick)}</div>
      <h2 id="outcome">${esc(title)}</h2>
      <p>${esc(reason)}</p>
      <div class="closing-buttons">${button('report', 'Battle report', 'log')}${button('rewatch', 'Watch again', 'replay')}</div>
    </div>
    ${caption}
  </section>`
}
