import { assetsReady, bytes, catalog, custom, models, replaceAsset, url } from './assets.js'
import { button, choose, esc, primary } from './interface.js'
import { classes, titles, hiveTitles } from './catalog.js'
import { clearChart } from './theater-ui.js'
import {
  colors,
  forgetPhotos,
  invalidateModel,
  model,
  portrait,
  readModel,
} from './render/models.js'

const groups = [
  'Ship & station models',
  'Planets & stars',
  'Space skybox',
  'Effects',
  'Sound effects',
]
const folders = [
  Object.fromEntries(Object.entries(models).map(([key, def]) => [key, def.file])),
  catalog.planets,
  catalog.sky,
  catalog.effects,
  catalog.audio,
]
const dataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
const sources = [
  ['Space Kit · Kenney', 'https://opengameart.org/content/space-kit'],
  ['Planet maps · Solar System Scope', 'https://www.solarsystemscope.com/textures/'],
  ['Space skyboxes · StumpyStrust', 'https://opengameart.org/content/space-skyboxes-0'],
  ['Explosion Alpha · Charlie', 'https://opengameart.org/content/explosion-alpha'],
  ['Sci-Fi Sounds · Kenney', 'https://opengameart.org/content/sci-fi-sounds'],
]
function assetName(key) {
  // Use the names from the register, even for classes sharing a kit
  // with a different faction. The file and all affected slots appear below.
  const terran = catalog.hulls.Aegis.indexOf(key)
  if (terran >= 0) return titles[terran] + ' · Terran ' + classes[terran]
  const hive = catalog.hulls.Hive.indexOf(key)
  if (hive >= 0) return hiveTitles[hive] + ' · Xenohive ' + classes[hive]
  const [name, n] = key.split('-')
  const prefix = { scout: 'Kenney', lens: 'Veyra' }[name]
  return prefix
    ? prefix + ' · ' + (name === 'scout' ? 'Scout ' + n : classes[n])
    : key[0].toUpperCase() + key.slice(1)
}
function imageType(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
    return 'image/png'
  if (new TextDecoder().decode(bytes.subarray(8, 12)) === 'WEBP') return 'image/webp'
  throw Error('Choose a PNG, JPEG or WebP image')
}
export function assetLibrary({ modal, toast, view, audio }) {
  let group = 0,
    key = 'aegis-7',
    saving = false,
    token = 0
  const input = document.createElement('input')
  input.type = 'file'
  input.id = 'replacement'
  input.hidden = true
  document.body.append(input)
  async function show() {
    const sequence = ++token
    await assetsReady
    if (sequence !== token) return
    const items = folders[group],
      keys = Object.keys(items),
      path = items[key],
      mod = custom(path)
    const modelSlot = group === 0,
      sound = group === 4
    const name = mod?.name || path.split('/').at(-1)
    const [source, link] = sources[group]
    const active = document.body.dataset.page === 'battle'
    const uses = modelSlot
      ? Object.entries(catalog.hulls)
          .flatMap(([theme, slots]) =>
            slots.flatMap((s, i) => (s === key ? [theme + ' ' + classes[i]] : [])),
          )
          .join(' · ')
      : ''
    modal(
      'Asset library',
      `<section class="col assets">
      <div class="assetchoices">${choose('Type', 'asset-group', groups, group)}${choose('Replace slot', 'asset-slot', keys.map(assetName), keys.indexOf(key))}</div>
      <div class="showcase">${
        modelSlot
          ? '<canvas aria-label="Drag to rotate the model" width="740" height="342" id="hangar"></canvas>'
          : sound
            ? button('assets-listen', audio.enabled ? 'Play sound' : 'Enable & play', 'sound')
            : `<img alt="${esc(assetName(key))}" src="${url(path)}">`
      }</div>
      <div class="fileinfo"><strong>${esc(name)}</strong><small>${mod ? 'Local override' : 'Bundled'}</small></div>
      ${uses ? '<small>' + esc(uses) + '</small>' : ''}
      <p>${
        active
          ? 'Return to the main menu to change assets.'
          : modelSlot
            ? 'Use a static GLB with embedded materials and a single color atlas. Point the bow along +X with +Y up. Drag to orbit, scroll to zoom, double-click to reset.'
            : sound
              ? 'Choose a short Ogg, MP3 or WAV sound.'
              : group === 3
                ? 'Use a transparent 4 × 4 explosion sheet.'
                : group === 2
                  ? 'Use a 2048 × 2048 PNG, WebP or JPEG cube face.'
                  : 'Use a 2:1 equirectangular JPEG, WebP or PNG.'
      }</p>
      ${!active && modelSlot && mod ? choose('Bow rotation', 'asset-rotate', ['0°', '90°', '180°', '270°'], mod.rotation / 90) : ''}
      <div class="row assetactions">${active ? '' : primary('assets-replace', 'Replace', 'plus')}${button('assets-download', 'Save copy', 'save')}${mod && !active ? button('assets-reset', 'Reset', 'replay') : ''}</div>
      <p>${active ? 'Changes stay in this browser.' : 'Drop a file up to 8 MB on the preview. Changes stay in this browser.'}</p>
      <div class="credits">Free pack · <a href="${link}" target="_blank" rel="noopener">${source}</a> · ${group === 1 ? '<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>' : 'CC0'}
      ${modelSlot ? '<br>The Kite, Strix, other Scouts, gate and asteroid models use Space Kit. Other hulls and the station are original.' : ''}</div></section>`,
    )
    const area = document.querySelector('dialog .assets .showcase')
    area.ondragover = (event) => {
      event.preventDefault()
      const accepting = !active && !saving && event.dataTransfer.types.includes('Files')
      event.dataTransfer.dropEffect = accepting ? 'copy' : 'none'
      area.classList.toggle('dropping', accepting)
    }
    area.ondragleave = (event) => {
      if (!area.contains(event.relatedTarget)) area.classList.remove('dropping')
    }
    area.ondrop = (event) => {
      event.preventDefault()
      area.classList.remove('dropping')
      if (active || saving) return
      const files = event.dataTransfer.files
      if (files.length !== 1) return toast('Drop one file on the selected slot')
      importFile(files[0])
    }
    if (!modelSlot) return
    const canvas = document.getElementById('hangar')
    try {
      const renderable = await model(key)
      if (!canvas?.isConnected || sequence !== token) return
      let angle = 0,
        tilt = 0,
        zoom = 1,
        x = 0,
        y = 0
      const draw = () =>
        portrait(
          renderable,
          canvas,
          colors[Number(key.startsWith('hive'))],
          angle,
          false,
          tilt,
          zoom,
        )
      draw()
      canvas.onpointerdown = (e) => {
        canvas.setPointerCapture(e.pointerId)
        x = e.clientX
        y = e.clientY
      }
      canvas.onwheel = (e) => {
        e.preventDefault()
        zoom = Math.min(1.9, Math.max(0.62, zoom * Math.exp(-e.deltaY * 0.0016)))
        draw()
      }
      canvas.ondblclick = () => {
        angle = 0
        tilt = 0
        zoom = 1
        draw()
      }
      canvas.onpointermove = (e) => {
        if (!canvas.hasPointerCapture(e.pointerId)) return
        angle += (e.clientX - x) * 0.013
        tilt = Math.min(Math.PI, Math.max(-Math.PI, tilt + (e.clientY - y) * 0.013))
        x = e.clientX
        y = e.clientY
        draw()
      }
    } catch (e) {
      toast(e.message)
    }
  }
  async function install(path, change) {
    await replaceAsset(path, change)
    if (group === 4) {
      audio.stop()
      if (audio.ctx) await audio.load(key)
    } else {
      if (group === 0) invalidateModel(key)
      clearChart()
      forgetPhotos()
      view.clearAssets()
    }
    if (document.querySelector('dialog[open] .assets')) await show()
  }
  input.onchange = () => {
    const file = input.files[0]
    input.value = ''
    importFile(file)
  }
  async function importFile(file) {
    if (!file || saving || document.body.dataset.page === 'battle') return
    const path = folders[group][key]
    saving = true
    try {
      if (file.size > 8 * 1024 * 1024) throw Error('Choose a file up to 8 MB')
      const raw = new Uint8Array(await file.arrayBuffer())
      let type = 'model/gltf-binary'
      if (group === 0) {
        const result = await readModel(raw)
        result.geometry.dispose()
        result.map?.dispose()
      } else if (group === 4) {
        type =
          'audio/' +
          { mp3: 'mpeg', ogg: 'ogg', wav: 'wav' }[file.name.toLowerCase().split('.').at(-1)]
        if (type === 'audio/undefined') throw Error('Choose a WAV, Ogg or MP3')
        const decoder = new OfflineAudioContext(2, 1, 44100)
        const buffer = await decoder.decodeAudioData(raw.slice().buffer)
        if (buffer.duration > 20 || buffer.duration < 0.025)
          throw Error('Use an effect under 20 seconds')
      } else {
        type = imageType(raw)
        const img = await createImageBitmap(new Blob([raw], { type }))
        const { width, height } = img
        img.close()
        if (group === 2 && (width !== 2048 || height !== 2048))
          throw Error('Each skybox face must be 2048 × 2048 pixels')
        if (
          width > 4096 ||
          height > 4096 ||
          width !== (group === 2 || group === 3 ? height : 2 * height)
        )
          throw Error('Check the aspect ratio. Maximum size is 4096 pixels.')
      }
      await install(path, {
        name: file.name,
        rotation: 0,
        url: await dataUrl(new Blob([raw], { type })),
      })
    } catch (e) {
      toast(e.message || 'Invalid local file')
    } finally {
      saving = false
    }
  }
  return {
    select(field, n) {
      if (saving) return
      if (field === 'group') {
        group = +n
        key = Object.keys(folders[group])[0]
      } else if (field === 'slot') key = Object.keys(folders[group])[+n]
      else if (field === 'rotate') {
        const path = folders[group][key]
        saving = true
        install(path, { ...custom(path), rotation: n * 90 })
          .catch((e) => toast(e.message))
          .finally(() => {
            saving = false
          })
        return
      }
      show()
    },
    command(act) {
      if (saving) return
      const path = folders[group][key]
      if (act === 'replace') {
        input.accept =
          group === 0 ? '.glb' : group === 4 ? '.wav,.ogg,.mp3' : '.png,.webp,.jpg,.jpeg'
        input.click()
      } else if (act === 'listen') {
        if (!audio.enabled) audio.toggle()
        audio.audition(key)
      } else if (act === 'download') {
        const anchor = document.createElement('a')
        anchor.download = custom(path)?.name || path.split('/').at(-1)
        anchor.href = URL.createObjectURL(new Blob([bytes(path)]))
        anchor.click()
        setTimeout(() => URL.revokeObjectURL(anchor.href), 1200)
      } else if (act === 'reset') {
        saving = true
        install(path, null)
          .catch((e) => toast(e.message))
          .finally(() => {
            saving = false
          })
      } else show()
    },
  }
}
