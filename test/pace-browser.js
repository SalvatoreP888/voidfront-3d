// Simulate a slow display at first fire. Drive only the animation clock and
// the player's controls. Count elapsed mission time via the visible HUD.
import { p, server, browser, errors, assert } from './fixture.js'

try {
  await p.setViewport({ width: 960, height: 540 })
  await p.evaluateOnNewDocument(() => {
    const queue = new Map()
    let next = 0,
      timestamp = 1000,
      work = 0
    window.requestAnimationFrame = (fn) => {
      queue.set(++next, fn)
      return next
    }
    window.cancelAnimationFrame = (id) => queue.delete(id)
    window.advanceFrame = (dt) => {
      timestamp += dt
      const callbacks = Array.from(queue.values())
      queue.clear()
      for (const fire of callbacks) fire(timestamp)
      if (!callbacks.length) throw Error('No frame to display')
    }
    // While the display is stalled, force the game to yield after each
    // block of ships even on a fast CPU. Keep animation time independent.
    performance.now = () => timestamp + work
    window.forceYields = () => {
      performance.now = () => timestamp + (work += 60)
    }
    window.act = (id) => document.querySelector('[data-act="' + id + '"]').click()
  })
  await p.goto('http://127.0.0.1:' + server.address().port + '/', { timeout: 90000 })
  await p.setOfflineMode(true)
  await p.evaluate(() => {
    window.act('campaign')
    window.act('scale-4')
    window.act('launch')
  })
  await p.waitForFunction(
    () => document.querySelector('#time') && !document.body.classList.contains('loading'),
    { polling: 50, timeout: 90000 },
  )
  const observed = await p.evaluate(async () => {
    const { act, advanceFrame } = window
    const clock = () =>
      document
        .getElementById('time')
        .textContent.split(':')
        .reduce((n, x) => n * 60 + Number(x), 0)
    const drain = () =>
      new Promise((resolve) => {
        const loop = new MessageChannel()
        let jobs = 0
        loop.port1.onmessage = () => {
          if (++jobs < 50) return loop.port2.postMessage(0)
          loop.port1.close()
          loop.port2.close()
          resolve()
        }
        loop.port2.postMessage(0)
      })
    const rate = (n) => {
      const el = document.querySelector('[data-key=speed]')
      el.value = String(n)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }
    act('contact')
    advanceFrame(0)
    if (!document.querySelector('[data-act=contact]').hidden) throw Error('First fire missing')
    const start = clock()
    window.forceYields()
    advanceFrame(211)
    await drain()
    // Pausing repaints the HUD without allowing a second animation frame.
    act('pause')
    const stepped = clock()
    advanceFrame(211)
    await drain()
    const frozen = clock()
    rate(240)
    act('pause')
    // Interrupt a partially integrated tick with an immediate pause.
    advanceFrame(200)
    act('pause')
    const interrupt = clock()
    await drain()
    advanceFrame(220)
    const held = clock()
    rate(1)
    act('pause')
    advanceFrame(100)
    await drain()
    act('pause')
    return { start, stepped, frozen, interrupt, held, slow: clock() }
  })
  console.log('Mission seconds', observed)
  const { start, stepped, frozen, interrupt, held, slow } = observed
  assert.ok(start > 2400)
  assert.equal(stepped - start, 6, '30× for 211 ms should complete four ticks')
  assert.equal(frozen, stepped)
  assert.ok(interrupt - stepped >= 1 && interrupt - stepped <= 2, 'finish the current tick only')
  assert.equal(held, interrupt)
  assert.equal(slow, held, 'queued fast-forward work survived a pause and rate change')
  assert.deepEqual(errors, [])
  console.log('PASS slow frames, flight jobs between frames, interrupt, pause and rate changes')
} finally {
  await browser.close()
  server.close()
}
