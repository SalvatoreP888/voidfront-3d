import {
  p,
  server,
  browser,
  errors,
  text,
  wait,
  capture,
  battleStarted,
  assert,
  mkdir,
} from './fixture.js'

const ready = (sel) => p.waitForSelector(sel, { visible: true })
const tap = async (action) => {
  const selector = '[data-act="' + action + '"]'
  const el = await ready(
    (await p.$('dialog[open] ' + selector)) ? 'dialog[open] ' + selector : selector,
  )
  await el.tap()
}
const soft = !!process.env.NO_WEBGL
const mode = soft ? 'software' : 'touch'
async function snapshot(label) {
  const covered = await p.evaluate(() => {
    const controls = [
      ...document.querySelectorAll(
        '.bar > *, .zoom button,.systembar button,#territory button,#selection button,#observer button',
      ),
    ]
    return controls
      .filter((el) => {
        const { x, y, width, height } = el.getBoundingClientRect()
        if (!width || !height) return false
        return !el.contains(document.elementFromPoint(x + width * 0.5, y + height * 0.5))
      })
      .map((el) => el.dataset.act || el.dataset.key)
  })
  assert.deepEqual(covered, [], label + ' covered controls')
  await capture(mode + '-' + label)
  if (!soft) return
  const light = await p.$eval('#space', (canvas) => {
    const { width, height } = canvas
    const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data
    let visible = 0,
      bright = 0
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 2] > 48) visible++
      if (pixels[i] + pixels[i + 1] + pixels[i + 2] > 414) bright++
    }
    return { visible, bright }
  })
  assert.ok(
    light.visible > 500 && light.bright > 10,
    label + ' scene missing ' + JSON.stringify(light),
  )
}
try {
  await mkdir('evidence', { recursive: true })
  await p.setViewport({
    width: 393,
    height: 852,
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  })
  await p.goto('http://127.0.0.1:' + server.address().port + '/', { timeout: 65000 })
  await p.setOfflineMode(true)
  await tap('campaign')
  await tap('launch')
  await battleStarted()
  await snapshot('sol')
  await tap('contact')
  await p.waitForFunction(() => document.querySelector('#time')?.textContent >= '00:51:00', {
    timeout: 100000,
  })
  await tap('pause')
  await p.waitForFunction(() => document.querySelector('#pace')?.textContent === 'Paused')
  const stopped = await text('#time')
  await snapshot('battle')
  await tap('orders-0')
  await tap('flag')
  await ready('#state')
  await wait(550)
  assert.match(await text('#state'), /Hull/)
  await snapshot('flag')
  await p.setViewport({
    width: 320,
    height: 640,
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  })
  await wait(350)
  await snapshot('compact')
  await p.setViewport({
    width: 844,
    height: 390,
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  })
  await wait(350)
  await snapshot('landscape')
  await p.setViewport({
    width: 393,
    height: 852,
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  })
  await wait(350)
  await tap('wing')
  assert.match(await text('#selection'), /selected/)
  await tap('hold')
  await p.waitForFunction(() => document.querySelector('#state')?.textContent.includes('Holding'))
  await tap('auto')
  await tap('clearSelect')
  const touch = await p.touchscreen.touchStart(140, 410)
  await touch.move(185, 426)
  await touch.move(244, 490)
  await touch.end()
  const left = await p.touchscreen.touchStart(138, 414)
  const right = await p.touchscreen.touchStart(237, 414)
  await left.move(96, 414)
  await right.move(292, 414)
  await right.end()
  await left.end()
  await wait(280)
  assert.equal(await text('#selection'), '')
  assert.equal(await text('#time'), stopped)
  await snapshot('orbit')
  // Rotate an open chart. The hit targets must move with the picture.
  const rotate = (width, height) =>
    p.setViewport({ width, height, deviceScaleFactor: 1, isMobile: true, hasTouch: true })
  await rotate(844, 390)
  await tap('map')
  await ready('#strategic-radar')
  await p.waitForFunction(() => document.querySelector('#strategic-radar')?.width > 400)
  await rotate(393, 852)
  await p.waitForFunction(() => {
    const c = document.querySelector('#strategic-radar')
    return c.clientWidth < 390 && Math.abs(c.clientWidth * 1.5 - c.width) < 2
  })
  await capture(mode + '-war-map')
  const plan = await p.$eval('.planning [data-act=plan]', (el) => el.getBoundingClientRect().bottom)
  assert.ok(plan < 852)
  await p.tap('#strategic-radar')
  await p.waitForFunction(
    () =>
      !document.querySelector('dialog[open]') &&
      document.querySelector('#scope strong')?.textContent === 'Concord',
  )
  assert.equal(await text('#time'), stopped)
  await tap('cycle')
  await tap('plan')
  await ready('#order-chart')
  await p.tap('[data-plot=watch]')
  await ready('[data-act=chase].active')
  await tap('plan')
  await ready('[data-plot=free1]')
  await p.tap('[data-plot=free1]')
  await ready('.dispatch-report')
  assert.match(await text('.dispatch-report'), /Released/)
  await capture(mode + '-orders')
  await tap('close')
  assert.equal(await text('#time'), stopped)
  await tap('pause')
  await p.waitForFunction((t) => document.querySelector('#time')?.textContent > t, {}, stopped)
  assert.deepEqual(errors, [])
  console.log(
    'PASS ' +
      mode +
      ' war, flagship and wing orders, drag, pinch, rotating the map, dispatch, recall and resume',
  )
} catch (e) {
  console.error(errors)
  await p.screenshot({ path: 'evidence/' + mode + '-failure.jpg' }).catch(() => {})
  throw e
} finally {
  await browser.close()
  server.close()
}
