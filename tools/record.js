// Reproducible offline gameplay capture. The game itself is the release HTML.
// Chromium advances one animation callback at a time and Web Audio queues its
// normal sources on an offline clock, so slow GPUs don't drop video frames.
import { spawnSync } from 'node:child_process'
import { mkdir, readFile, writeFile, open } from 'node:fs/promises'
import { createServer } from 'node:http'
import puppeteer from 'puppeteer-core'

const seconds = Number(process.env.SECONDS_TO_RECORD || 45)
const fps = Number(process.env.FPS || 30)
const width = Number(process.env.WIDTH || 1280),
  height = (width * 9) / 16
const scale = Number(process.env.SHIPS || 16384)
const skip = process.argv.includes('--contact')
const compact = process.argv.includes('--compact')
const tour = process.argv.includes('--tour')
const overview = process.argv.includes('--overview')
const film = process.argv.includes('--cinema')
if (film && (tour || overview))
  throw new Error('Cinema controls the camera and pace during recording.')
if (overview && (tour || skip || fps < 8)) {
  throw new Error('For the full-war overview, use at least 8 FPS and omit --tour and --contact.')
}
const playbackRate = overview ? 2 : 1
// Use the same camera buttons, speed selector and shortcuts as a player.
// The full tour ends with a supply raid. The short one opens at first fire.
const timeline = tour ? (skip ? [8, 13] : [30, 37, 70]) : []
const cameras = !tour
  ? {}
  : skip
    ? { 4: 'fleet', 8: 'director', 13: 'KeyN' }
    : { 37: 'fleet', 66: 'sector-13', 69: 'KeyC' }
const speeds = tour && !skip ? { 37: 120, 66: 30 } : {}
// On the system map, capture at 120×. Play the
// frames and audio at double speed for a continuous time-lapse.
if (overview) {
  cameras[0] = 'system-1'
  speeds[0] = 120
}
const directory =
  'evidence/record-' +
  scale +
  (skip ? '-contact' : '') +
  '-' +
  fps +
  (compact ? '-compact' : '') +
  (tour ? '-tour' : '') +
  (overview ? '-overview' : '') +
  (film ? '-cinema' : '') +
  '-' +
  width
if (
  !Number.isInteger(fps) ||
  fps < 5 ||
  fps > 120 ||
  !Number.isInteger(seconds) ||
  seconds < 1 ||
  seconds > 180 ||
  width <= 0 ||
  width % 32 !== 0
)
  throw Error(
    'Use 5–120 frames per second, an integer length of 1–180 seconds and width divisible by 32',
  )
await mkdir(directory, { recursive: true })
const html = await readFile('dist/Voidfront-2.html')
const server = createServer((req, res) => {
  if (req.url !== '/') return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html)
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
let browser
const ft = performance.now()
try {
  browser = await puppeteer.launch({
    protocolTimeout: 900000,
    executablePath: process.env.CHROME_BIN || '/usr/bin/chromium',
    args: [
      '--no-sandbox',
      '--enable-unsafe-swiftshader',
      '--autoplay-policy=no-user-gesture-required',
    ],
  })
  const page = await browser.newPage()
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || /GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))
      errors.push(m.text().slice(0, 200))
  })
  await page.setViewport({ width, height, deviceScaleFactor: 1 })
  await page.evaluateOnNewDocument(
    ({ seconds, scale, quality }) => {
      localStorage.setItem(
        'vf2.prefs',
        JSON.stringify({ quality, cam: 'Director', speed: 30, guides: false }),
      )
      localStorage.setItem('vf2.scale', JSON.stringify(scale))
      const queued = new Map()
      let counter = 0,
        elapsed = 0
      window.requestAnimationFrame = (callback) => {
        queued.set(++counter, callback)
        return counter
      }
      window.cancelAnimationFrame = (id) => queued.delete(id)
      // Start at a nonzero timestamp so throttled HUDs paint the first frame,
      // including the first contact frame when skipping the trip.
      performance.now = () => 1000 + elapsed * 1000
      window.act = (action) => document.querySelector('[data-act="' + action + '"]').click()
      const key = (code) =>
        document.body.dispatchEvent(
          new KeyboardEvent('keydown', { bubbles: true, code, key: code.slice(3).toLowerCase() }),
        )
      window.recordStep = (t, toggle, action, speed) => {
        elapsed = t
        // Toggle the interface back on before operating any of its controls.
        const hidden = !document.querySelector('#time')
        if (toggle && hidden) key('KeyH')
        if (action) {
          if (action.startsWith('Key')) key(action)
          else window.act(action)
        }
        if (speed) {
          const el = document.querySelector('[data-key="speed"]')
          el.value = String(speed)
          el.dispatchEvent(new Event('input', { bubbles: true }))
        }
        if (toggle && !hidden) key('KeyH')
        const callbacks = [...queued.values()]
        queued.clear()
        for (const callback of callbacks) callback(performance.now())
        if (!callbacks.length) throw Error('The animation loop stopped')
        return [
          document.querySelector('#time, #film-clock')?.textContent,
          document.querySelector('.systembar .active span')?.textContent,
          document.querySelector('#sys1')?.textContent,
        ]
          .filter(Boolean)
          .join(' ')
      }
      window.AudioContext = class extends OfflineAudioContext {
        constructor() {
          super(2, seconds * 48000, 48000)
          window.mixer = this
          this.decoded = 0
        }
        async decodeAudioData(...args) {
          const buffer = await super.decodeAudioData(...args)
          this.decoded++
          return buffer
        }
        get currentTime() {
          return elapsed
        }
        async resume() {}
      }
    },
    { seconds, scale, quality: Number(process.env.QUALITY || 2) },
  )
  await page.goto('http://127.0.0.1:' + server.address().port + '/')
  await page.setOfflineMode(true)
  await page.evaluate(async () => {
    await document.fonts.ready
    window.act('campaign')
  })
  await page.waitForFunction(() => window.mixer?.decoded >= 19, { polling: 80, timeout: 90000 })
  await page.evaluate(() => window.act('launch'))
  await page.waitForFunction(
    () => document.querySelector('#time') && !document.body.classList.contains('loading'),
    { polling: 70, timeout: 90000 },
  )
  await page.evaluate(async (skip) => {
    await document.fonts.ready
    if (skip) window.act('contact')
  }, skip)
  const log = []
  if (film) await page.evaluate(() => window.act('film'))
  for (let frame = 0; frame < fps * seconds; frame++) {
    const t = frame / fps
    const state = await page.evaluate(
      (t, toggle, camera, speed) => window.recordStep(t, toggle, camera, speed),
      t,
      timeline.includes(t),
      cameras[t],
      speeds[t],
    )
    if (errors.length) throw Error(errors.join('\n'))
    const filename = directory + '/' + String(frame).padStart(5, '0') + '.jpg'
    await page.screenshot({ path: filename, quality: 96, optimizeForSpeed: true })
    if (frame % fps === 0) {
      const progress = [
        t + 's',
        state || 'Cinema',
        ((performance.now() - ft) / 1000).toFixed(1) + 's elapsed',
      ].join(' · ')
      log.push(progress)
      console.log(progress)
    }
  }
  await writeFile(directory + '/take.txt', log.join('\n'))
  const length = await page.evaluate(async () => {
    const output = await window.mixer.startRendering()
    const samples = new Float32Array(output.length * 2)
    for (let j = 0; j < 2; j++) {
      const channel = output.getChannelData(j)
      for (let i = 0; i < channel.length; i++) samples[2 * i + j] = channel[i]
    }
    window.rawPCM = new Uint8Array(samples.buffer)
    return window.rawPCM.length
  })
  const fh = await open(directory + '/audio.f32', 'w')
  try {
    const block = 256 * 1024
    for (let i = 0; i < length; i += block) {
      const data = await page.evaluate(
        (i, n) => window.rawPCM.subarray(i, i + n).toBase64(),
        i,
        block,
      )
      await fh.writeFile(Buffer.from(data, 'base64'))
    }
  } finally {
    await fh.close()
  }
} finally {
  await browser?.close()
  server.close()
}
const output = directory + '/Voidfront-2-gameplay.mp4'
const ff = spawnSync(
  'ffmpeg',
  [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-framerate',
    String(fps * playbackRate),
    '-i',
    directory + '/%05d.jpg',
    '-f',
    'f32le',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-i',
    directory + '/audio.f32',
    ...(film
      ? [
          '-vf',
          `fade=in:d=0.55,fade=out:st=${Math.max(0, seconds - 1.15)}:d=1.12`,
          '-af',
          `afade=in:d=0.36,afade=out:st=${Math.max(0, seconds - 1.75)}:d=1.67`,
        ]
      : []),
    '-c:v',
    'libx264',
    ...(compact
      ? [
          '-crf',
          scale > 32768 ? '17' : '18',
          '-preset',
          'fast',
          '-maxrate',
          scale > 32768 ? '28M' : '17M',
          '-bufsize',
          scale > 32768 ? '48M' : '30M',
        ]
      : ['-crf', '16', '-preset', 'medium']),
    '-frames:v',
    String(seconds * fps),
    '-g',
    String(2 * fps * playbackRate),
    '-threads',
    '3',
    '-pix_fmt',
    'yuv420p',
    ...(overview
      ? [
          '-af',
          'atempo=2,apad=whole_dur=' + seconds / playbackRate,
          '-t',
          String(seconds / playbackRate),
        ]
      : []),
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-movflags',
    '+faststart',
    output,
  ],
  { stdio: 'inherit' },
)
if (ff.status !== 0) throw ff.error || Error('Video encoding failed')
console.log('Saved ' + output)
