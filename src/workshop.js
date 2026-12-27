import * as T from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { assembly, pitchX, pitchZ, releaseAssembly, socketLabel } from './render/blueprint.js'
import { studioRenderer } from './render/models.js'
import { center, parts, stats, validate } from './catalog.js'
import { button, choose, esc, primary, tool } from './interface.js'

function floorGrid() {
  const lines = []
  for (let x = -7.5; x < 8; x++)
    lines.push(x * pitchX, -0.54, -4.5 * pitchZ, x * pitchX, -0.54, 4.5 * pitchZ)
  for (let z = -4.5; z < 5; z++)
    lines.push(-7.5 * pitchX, -0.54, z * pitchZ, 7.5 * pitchX, -0.54, z * pitchZ)
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(lines, 3))
  return new T.LineSegments(
    g,
    new T.LineBasicMaterial({ color: 0x8fc8e8, transparent: true, opacity: 0.28 }),
  )
}

async function exportHull(bp) {
  const { ship } = assembly(bp)
  try {
    const file = await new GLTFExporter().parseAsync(ship, { binary: true })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([file], { type: 'model/gltf-binary' }))
    a.download = 'Voidfront-' + (bp.name.trim().replace(/[^a-z\d_-]/gi, '-') || 'Hull') + '.glb'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 3000)
  } finally {
    releaseAssembly(ship)
  }
}

// Editing is transactional. The same function builds the hangar cross-section,
// the optional in-flight modular hull, and its portable binary glTF file.
export function workshop({ bp, hp, brush, modal, toast, apply, back }) {
  const copy = structuredClone(bp)
  const editable = !!apply
  const keys = ['erase', ...Object.keys(parts).filter((k) => k !== 'bridge')]
  const tools = keys.map((k) => parts[k]?.[0] || 'Erase')
  const history = []
  modal(
    editable ? '3D shipyard' : 'Component cutaway',
    `
    <section class="workshop">
      <div class="row">
        ${editable ? choose('Fitting tool', 'module', tools, Math.max(0, keys.indexOf(brush))) : '<small>' + esc(bp.name) + '</small>'}
        <span class="grow"></span>
        ${editable ? tool('deckUndo', 'Undo last fitting', 'back') : ''}
        ${tool('deckPlus', 'Zoom in', 'plus')}${tool('deckMinus', 'Zoom out', 'minus')}${tool('deckReset', 'Reset view', 'focus')}
      </div>
      <canvas id="deck" aria-label="3D ship assembly. Drag to orbit, scroll to zoom, click a socket to inspect or fit a component."></canvas>
      <div class="row"><strong id="socket"></strong><span class="grow"></span><small id="spec"></small></div>
      <p>${editable ? 'Drag to orbit. Click a socket to fit, or right-click to erase. The bow points right in the starting view.' : 'Drag to orbit. Click a component to inspect its health. Destroyed parts appear as scorched sockets.'}</p>
      <div class="row actions">
        <small id="valid"></small><span class="grow"></span>
        ${editable ? button('deckExport', 'Export GLB', 'save') + primary('deckApply', 'Fit hull', 'yard') : button('deckBack', 'Back to systems', 'back')}
      </div>
    </section>`,
  )
  const root = document.querySelector('.workshop'),
    canvas = root.querySelector('#deck')
  const $ = (s) => root.querySelector(s)
  const { renderer } = studioRenderer()
  const ctx = canvas.getContext('2d')
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(34, 1, 0.12, 160)
  const pick = new T.Raycaster(),
    plane = new T.Plane(new T.Vector3(0, 1, 0), 0.54)
  const grid = floorGrid()
  const cursor = new T.LineSegments(
    new T.EdgesGeometry(new T.BoxGeometry(1.24, 1.3, 0.94)),
    new T.LineBasicMaterial({ color: 0x71edff, depthTest: false, transparent: true }),
  )
  cursor.renderOrder = 50
  cursor.visible = false
  const fill = new T.HemisphereLight(0xe6f7ff, 0x56759a, 1.29)
  const sun = new T.DirectionalLight(0xffedd6, 2.15)
  sun.position.set(8, 8, 4)
  const rim = new T.DirectionalLight(0x56bfff, 2.8)
  rim.position.set(-4, 3, -7)
  scene.add(fill, sun, rim, cursor)
  if (editable) scene.add(grid)
  let yaw = -0.31,
    tilt = 0.79,
    zoom = 1,
    ship,
    drag,
    slot = -1,
    alive = true
  let statsNow
  function render() {
    if (!alive || !canvas.isConnected) return
    const w = canvas.width,
      h = canvas.height
    const r =
      ((editable ? 24.4 : Math.max(8, (statsNow.r / statsNow.scale) * 3.54 + 1.7)) *
        Math.max(1, (1.59 * h) / w)) /
      zoom
    camera.position
      .set(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt))
      .multiplyScalar(r)
    camera.lookAt(0, 0, 0)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer.setSize(w, h, false)
    renderer.render(scene, camera)
    ctx.clearRect(0, 0, w, h)
    ctx.drawImage(renderer.domElement, 0, 0)
  }
  function resize() {
    const scale = Math.min(devicePixelRatio || 1, 2)
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * scale))
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * scale))
    render()
  }
  function caption() {
    const label = slot < 0 ? 'Bow +X' : socketLabel(copy, slot)
    const life =
      hp && slot >= 0 && copy.grid[slot]
        ? ' · ' + Math.ceil(hp[slot] || 0) + ' / ' + Math.ceil(statsNow.hp[slot]) + ' HP'
        : ''
    $('#socket').textContent = label + life
  }
  function rebuild() {
    if (ship) releaseAssembly(ship)
    ship = assembly(copy, hp).ship
    scene.add(ship)
    statsNow = stats(copy)
    $('#spec').textContent =
      statsNow.items.length +
      ' parts · ' +
      statsNow.guns.length +
      ' guns · ' +
      statsNow.cost +
      ' pts'
    if (editable) {
      $('[data-act=deckUndo]').disabled = !history.length
      const warning = validate(copy)
      $('#valid').textContent = warning || 'Flight ready'
      $('#valid').classList.toggle('warning', !!warning)
    } else $('#valid').textContent = statsNow.items.filter((i) => hp[i] <= 0).length + ' destroyed'
    caption()
    render()
  }
  function point(e) {
    const area = canvas.getBoundingClientRect()
    pick.setFromCamera(
      {
        x: ((e.clientX - area.left) / area.width) * 2 - 1,
        y: 1 - ((e.clientY - area.top) / area.height) * 2,
      },
      camera,
    )
    const hit = pick.intersectObject(ship, true)[0]
    if (hit) return hit.object.geometry.userData.cells[hit.faceIndex]
    const p = pick.ray.intersectPlane(plane, new T.Vector3())
    if (!p || !editable) return -1
    const col = Math.round(p.x / pitchX) + 7,
      row = Math.round(p.z / pitchZ) + 4
    return col < 0 || row < 0 || col > 14 || row > 8 ? -1 : row * 15 + col
  }
  function hover(id) {
    if (slot === id) return
    slot = id
    cursor.visible = id >= 0
    if (cursor.visible)
      cursor.position.set(((id % 15) - 7) * pitchX, 0.14, (Math.floor(id / 15) - 4) * pitchZ)
    caption()
    render()
  }
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw, tilt, moving: false }
  }
  canvas.onpointermove = (e) => {
    if (!drag) {
      hover(point(e))
      return
    }
    if (drag.id !== e.pointerId) return
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y
    if (!drag.moving && Math.hypot(dx, dy) < 4) return
    drag.moving = true
    yaw = drag.yaw - dx * 0.008
    tilt = Math.max(-1.54, Math.min(1.54, drag.tilt + dy * 0.009))
    hover(-1)
    render()
  }
  canvas.onpointerup = (e) => {
    if (!drag || drag.id !== e.pointerId) return
    const moved = drag.moving
    drag = null
    if (moved) return
    const id = point(e)
    hover(id)
    if (id < 0 || !editable || id === center) return
    const key = keys[Number($('[data-key=module]').value)]
    const next = e.button === 2 || key === 'erase' ? null : key
    if (next === copy.grid[id]) return
    history.push([id, copy.grid[id]])
    copy.grid[id] = next
    rebuild()
  }
  canvas.onpointercancel = () => {
    drag = null
  }
  canvas.oncontextmenu = (e) => e.preventDefault()
  const magnify = (factor) => {
    zoom = Math.max(0.58, Math.min(5.3, zoom * factor))
    render()
  }
  canvas.onwheel = (e) => {
    e.preventDefault()
    magnify(Math.exp(-e.deltaY * 0.0015))
  }
  root.onclick = (e) => {
    const action = e.target.closest('button')?.dataset.act
    if (!action) return
    e.stopPropagation()
    switch (action) {
      case 'deckApply':
        apply({ ...copy, modular: true })
        break
      case 'deckExport':
        exportHull(copy).catch((e) => toast(e.message))
        break
      case 'deckBack':
        back()
        break
      case 'deckUndo': {
        const [id, previous] = history.pop()
        copy.grid[id] = previous
        rebuild()
        break
      }
      case 'deckReset':
        yaw = -0.31
        tilt = 0.79
        zoom = 1
        render()
        break
      case 'deckPlus':
        magnify(1.25)
        break
      case 'deckMinus':
        magnify(0.8)
        break
    }
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  rebuild()
  resize()
  return () => {
    alive = false
    observer.disconnect()
    releaseAssembly(ship)
    cursor.geometry.dispose()
    cursor.material.dispose()
    grid.geometry.dispose()
    grid.material.dispose()
  }
}
