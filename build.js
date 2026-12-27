import { pack } from './tools/assets.js'
import { build } from 'esbuild'
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises'
import { createServer } from 'node:http'
import { watch } from 'node:fs'

const path = 'dist/Voidfront-2.html'
const temp = path + '.' + process.pid + '.tmp'
async function bundle() {
  const {
    outputFiles: [js, css],
  } = await build({
    entryPoints: ['src/main.js'],
    plugins: [
      {
        name: 'offline-assets',
        setup(ctx) {
          ctx.onResolve({ filter: /^virtual:assets$/ }, () => ({
            path: 'bundle',
            namespace: 'asset-library',
          }))
          ctx.onLoad({ filter: /.*/, namespace: 'asset-library' }, async () => ({
            contents: JSON.stringify(await pack()),
            loader: 'json',
          }))
        },
      },
    ],
    bundle: true,
    outdir: 'dist',
    minify: true,
    write: false,
    loader: { '.png': 'dataurl', '.woff2': 'dataurl' },
    target: 'es2022',
  })
  const licenses = await Promise.all(
    ['barlow', 'barlow-condensed', 'ibm-plex-mono'].map((name) =>
      readFile('node_modules/@fontsource/' + name + '/LICENSE', 'utf8'),
    ),
  )
  for (const file of [
    'node_modules/three/LICENSE',
    'assets/licenses/fflate.txt',
    'assets/licenses/README.md',
    'assets/licenses/Kenney-Space-Kit.txt',
    'assets/licenses/Kenney-Sci-Fi-Sounds.txt',
  ])
    licenses.push(await readFile(file, 'utf8'))
  const html = await readFile('index.html', 'utf8')
  await mkdir('dist', { recursive: true })
  await writeFile(
    temp,
    html
      .replace('<!--fonts-->', () => '<!--' + licenses.join('\n').replaceAll('--', '—') + '-->')
      .replace('<!--css-->', () => '<style>' + css.text + '</style>')
      .replace(
        '<!--js-->',
        () => '<script>' + js.text.replace(/<\/script/gi, '<\\/script') + '</script>',
      ),
  )
  await rename(temp, path)
  console.log('Built ' + path)
}
await bundle()
if (process.argv.includes('--serve')) {
  let timer
  let queue = Promise.resolve()
  for (const file of ['index.html', 'src', 'assets'])
    watch(file, { recursive: file !== 'index.html' }, () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        queue = queue.then(bundle).catch(console.error)
      }, 160)
    })
  createServer(async (req, res) => {
    if (req.url !== '/' && req.url !== '/Voidfront-2.html') return res.writeHead(404).end()
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(await readFile(path))
  }).listen(Number(process.env.PORT || 3000), '127.0.0.1', () =>
    console.log('Voidfront 2 is listening'),
  )
}
