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
  await p.setViewport({ width: 1366, height: 768 })
  // Only the single document may load. Exercise the game offline between navigations.
  await p.goto(process.env.GAME_URL || 'http://127.0.0.1:' + server.address().port + '/')
  await p.setOfflineMode(true)
  await p.waitForSelector('[data-act="stage"]')
  await p.evaluate(() => document.fonts.ready)
  await capture('title')
  await click('yard')
  await select('kind', 0)
  await click('brush-rail')
  await click('cell-68')
  assert.equal(await text('[data-act="cell-68"]'), '1')
  await click('saveDesign')
  await click('loadDesign')
  assert.equal(await text('[data-act="design-0"]'), 'Kite')
  await click('design-0')
  await click('trial')
  await battleStarted()
  await click('menu')
  await click('home')
  await click('studio')
  await click('customShip')
  await click('add-0')
  assert.ok((await text('#count0')).startsWith('25 ships'))
  await click('side-1')
  await select('faction', 21)
  await select('waves', 2)
  await click('saveSetup')
  await click('saveNamed')
  await click('clear')
  await click('loadSetup')
  await click('setup-0')
  assert.ok((await text('#count1')).startsWith('24 ships'))
  await capture('builder')
  console.log('PASS shipyard edits, flight trial, custom ship deployment and saved fleet')
  await click('home')
  await click('stage')
  await capture('encounter')
  await click('launch')
  await battleStarted()
  await p.keyboard.press('Space')
  assert.equal(await text('#pace'), 'Paused')
  const pausedAt = await text('#time')
  await click('orders-0')
  await select('live', 1)
  await click('flag')
  await wait(850)
  await click('systems')
  assert.equal(
    (await p.$$eval('.sysgrid i', (items) => items.filter((i) => i.textContent).length)) > 0,
    true,
  )
  await capture('inspection')
  await click('close')
  await click('move')
  await p.mouse.click(690, 350)
  await click('auto')
  await click('clearSelect')
  await click('fleet')
  await click('cinema')
  await click('cinema')
  await wait(150)
  assert.equal(await text('#time'), pausedAt)
  await click('menu')
  await click('snapshot')
  await p.setOfflineMode(false)
  await p.reload()
  await p.setOfflineMode(true)
  await click('resume')
  await p.waitForSelector('#time')
  assert.equal(await text('#time'), pausedAt)
  assert.equal(await text('#pace'), 'Paused')
  await click('pause')
  await p.waitForFunction(() => document.getElementById('time').textContent > '00:02:50', {
    timeout: 55000,
  })
  await capture('combat')
  console.log('PASS clock, orders, camera, inspector, manual commands, persistence after reload')
  await click('menu')
  await click('home')
  await click('stage')
  await click('scene-1')
  await click('launch')
  await select('speed', 120)
  await p.waitForSelector('dialog[open] [data-act="again"]', { timeout: 110000 })
  await capture('result')
  const result = await text('dialog article')
  await click('home')
  await click('records')
  await click('replay-0')
  await select('speed', 120)
  await p.waitForSelector('dialog[open] [data-act="again"]', { timeout: 110000 })
  assert.equal(await text('dialog article'), result)
  console.log('PASS after-action report and identical replay from history')
  await click('home')
  await click('stage')
  await click('scene-3')
  await click('launch')
  await battleStarted()
  await click('pause')
  await click('orders-0')
  await click('flag')
  await click('jump')
  await click('destination-14')
  // The jump charges for 120 ticks (60 mission seconds) from the order.
  // A slow renderer can delay the initial pause past the old fixed cutoff.
  const jumpStart = await text('#time')
  await click('pause')
  await p.waitForFunction(
    (start) => {
      const seconds = (clock) => clock.split(':').reduce((total, n) => total * 60 + Number(n), 0)
      return seconds(document.querySelector('#time').textContent) >= seconds(start) + 60
    },
    {},
    jumpStart,
  )
  await click('chronicle')
  assert.match(await text('dialog article'), /arrived at East 1/)
  await click('close')
  await click('menu')
  await click('home')
  await click('stage')
  await click('scene-5')
  // Capture the opening counts synchronously, before the first tick can destroy a ship.
  await click('launch')
  await p.waitForSelector('#fleet0')
  const deployed = await p.evaluate(() =>
    [0, 1].map((side) => document.getElementById('fleet' + side).textContent),
  )
  assert.deepEqual(deployed, ['512', '512'])
  await battleStarted()
  await click('fleet')
  await p.waitForFunction(
    () =>
      Number(document.getElementById('fleet0').textContent) < 512 &&
      Number(document.getElementById('fleet1').textContent) < 512,
  )
  await click('pause')
  await capture('armada')
  await click('menu')
  await click('home')
  console.log('PASS Conquest transfer and 1,024-ship browser deployment')
  await p.setOfflineMode(false)
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true })
  await p.setOfflineMode(true)
  await capture('phone')
  await p.tap('[data-act="stage"]')
  await click('scene-0')
  await capture('phone-stage')
  await p.tap('[data-act="launch"]')
  await battleStarted()
  await p.tap('[data-act="pause"]')
  await capture('phone-battle')
  assert.equal(await text('#pace'), 'Paused')
  await click('menu')
  await click('home')
  for (const width of [320, 390, 768, 1024]) {
    await p.setViewport({ width, height: 844, isMobile: true, hasTouch: true })
    for (const name of ['yard', 'studio', 'stage']) {
      await click(name)
      await capture(name + '-' + width)
      await click('home')
    }
  }
  assert.deepEqual(errors, [])
  console.log('PASS touch launch, pause, narrow screens and no browser errors')
} catch (e) {
  await p.screenshot({ path: 'evidence/failure.jpg' }).catch(() => {})
  console.error(errors)
  throw e
} finally {
  server.close()
  await browser.close()
}
