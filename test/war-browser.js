import { readFile } from 'node:fs/promises'
import {
  p,
  server,
  browser,
  errors,
  click,
  text,
  select,
  wait,
  capture,
  battleStarted,
  assert,
  mkdir,
} from './fixture.js'
const ready = (sel) => p.waitForSelector(sel, { visible: true })
const reload = async () => {
  await p.setOfflineMode(false)
  await p.reload()
  await p.setOfflineMode(true)
  await ready('[data-act=campaign]')
}
async function override(path) {
  await (await p.$('#replacement')).uploadFile(path)
  await ready('[data-act=assets-reset]')
  assert.equal(await text('.fileinfo strong'), path.split('/').at(-1))
}
async function reset() {
  await click('assets-reset')
  await p.waitForFunction(() => !document.querySelector('[data-act=assets-reset]'))
  assert.equal(await text('.fileinfo small'), 'Bundled')
}
const number = async (selector) => Number((await text(selector)).replaceAll(',', ''))
try {
  await mkdir('evidence', { recursive: true })
  await p.setViewport({ width: 1366, height: 768 })
  // Passively monitor decoding and sources. Never substitute sounds during a smoke test.
  await p.evaluateOnNewDocument(() => {
    const Original = window.AudioContext
    window.audioStats = { decoded: 0, starts: 0 }
    window.AudioContext = class extends Original {
      async decodeAudioData(...args) {
        const data = await super.decodeAudioData(...args)
        if (data.duration > 0) window.audioStats.decoded++
        return data
      }
      createBufferSource() {
        const source = super.createBufferSource()
        const start = source.start.bind(source)
        source.start = (...args) => {
          window.audioStats.starts++
          start(...args)
        }
        return source
      }
    }
  })
  await p.goto('http://127.0.0.1:' + server.address().port + '/')
  await p.setOfflineMode(true)
  await click('assets')
  await ready('#hangar')
  await wait(650)
  await capture('library')
  await (await p.$('#replacement')).uploadFile('assets/planets/2k_mars.jpg')
  await p.waitForFunction(() =>
    document.querySelector('dialog #toast.visible')?.textContent.includes('GLB'),
  )
  assert.equal(await text('.fileinfo small'), 'Bundled')
  await override('assets/ships/hive-4.glb')
  await select('asset-rotate', 1)
  await p.waitForFunction(() => document.querySelector('[data-key=asset-rotate]')?.value === '1')
  await wait(500)
  await reload()
  await click('assets')
  await ready('[data-act=assets-reset]')
  assert.equal(await text('.fileinfo strong'), 'hive-4.glb')
  assert.equal(await p.$eval('[data-key=asset-rotate]', (el) => el.value), '1')
  await reset()
  await select('asset-group', 1)
  await override('assets/planets/2k_mars.jpg')
  await reset()
  await select('asset-group', 4)
  const sound = await readFile('assets/audio/laserLarge_000.ogg')
  const dropped = await p.$eval(
    '.showcase',
    (area, encoded) => {
      const transfer = new DataTransfer()
      transfer.items.add(
        new File([Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))], 'drop.ogg', {
          type: 'audio/ogg',
        }),
      )
      const send = (kind) =>
        area.dispatchEvent(
          new DragEvent(kind, { bubbles: true, cancelable: true, dataTransfer: transfer }),
        )
      send('dragover')
      const highlighted = area.classList.contains('dropping')
      send('drop')
      return highlighted && !area.classList.contains('dropping')
    },
    sound.toString('base64'),
  )
  assert.equal(dropped, true)
  await ready('[data-act=assets-reset]')
  assert.equal(await text('.fileinfo strong'), 'drop.ogg')
  await click('assets-listen')
  await reset()
  await click('close')
  await p.waitForFunction(() => window.audioStats.decoded >= 19 && window.audioStats.starts >= 1)
  await click('settings')
  await p.$eval('[data-key=mix-combat]', (el) => {
    el.value = '53'
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await click('close')
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('vf2.mix')).combat), 53)
  console.log(
    'PASS local GLB rotation & replacement after reload, texture override, drag-and-drop sound, resets and mixer',
  )
  await click('campaign')
  await wait(720)
  await capture('briefing')
  await click('launch')
  await battleStarted()
  await click('pause')
  assert.equal(await text('#pace'), 'Paused')
  assert.equal((await number('#fleet0')) + (await number('#fleet1')), 16384)
  await capture('sol')
  const pausedAt = await text('#time')
  await p.keyboard.press('m')
  await ready('.war-map #theater')
  await wait(420)
  await capture('war-map')
  assert.match(await text('.map-teams'), /Muster8,192/)
  await p.keyboard.press('m')
  assert.equal(await text('#time'), pausedAt)
  await p.keyboard.press('3')
  await p.waitForSelector('[data-act=system-2].active')
  await capture('nidus')
  await ready('#orbit')
  await select('orbit', 2)
  await p.waitForFunction(() =>
    document.getElementById('status')?.textContent.includes('The Nidus'),
  )
  await wait(520)
  await capture('orbit-nidus')
  await p.keyboard.press('1')
  await ready('#tags [data-act="orbit-3"]')
  await p.click('#tags [data-act="orbit-3"]')
  await p.waitForFunction(() => document.getElementById('status')?.textContent.includes('Earth'))
  await p.waitForFunction(
    () => document.querySelector('#orbit')?.selectedOptions[0]?.textContent === 'Earth',
  )
  assert.ok(await p.$eval('#orbit', (node) => node.getBoundingClientRect().width < 250))
  await wait(520)
  await capture('orbit-earth')
  await p.keyboard.press('o')
  await p.waitForFunction(() => document.getElementById('status')?.textContent.includes('Luna'))
  await p.keyboard.press('f')
  await ready('#tags [data-act="orbit-3"]')
  await capture('system-sol')
  await p.keyboard.press('2')
  await click('guides')
  await wait(450)
  await capture('front')
  await ready('#vectors [data-act="sector-1"]')
  assert.match(await text('#vectors'), /Concord/)
  assert.match(await text('#tags'), /Alpha Centauri/)
  assert.equal(await p.$$eval('#vectors .sector-pin', (items) => items.length), 15)
  await click('guides')
  await click('orders-0')
  await select('objective', 2)
  await click('jumpNow')
  await click('pause')
  await p.waitForFunction(() =>
    document.querySelector('#phase')?.textContent.includes('warping to gates'),
  )
  await click('pause')
  await click('map')
  await ready('[data-act=transit-0]')
  await capture('jump-map')
  await click('transit-0')
  await p.waitForSelector('[data-act=chase].active')
  await wait(700)
  await capture('ride-jump')
  await click('contact')
  await p.waitForFunction(() => document.querySelector('[data-act=contact]')?.hidden, {
    timeout: 180000,
  })
  await click('pause')
  assert.ok((await number('#sys1')) > 14000)
  const time = await text('#time')
  await ready('#territory')
  await ready('#scope')
  await p.keyboard.press('r')
  await p.waitForSelector('#scope', { hidden: true })
  await p.keyboard.press('r')
  await ready('#scope')
  await click('map')
  await ready('#strategic-radar')
  assert.equal(await p.$$eval('.maplist button', (items) => items.length), 13)
  // Both actions used to fall below the fold on a 1366 × 768 laptop.
  const fits = await p.$eval('dialog[open]', (panel) => {
    const actions = panel.querySelectorAll('.planning button')
    return (
      actions.length === 2 &&
      panel.scrollWidth <= panel.clientWidth + 1 &&
      panel.scrollHeight <= panel.clientHeight + 1 &&
      [...actions].every((button) => {
        const r = button.getBoundingClientRect()
        return button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      })
    )
  })
  assert.ok(fits, 'War map actions should be visible without scrolling')
  await capture('front-command')
  await click('sector-7')
  await p.waitForFunction(() => document.querySelector('#scope strong')?.textContent === 'Haven')
  await capture('haven')
  await p.keyboard.press('n')
  await p.waitForFunction(() => document.querySelector('#scope strong')?.textContent !== 'Haven')
  await p.keyboard.press('p')
  await p.waitForFunction(() => document.querySelector('#meter')?.textContent.includes('tracers'))
  await p.keyboard.press('t')
  await p.keyboard.press('t')
  await p.waitForFunction(() =>
    document.querySelector('#meter')?.textContent.includes('· 0 tracers'),
  )
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('vf2.prefs')).trails), 2)
  await p.keyboard.press('t')
  await p.keyboard.press('p')
  await click('fleet')
  await ready('#vectors [data-act="sector-1"]')
  await click('sector-1')
  await p.waitForFunction(() => document.querySelector('#scope strong')?.textContent === 'Concord')
  await capture('local-action')
  await p.click('#scope canvas')
  assert.equal(await text('#time'), time)
  console.log(
    'PASS clickable planets, map, radar, orbital sectors, live battle cycling and three tracer settings',
  )
  await click('front-1')
  await wait(550)
  await capture('concord')
  await p.mouse.move(726, 350)
  await p.mouse.down()
  await p.mouse.move(1024, 242, { steps: 7 })
  await p.mouse.up()
  await p.keyboard.down('e')
  await wait(330)
  await p.keyboard.up('e')
  await p.mouse.wheel({ deltaY: -325 })
  await capture('orbit')
  await p.keyboard.press('v')
  await p.waitForSelector('[data-act=director].active')
  await click('orders-0')
  await click('flag')
  await click('chase')
  await capture('chase')
  await click('wing')
  await click('redirect')
  await ready('.routes')
  await click('reinforce-12')
  await p.waitForFunction(() => document.getElementById('state')?.textContent.includes('Thalassa'))
  await click('redirect')
  await click('release')
  assert.match(await text('#selection strong'), /selected/)
  await click('systems')
  assert.match(await text('#dialog article'), /Engine|Drive/)
  await click('close')
  await click('move')
  await p.$eval('[data-key=altitude]', (el) => {
    el.value = '240'
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  assert.equal(await text('.height-order output'), '240')
  await p.mouse.move(790, 439)
  await capture('aim')
  await p.mouse.click(790, 439)
  await p.waitForFunction(() => document.querySelector('#state')?.textContent.includes('Moving'))
  await click('auto')
  await click('clearSelect')
  await click('menu')
  await click('snapshot')
  await p.waitForFunction(() => !document.querySelector('#dialog').open)
  await reload()
  await click('resume')
  await ready('#time')
  assert.equal(await text('#time'), time)
  assert.equal(await text('#pace'), 'Paused')
  await click('fleet')
  // Sample during the live battle. Any time spent waiting for complete
  // frames here cannot affect assertions about the initial muster.
  await p.keyboard.press('p')
  await ready('#meter')
  assert.match(await text('#meter'), /Paused.*in view/)
  await click('pause')
  await p.waitForFunction(() => document.querySelector('#meter')?.textContent.includes(' FPS'))
  assert.match(await text('#meter'), /[0-9.]+ FPS · [0-9.]+× actual · [0-9,]+ in view/)
  await capture('meter')
  await click('pause')
  await p.keyboard.press('p')
  await p.waitForSelector('#meter', { hidden: true })
  await capture('war')
  await click('menu')
  await click('home')
  console.log(
    'PASS jump, system switch, >14,000 simultaneous at front, camera, orders, wing, and exact saved tick',
  )
  await p.setOfflineMode(false)
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true })
  await p.setOfflineMode(true)
  await capture('mobile-home')
  await click('campaign')
  await capture('mobile-war')
  await click('scale-0')
  await click('launch')
  await battleStarted()
  await p.tap('[data-act=pause]')
  await p.tap('[data-act=system-2]')
  await capture('mobile-nidus')
  await p.tap('[data-act=map]')
  await ready('.war-map')
  await capture('mobile-map')
  await click('front-2')
  await p.waitForSelector('[data-act=system-1].active')
  await click('menu')
  await click('home')
  await p.setOfflineMode(false)
  await p.setViewport({ width: 1280, height: 720, isMobile: false, hasTouch: false })
  await p.setOfflineMode(true)
  await click('campaign')
  await click('scale-5')
  await click('launch')
  await battleStarted()
  assert.equal((await number('#fleet0')) + (await number('#fleet1')), 100000)
  await capture('mass-deploy')
  await click('contact')
  await p.waitForFunction(() => document.querySelector('[data-act=contact]')?.hidden, {
    timeout: 720000,
  })
  // Wait for the actual last arrival, even when a software GPU is slow.
  // The two relief waves entered through the gates before the first salvo.
  await select('speed', 240)
  await p.waitForFunction(
    () => {
      const count = (id) => Number(document.getElementById(id).textContent.replaceAll(',', ''))
      return count('sys1') > 110000 && count('sys1') === count('fleet0') + count('fleet1')
    },
    { timeout: 240000 },
  )
  await click('pause')
  const peak = await number('#sys1')
  assert.ok(peak > 110000, 'Expected a real mass convergence in Alpha Centauri')
  assert.equal(peak, (await number('#fleet0')) + (await number('#fleet1')))
  await capture('mass-front')
  await click('pause')
  await p.waitForFunction(
    // There are over 60,000 per side after late wings and carrier launches.
    // Let the flanking engagements develop before sampling their stations.
    () =>
      document.querySelector('#time').textContent >= '12:56:00' &&
      Number(document.querySelector('#fleet1').textContent.replaceAll(',', '')) < 60500,
    { timeout: 240000 },
  )
  await capture('mass-fire')
  await click('pause')
  const clock = await text('#time'),
    active = await number('#sys1')
  await click('fleet')
  await ready('#vectors [data-act="sector-1"]')
  await capture('mass-battlefield')
  await click('map')
  await ready('#strategic-radar')
  const battles = await p.$$eval(
    '.maplist button',
    (nodes) =>
      nodes.filter((n) =>
        [...n.querySelectorAll('span')].every(
          (el) => Number(el.textContent.replaceAll(',', '')) > 0,
        ),
      ).length,
  )
  assert.ok(battles >= 5, 'expected at least five distinct simultaneous fights, saw ' + battles)
  await capture('mass-map')
  await click('sector-1')
  await ready('#scope')
  console.log(
    'PASS ' + battles + ' separate stations with both fleets in the 100,000-ship browser run',
  )
  await click('menu')
  await click('snapshot')
  await p.waitForFunction(() => !document.querySelector('dialog').open, { timeout: 60000 })
  await reload()
  await click('resume')
  await ready('#time')
  assert.equal(await text('#time'), clock)
  assert.equal(await number('#sys1'), active)
  assert.equal(await text('#pace'), 'Paused')
  console.log(
    'PASS mobile controls and mass deployment. ' +
      peak +
      ' at the front, casualties on screen and a full-scale saved battle restored.',
  )
  assert.deepEqual(errors, [])
} catch (error) {
  await p.screenshot({ path: 'evidence/war-failure.jpg' }).catch(() => {})
  console.error(errors)
  throw error
} finally {
  server.close()
  await browser.close()
}
