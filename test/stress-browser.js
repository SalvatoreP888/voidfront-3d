// Optional high-memory check on the actual game in a fresh browser profile.
// Uses the normal wall clock and scheduler. There is no access to the war state.
import {
  p,
  server,
  browser,
  errors,
  click,
  text,
  wait,
  select,
  capture,
  battleStarted,
  assert,
  mkdir,
} from './fixture.js'

const number = async (sel) => Number((await text(sel)).replaceAll(',', ''))
const open = () => 'http://127.0.0.1:' + server.address().port + '/'
try {
  await mkdir('evidence', { recursive: true })
  p.setDefaultTimeout(1800000)
  await p.setViewport({ width: 1728, height: 972 })
  await p.goto(open())
  await p.setOfflineMode(true)
  await click('campaign')
  await click('scale-7')
  assert.equal(await text('[data-act=scale-7].active'), '250,000')
  await click('launch')
  await battleStarted()
  assert.equal((await number('#fleet0')) + (await number('#fleet1')), 250000)
  console.log('Muster', await text('#time'), '· 250,000 ships')
  await click('contact')
  await p.waitForFunction(() => document.querySelector('[data-act=contact]')?.hidden)
  console.log('First fire', await text('#time'), '·', await number('#sys1'), 'in Centauri')
  const entered = await number('#sys1')
  assert.ok(entered >= 250000)
  await select('speed', 240)
  await p.waitForFunction(() => {
    if (document.querySelector('#time').textContent < '12:56:00') return false
    document.querySelector('[data-act=pause]').click()
    return true
  })
  await p.waitForFunction(() => document.querySelector('#pace').textContent === 'Paused')
  const clock = await text('#time')
  const deployed = await number('#sys1')
  assert.ok(
    deployed > 160000 && deployed < entered,
    'Expected real battle losses at ' + clock + ' (' + deployed + ')',
  )
  assert.equal(deployed, (await number('#fleet0')) + (await number('#fleet1')))
  await capture('stress-broadside')
  await click('fleet')
  await p.waitForSelector('#vectors [data-act="sector-1"]')
  await wait(1400)
  await capture('stress-front')
  await p.keyboard.press('p')
  await p.waitForFunction(() => document.querySelector('#meter')?.textContent.includes('0 tracers'))
  console.log(clock, await text('#meter'))
  await p.keyboard.press('p')
  await click('map')
  await p.waitForSelector('#strategic-radar')
  const simultaneous = await p.$$eval(
    '.maplist button',
    (nodes) =>
      nodes.filter((n) =>
        [...n.querySelectorAll('span')].every(
          (el) => Number(el.textContent.replaceAll(',', '')) > 0,
        ),
      ).length,
  )
  assert.ok(simultaneous >= 5, 'Expected several concurrent battles before the outer wings arrive')
  await capture('stress-map')
  await click('sector-1')
  await p.waitForSelector('#scope')
  await p.keyboard.press('b')
  await p.waitForSelector('#order-chart')
  await capture('stress-orders')
  await click('close')
  await p.keyboard.press('y')
  await p.waitForSelector('#history-chart')
  await capture('stress-history')
  await click('close')
  await p.keyboard.press('l')
  await p.waitForSelector('.film-controls.stopped')
  await p.keyboard.press('x')
  await wait(480)
  await capture('stress-cinema')
  await p.keyboard.press('Escape')
  assert.equal(await text('#time'), clock)
  await click('menu')
  await click('snapshot')
  await p.waitForFunction(() => !document.querySelector('dialog').open)
  await p.setOfflineMode(false)
  await p.reload()
  await p.setOfflineMode(true)
  await click('resume')
  await p.waitForSelector('#time')
  assert.equal(await text('#pace'), 'Paused')
  assert.equal(await text('#time'), clock)
  assert.equal(await number('#sys1'), deployed)
  await click('pause')
  await p.waitForFunction((clock) => document.getElementById('time').textContent > clock, {}, clock)
  assert.deepEqual(errors, [])
  console.log(
    'PASS',
    deployed,
    'at Alpha Centauri with',
    simultaneous,
    'separate battles, fleet map, orders, cinema, timeline and exact save/load at',
    clock,
  )
} catch (error) {
  await p.screenshot({ path: 'evidence/stress-failure.jpg' }).catch(() => {})
  console.error(errors)
  throw error
} finally {
  await browser.close()
  server.close()
}
