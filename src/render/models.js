import * as T from 'three'
import { CanvasRenderer } from './canvas.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { assetsReady, bytes, custom, modelKey, models } from '../assets.js'
import { assembly, releaseAssembly } from './blueprint.js'
import { disintegrate, scorch } from './fracture.js'
import { inspectModel } from '../model-format.js'
import { factions, teams } from '../catalog.js'

// A ship is uploaded once. Single-material instancing keeps draw calls independent
// of fleet size. Semantic paint slots let one standard GLB fly for either fleet.
const loader = new GLTFLoader(
  new T.LoadingManager().setURLModifier((url) => {
    if (!/^(data:|blob:)/i.test(url)) throw Error('GLBs must contain their textures')
    return url
  }),
)
const cache = new Map()
export const colors = teams.map((c) => new T.Color(c))
export const livery = teams.map((_, s) =>
  factions.map((f) => colors[s].clone().lerp(new T.Color(f.color), 0.25)),
)
export async function readModel(raw, rotation = 0) {
  inspectModel(raw)
  const { scene } = await loader.parseAsync(
    raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength),
    '',
  )
  return flatten(scene, rotation, [])
}
function flatten(scene, rotation, thrusters) {
  scene.rotation.y += (rotation * Math.PI) / 180
  scene.updateMatrixWorld()
  const bounds = new T.Box3().setFromObject(scene, true)
  const center = bounds.getCenter(new T.Vector3()),
    size = bounds.getSize(new T.Vector3())
  const scale = 2 / Math.max(size.x, size.y, size.z)
  if (!Number.isFinite(scale) || scale <= 0) throw Error('Model has no visible geometry')
  const parts = [],
    textures = new Set()
  const normal = new T.Vector3()
  scene.traverse((obj) => {
    if (!obj.isMesh) return
    const g = obj.geometry.clone()
    const m = obj.material
    g.applyMatrix4(obj.matrixWorld)
      .translate(-center.x, -center.y, -center.z)
      .scale(scale, scale, scale)
    if (!g.attributes.normal) g.computeVertexNormals()
    const n = g.attributes.position.count
    const rgb = new Float32Array(3 * n),
      surface = new Float32Array(3 * n)
    const matColor = m.color || new T.Color(1, 1, 1)
    const emissive = m.emissive || new T.Color(0, 0, 0)
    const hot = Math.min(
      2,
      Math.max(emissive.r, emissive.g, emissive.b) * (m.emissiveIntensity || 1),
    )
    const tint = m.name === 'paint' || m.name === 'core' ? 1 : 0
    if (m.map) textures.add(m.map)
    const original = g.attributes.color
    for (let j = 0; j < n; j++) {
      rgb[j * 3] = (matColor.r + emissive.r * 0.6) * (original ? original.getX(j) : 1)
      rgb[j * 3 + 1] = (matColor.g + emissive.g * 0.6) * (original ? original.getY(j) : 1)
      rgb[j * 3 + 2] = (matColor.b + emissive.b * 0.6) * (original ? original.getZ(j) : 1)
      surface[j * 3] = tint
      surface[j * 3 + 1] = hot
      surface[j * 3 + 2] = m.map ? 1 : 0
      normal.fromBufferAttribute(g.attributes.position, j)
      if (!Number.isFinite(normal.lengthSq())) throw Error('Invalid vertex in model')
    }
    for (const k of Object.keys(g.attributes))
      if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k)
    if (!g.attributes.uv) g.setAttribute('uv', new T.BufferAttribute(new Float32Array(n * 2), 2))
    g.setAttribute('hullColor', new T.BufferAttribute(rgb, 3))
    g.setAttribute('surface', new T.BufferAttribute(surface, 3))
    if (!g.index) g.setIndex(Array.from({ length: n }, (_, i) => i))
    parts.push(g)
  })
  if (!parts.length || textures.size > 1)
    throw Error('Use a static mesh with at most one shared color texture')
  const geometry = mergeGeometries(parts)
  geometry.computeBoundingSphere()
  geometry.computeBoundingBox()
  for (const part of parts) part.dispose()
  const engines = thrusters.map(([x, y, z, r]) => [
    (x - center.x) * scale,
    (y - center.y) * scale,
    (z - center.z) * scale,
    r * scale,
  ])
  return { geometry, map: [...textures][0], engines }
}
export async function model(key, bp = null) {
  if (bp?.modular) {
    const { ship, engines } = assembly(bp)
    try {
      return { ...flatten(ship, 0, engines), temporary: true }
    } finally {
      releaseAssembly(ship)
    }
  }
  if (!cache.has(key))
    cache.set(
      key,
      assetsReady.then(async () => {
        const def = models[key],
          path = def.file
        const file = custom(path)
        const m = await readModel(bytes(path), file?.rotation ?? def.rotation ?? 0)
        return { ...m, engines: file ? [[-0.9, 0, 0, 0.08]] : def.engines }
      }),
    )
  return cache.get(key)
}
export async function modelsFor(b) {
  const ids = new Map(b.templates.map((d) => [modelKey(d.bp), d.bp]))
  if (b.war || b.wide) for (const k of ['gate', 'station']) ids.set(k, null)
  ids.set('asteroid', null)
  return new Map(await Promise.all([...ids].map(async ([key, bp]) => [key, await model(key, bp)])))
}
export function invalidateModel(key) {
  const old = cache.get(key)
  cache.delete(key)
  old
    ?.then((v) => {
      v.geometry.dispose()
      v.map?.dispose()
    })
    .catch(() => {})
}
export const lightDirection = new T.Vector3(0.44, 0.85, 0.69).normalize()
export function hullMaterial(map, detail = true, flashes = null, light = null, wreck = false) {
  return new T.ShaderMaterial({
    uniforms: {
      sunDir: { value: light?.sun || lightDirection },
      keyTone: { value: light?.color || new T.Vector3(1.32, 1.17, 0.98) },
      decal: { value: map || null },
      flashes: { value: flashes },
    },
    defines: {
      ...(map ? { WITH_MAP: 1 } : {}),
      ...(detail ? { HERO: 1 } : {}),
      ...(flashes ? { FLASHES: 1 } : {}),
      ...(wreck ? { WRECK: 1 } : {}),
    },
    vertexShader: `
      #ifdef WRECK
        attribute vec3 pivot;
        attribute float age;
        varying vec3 heat;
      #endif
      attribute vec3 hullColor;
      attribute vec3 surface;
      varying vec3 vN,vP,vC,vH,vTint;
      varying vec2 coord;
      varying float light;
      void main(){
        vH=position;
        vec3 pos=position;
        vec3 facing=normal;
        #ifdef WRECK
        ${disintegrate}
        #endif
        vP=(instanceMatrix*vec4(pos,1.)).xyz;
        vN=normalize(mat3(instanceMatrix)*facing);
        vTint=instanceColor;
        vC=mix(hullColor,instanceColor*(.62+surface.y),surface.x);
        light=surface.y;
        coord=uv;
        #ifdef WITH_MAP
          if(surface.z<.5) coord.x=-99.;
        #endif
        gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
      }`,
    fragmentShader: `
      varying vec3 vN,vP,vC,vH,vTint;
      varying vec2 coord;
      varying float light;
      uniform vec3 sunDir,keyTone;
      #ifdef WRECK
        varying vec3 heat;
      #endif
      #ifdef FLASHES
        uniform vec4 flashes[4];
      #endif
      uniform sampler2D decal;
      float hash(vec2 p){
        vec3 p3=fract(p.xyx*.1031);
        p3+=dot(p3,p3.yzx+33.33);
        return fract((p3.x+p3.y)*p3.z);
      }
      void main(){
        vec3 n=normalize(vN),v=normalize(cameraPosition-vP),h=normalize(sunDir+v);
        vec3 color=vC;
        #ifdef WITH_MAP
          if(coord.x>-90.)color*=texture2D(decal,coord).rgb;
        #endif
        float a=max(0.,dot(sunDir,n)),hemi=.5+.5*n.y;
        float spec=pow(max(0.,dot(n,h)),28.);
        float rim=pow(1.-abs(dot(v,n)),3.);
        float sheen=.0;
        #ifdef HERO
          vec2 cell=vec2(vH.x*31.+vH.z*4.,(vH.z-vH.y)*73.);
          vec2 fw=fwidth(cell);
          float amount=1.-smoothstep(.45,1.6,max(fw.x,fw.y));
          float p=hash(floor(cell));
          vec2 gap=abs(fract(cell)-.5);
          float cut=smoothstep(.41,.50,max(gap.x,gap.y));
          color*=mix(1.,(.72+.36*p)*(1.-.43*cut),amount);
          float line=step(.956,p)*step(.15,gap.x)*step(gap.y,.17);
          sheen=line*amount*.48;
        #endif
        vec3 fill=mix(vec3(.027,.045,.089),vec3(.19,.257,.387),hemi);
        float bounce=max(0.,dot(n,vec3(.28,.63,.62)));
        vec3 c=color*(fill+keyTone*a+vec3(.14,.175,.2)*bounce);
        c+=vec3(.49,.72,1.)*(.16*spec+.066*rim)+keyTone*spec*.27*a;
        #ifdef HERO
          float horizon=smoothstep(.12,.93,1.-abs(dot(n,v)));
          float edge=smoothstep(-.19,.25,dot(n,sunDir));
          c+=keyTone*edge*pow(horizon,4.)*.16;
          c+=color*vTint*pow(max(0.,-vH.x),6.)*.38;
          c+=vec3(.37,.65,1.)*.057*pow(max(0.,dot(n,normalize(vec3(-.42,.75,.6)+v))),14.);
        #endif
        c+=vTint*(.07*rim+sheen)+color*(light*2.);
        #ifdef FLASHES
          for(int i=0;i<4;i++){
            vec3 l=flashes[i].xyz-vP;
            float r=flashes[i].w;
            float intensity=max(0.,1.-length(l)/(r+.01));
            float light=max(0.,dot(n,normalize(l)));
            c+=vec3(1.,.35,.096)*(color+.16)*intensity*intensity*(.42+3.9*light);
          }
        #endif
        #ifdef WRECK
        ${scorch}
        #endif
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  })
}
export function instances(geometry, material, capacity) {
  const mesh = new T.InstancedMesh(geometry, material, capacity)
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.setColorAt(0, colors[0])
  mesh.instanceColor.setUsage(T.DynamicDrawUsage)
  mesh.count = 0
  return mesh
}

// One small offscreen renderer serves all hangar previews. No per-tile WebGL contexts.
let studio
const photoCache = new Map()
export function studioRenderer() {
  if (studio) return studio
  const canvas = document.createElement('canvas')
  const options = { antialias: true, alpha: true, powerPreference: 'low-power' }
  const gl = canvas.getContext('webgl2', options)
  const renderer = gl
    ? new T.WebGLRenderer({ canvas, context: gl, ...options })
    : new CanvasRenderer(canvas)
  if (gl) renderer.setClearColor(0, 0)
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(28, 1, 0.01, 30)
  const matrix = new T.Matrix4()
  studio = { renderer, scene, camera, matrix, gl }
  return studio
}
export function forgetPhotos() {
  photoCache.clear()
}
export function portrait(m, canvas, tint, angle = 0, back = false, tilt = 0, zoom = 1) {
  const { renderer, scene, camera, matrix } = studioRenderer()
  renderer.setSize(canvas.width, canvas.height, false)
  camera.aspect = canvas.width / canvas.height
  camera.position
    .set(back ? -1.6 : 1.6, 1.8, 3.45)
    .normalize()
    .multiplyScalar(
      ((m.geometry.boundingSphere.radius + 0.03) *
        (m.geometry.boundingBox?.max.y > 0.65 ? 4.85 : 3.35)) /
        zoom,
    )
  camera.lookAt(0, 0, 0)
  camera.updateProjectionMatrix()
  const mesh = instances(m.geometry, hullMaterial(m.map), 1)
  mesh.count = 1
  mesh.setMatrixAt(
    0,
    matrix.makeRotationFromEuler(new T.Euler(tilt, angle + (back ? Math.PI : 0), 0)),
  )
  mesh.setColorAt(0, tint)
  scene.add(mesh)
  renderer.render(scene, camera)
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(renderer.domElement, 0, 0)
  scene.remove(mesh)
  mesh.dispose()
  mesh.material.dispose()
}
export async function preview(canvas, bp, back = false) {
  if (!canvas) return
  const key = modelKey(bp),
    tag = [key, bp.faction, back, canvas.width, canvas.height].join('.')
  canvas.dataset.request = tag
  try {
    let img = photoCache.get(tag)
    if (!img) {
      const m = await model(key, bp)
      if (!canvas.isConnected || canvas.dataset.request !== tag) {
        if (m.temporary) m.geometry.dispose()
        return
      }
      if (photoCache.size > 72) photoCache.delete(photoCache.keys().next().value)
      img = document.createElement('canvas')
      img.width = canvas.width
      img.height = canvas.height
      portrait(m, img, new T.Color(factions[bp.faction].color), 0, back)
      if (m.temporary) m.geometry.dispose()
      photoCache.set(tag, img)
    }
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0)
  } catch (error) {
    canvas.title = error.message
  }
}
