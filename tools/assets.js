import { readFile, realpath } from 'node:fs/promises'
import { extname, sep } from 'node:path'
import { gzipSync } from 'node:zlib'
import { inspectModel } from '../src/model-format.js'

const mime = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
}
export async function pack() {
  const json = async (name) => JSON.parse(await readFile('assets/' + name + '.json', 'utf8'))
  const models = await json('models'),
    catalog = await json('catalog')
  for (const theme of catalog.plans) {
    if (catalog.hulls[theme]?.length !== 10) throw Error('Expected ten ship classes for ' + theme)
    for (const key of catalog.hulls[theme])
      if (!Object.hasOwn(models, key)) throw Error('Missing model ' + key)
  }
  const root = await realpath('assets')
  const files = new Set([
    ...Object.values(models).map((v) => v.file),
    ...Object.values(catalog.planets),
    ...Object.values(catalog.audio),
    ...Object.values(catalog.effects),
    ...Object.values(catalog.sky),
  ])
  return Object.fromEntries(
    await Promise.all(
      [...files].map(async (file) => {
        const path = await realpath('assets/' + file)
        if (!path.startsWith(root + sep)) throw Error('Asset must be inside assets/ · ' + file)
        const raw = await readFile(path),
          type = extname(path).toLowerCase()
        if (type === '.glb') {
          inspectModel(raw)
          return [file, gzipSync(raw, { level: 8 }).toString('base64')]
        }
        if (!mime[type] || raw.byteLength === 0) throw Error('Unsupported or empty asset · ' + file)
        return [file, 'data:' + mime[type] + ';base64,' + raw.toString('base64')]
      }),
    ),
  )
}
