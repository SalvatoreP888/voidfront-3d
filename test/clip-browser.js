import { mkdtemp, readFile, readdir, copyFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { p, browser, errors, server, mkdir, wait, assert, click, capture } from './fixture.js'

const press = async () => {
  await p.keyboard.down('Shift')
  await p.keyboard.press('r')
  await p.keyboard.up('Shift')
}
const recording = '[data-act=clip][aria-pressed=true]'
const stopped = '[data-act=clip][aria-pressed=false]'
try {
  await mkdir('evidence', { recursive: true })
  const target = await mkdtemp(resolve('evidence', 'clips-'))
  const session = await p.createCDPSession()
  await session.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: target })
  const saved = async (index) => {
    await p.waitForSelector(stopped)
    for (let i = 0; i < 150; i++) {
      const files = (await readdir(target)).filter((f) => f.endsWith('.webm')).sort()
      if (files[index]) return resolve(target, files[index])
      await wait(100)
    }
    throw Error('Missing recording ' + index)
  }
  await p.setViewport({ width: 960, height: 540 })
  await p.goto('http://127.0.0.1:' + server.address().port + '/', { timeout: 65000 })
  await p.setOfflineMode(true)
  await click('campaign')
  await click('scale-0')
  await click('watch')
  await p.waitForSelector(stopped)
  await p.keyboard.press('Space')
  await p.waitForSelector('.film-controls.stopped')
  await click('clip')
  await p.waitForSelector(recording)
  await p.waitForSelector('.film-controls:not(.stopped)')
  await wait(750)
  await p.mouse.move(400, 260)
  await capture('clip-recording')
  await p.keyboard.press('z')
  await wait(1900)
  await press()
  const file = await saved(0)
  const bytes = await readFile(file)
  assert.ok(bytes.length > 12000)
  assert.ok(bytes.includes('A_OPUS') && bytes.includes('V_VP8'))
  await copyFile(file, 'evidence/recorded.webm')
  await p.keyboard.press('Space')
  await p.waitForSelector('.film-controls.stopped')
  await p.waitForSelector('[data-act=saveClip]', { visible: true })
  const result = await p.evaluate(async (data) => {
    const video = document.createElement('video')
    video.muted = true
    video.src = 'data:video/webm;base64,' + data
    const first = new Promise((resolve) => video.requestVideoFrameCallback(resolve))
    await video.play()
    await first
    const check = document.createElement('canvas')
    check.width = 120
    check.height = 64
    const ctx = check.getContext('2d')
    ctx.drawImage(video, 0, 0, 120, 64)
    const pixels = ctx.getImageData(0, 0, 120, 64).data
    let lit = 0
    for (let k = 0; k < pixels.length; k += 4)
      if (Math.max(pixels[k], pixels[k + 1], pixels[k + 2]) > 47) lit++
    video.pause()
    return [video.videoWidth, video.videoHeight, lit]
  }, bytes.toString('base64'))
  assert.equal(result[0], 960)
  assert.ok(result[1] >= 410 && result[1] <= 425 && result[2] > 30, 'Unexpected picture ' + result)
  await click('sound')
  await press()
  await p.waitForSelector(recording)
  await wait(1450)
  await p.keyboard.press('Space')
  const silent = await readFile(await saved(1))
  assert.ok(silent.length > 4000 && silent.includes('V_VP8') && !silent.includes('A_OPUS'))
  assert.deepEqual(errors, [])
  console.log(
    'PASS offline clean clip with stereo sound, playback, mute and auto-save on pause',
    ...result,
  )
} catch (error) {
  await p.screenshot({ path: 'evidence/clip-failure.jpg' }).catch(() => {})
  console.error(errors)
  throw error
} finally {
  await browser.close()
  server.close()
}
