import {
  p,
  server,
  browser,
  errors,
  click,
  text,
  wait,
  capture,
  battleStarted,
  assert,
  mkdir,
} from './fixture.js'

const ready = (sel) => p.waitForSelector(sel, { visible: true })
const plot = (k) => p.click('[data-plot="' + k + '"]')
const seek = (k) => p.click('[data-seek="' + k + '"]')
const set = (s, x) =>
  p.$eval(
    s,
    (el, n) => {
      el.value = n
      el.dispatchEvent(new Event('input', { bubbles: true }))
    },
    x,
  )
async function fits(sel) {
  const dims = await p.$eval(sel, (node) => [node.clientWidth, node.scrollWidth])
  assert.ok(dims[1] <= dims[0] + 1, sel + ' overflow ' + dims)
}

try {
  await mkdir('evidence', { recursive: true })
  await p.setViewport({ width: 1366, height: 768 })
  await p.goto('http://127.0.0.1:' + server.address().port + '/', { timeout: 65000 })
  await p.setOfflineMode(true)
  await click('campaign')
  await click('scale-0')
  await click('launch')
  await battleStarted()
  await p.keyboard.press('Space')
  await p.keyboard.press('b')
  await ready('#order-chart')
  await fits('#dialog')
  assert.equal(await p.$eval('#departure', (el) => el.value), '0')
  await plot('side1')
  assert.equal(await p.$eval('#departure', (el) => el.value), '2')
  await plot('side0')
  await p.select('#arrival', '2')
  assert.match(await text('.supply-warning'), /Secure Concord first/)
  await p.select('#arrival', '7')
  assert.equal(await p.$('.supply-warning'), null)
  await p.select('#flight-path', '1')
  await p.select('#hold-post', '1')
  await set('#wing-count', 3)
  assert.equal(await text('#order-size'), '3 wings')
  const size = Number(await text('[data-result=sent]'))
  assert.ok(size > 0)
  await capture('order-plan')
  await plot('watch')
  // Resume immediately after sending, before another paint can clear
  // the dialog's focused button. A repeat order would spend three more wings.
  await p.keyboard.press('Space')
  await p.waitForFunction(() => document.querySelector('#pace')?.textContent !== 'Paused')
  await p.keyboard.press('Space')
  await ready('[data-act=chase].active')
  assert.equal(await text('#pace'), 'Paused')
  await click('plan')
  await ready('[data-plot=track1]')
  assert.equal(await text('#orders-count'), '1')
  assert.match(await text('.movements'), /West Gate → Haven/)
  await capture('order-track')
  await p.setViewport({ width: 375, height: 812 })
  await wait(240)
  await fits('#dialog')
  await capture('order-phone')
  await p.setViewport({ width: 320, height: 640 })
  await wait(210)
  await fits('#dialog')
  await click('close')
  await fits('.systembar')
  await p.setViewport({ width: 1366, height: 768 })
  await click('contact')
  await p.waitForFunction(() => document.querySelector('[data-act=contact]')?.hidden, {
    timeout: 180000,
  })
  await p.waitForSelector('#scope')
  await p.waitForFunction(
    () => document.querySelector('#scope strong')?.textContent === 'Concord',
    { timeout: 90000 },
  )
  await p.keyboard.press('Space')
  await p.setViewport({ width: 1280, height: 720 })
  await p.keyboard.press('b')
  await ready('#arrival')
  const origin = await p.$eval(
    '#departure',
    (el) => [...el.options].find((o) => o.value !== '1' && !o.disabled)?.value,
  )
  assert.ok(origin)
  await p.select('#departure', origin)
  await p.select('#arrival', '1')
  assert.match(await text('#destination-note'), /Line pressure · Blue \d+% \/ Orange \d+%/)
  const visible = await p.$eval(
    '#dialog',
    (dialog) => dialog.scrollHeight <= dialog.clientHeight + 1,
  )
  assert.ok(visible, 'Dispatch preview and both actions should fit without scrolling')
  await capture('order-pressure')
  await click('close')
  await p.setViewport({ width: 1366, height: 768 })
  await p.keyboard.press('y')
  await ready('#history-chart')
  await fits('#dialog')
  assert.ok((await text('.event-scroll')).includes('West Gate → Haven'))
  await p.click('.event-scroll button')
  await set('.scrub', 21)
  assert.equal(await text('#clock-read'), '00:10:30 · Review')
  await capture('order-history')
  await p.setViewport({ width: 375, height: 812 })
  await wait(180)
  await fits('#dialog')
  await capture('order-history-phone')
  await p.setViewport({ width: 1366, height: 768 })
  await seek('watch')
  await ready('#film-clock')
  await p.waitForFunction(() => document.querySelector('#film-clock')?.textContent > '00:10:31')
  await p.keyboard.press('Space')
  await click('chronicle')
  await ready('#history-chart')
  assert.ok(await p.$eval('.scrub', (el) => Number(el.max) >= 28))
  await set('.scrub', 15)
  await seek('branch')
  await ready('#time')
  assert.equal(await text('#pace'), 'Paused')
  assert.equal(await text('#time'), '00:07:30')
  await ready('[data-act=fleet].active')
  await click('plan')
  await ready('[data-plot=free1]')
  await plot('free1')
  assert.equal(await text('#orders-count'), '0')
  assert.match(await text('.dispatch-report'), /West Gate → Haven[\s\S]+Released · 00:07:30/)
  await click('close')
  await click('chronicle')
  assert.ok((await text('.event-scroll')).includes('returned to fleet command'))
  await p.keyboard.press('y')
  await wait(200)
  assert.equal(await p.$('dialog[open]'), null)
  assert.deepEqual(errors, [])
  console.log(
    'PASS dispatch, lead chase, live map, offline timeline, command replay, branching, release and mobile layout',
  )
} catch (error) {
  await p.screenshot({ path: 'evidence/order-failure.jpg' }).catch(() => {})
  console.error(errors)
  throw error
} finally {
  await browser.close()
  server.close()
}
