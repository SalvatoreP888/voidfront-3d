import * as T from 'three'
import { modelKey } from './assets.js'
import { classes, factions, teams } from './catalog.js'
import { esc, icon } from './interface.js'
import { hullMaterial, instances, livery, studioRenderer } from './render/models.js'

const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 })
const angles = {
  Side: [0, 0],
  Top: [0, Math.PI / 2],
  Bow: [-Math.PI / 2, 0],
  Quarter: [-0.32, 0.29],
}
const aspect = 3.2

// Both plates share one projection. The dimensions are those of the loaded
// meshes, including player imports, scaled with the same radius as in flight.
export function compareHulls(root, groups, models) {
  const entries = groups.flatMap((group, side) =>
    [...group.values()]
      .sort((a, b) => a.d.bp.kind - b.d.bp.kind)
      .map(({ d, pick }) => {
        const m = models.get(modelKey(d.bp))
        const box = m.geometry.boundingBox
        return { d, pick, side, m, length: (box.max.x - box.min.x) * d.r }
      }),
  )
  const choices = [0, 1]
    .map((side) => {
      const list = entries
        .map(({ d, side: s }, i) =>
          s === side
            ? `<option value="${i}">${esc(d.bp.name)} · ${classes[d.bp.kind]}</option>`
            : '',
        )
        .join('')
      return list
        ? `<optgroup label="${side ? 'Orange' : 'Blue'} · ${esc(factions[entries.find((e) => e.side === side).d.bp.faction].name)}">${list}</optgroup>`
        : ''
    })
    .join('')
  root.innerHTML = `<div class="compare-nav">
    <button id="return-roster">${icon('back')} Both fleets</button>
    <span>Drag to turn both ships</span>
    <div>${Object.keys(angles)
      .map((k) => `<button data-angle="${k}">${k}</button>`)
      .join('')}</div>
  </div><p class="ratio" aria-live="polite"></p>
  ${[0, 1]
    .map(
      (i) => `<div class="plate">
    <div class="plate-picture"><canvas width="1344" height="420"></canvas>
      <i hidden></i><span hidden></span>
    </div>
    <div class="plate-data"><label>Ship ${i + 1}<select aria-label="Ship ${i + 1}">${choices}</select></label>
    <section></section></div>
  </div>`,
    )
    .join('')}
  <small>Both ships use the same scale. Length runs from bow to stern in world units. Stats show an undamaged ship.</small>`
  const plates = [...root.querySelectorAll('.plate')].map((el) => ({
    el,
    select: el.querySelector('select'),
    canvas: el.querySelector('canvas'),
    origin: new T.Vector3(),
    marker: el.querySelector('i'),
    lens: el.querySelector('.plate-picture span'),
  }))
  const { renderer, gl } = studioRenderer()
  const scene = new T.Scene()
  const camera = gl ? new T.OrthographicCamera() : new T.PerspectiveCamera(0.22, aspect)
  const transform = new T.Matrix4(),
    rotation = new T.Matrix4()
  const point = new T.Vector3(),
    bounds = new T.Box3(),
    dimensions = new T.Vector3()
  const selectors = [...root.querySelectorAll('[data-angle]')]
  let yaw = 0,
    pitch = 0,
    frame = 0,
    drag = null
  function render() {
    frame = 0
    rotation.makeRotationFromEuler(new T.Euler(pitch, yaw, 0, 'XYZ'))
    // Fit the visible hulls. The empty corners of a rotated bounding
    // box can occupy much more room than the ship, especially on a bow view.
    let height = 0,
      largest = 0
    for (const {
      entry: { m, d },
      origin,
    } of plates) {
      const positions = m.geometry.attributes.position
      bounds.makeEmpty()
      for (let i = 0; i < positions.count; i++) {
        bounds.expandByPoint(point.fromBufferAttribute(positions, i).applyMatrix4(rotation))
      }
      bounds.getCenter(origin)
      bounds.getSize(dimensions)
      largest = Math.max(largest, m.geometry.boundingSphere.radius * d.r)
      height = Math.max(height, (dimensions.x * d.r) / aspect, dimensions.y * d.r, largest / 20)
    }
    height *= 1.17
    const width = height * aspect
    // The CPU rasterizer needs reciprocal depth. Use a long lens there.
    const distance = gl ? largest * 10 : (height * 0.5) / Math.tan((camera.fov * Math.PI) / 360)
    if (gl)
      Object.assign(camera, {
        left: -width / 2,
        right: width / 2,
        top: height / 2,
        bottom: -height / 2,
      })
    camera.position.set(0, 0, distance)
    camera.near = distance * 0.01
    camera.far = distance * 2
    camera.updateMatrixWorld()
    camera.updateProjectionMatrix()
    renderer.setSize(plates[0].canvas.width, plates[0].canvas.height, false)
    for (const {
      canvas,
      mesh,
      marker,
      lens,
      origin,
      entry: { m, d },
    } of plates) {
      const place = (index, r, x = 0) => {
        transform.copy(rotation).scale(new T.Vector3(r, r, r))
        transform.setPosition(x - origin.x * r, -origin.y * r, -origin.z * r)
        mesh.setMatrixAt(index, transform)
      }
      place(0, d.r)
      mesh.count = 1
      const magnification = Math.floor((height * 0.27) / (d.r * m.geometry.boundingSphere.radius))
      marker.hidden = lens.hidden = magnification < 3
      if (!lens.hidden) {
        mesh.count++
        place(1, d.r * magnification, width * 0.3)
        lens.textContent = magnification + '× detail'
      }
      mesh.instanceMatrix.needsUpdate = true
      scene.add(mesh)
      renderer.render(scene, camera)
      scene.remove(mesh)
      const ctx = canvas.getContext('2d')
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(renderer.domElement, 0, 0)
    }
  }
  function updateAngle(angle) {
    if (angle) [yaw, pitch] = angles[angle]
    for (const button of selectors)
      button.setAttribute('aria-pressed', button.dataset.angle === angle)
    if (!frame) frame = requestAnimationFrame(render)
  }
  function release(plate) {
    plate.mesh?.dispose()
    plate.mesh?.material.dispose()
  }
  function refresh() {
    for (const plate of plates) {
      const entry = entries[+plate.select.value]
      if (plate.entry === entry) continue
      release(plate)
      const { d, m, side, pick, length } = (plate.entry = entry)
      plate.el.style.setProperty('--signal', teams[side])
      plate.mesh = instances(m.geometry, hullMaterial(m.map), 2)
      for (let i = 0; i < 2; i++) plate.mesh.setColorAt(i, livery[side][d.bp.faction])
      const stats = [
        ['Length', length],
        ['Hull', d.hull],
        ['Shield', d.shield],
        ['Guns', d.battery.length],
        ['Range', d.range],
        ['Bays', d.bays],
      ]
      plate.canvas.setAttribute(
        'aria-label',
        d.bp.name + ' · ' + number.format(length) + ' units long',
      )
      plate.el.querySelector('section').innerHTML =
        `<dl>${stats.map(([key, value]) => `<div><dt>${key}</dt><dd>${number.format(value)}</dd></div>`).join('')}</dl>
        <button data-act="ride-${pick}" ${pick < 0 ? 'disabled' : ''}>${icon('fleet')} ${pick < 0 ? 'All lost' : 'Follow ship'}</button>`
    }
    const [a, b] = plates.map((p) => p.entry).sort((x, y) => y.length - x.length)
    const ratio = number.format(a.length / Math.max(0.001, b.length))
    root.querySelector('.ratio').innerHTML =
      ratio === '1'
        ? 'Both ships are about the same length'
        : `${esc(a.d.bp.name)} is <strong>${ratio}×</strong> as long as ${esc(b.d.bp.name)}`
    if (!frame) frame = requestAnimationFrame(render)
  }
  const flagship = entries.findIndex(({ d }) => d.bp.kind === 7)
  plates[1].select.value = String(flagship > 0 ? flagship : entries.length - 1)
  for (const button of selectors) button.onclick = () => updateAngle(button.dataset.angle)
  for (const { select, canvas } of plates) {
    select.onchange = refresh
    canvas.onpointerdown = (e) => {
      if (e.button !== 0 || drag) return
      drag = { x: e.clientX, y: e.clientY, yaw, pitch, pointer: e.pointerId }
      canvas.setPointerCapture(e.pointerId)
    }
    canvas.onpointermove = (e) => {
      if (drag?.pointer !== e.pointerId) return
      yaw = drag.yaw + (e.clientX - drag.x) * 0.012
      pitch = drag.pitch + (e.clientY - drag.y) * 0.012
      updateAngle()
    }
    canvas.onlostpointercapture = () => {
      drag = null
    }
  }
  refresh()
  updateAngle('Quarter')
  return () => {
    cancelAnimationFrame(frame)
    plates.forEach(release)
  }
}
