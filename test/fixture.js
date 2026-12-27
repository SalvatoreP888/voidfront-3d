import puppeteer from 'puppeteer-core'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { mkdir } from 'node:fs/promises'
import { createServer } from 'node:http'

const html = await readFile('dist/Voidfront-2.html')
const server = createServer((req, res) => {
  if (req.url !== '/') return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html)
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const browser = await puppeteer.launch({
  // Let the longest per-test wait (250k on CPU graphics) control its own
  // timeout. Puppeteer's shorter transport timeout would fire mid-crossing.
  protocolTimeout: 1900000,
  executablePath: process.env.CHROME_BIN || '/usr/bin/chromium',
  args: ['--no-sandbox', process.env.NO_WEBGL ? '--disable-webgl' : '--enable-unsafe-swiftshader'],
})
const errors = []
const p = await browser.newPage()
p.on('pageerror', (e) => errors.push(e.message))
p.on('console', (m) => {
  if (m.type() === 'error' || /GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))
    errors.push(m.text().slice(0, 200))
})
p.on('requestfailed', (r) => errors.push(r.failure().errorText))
p.setDefaultTimeout(38000)
const click = async (a) => {
  const sel = '[data-act="' + a + '"]'
  await p.click((await p.$('dialog[open] ' + sel)) ? 'dialog[open] ' + sel : sel)
}
const text = (sel) => p.$eval(sel, (e) => e.textContent)
const select = async (k, v) => {
  const sel = '[data-key="' + k + '"]'
  await p.waitForSelector(sel)
  return p.select(sel, String(v))
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
async function capture(name) {
  await wait(140)
  const box = await p.evaluate(() => [document.querySelector('#app').scrollWidth, innerWidth])
  assert.ok(box[0] <= box[1] + 1, name + ' has overflow ' + box)
  await p.screenshot({ path: 'evidence/' + name + '.jpg', quality: 90 })
}
async function battleStarted() {
  await p.waitForFunction(() => document.querySelector('#time')?.textContent > '00:00:05')
  if (process.env.NO_WEBGL) {
    assert.ok(await p.evaluate(() => !!document.getElementById('space').getContext('2d')))
    return
  }
  assert.ok(
    await p.evaluate(() => {
      const gl = document.getElementById('space').getContext('webgl2')
      return gl && !gl.isContextLost() && gl.drawingBufferWidth > 0 && gl.getError() === gl.NO_ERROR
    }),
  )
}
export {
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
}
