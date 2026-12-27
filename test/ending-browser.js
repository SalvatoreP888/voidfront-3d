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

try {
  await mkdir('evidence', { recursive: true })
  await p.setViewport({ width: 1216, height: 684 })
  await p.goto('http://127.0.0.1:' + server.address().port + '/', { timeout: 65000 })
  await p.setOfflineMode(true)
  await click('campaign')
  await click('scale-0')
  await click('launch')
  await battleStarted()
  await click('contact')
  await p.waitForFunction(() => document.querySelector('[data-act=contact]')?.hidden, {
    timeout: 210000,
  })
  await select('speed', 240)
  // Run the real seeded war. The final thrust now reaches the opposing
  // gate after 23 mission hours. Leave time to switch to the closing orbit.
  await p.waitForFunction(() => document.querySelector('#time')?.textContent >= '23:04:00', {
    timeout: 3600000,
  })
  await p.keyboard.press('l')
  await p.waitForSelector('#film-clock')
  await p.waitForSelector('#outcome', { timeout: 90000 })
  assert.match(await text('#outcome'), /Terran Aegis victory/)
  assert.match(await text('.closing-label'), /23:11:00/)
  assert.ok(await text('.epilogue aside'))
  await wait(2200)
  await capture('closing-shot')
  await p.setViewport({ width: 390, height: 844 })
  await wait(520)
  await capture('closing-phone')
  assert.ok(await p.$eval('#dialog', (el) => el.scrollWidth <= el.clientWidth + 1))
  await p.keyboard.press('Escape')
  await p.waitForSelector('[data-act=again]')
  assert.match(await text('#dialog'), /All three Centauri strongholds held/)
  await click('timeline')
  await p.waitForSelector('#history-chart')
  assert.ok(await p.$eval('[data-seek=watch]', (el) => !el.disabled))
  for (const kind of ['Strike', 'Loss']) {
    await p.click(`[data-camera=${kind}]`)
    assert.match(await text('[data-seek=watch]'), new RegExp('Watch ' + kind.toLowerCase()))
    assert.match(await text('.chart-actions p'), /Replay .* from [0-2][0-9]:/)
    assert.ok(await p.$eval('#history-focus', (el) => +el.value >= 0))
  }
  await p.$eval('.scrub', (el) => {
    el.value = el.max
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  assert.match(await text('[data-seek=watch]'), /Watch from here/)
  assert.ok(await p.$eval('[data-seek=watch]', (el) => el.disabled))
  await p.keyboard.press('Escape')
  await p.waitForSelector('[data-act=again]')
  await click('timeline')
  await p.$eval('.scrub', (el) => {
    el.value = Number(el.max) - 2
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await p.click('[data-seek=watch]')
  await p.waitForSelector('#film-clock', { timeout: 180000 })
  await p.waitForSelector('#outcome', { timeout: 180000 })
  assert.match(await text('#outcome'), /Terran Aegis victory/)
  // Observe the actual first displayed frame. Waiting for another round trip
  // through the software renderer can miss the entire departure.
  await p.evaluate(() => {
    const observer = new MutationObserver(() => {
      const clock = document.querySelector('#film-clock')?.textContent
      if (!clock) return
      window.rewatchStart = clock
      observer.disconnect()
    })
    observer.observe(document.querySelector('#app'), { childList: true, subtree: true })
  })
  await click('rewatch')
  await p.waitForFunction(() => !!window.rewatchStart)
  assert.equal(await p.evaluate(() => window.rewatchStart), '00:00:00')
  await p.waitForFunction(() => document.querySelector('#film-clock')?.textContent > '00:00:00')
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('vf2.history')).length), 1)
  assert.deepEqual(errors, [])
  console.log(
    'PASS cinematic close, mobile layout, after-action timeline, replay and single saved history entry',
  )
} catch (error) {
  await p.screenshot({ path: 'evidence/ending-failure.jpg' }).catch(() => {})
  console.error(errors)
  throw error
} finally {
  await browser.close()
  server.close()
}
