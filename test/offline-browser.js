// Mirror a browser's offline document cache. Supply only the packaged HTML on
// navigation. Chromium is offline before loading the game, including on reload.
import { readFile } from 'node:fs/promises'
import { p, browser, server, errors, assert, click, text, battleStarted, mkdir } from './fixture.js'

const html = await readFile(process.env.GAME_FILE || 'dist/Voidfront-2.html')
const remote = []
let documents = 0
try {
  await mkdir('evidence', { recursive: true })
  const url = 'http://127.0.0.1:' + server.address().port + '/Voidfront-2.html'
  server.close()
  await p.setRequestInterception(true)
  p.on('request', (req) => {
    if (req.isNavigationRequest() && req.url() === url) {
      documents++
      return req.respond({ status: 200, contentType: 'text/html; charset=UTF-8', body: html })
    }
    if (/^https?:/.test(req.url())) {
      remote.push(req.url())
      return req.abort()
    }
    return req.continue()
  })
  await p.setViewport({ width: 1280, height: 720 })
  await p.setOfflineMode(true)
  await p.goto(url, { waitUntil: 'load', timeout: 70000 })
  await click('campaign')
  await click('launch')
  await battleStarted()
  await p.keyboard.press('p')
  await p.waitForFunction(() => document.querySelector('#meter')?.textContent.includes(' FPS'))
  console.log('Offline launch', await text('#meter'))
  await click('pause')
  const clock = await text('#time')
  const strength = [await text('#fleet0'), await text('#fleet1')]
  await click('menu')
  await click('snapshot')
  await p.waitForFunction(() => !document.querySelector('dialog').open)
  await p.reload({ waitUntil: 'load', timeout: 70000 })
  await click('resume')
  await p.waitForSelector('#time')
  assert.equal(await text('#time'), clock)
  assert.equal(await text('#pace'), 'Paused')
  assert.deepEqual([await text('#fleet0'), await text('#fleet1')], strength)
  await p.waitForSelector('#meter', { visible: true })
  // Stay in the Director close-up through hull breaches. A missing ship-local
  // axis in the damage wake used to halt rendering at the first close pass.
  await click('contact')
  await p.waitForFunction(() => document.querySelector('[data-act=contact]').hidden, {
    timeout: 210000,
  })
  const strengthAtContact = await p.evaluate(() =>
    ['fleet0', 'fleet1'].reduce(
      (total, id) => total + Number(document.getElementById(id).textContent.replaceAll(',', '')),
      0,
    ),
  )
  await p.waitForFunction(
    (peak) => {
      const count = (id) => Number(document.getElementById(id).textContent.replaceAll(',', ''))
      return count('fleet0') + count('fleet1') < peak - 350
    },
    { timeout: 240000 },
    strengthAtContact,
  )
  await click('pause')
  await p.screenshot({ path: 'evidence/offline-combat.jpg', quality: 94 })
  assert.equal(documents, 2)
  assert.deepEqual(remote, [])
  assert.deepEqual(errors, [])
  console.log(
    'PASS offline HTML, WebGL 2, performance meter, save, reload and hull damage with no external requests',
  )
} catch (error) {
  await p.screenshot({ path: 'evidence/offline-failure.jpg' }).catch(() => {})
  console.error(errors)
  throw error
} finally {
  await browser.close()
}
