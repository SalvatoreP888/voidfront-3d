import { mkdtemp, readFile, readdir, copyFile } from 'node:fs/promises'
import { resolve } from 'node:path'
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
  assert,
  mkdir,
} from './fixture.js'

const pixels = () =>
  p.evaluate(
    () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => {
          const canvas = document.getElementById('space')
          const gl = canvas.getContext('webgl2')
          const sample = document.createElement('canvas')
          sample.width = 120
          sample.height = 68
          const ctx = sample.getContext('2d')
          ctx.drawImage(canvas, 0, 0, 120, 68)
          const data = ctx.getImageData(0, 0, 120, 68).data
          let visible = 0
          for (let j = 0; j < data.length; j += 4) {
            if (Math.max(data[j], data[j + 1], data[j + 2]) > 44) visible++
          }
          resolve({ visible, error: gl.getError() })
        })
      }),
  )

try {
  await mkdir('evidence', { recursive: true })
  const target = await mkdtemp(resolve('evidence', 'stills-'))
  const session = await p.createCDPSession()
  await session.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: target })
  await p.setViewport({ width: 1152, height: 648 })
  await p.evaluateOnNewDocument(() => {
    localStorage.setItem(
      'vf2.prefs',
      JSON.stringify({ quality: 2, cam: 'Director', speed: 60, guides: false }),
    )
    localStorage.setItem('vf2.scale', '8192')
  })
  await p.goto('http://127.0.0.1:' + server.address().port + '/', { timeout: 65000 })
  await p.setOfflineMode(true)
  await click('campaign')
  await click('watch')
  await p.waitForSelector('#film-clock')
  await p.waitForFunction(() => document.getElementById('film-clock').textContent > '00:00:06')
  const first = await pixels()
  assert.equal(first.error, 0)
  assert.ok(first.visible > 60, 'Opening WebGL frame is black')
  await capture('cinema-sol')
  await p.keyboard.press('Space')
  await p.waitForSelector('.film-controls.stopped')
  await wait(280)
  const start = await text('#film-clock')
  await click('ramp')
  assert.equal(await text('[data-act=ramp]'), 'Steady speed')
  await wait(260)
  assert.equal(await text('#film-clock'), start)
  await p.keyboard.press('l')
  await p.waitForSelector('#time')
  assert.equal(await text('#time'), start)
  assert.equal(await p.$eval('[data-key=speed]', (el) => el.value), '60')
  await p.keyboard.press('z')
  await p.waitForSelector('[data-act=chase].active')
  assert.equal(await p.$eval('[data-act=chase]', (el) => el.title), 'Chase camera (C)')
  await capture('cinema-deck')
  await p.keyboard.press('c')
  await p.waitForSelector('[data-act=chase][title="Deck camera (C)"]')
  await p.keyboard.press('v')
  await p.waitForSelector('[data-act=director].active')
  assert.equal(await text('#time'), start)
  await select('speed', 30)
  await p.keyboard.press('h')
  await p.waitForSelector('[data-act=cinema].exit')
  assert.equal(await p.$('#film-clock'), null)
  await p.keyboard.press('Escape')
  await p.waitForSelector('#time')
  await click('contact')
  await p.waitForFunction(() => document.querySelector('[data-act=contact]')?.hidden, {
    timeout: 210000,
  })
  await p.keyboard.press('l')
  await p.waitForSelector('#film-clock')
  const atContact = await text('#film-clock')
  await p.waitForFunction(
    (clock) => document.getElementById('film-clock')?.textContent > clock,
    {
      timeout: 180000,
    },
    atContact,
  )
  await capture('cinema-front')
  const fight = await pixels()
  assert.ok(fight.visible > 14, 'No combat visible')
  assert.equal(fight.error, 0)
  await p.keyboard.press('Space')
  const still = await text('#film-clock')
  await select('filmFront', 1)
  await p.keyboard.press('x')
  await wait(480)
  await p.keyboard.press('k')
  await p.waitForFunction(() =>
    document.querySelector('#toast')?.textContent.includes('Frame saved'),
  )
  let file
  for (let i = 0; i < 120 && !file; i++) {
    file = (await readdir(target)).find((name) => name.endsWith('.png'))
    if (!file) await wait(60)
  }
  assert.ok(file, 'still image did not download')
  const data = await readFile(resolve(target, file))
  assert.equal(data.readUInt32BE(0), 0x89504e47)
  const width = data.readUInt32BE(16),
    height = data.readUInt32BE(20)
  assert.ok(width > 2800 && width / height > 2.26 && width / height < 2.36 && data.length > 120000)
  await copyFile(resolve(target, file), 'evidence/cinema-example.png')
  assert.equal(await text('#film-clock'), still, 'a cut or still changed time')
  assert.equal(await p.$eval('[data-key=filmFront]', (el) => el.value), '1')
  await p.keyboard.press('n')
  await p.waitForFunction(() => document.querySelector('[data-key=filmFront]')?.value !== '1')
  await p.keyboard.press('v')
  await p.waitForFunction(() => document.querySelector('[data-key=filmFront]')?.value === '-1')
  await p.setViewport({ width: 390, height: 844 })
  await wait(660)
  await capture('cinema-phone')
  const controls = await p.$eval('.film-controls', (el) => el.getBoundingClientRect().width)
  assert.ok(controls <= 390)
  await click('film')
  await p.waitForSelector('#time')
  assert.equal(await text('#pace'), 'Paused')
  assert.deepEqual(errors, [])
  console.log(
    'PASS cinema, independent speed, pause, front locks, cuts, clean PNG, HUD, offline High WebGL and mobile controls',
    first,
    fight,
  )
} catch (error) {
  await p.screenshot({ path: 'evidence/cinema-failure.jpg' }).catch(() => {})
  console.error(errors)
  throw error
} finally {
  await browser.close()
  server.close()
}
