import { readFile, mkdtemp, readdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { inspectModel } from '../src/model-format.js'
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
  const downloads = await mkdtemp(resolve('evidence', 'exports-'))
  const session = await p.createCDPSession()
  await session.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads })
  await p.setViewport({ width: 1366, height: 850 })
  await p.goto('http://127.0.0.1:' + server.address().port + '/')
  await p.setOfflineMode(true)
  await click('yard')
  await click('workshop')
  await p.waitForSelector('#deck')
  await capture('editor')
  const viewport = await p.$eval('#deck', (e) => {
    const rect = e.getBoundingClientRect()
    return { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.5 }
  })
  const initial = await text('#spec')
  await select('module', 0)
  await p.mouse.click(viewport.x - 78, viewport.y)
  assert.notEqual(await text('#spec'), initial)
  await click('deckUndo')
  assert.equal(await text('#spec'), initial)
  await p.mouse.move(viewport.x, viewport.y)
  await p.mouse.down()
  await p.mouse.move(viewport.x + 134, viewport.y - 53, { steps: 6 })
  await p.mouse.up()
  await click('deckPlus')
  await capture('editor-rotated')
  await click('deckExport')
  let file
  for (let i = 0; i < 100 && !file; i++) {
    await wait(115)
    file = (await readdir(downloads)).find((name) => name.endsWith('.glb'))
  }
  assert.ok(file, 'The game should download a GLB')
  const path = resolve(downloads, file)
  const doc = inspectModel(await readFile(path))
  assert.ok(doc.meshes.length > 5)
  await click('deckApply')
  await p.waitForFunction(() => !document.querySelector('dialog').open)
  assert.equal(await p.$eval('[data-key=hullStyle]', (el) => el.value), '1')
  await capture('editor-applied')
  await click('saveDesign')
  const design = await p.evaluate(() => JSON.parse(localStorage.getItem('vf2.designs'))[0])
  assert.equal(design.modular, true)
  await click('trial')
  await battleStarted()
  await click('pause')
  await click('orders-0')
  await click('flag')
  await wait(1600)
  await capture('modular-trial')
  await click('systems')
  await click('cutaway')
  await capture('cutaway')
  assert.ok(
    await p.$eval('#deck', (el) => {
      const rgba = el.getContext('2d').getImageData(0, 0, el.width, el.height).data
      let visible = 0
      for (let j = 3; j < rgba.length; j += 4) if (rgba[j]) visible++
      return visible > 5000
    }),
    'The component cutaway should render visible geometry',
  )
  assert.equal(await text('#spec'), initial)
  await click('deckBack')
  await p.waitForSelector('.sysgrid')
  await click('close')
  await click('menu')
  await click('home')
  await click('assets')
  await p.waitForSelector('#hangar')
  const slots = await text('[data-key=asset-slot]')
  assert.match(slots, /Kite · Terran Fighter/)
  assert.match(slots, /Strix · Terran Bomber/)
  assert.match(slots, /Sovereign · Terran Flagship/)
  assert.match(slots, /Matriarch · Xenohive Flagship/)
  await (await p.$('#replacement')).uploadFile(path)
  await p.waitForSelector('[data-act=assets-reset]')
  assert.equal(await text('.fileinfo strong'), file)
  await capture('reimport')
  await click('assets-reset')
  await p.waitForFunction(() => !document.querySelector('[data-act=assets-reset]'))
  await click('close')
  await p.setOfflineMode(false)
  await p.setViewport({ width: 320, height: 620, isMobile: true, hasTouch: true })
  await p.setOfflineMode(true)
  await click('yard')
  await click('workshop')
  await p.waitForSelector('#deck')
  await capture('editor-phone')
  assert.ok(await p.$eval('dialog', (el) => el.scrollWidth <= el.clientWidth + 1))
  assert.deepEqual(errors, [])
  console.log(
    'PASS 3D fitting, undo, camera, portable GLB export, modular trial, systems cutaway, reimport and mobile layout',
  )
} catch (e) {
  await p.screenshot({ path: 'evidence/workshop-failure.jpg' }).catch(() => {})
  console.error(errors)
  throw e
} finally {
  server.close()
  await browser.close()
}
