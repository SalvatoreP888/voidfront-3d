import {
  p,
  server,
  browser,
  errors,
  click,
  select,
  text,
  wait,
  capture,
  battleStarted,
  assert,
  mkdir,
} from './fixture.js'

const ready = (sel) => p.waitForSelector(sel, { visible: true })
const watching = async (name) => {
  await p.waitForFunction(
    (name) =>
      !document.querySelector('dialog[open]') &&
      document.querySelector('#observer strong')?.textContent.startsWith(name),
    {},
    name,
  )
  return text('#observer strong')
}
async function checkRegister(width) {
  await ready('.register')
  const dims = await p.evaluate(() => {
    const dialog = document.querySelector('dialog[open]')
    const rows = [...dialog.querySelectorAll('.register button')]
    return [
      dialog.scrollWidth - dialog.clientWidth,
      rows.filter((row) => row.scrollWidth > row.clientWidth + 1).length,
    ]
  })
  assert.ok(dims[0] <= 1 && !dims[1], 'Register overflow at ' + width + 'px ' + dims)
  await capture('registry-' + width)
}

try {
  await mkdir('evidence', { recursive: true })
  await p.setViewport({ width: 1366, height: 768 })
  await p.goto('http://127.0.0.1:' + server.address().port + '/', { timeout: 65000 })
  await p.setOfflineMode(true)
  await click('campaign')
  await click('scale-2')
  assert.match(await text('.scale p'), /12,286 fighters · 10 flagships/)
  await select('fleetMix0', 1)
  await select('fleetMix1', 2)
  await click('scale-1')
  assert.match(await text('.scale p'), /6,640 fighters · 10 flagships/)
  assert.match(await text('.scale p'), /118 carriers · 64 battleships/)
  await select('fleetMix0', 3)
  await select('fleetMix1', 3)
  await click('scale-2')
  assert.match(await text('.scale p'), /98 carriers · 818 battleships/)
  await select('fleetMix0', 0)
  await select('fleetMix1', 0)
  assert.match(await text('.scale p'), /12,286 fighters · 10 flagships/)
  await click('launch')
  await battleStarted()
  await p.keyboard.press('Space')
  await ready('#observer')
  const clock = await text('#time')
  await click('ships')
  await ready('.register')
  assert.equal((await p.$$('.register-classes button')).length, 20)
  assert.equal((await p.$$('.flag-roll button')).length, 10)
  await p.waitForFunction(() =>
    [...document.querySelectorAll('.register canvas')].every((canvas) => {
      const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
      for (let i = 0; i < pixels.length; i += 4)
        if (pixels[i] + pixels[i + 1] + pixels[i + 2] > 190) return true
      return false
    }),
  )
  await checkRegister(1366)
  await p.click('#compare-hulls')
  await ready('.plate canvas')
  assert.match(await text('.ratio'), /Sovereign is 1[5-9][0-9](\.[0-9])?× as long as Kite/)
  const canvas = '.plate canvas'
  const countInk = () =>
    p.$eval(canvas, (c) => {
      const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
      let count = 0
      for (let i = 3; i < data.length; i += 4) if (data[i] > 160) count++
      return count
    })
  assert.ok((await countInk()) > 400)
  await capture('registry-scale')
  await p.click('[data-angle=Top]')
  const before = await countInk()
  const box = await (await p.$(canvas)).boundingBox()
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await p.mouse.down()
  await p.mouse.move(box.x + box.width * 0.62, box.y + box.height * 0.94, { steps: 4 })
  await p.mouse.up()
  await wait(150)
  assert.notEqual(await countInk(), before)
  await p.select('[aria-label="Ship 1"]', '17')
  await p.click('[data-angle=Quarter]')
  assert.match(await text('.ratio'), /Matriarch/)
  await capture('registry-command')
  await p.click('#return-roster')
  await ready('.register')
  await p.click('.register section:nth-child(2) .register-classes button')
  assert.match(await watching('Wisp'), / · [1-8] in flight$/)
  await p.keyboard.press('i')
  assert.match(await watching('Kite'), / · [1-8] in flight$/)
  await capture('camera-flight')
  const size = await p.$$eval('#flight-select b', (nodes) => nodes.length)
  assert.ok(size >= 7 && size <= 8)
  assert.equal((await p.$$('#flight-select .leader')).length, 1)
  await click('flight')
  assert.match(await text('#selection strong'), new RegExp(size + ' selected'))
  await click('hold')
  await p.waitForFunction(() => /Hold/i.test(document.getElementById('state').textContent))
  await click('auto')
  await click('follow')
  await capture('flight-orders')
  await click('clearSelect')
  // Orbit, chase and deck must all ride the same formation.
  for (const k of ['c', 'z', 'c']) {
    await p.keyboard.press(k)
    assert.equal(await watching('Kite'), 'Kite · ' + size + ' in flight')
  }
  await p.keyboard.down('Shift')
  await p.keyboard.press('i')
  await p.keyboard.up('Shift')
  await ready('#selection strong')
  assert.match(await text('#selection strong'), new RegExp(size + ' selected'))
  await click('clearSelect')
  await p.keyboard.press('u')
  await watching('Sovereign')
  await click('flagships')
  await watching('Matriarch')
  await capture('camera-flag')
  await p.keyboard.press('4')
  await ready('.flag-roll')
  await p.click('.flag-roll button:nth-child(2)')
  await watching('Resolute')
  await p.keyboard.press('z')
  await watching('Resolute')
  await p.keyboard.press('c')
  await watching('Resolute')
  assert.equal(await text('#time'), clock)
  await p.keyboard.press('v')
  await ready('[data-act=director].active')
  for (const [width, height] of [
    [852, 393],
    [393, 852],
    [320, 568],
  ]) {
    await p.setViewport({ width, height })
    await wait(150)
    await click('menu')
    await click('ships')
    await checkRegister(width)
    await p.click('#compare-hulls')
    await ready('.plate canvas')
    assert.ok(
      await p.$eval('dialog', (el) => el.scrollWidth <= el.clientWidth + 1),
      'Scale overflow at ' + width,
    )
    await capture('scale-' + width)
    await p.keyboard.press('Escape')
    await p.waitForSelector('dialog[open]', { hidden: true })
  }
  assert.equal(await text('#time'), clock)
  assert.deepEqual(errors, [])
  console.log(
    'PASS both fleets, 20 models, 10 command ships, flight orders, cockpit and flagship cameras, narrow screens',
  )
} finally {
  await browser.close()
  server.close()
}
