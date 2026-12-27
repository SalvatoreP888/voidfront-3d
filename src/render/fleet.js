import { FireControl, tailFraction } from './fire-control.js'
import { Wakes } from './wakes.js'
import { torpedoGeometry } from './torpedo.js'
import { wreckGeometry, effectNear, wreckDrift } from './fracture.js'
import { basalt } from './belt.js'
import { helm, orient } from './attitude.js'
import { cruiseHull } from './cruise.js'
import * as T from 'three'
import { bases, DROP, LIVE, SPOOL, WARP, stationDrop } from '../simulation/theater.js'
import { modelsFor, hullMaterial, instances, livery, colors } from './models.js'
import { custom, modelKey, models } from '../assets.js'
import { Ribbons, Sparks, Contacts, teamHue, fire, white, upload } from './particles.js'
import { cap, shipAt, live } from './camera.js'

const v = new T.Vector3(),
  m = new T.Matrix4(),
  size = new T.Vector3(),
  q = new T.Quaternion()
const euler = new T.Euler(),
  pose = new T.Matrix4()
const neutral = new T.Color(0xb8dfeb)
const pale = [0.76, 0.85, 1]
const danger = [1, 0.21, 0.045]
const lanes = [0xb1dfff, 0xff9980].map((n) => new T.Color(n))
function rendererGroup(scene, g, mat, capacity) {
  const mesh = instances(g, mat, capacity)
  scene.add(mesh)
  return mesh
}
function add(mesh, matrix, color) {
  const i = mesh.count
  if (i >= mesh.instanceMatrix.count) return
  mesh.setMatrixAt(i, matrix)
  mesh.setColorAt(i, color)
  mesh.count++
}
function flush(mesh) {
  mesh.visible = mesh.count > 0
  if (mesh.visible) {
    upload(mesh.instanceMatrix, mesh.count)
    upload(mesh.instanceColor, mesh.count)
  }
}
const axisZ = new T.Vector3(0, 0, 1)
const nose = new T.Vector3(1, 0, 0),
  rotation = new T.Quaternion()
function shellMaterial() {
  return new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    vertexShader: `
      attribute float lifetime;
      varying vec3 tint,n,v,local;
      varying float age;
      void main(){
        vec4 p=instanceMatrix*vec4(position,1.);
        age=lifetime;
        tint=sqrt(instanceColor);
        local=normal;
        n=normalize(mat3(instanceMatrix)*normal);
        v=cameraPosition-p.xyz;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader: `
      varying vec3 tint,n,v,local;
      varying float age;
      float grid(vec2 p) {
        vec2 s=vec2(1.,1.73205);
        vec2 a=mod(p,s)-s*.5;
        vec2 b=mod(p+s*.5,s)-s*.5;
        vec2 uv=abs(dot(a,a)<dot(b,b)?a:b);
        float d=max(uv.x,dot(uv,vec2(.5,.866025)));
        return smoothstep(.435,.48,d);
      }
      void main(){
        vec3 q=normalize(local);
        float rim=1.-abs(dot(normalize(n),normalize(v)));
        float theta=acos(clamp(q.z,-1.,1.));
        float t=1.-age;
        float front=abs(theta-(.06+2.85*pow(age,.78)));
        float wave=exp(-12.*front)*t;
        float glow=exp(-1.82*theta)*t;
        float spark=exp(-5.8*theta)*t*t;
        float cells=grid(q.xy*10.5)*(1.-smoothstep(.57,1.55,theta));
        float power=pow(rim,3.)*t*t*.48+wave*.84+glow*(.33+cells*.93);
        gl_FragColor=vec4(tint*power+vec3(1.0)*spark*1.86,1.);
      }`,
  })
}
// An expanding shock front has a thin bright leading edge, a second
// compression band and a broken, softer wake. All three share one annulus
// and one draw call per frame. Derivatives keep distant fronts subpixel.
function compressionWave() {
  return new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    forceSinglePass: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 pt;
      varying vec3 light;
      void main(){
        pt=position.xy;
        light=sqrt(instanceColor);
        gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 pt;
      varying vec3 light;
      void main(){
        float r=length(pt);
        vec2 d=pt/r;
        float nearBand=sin(dot(d,vec2(11.,7.)))*sin(dot(d,vec2(-9.,14.)));
        float small=sin(dot(d,vec2(64.,-33.)) + nearBand*5.);
        float rippled=1.-r+nearBand*.012+small*.004;
        float px=max(.006,fwidth(r));
        float edge=max(.011,px*.68);
        float falloff=exp(-abs(rippled)*11.);
        float peak=exp(-abs(rippled)/edge)*(.011/edge);
        float cloud=exp(-abs(rippled-.065+nearBand*.028)*10.)*smoothstep(.0,.1,rippled);
        float inner=exp(-abs(rippled-.092+small*.011)*57.);
        float rays=.67+.23*nearBand+.10*small;
        float blur=1.-smoothstep(.035,.2,px);
        float transmission=smoothstep(.57,.66,r)*(1.-smoothstep(1.,1.16,r));
        vec3 rim=mix(light,vec3(max(light.r,light.b)),.28);
        vec3 wake=light*(.18*falloff+.22*inner*blur+.138*cloud*(1.+small*.28));
        gl_FragColor=vec4((wake+rim*.81*peak)*rays*transmission,1.);
      }`,
  })
}

function shrapnel(light) {
  return new T.ShaderMaterial({
    uniforms: { sun: { value: light.sun } },
    vertexShader: `
      varying vec3 n,heat;
      void main(){
        n=normalize(mat3(instanceMatrix)*normal);
        heat=instanceColor;
        gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform vec3 sun;
      varying vec3 n,heat;
      void main(){
        vec3 norm=normalize(n);
        float light=.16+.62*max(0.,dot(norm,sun));
        float edge=smoothstep(.54,.89,abs(norm.x));
        gl_FragColor=vec4(vec3(.55,.66,.78)*light+heat*(.18+.84*edge),1.);
      }`,
  })
}
// This surface lies in the stock gate's YZ aperture. The GLB holds the coils.
// Additive light leaves the flight path visible even during a mass departure.
function fieldMaterial() {
  return new T.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    transparent: true,
    side: T.DoubleSide,
    forceSinglePass: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 st;
      varying vec3 tint;
      varying float power;
      void main(){
        st=position.xy;
        float k=max(instanceColor.r,instanceColor.b);
        power=clamp(k-1.,0.,1.);
        tint=sqrt(instanceColor/k);
        gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform float time;
      varying vec2 st;
      varying vec3 tint;
      varying float power;
      void main(){
        float r=length(st);
        if(r>1.0)discard;
        float a=atan(st.y,st.x+1.e-6);
        float d=1.-r;
        float arc=sin(4.*a+9.*d-time*1.8);
        float wave=sin(8.*a-17.*d+time*3.1);
        float warp=sin(23.*d+time*5.+.6*arc+.29*wave);
        float filament=pow(.5+.5*warp,4.);
        float edge=exp(-21.*d)+.29*exp(-7.*d);
        float light=edge*(.42+.16*arc)+power*(edge*.33+filament*.16+.023);
        gl_FragColor=vec4(tint*light+vec3(.42*power*edge),1.);
      }`,
  })
}
function batchPosition(x, y, z, rx, ry, rz, r) {
  q.setFromEuler(euler.set(rx, ry, rz))
  return m.compose(v.set(x, y, z), q, size.setScalar(r))
}
export class FleetRenderer {
  async init(b, soft) {
    this.soft = soft
    this.scene = new T.Scene()
    this.models = await modelsFor(b)
    this.kinds = b.templates.map((d) => modelKey(d.bp))
    this.near = new Map()
    this.wrecks = new Map()
    this.firing = new Map()
    this.flashes = Array.from({ length: 4 }, () => new T.Vector4(0, 0, 0, 0))
    this.flashRanks = new Float32Array(4)
    this.groups = []
    this.mid = {}
    this.small = {}
    this.light = { sun: new T.Vector3(), color: new T.Vector3() }
    this.limit = soft ? 6 : 48
    this.midLimit = soft ? 960 : 6500
    const create = (g, mat, n) => {
      const mesh = rendererGroup(this.scene, g, mat, n)
      this.groups.push(mesh)
      return mesh
    }
    for (const [key, model] of this.models)
      this.near.set(
        key,
        create(
          model.geometry,
          key === 'asteroid' && !custom(models.asteroid.file)
            ? basalt(this.light, this.flashes)
            : hullMaterial(model.map, true, this.flashes, this.light),
          key === 'asteroid' ? 96 : Math.max(24, this.limit),
        ),
      )
    const plans = b.templates.map(({ bp }, i) =>
      bp.modular ? (bp.kind < 2 ? 'scout-2' : 'aegis-' + bp.kind) : this.kinds[i],
    )
    for (const key of new Set(plans)) {
      this.mid[key] = create(
        cruiseHull(key),
        hullMaterial(null, false, null, this.light),
        this.midLimit,
      )
      this.small[key] = create(
        cruiseHull(key, true),
        hullMaterial(null, false, null, this.light),
        this.midLimit,
      )
    }
    if (b.war && !custom(models.gate.file)) {
      this.fields = create(new T.PlaneGeometry(2, 2), fieldMaterial(), 2)
      this.fieldColor = new T.Color()
    }
    this.torpedo = create(torpedoGeometry(), hullMaterial(null, true, this.flashes, this.light), 1)
    this.relay = create(cruiseHull('relay'), hullMaterial(null, false, null, this.light), 28)
    this.shields = create(
      new T.SphereGeometry(1, soft ? 18 : 36, soft ? 12 : 24),
      shellMaterial(),
      64,
    )
    this.life = new T.InstancedBufferAttribute(new Float32Array(64), 1)
    this.life.setUsage(T.DynamicDrawUsage)
    this.shields.geometry.setAttribute('lifetime', this.life)
    this.shields.renderOrder = 5
    this.rings = create(
      new T.RingGeometry(0.57, 1.16, this.soft ? 54 : 96),
      compressionWave(),
      this.soft ? 18 : 68,
    )
    this.rings.renderOrder = 5
    this.debris = create(
      new T.IcosahedronGeometry(1).scale(1, 0.31, 0.66),
      shrapnel(this.light),
      720,
    )
    const capacity = b.capacity || Math.max(4096, b.ships.length * 24)
    const frame = b.war ? b.engine.frame() : null
    this.dots = new Contacts(this.scene, frame?.points ?? new Float32Array(capacity * 5))
    this.particles = new Sparks(this.scene, 12000)
    this.beams = new Ribbons(this.scene, 13500)
    this.fireControl = new FireControl()
    this.wakes = new Wakes()
    this.screen = frame?.screen ?? new Float32Array(capacity * 4)
    this.attitudes = new Float32Array(capacity * 5)
    this.large = []
    this.head = new Int32Array(100)
    this.next = new Int32Array(capacity)
    this.visible = frame?.visible ?? new Int32Array(capacity)
    this.viewProjection = new T.Matrix4()
    this.frustum = new T.Frustum()
    this.bounds = new T.Sphere()
    this.tint = new T.Color()
    this.detailBudget = 1
    this.meshKeys = new Set(
      [...this.models.values()].filter((m) => !m.temporary).map((m) => m.geometry),
    )
    this.lod = plans.map((key) => this.mid[key])
    this.tiny = plans.map((key) => this.small[key])
    this.warpLines = Array.from({ length: soft ? 380 : 930 }, (_, i) => [
      Math.sin(i * 75.83),
      Math.cos(i * 75.83),
      35 + ((i * 479) % 1100),
      (i * 211) % 3380,
    ])
  }
  dispose() {
    for (const mesh of this.groups) mesh.dispose()
    this.scene.traverse((o) => {
      if (o.geometry && !this.meshKeys.has(o.geometry)) o.geometry.dispose()
      o.material?.uniforms?.sheet?.value?.dispose()
      o.material?.dispose()
    })
  }
  pick(b, x, y) {
    let rank = Infinity,
      id = -1
    const coords = this.screen
    for (let k = 0; k < this.inView; k++) {
      const i = this.visible[k],
        p = 4 * i
      const d = (x - coords[p]) ** 2 + (y - coords[p + 1]) ** 2
      if (d > Math.max(8, coords[p + 2] * 0.53) ** 2) continue
      const score = d / Math.max(1, coords[p + 2]) + coords[p + 3] * 0.001
      if (score < rank && live(b, i)) {
        rank = score
        id = i
      }
    }
    return id < 0 ? null : shipAt(b, id)
  }
  actors(b, cam, lead, dt) {
    const { camera, width, height } = cam
    const e = this.viewProjection.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    ).elements
    const scale = (this.scale = height * camera.projectionMatrix.elements[5])
    const a = b.a,
      n = a ? b.n : b.ships.length
    this.inView = this.midCount = 0
    this.pass = null
    this.large.length = 0
    this.head.fill(-1)
    // On CPU WebGL retain the complete subject and its escorts first.
    // Restore the larger budgets when paused or rendered at high quality.
    const constrained = this.soft && this.detailBudget < 0.76
    const heroLimit = constrained ? 2 : this.limit * this.detailBudget
    this.minPixels = constrained ? 6.6 : this.soft ? 5.5 : 3.8
    this.detailPixels = constrained ? 22 : 15
    this.lodLimit = this.midLimit * this.detailBudget
    const priorityId = cam.mode === 'Follow' || cam.mode === 'Chase' ? cam.follow : cam.subject
    const section = a && priorityId >= 0 && cam.distance < 360 ? a.flight[priorityId] : 0
    this.brightness = cam.distance > 22000 ? 1.06 : n > 50000 ? 0.88 : n > 25000 ? 0.95 : 1.06
    this.fadeDistance = Math.max(cam.distance * 1.5, 4300)
    this.showWakes = !cam.reduced && cam.distance < 3200 && cam.trails === 0
    this.time = b.tick / 60 + lead
    this.lead = lead
    // A mount can acquire a new target before the old flash has faded.
    // Take the actual bearing from the last launch in the flight queue.
    this.firing.clear()
    if (a && cam.system === 1 && cam.distance < 20000) {
      for (let k = b.cast.length - 1; k >= 0; k--) {
        const shot = b.cast[k]
        if (this.time * 60 - shot.t > 9) break
        if (shot.t === a.fireAt[shot.i]) this.firing.set(shot.i, shot)
      }
    }
    this.zoom = scale / cam.distance
    const frame = a ? b.engine.project(n, cam, lead, e, scale, priorityId, this.minPixels) : null
    if (frame) {
      this.screen = frame.screen
      this.visible = frame.visible
      this.dots.buffer.array = frame.points
      this.dots.count = frame.count
      this.inView = frame.detail + frame.count
    }
    const coords = this.screen
    const count = frame ? frame.detail : n
    for (let k = 0; k < count; k++) {
      const i = frame ? frame.nearby[k] : k
      const s = a ? null : b.ships[i]
      let screen, w, px
      if (frame) {
        const off = i * 4
        screen = coords[off + 2]
        w = coords[off + 3]
        px = ((coords[off] * 2) / width - 1) * w
      } else {
        if (s.dead !== null) continue
        const x = s.x + s.vx * lead
        const y = (s.z || 0) + (s.vz || 0) * lead
        const z = s.y + s.vy * lead
        const r = s.d.r
        w = e[3] * x + e[7] * y + e[11] * z + e[15]
        if (w < Math.max(1, r * 1.1)) continue
        if (i !== priorityId && w < cam.distance * 0.84 && w < r * 12 && cam.mode === 'Director')
          continue
        px = e[0] * x + e[4] * y + e[8] * z + e[12]
        const py = e[1] * x + e[5] * y + e[9] * z + e[13]
        if (Math.abs(px) > w + 3 * r || Math.abs(py) > w + 3 * r) continue
        screen = (r * scale) / w
        this.visible[this.inView++] = i
        const off = i * 4
        coords[off] = (0.5 + (px * 0.5) / w) * width
        coords[off + 1] = (0.5 - (py * 0.5) / w) * height
        coords[off + 2] = screen
        coords[off + 3] = w
        if (screen < this.minPixels && i !== priorityId && i !== cam.selected[0]) {
          this.distant(b, i, x, y, z, r, w)
          continue
        }
      }
      if (w < 355 && w < (this.pass?.depth || 355) && i !== priorityId && dt > 0) {
        const vx = a ? a.vx[i] : s.vx,
          vy = a ? a.vz[i] : s.vz || 0,
          vz = a ? a.vy[i] : s.vy
        const lateral = (e[0] * vx + e[4] * vy + e[8] * vz) / camera.projectionMatrix.elements[0]
        if (Math.abs(lateral) > 93 && Math.abs(px) < 0.86 * w)
          this.pass = { i, depth: w, pan: px / w, lateral }
      }
      if (
        screen > (this.soft ? 74 : 46) ||
        i === priorityId ||
        i === cam.selected[0] ||
        (section && a.flight[i] === section && screen > 13)
      ) {
        this.large.push(i)
      } else {
        // Bucket by apparent size. Rendering in spawn order starves the second
        // side of meshes, especially after crossing the 50,000 ship mark.
        const bin = Math.floor(screen)
        this.next[i] = this.head[bin]
        this.head[bin] = i
      }
    }
    this.large.sort((u, v) => coords[v * 4 + 2] - coords[u * 4 + 2])
    for (let k = 0; k < this.large.length; k++) {
      const i = this.large[k]
      this.drawShip(
        b,
        i,
        coords[i * 4 + 2],
        k < heroLimit ||
          i === priorityId ||
          i === cam.selected[0] ||
          (section && a.flight[i] === section),
      )
    }
    for (let bin = this.head.length - 1; bin >= 0; bin--) {
      for (let i = this.head[bin]; i !== -1; i = this.next[i]) {
        if (this.midCount < this.lodLimit) this.drawShip(b, i, coords[i * 4 + 2], false)
        else if (a)
          this.distant(
            b,
            i,
            a.x[i] + a.vx[i] * lead,
            a.z[i] + a.vz[i] * lead,
            a.y[i] + a.vy[i] * lead,
            a.r[i],
            coords[i * 4 + 3],
          )
        else this.drawShip(b, i, coords[i * 4 + 2], false)
      }
    }
  }
  // At an orbital distance even a battleship is smaller than a pixel.
  // Make the columns legible by resolving one drive plume per moving wing.
  // Neither the bearing nor the head of the plume is a route prediction.
  passage(b, cam) {
    const a = b.a
    const fade = cap((cam.distance - 37000) / 69000, 0, 1)
    const factor = Math.min(1, 300 / b.wings.length)
    const e = this.viewProjection.elements
    for (let i = 0; i < b.n; i++) {
      if (a.wing[i] !== i || a.phase[i] !== LIVE) continue
      const group = a.group[i]
      if ((Math.imul(group, 2654435761) >>> 0) / 4294967296 > factor) continue
      const dx = a.vx[i],
        dy = a.vz[i],
        dz = a.vy[i]
      const speed = Math.sqrt(dx * dx + dy * dy + dz * dz)
      if (speed < 1400) continue
      const x = a.x[i] + dx * this.lead
      const y = a.z[i] + dy * this.lead
      const z = a.y[i] + dz * this.lead
      const depth = e[3] * x + e[7] * y + e[11] * z + e[15]
      if (depth <= 0) continue
      const px = (2 * depth) / this.scale
      const length = Math.min(6, (px * (18 + (group % 9))) / speed)
      const light = fade * cap((speed - 1400) / 2320, 0, 1)
      const hue = teamHue[a.side[i]]
      this.beams.add(
        x - dx * length,
        y - dy * length,
        z - dz * length,
        x,
        y,
        z,
        1.65 * px,
        hue,
        light * 0.28,
      )
      this.particles.add(x, y, z, 11 * px, hue, light * 0.65)
    }
  }
  distant(b, i, x, y, z, r, w) {
    const side = b.a ? b.a.side[i] : b.ships[i].side
    this.dots.add(
      x,
      y,
      z,
      Math.min(r * 1.35, (w * 5.2) / this.scale),
      side,
      this.brightness *
        (0.82 + ((i * 113) % 9) * 0.042) *
        cap(1.31 - (w * 0.43) / this.fadeDistance, 0.29, 1),
    )
  }
  drawShip(b, i, px, hero) {
    const a = b.a,
      s = a ? null : b.ships[i],
      side = a ? a.side[i] : s.side
    const type = a ? a.type[i] : s.type
    const x = a ? a.x[i] + a.vx[i] * this.lead : s.x + s.vx * this.lead
    const y = a ? a.z[i] + a.vz[i] * this.lead : (s.z || 0) + (s.vz || 0) * this.lead
    const z = a ? a.y[i] + a.vy[i] * this.lead : s.y + s.vy * this.lead
    const r = a ? a.r[i] : s.d.r,
      d = b.templates[type]
    const vx = a ? a.vx[i] : Math.cos(s.angle),
      vy = a ? a.vz[i] : (s.vz || 0) / Math.max(1, s.d.speed),
      vz = a ? a.vy[i] : Math.sin(s.angle)
    const speed = Math.sqrt(vx * vx + vy * vy + vz * vz)
    const stopped = a && speed < 2
    orient(
      pose,
      this.attitudes,
      i,
      this.time,
      side,
      stopped ? 0 : vx,
      stopped ? 0 : vy,
      stopped ? 0 : vz,
      helm(d.bp.kind),
    )
    const dx = pose.elements[0],
      dy = pose.elements[1],
      dz = pose.elements[2]
    pose.scale(size.setScalar(r)).setPosition(x, y, z)
    const key = this.kinds[type],
      foe = teamHue[side]
    if (!hero) this.midCount++
    add(
      hero ? this.near.get(key) : px > this.detailPixels ? this.lod[type] : this.tiny[type],
      pose,
      livery[side][d.bp.faction],
    )
    const fx = this.particles,
      beams = this.beams
    const phase = a ? a.phase[i] : -1
    const charge = phase === SPOOL || phase === DROP || phase === WARP
    const pulse = 0.86 + 0.11 * Math.sin((i % 129) + this.time * 31)
    const thrust =
      (a ? cap(speed / 200, 0.27, 1.3) : cap(Math.hypot(s.vx, s.vy) / s.d.speed, 0.28, 1.2)) * pulse
    if (hero) {
      for (const nozzle of this.models.get(key).engines) {
        v.set(nozzle[0], nozzle[1], nozzle[2]).applyMatrix4(pose)
        const len = Math.min(
          r * nozzle[3] * (charge ? 29 : 5.8) * thrust,
          this.screen[i * 4 + 3] * 0.57,
        )
        beams.add(
          v.x - dx * len,
          v.y - dy * len,
          v.z - dz * len,
          v.x,
          v.y,
          v.z,
          Math.max(0.65, r * nozzle[3] * (charge ? 2.1 : 1.5)),
          foe,
          charge ? 1.31 : 1.75,
        )
        fx.add(v.x, v.y, v.z, r * nozzle[3] * 10, foe, charge ? 1.6 : 1.15)
      }
    }
    const tiny = px < 12
    const tail = r * (charge ? (tiny ? 2.5 : 5.1) : tiny ? 0.62 : 1.02) * thrust
    const X = x - dx * r * 0.74,
      Y = y - dy * r * 0.74,
      Z = z - dz * r * 0.74
    if (this.showWakes && phase === LIVE && a.flight[i] && speed > 48 && px > 5) {
      if (speed < 640) this.wakes.draw(beams, i, this.time, foe, X, Y, Z, px, speed)
      else {
        const span = Math.min(27, 510 / px)
        beams.add(X - dx * span, Y - dy * span, Z - dz * span, X, Y, Z, 0.37, foe, 0.21)
      }
    }
    // The distant jet stands in for the nozzles on a simplified hull.
    // Overlaying both plumes at jump speed washes out the individual drives.
    if (!hero) {
      beams.add(
        X - dx * tail,
        Y - dy * tail,
        Z - dz * tail,
        X,
        Y,
        Z,
        r * (charge ? 0.41 : 0.19),
        foe,
        (charge ? 1.13 : 0.84) * (tiny ? 0.61 : 1),
      )
      if (!tiny) fx.add(X, Y, Z, r * (charge ? 2.2 : 1.15), foe, 0.67)
    }
    if (px > 17) {
      if (a) {
        const emergence = this.time * 60 - a.enter[i]
        if (phase === DROP && emergence >= 0 && emergence < 28) {
          const wave = emergence / 28
          this.tint.copy(colors[side]).multiplyScalar((1 - wave) * 1.2)
          add(
            this.rings,
            batchPosition(
              x - dx * r * (wave * 6),
              y,
              z,
              0,
              Math.PI * 0.5,
              0,
              r * (0.5 + Math.sqrt(wave) * 2.1),
            ),
            this.tint,
          )
          fx.add(x, y, z, r * 6, foe, (1 - wave) * 1.5)
        }
        const shot = this.firing.get(i)
        if (shot) {
          // Light the bow when closing, the facing rail when firing abeam.
          const age = (this.time * 60 - shot.t) / 9
          const mount = d.battery[a.gun[i] - 1]
          const file = mount ? ((mount.i % 15) - 7) / 14 : 0
          v.set(shot.tx - shot.x, shot.tz - shot.z, shot.ty - shot.y).normalize()
          const along = dx * v.x + dy * v.y + dz * v.z
          const offset = 0.49 * along + file * (1 - Math.abs(along))
          const mx = x + r * (dx * offset + v.x * 0.33) + pose.elements[4] * 0.095
          const my = y + r * (dy * offset + v.y * 0.33) + pose.elements[5] * 0.095
          const mz = z + r * (dz * offset + v.z * 0.33) + pose.elements[6] * 0.095
          const scale = shot.k === 'rail' ? 1.34 : 1
          const light = (1 - age) ** 2 * scale
          fx.add(mx, my, mz, r * (1.27 + age * 0.51), foe, 2.65 * light)
          if (px >= 32) {
            fx.add(mx, my, mz, r * 0.44, white, 3.1 * light)
            const length = r * scale * (0.21 + 0.37 * age)
            beams.add(
              mx,
              my,
              mz,
              mx + v.x * length,
              my + v.y * length,
              mz + v.z * length,
              Math.max(1.2, r * 0.052),
              foe,
              light * 2.5,
            )
          }
        }
      }
      const age = this.time * 60 - (a ? a.hitAt[i] : s.hitAt)
      if (
        age >= 0 &&
        age < 19 &&
        (a ? a.shield[i] : s.shield) > 0 &&
        this.shields.count < this.life.count
      ) {
        const j = a?.struckBy[i] ?? -1
        if (j >= 0) v.set(a.x[j] - x, a.z[j] - y, a.y[j] - z)
        if (j < 0 || v.lengthSq() < 0.1) v.set(dx, dy, dz)
        v.normalize()
        q.setFromUnitVectors(axisZ, v)
        const u = age / 19
        const radius = r * (1.08 + 0.11 * Math.sin(u * Math.PI))
        this.life.setX(this.shields.count, u)
        m.makeRotationFromQuaternion(q).scale(size.setScalar(radius)).setPosition(x, y, z)
        add(this.shields, m, colors[side])
        if (px > 30 && u < 0.48)
          fx.add(
            x + v.x * radius,
            y + v.y * radius,
            z + v.z * radius,
            r * 0.97,
            foe,
            2.65 * (1 - u / 0.48),
          )
      }
      const hp = (a ? a.hull[i] : s.hull) / d.hull
      if (hp < 0.58) {
        // Keep the breach, the wake and the marker attached to the same local
        // surfaces during pitch and bank. The shield and warp batches reuse m.
        const sideOffset = i % 2 ? -0.18 : 0.18
        v.set(0, 0.31, sideOffset).applyMatrix4(pose)
        fx.add(v.x, v.y, v.z, r * (0.77 + thrust * 0.42), danger, 1.2)
        for (let j = 0; j < 4; j++) {
          const off = (this.time * 2.4 + j * 0.25) % 1
          v.set(-off, 0.31 + off * 0.42, sideOffset).applyMatrix4(pose)
          fx.add(v.x, v.y, v.z, r * 0.39, fire, (1 - off) * 0.88)
        }
      }
      if (hero && Math.sin(i + this.time * 3.55) > 0.81) {
        v.set(-0.74, 0.23, 0).applyMatrix4(pose)
        fx.add(v.x, v.y, v.z, r * 0.32, white, 1.35)
      }
    }
  }
  waypoint(b, cam) {
    const reticle = cam.destination
    if (!reticle || !live(b, cam.selected[0]) || (b.war && cam.system !== 1)) return
    const ship = shipAt(b, cam.selected[0]),
      color = teamHue[ship.side]
    const { x, y, z } = cam.movePoint(reticle.x, reticle.y, b, ship)
    const r = cam.distance * 0.022,
      k = r * 0.063
    const beams = this.beams
    for (let j = 0; j < 24; j++) {
      const a = (j * Math.PI) / 12,
        t = ((j + 1) * Math.PI) / 12
      beams.add(
        x + r * Math.cos(a),
        z,
        y + r * Math.sin(a),
        x + r * Math.cos(t),
        z,
        y + r * Math.sin(t),
        k,
        color,
        1.86,
      )
    }
    beams.add(x, reticle.floor, y, x, z, y, k * 1.3, white, 1.8)
    beams.add(x - r * 0.5, reticle.floor, y, x + r * 0.5, reticle.floor, y, k, color, 1.8)
    beams.add(x, reticle.floor, y - r * 0.5, x, reticle.floor, y + r * 0.5, k, color, 1.8)
    this.particles.add(x, z, y, r * 1.5, color, 1.24)
    if (b.war && ship.system !== 1) return
    for (let j = 0; j < 20; j++) {
      const a = j / 20,
        t = (j + 0.7) / 20
      beams.add(
        ship.x * (1 - a) + x * a,
        ship.z * (1 - a) + z * a,
        ship.y * (1 - a) + y * a,
        ship.x * (1 - t) + x * t,
        ship.z * (1 - t) + z * t,
        ship.y * (1 - t) + y * t,
        k * 0.72,
        color,
        1.45,
      )
    }
  }
  landmarks(b, cam) {
    const id = cam.system,
      t = this.time
    if (id > 2) {
      const sign = id === 3 ? 1 : -1,
        p = cam.focus
      for (const [co, si, rad, offset] of this.warpLines) {
        const x = p.x + sign * (1680 - ((offset + t * 2110) % 3380))
        const y = p.y + co * rad,
          z = p.z + si * rad
        this.beams.add(x, y, z, x + sign * (120 + rad * 0.27), y, z, 1.6, teamHue[id - 3], 0.58)
      }
      this.particles.add(p.x + sign * 4300, p.y, p.z, 5100, teamHue[id - 3], 0.41)
      return
    }
    if (b.war) {
      // Instanced gates and relays share a draw call with no object-level
      // frustum culling. Reject the entire installation, including its glow.
      this.frustum.setFromProjectionMatrix(this.viewProjection)
      for (const [j, [name, x, y, z]] of bases[id].entries()) {
        const isGate = name.includes('Gate')
        const key = isGate ? 'gate' : 'station'
        const side = (id === 1 ? j : id) / 2
        const r = isGate ? b.gateRadius[side] : id === 1 ? 221 : 254
        this.bounds.center.set(x, isGate ? z : z - stationDrop, y)
        this.bounds.radius = r * 2 + stationDrop
        if (!this.frustum.intersectsSphere(this.bounds)) continue
        const color =
          id === 0
            ? colors[0]
            : id === 2
              ? colors[1]
              : b.nodes[j].owner === 0
                ? neutral
                : colors[(b.nodes[j].owner + 1) / 2]
        const distance =
          (cam.camera.position.x - x) ** 2 +
          (cam.camera.position.y - z + stationDrop) ** 2 +
          (cam.camera.position.z - y) ** 2
        const distant = !isGate && distance > (r * (this.soft ? 32 : 92)) ** 2
        add(
          distant ? this.relay : this.near.get(key),
          batchPosition(
            x,
            isGate ? z : z - stationDrop,
            y,
            isGate ? 0 : 0.16,
            isGate ? 0 : t * 0.095,
            0,
            r,
          ),
          color,
        )
        if (isGate && this.fields) {
          const traffic = b.traffic[side][3]
          const spool =
            id === 1
              ? 0
              : cap((t * 60 - b.a.leave[b.flag[side]] + 141) / 120, 0, 1) *
                cap((b.a.leave[b.flag[side]] + 220 - t * 60) / 64, 0, 1)
          const charge = Math.max(
            spool,
            Math.min(1, Math.sqrt(traffic / Math.max(1, b.count[side] * 0.1))),
          )
          this.fields.material.uniforms.time.value = t
          this.fieldColor.copy(color).multiplyScalar((1 + charge) / Math.max(color.r, color.b))
          add(
            this.fields,
            batchPosition(x + r * 0.14, z + r * 0.03, y, 0, Math.PI / 2, 0, r * 0.591),
            this.fieldColor,
          )
        }
        this.particles.add(x, z - 350, y, r * 3.2, id === 1 ? pale : teamHue[id / 2], 0.36)
      }
    } else if (b.wide) {
      for (const n of b.nodes)
        add(
          this.soft ? this.relay : this.near.get('station'),
          batchPosition(n.x, -79, n.y, 0, t * 0.22, 0, 53),
          n.control === 0 ? neutral : colors[+(n.control > 0)],
        )
    }
    const e = this.viewProjection.elements
    for (let j = 0; j < (this.soft ? 20 : 70); j++) {
      const angle = j * 19.857 + t * 0.0013
      const distance = (b.war ? (id === 1 ? 5100 : 5500) : 1740) + Math.cos(j * 1.49) * 1300
      const r = 6 + ((j * 271) % 47)
      const x = Math.cos(angle) * distance
      const y = -1200 + Math.cos(3 * angle) * 410 + Math.sin(j * 0.73) * 350
      const z = Math.sin(angle) * distance
      const depth = e[3] * x + e[7] * y + e[11] * z + e[15]
      // Under the automatic low-detail budget, a distant pebble is
      // smaller than the backdrop stars but can cost 3,136 triangles.
      if (depth < r || depth > (this.scale * r) / (this.soft && this.detailBudget < 0.76 ? 3.2 : 1))
        continue
      const max = depth + r * 5
      if (
        Math.abs(e[0] * x + e[4] * y + e[8] * z + e[12]) > max ||
        Math.abs(e[1] * x + e[5] * y + e[9] * z + e[13]) > max
      )
        continue
      add(
        this.near.get('asteroid'),
        batchPosition(x, y, z, j, t * 0.08 + j, t * 0.093, r),
        lanes[j % 2],
      )
    }
  }
  breakHull(b, p, x, y, z, t) {
    const type = b.a.type[p.id]
    const key = this.kinds[type]
    let mesh = this.wrecks.get(key)
    if (!mesh) {
      const model = this.models.get(key)
      const source = model.geometry
      if (
        this.wrecks.size >= 18 ||
        (source.index?.count ?? source.attributes.position.count) > 180000
      )
        return
      const count = this.soft ? 2 : 6
      mesh = rendererGroup(
        this.scene,
        wreckGeometry(source, count),
        hullMaterial(model.map, true, this.flashes, this.light, true),
        count,
      )
      this.wrecks.set(key, mesh)
      this.groups.push(mesh)
    }
    if (mesh.count >= mesh.instanceMatrix.count) return
    orient(pose, this.attitudes, p.id, p.t / 60, p.side, p.vx, p.vz, p.vy, 4.6)
    pose.scale(size.setScalar(p.size)).setPosition(x, y, z)
    mesh.geometry.attributes.age.setX(mesh.count, t)
    add(mesh, pose, livery[p.side][b.templates[type].bp.faction])
  }
  salvos(b, cam) {
    const now = this.time * 60
    this.flashRanks.fill(0)
    for (const f of this.flashes) f.w = 0
    this.fireControl.count = 0
    if (cam.missile && cam.trails !== 2) {
      const { p, x, y, z, dx, dy, dz, roll } = cam.missile
      q.setFromUnitVectors(nose, v.set(dx, dy, dz)).multiply(rotation.setFromAxisAngle(nose, roll))
      m.compose(v.set(x, y, z), q, size.setScalar(4))
      add(this.torpedo, m, colors[p.side])
      const tint = teamHue[p.side]
      const glow = 1.19 + 0.09 * Math.sin(now * 0.54)
      for (const [tail, width, strength] of [
        [5.8, 0.89, 1.56],
        [11.4, 1.63, 0.63],
      ]) {
        this.beams.add(
          x - dx * tail,
          y - dy * tail,
          z - dz * tail,
          x - dx * 3.48,
          y - dy * 3.48,
          z - dz * 3.48,
          width,
          tint,
          glow * strength,
        )
      }
      this.particles.add(x - dx * 3.65, y - dy * 3.65, z - dz * 3.65, 4.1, tint, glow)
    }
    if (b.war && cam.system !== 1) return
    if (b.war) {
      const a = b.a,
        filter = this.fireControl
      const lens = this.scale * 0.5
      const e = this.viewProjection.elements
      filter.select(b, cam, this.viewProjection, now)
      // A medium shot can cover thousands of units of space between
      // the lines. Keep the leading edge of each visible round legible.
      // Only the selected ship's exchange gets the stronger close-up flash.
      const thin = cap(3920 / cam.distance, 0.56, 1)
      const featured = cam.mode === 'Chase' || cam.mode === 'Follow' ? cam.follow : cam.subject
      const selected = cam.selected[0]
      const quiet = cam.trails === 1
      const density = cap(1.18 - filter.count / 310, 0.68, 1)
      for (let k = 0; k < filter.count; k++) {
        const p = b.cast[filter.indices[k]]
        const side = a.side[p.i],
          hue = teamHue[side]
        const beam = p.k === 'arc' || p.k === 'beam',
          rocket = p.k === 'missile' || p.k === 'lens'
        const focus = p.i === featured || p.j === featured || p.i === selected || p.j === selected
        const battery = a.r[p.i] > 70
        const w = (beam ? 2.35 : p.k === 'rail' ? 2.04 : rocket ? 1.65 : 1.08) * (focus ? 1.48 : 1)
        const bore = Math.min(w * (battery ? 2.38 : 1), Math.max(w, cam.distance * 0.0036))
        const progress = beam ? 1 : cap((now - p.t) / (p.at - p.t), 0, 1)
        const dx = (rocket ? a.x[p.j] : p.tx) - p.x
        const dy = (rocket ? a.z[p.j] : p.tz) - p.z
        const dz = (rocket ? a.y[p.j] : p.ty) - p.y
        const x = p.x + dx * progress,
          y = p.z + dy * progress,
          z = p.y + dz * progress
        const depth = e[3] * x + e[7] * y + e[11] * z + e[15]
        // A shell has a thin white-hot core and a luminous envelope.
        // Preserve both at line-of-battle distance. The per-tile limit
        // stays the same, and coverage still fades on the system map.
        const span = focus ? 7.6 : quiet ? 3.3 : battery ? 5.7 : 4.26
        const width = Math.max(bore, (0.5 * span * depth) / lens)
        const tail = beam
          ? 1
          : Math.min(progress, tailFraction(p, Math.sqrt(dx * dx + dy * dy + dz * dz), depth, lens))
        const fade = 1 - cap((cam.distance - 10000) / 14000, 0, 1)
        const power =
          thin *
          (beam ? 1.31 : 1.41) *
          (focus ? 1.48 : quiet ? 0.85 : density) *
          fade *
          cap(1.41 - depth / Math.max(4250, cam.distance * 3.2), 0.61, 1)
        this.beams.add(
          x - dx * tail,
          y - dy * tail,
          z - dz * tail,
          x,
          y,
          z,
          width,
          hue,
          power * (battery ? 1.25 : 1),
        )
        if (depth < 5200 || rocket || focus || battery)
          this.particles.add(
            x,
            y,
            z,
            Math.min(
              Math.max(
                bore * (rocket ? 10 : 8),
                (depth * (focus ? 13 : battery ? 9.5 : 7.8)) / lens,
              ),
              (depth * 25) / lens,
            ),
            rocket ? fire : hue,
            power * (rocket ? 1.13 : 1.08),
          )
      }
    } else
      for (const p of b.shots) {
        const team = teamHue[b.ships[p.owner].side]
        const guided = p.type === 'missile' || p.type === 'lens'
        const len = guided ? 47 : p.type === 'rail' ? 66 : 24
        this.beams.add(
          p.x - len * Math.cos(p.angle),
          (p.z || 0) - len * (p.slope || 0),
          p.y - len * Math.sin(p.angle),
          p.x,
          p.z || 0,
          p.y,
          guided ? 3.7 : 2.8,
          team,
          1.62,
        )
        this.particles.add(p.x, p.z || 0, p.y, guided ? 24 : 16, guided ? fire : team, 1.41)
      }
    if (b.war && cam.distance > 24000) return
    const fx = b.fx
    const camera = cam.camera.position
    let count = 0
    const budget = (this.soft ? 480 : 1450) * this.detailBudget
    let wrecks = 0
    const limit = this.soft ? 3 : 9
    const hero =
      cam.mode === 'Wreck'
        ? cam.loss.id
        : cam.mode === 'Follow' || cam.mode === 'Chase'
          ? cam.follow
          : cam.subject
    // Cull by distance before applying the effects budget. Stepping over
    // every nth event causes different ships to vanish on consecutive frames
    // and can even miss the destruction of the one under the camera.
    const reach2 = (cam.distance * 2.1 + 1690) ** 2
    for (let i = fx.length - 1; i >= 0; i--) {
      const p = fx[i],
        t = (now - p.t) / 60
      const priority = b.war && p.id === hero
      if (count >= budget && !priority) continue
      if (p.type !== 'blast' && t > 0.21) continue
      const drift = p.type === 'blast' ? t * wreckDrift : 0
      const x = p.x + (p.vx || 0) * drift,
        y = (p.z || 0) + (p.vz || 0) * drift,
        z = p.y + (p.vy || 0) * drift
      const d2 = (x - camera.x) ** 2 + (y - camera.y) ** 2 + (z - camera.z) ** 2
      if (d2 > reach2) continue
      const size = p.size
      if (d2 < 1) continue
      if (b.war) {
        const e = this.viewProjection.elements
        const w = e[3] * x + e[7] * y + e[11] * z + e[15]
        if (
          w < effectNear(size, priority) ||
          Math.abs(e[0] * x + e[4] * y + e[8] * z + e[12]) > w + size * 6 ||
          Math.abs(e[1] * x + e[5] * y + e[9] * z + e[13]) > w + size * 6
        )
          continue
      }
      const pixels = (size * cam.height) / Math.sqrt(d2)
      if (p.type === 'blast') {
        // Interceptors are tiny beside a capital. A brief fuel flash
        // remains visible after the hull has gone below one pixel.
        if (b.war && pixels < 1.42) {
          if (t >= 0 && t < 0.33 && pixels > 0.17) {
            const flare = cap(pixels * 1.64, 0.38, 1) * (1 - t / 0.33)
            const radius = Math.sqrt(d2) / this.scale
            this.particles.add(x, y, z, radius * 34, fire, flare * 1.9)
            this.particles.add(x, y, z, radius * 10, white, flare * 3.8)
            count++
          }
          continue
        }
        if (t < 0 || t >= 1.95) continue
        if (b.war && (priority || (pixels > (this.soft ? 44 : 24) && wrecks < limit))) {
          this.breakHull(b, p, x, y, z, t)
          wrecks++
        }
        const growth = 1 - Math.exp(-8 * t)
        const u = Math.min(t, 0.86) / 0.86
        if (t < 0.68)
          this.particles.add(x, y, z, size * (6 + 4 * growth), fire, 2.15 * (1 - t / 0.68))
        if (t < 0.28) this.particles.add(x, y, z, size * 3.8, white, 5 * (1 - t / 0.28))
        if (t < 0.86 && pixels > 3)
          this.particles.add(x, y, z, size * (1.4 + growth * 4.4), white, 0.96, 1 + u * 15)
        if (t < 0.7 && pixels > 2) {
          // The four strongest nearby blasts light the hulls in world space.
          const score = pixels * (1 - t / 0.7)
          let slot = 0
          for (let k = 1; k < 4; k++) if (this.flashRanks[k] < this.flashRanks[slot]) slot = k
          if (this.flashRanks[slot] < score) {
            this.flashRanks[slot] = score
            this.flashes[slot].set(x, y, z, Math.min(475, size * 19) * (1 - t / 0.7))
          }
        }
        if (pixels > 9) {
          if (t < 0.59 && size > 9) {
            const wave = t / 0.59
            this.tint.setRGB(1, 0.45, 0.1).multiplyScalar(0.83 * (1 - wave) ** 2)
            add(
              this.rings,
              batchPosition(
                x,
                y,
                z,
                p.id || 1,
                0.24,
                t * 0.22,
                size * (0.4 + 5.1 * Math.sqrt(wave)),
              ),
              this.tint,
            )
          }
          if (t < 0.085 && pixels > 29)
            cam.shake = Math.max(cam.shake, Math.min(0.006, pixels * 0.000055))
          const shells = pixels > 35 ? 22 : 7
          for (let j = 0; j < shells; j++) {
            // Golden-angle directions cover the whole blast. Individual torn
            // panels retain ship momentum, tumble and cool independently.
            const angle = (p.id ?? p.t) * 17.71 + j * 2.39996323
            const vz = ((j * 13 + 7) % 23) / 11 - 1
            const lateral = Math.sqrt(1 - vz * vz)
            const distance = (0.6 + t * (0.93 + ((j * 7) % 19) * 0.22)) * size
            const a = x + Math.cos(angle) * distance * lateral
            const b = y + vz * distance
            const c = z + Math.sin(angle) * distance * lateral
            const hot = Math.exp(-t * (1.4 + (j % 4) * 0.31))
            const fade = cap((1.94 - t) * 1.45, 0, 1)
            add(
              this.debris,
              batchPosition(
                a,
                b,
                c,
                angle + t * ((j % 7) + 1),
                angle + t * 4,
                t * (9 - j),
                size * (0.045 + (j % 5) * 0.038) * fade,
              ),
              this.tint.setRGB(hot * 2.12, hot * 0.76, hot * 0.27),
            )
            this.particles.add(a, b, c, size * 0.72, fire, hot * 1.84)
            if (j < 4 && pixels > 24 && size > 12) {
              const f = (t - 0.08 - j * 0.108) / 0.68
              if (f >= 0 && f < 1) {
                this.particles.add(
                  a,
                  b,
                  c,
                  size * (0.76 + 2.16 * Math.sqrt(f)),
                  white,
                  0.89 * (1 - f),
                  1 + f * 15,
                )
                this.particles.add(a, b, c, size * 3.15, fire, 1.74 * (1 - f) ** 2)
              }
            }
          }
        }
      } else if (p.type === 'beam') {
        if (t < 0.14)
          this.beams.add(
            x,
            y,
            z,
            p.end.x,
            p.end.z || 0,
            p.end.y,
            4.1,
            teamHue[p.side],
            2.2 - t * 14,
          )
      } else if (b.war && pixels > 2.2 && t < 0.21) {
        // The center of a hit ship is hidden by its mesh. Carry the flash
        // out onto the struck face in the direction of the incoming shell.
        const a = b.a
        const attacker = a.struckBy[p.id]
        if (attacker < 0) continue
        const shield = p.type === 'shield'
        v.set(a.x[attacker] - x, a.z[attacker] - y, a.y[attacker] - z).normalize()
        const age = t / 0.21
        const radius = size * (shield ? 1.08 : 0.69)
        const fx = x + v.x * radius + p.vx * t,
          fy = y + v.y * radius + p.vz * t,
          fz = z + v.z * radius + p.vy * t
        const hue = shield ? teamHue[p.side] : fire
        this.particles.add(fx, fy, fz, size * (1.43 + age), hue, 1.96 * (1 - age))
        this.particles.add(fx, fy, fz, size * 0.49, white, 3.21 * (1 - age) ** 2)
      } else if (!b.war && t < 0.21 && pixels > 2.2) {
        const hue =
          p.type === 'warp' || p.type === 'shield' || p.type === 'flash' ? teamHue[p.side] : fire
        this.particles.add(
          x,
          y,
          z,
          size * (p.type === 'flash' ? 5 : 2.75),
          hue,
          1.4 * (1 - t / 0.24),
        )
      } else continue
      count++
    }
  }
  illuminate(cam) {
    const { sun, color } = this.light
    if (cam.system >= 3) {
      sun.set(cam.system === 3 ? 1 : -1, 0.32, 0.18).normalize()
      color.set(0.68, 1.15, 1.77)
      return
    }
    // Multiple suns contribute according to their projected area. A slight
    // ambient fill keeps the silhouette legible against the night side.
    sun.setScalar(0)
    color.setScalar(0)
    let total = 0
    for (const star of cam.space.current?.items || []) {
      if (!star.isStar) continue
      star.mesh.getWorldPosition(v).sub(cam.focus)
      const power = star.r ** 2 / Math.max(1, v.lengthSq())
      sun.addScaledVector(v.normalize(), power)
      const tint = star.mesh.material.uniforms.tint.value
      color.x += 1.48 * power
      color.y += (0.69 + Math.sqrt(tint.g) * 0.55) * power
      color.z += (0.59 + Math.sqrt(tint.b) * 0.49) * power
      total += power
    }
    if (total) {
      sun.normalize()
      color.multiplyScalar(1 / total)
    } else {
      sun.set(0.42, 0.93, 0.63).normalize()
      color.set(1.32, 1.17, 0.98)
    }
  }
  draw(b, cam, lead, dt, w, h, clean = false) {
    this.illuminate(cam)
    for (const mesh of this.groups) mesh.count = 0
    this.actors(b, cam, lead, dt)
    if (b.war && cam.system === 1 && cam.distance > 37000 && cam.trails === 0) this.passage(b, cam)
    if (!clean) this.waypoint(b, cam)
    this.landmarks(b, cam)
    this.salvos(b, cam)
    if (this.shields.count) upload(this.life, this.shields.count)
    for (const mesh of this.wrecks.values())
      if (mesh.count) upload(mesh.geometry.attributes.age, mesh.count)
    for (const mesh of this.groups) flush(mesh)
    this.dots.flush(h, b.war ? cap((cam.distance - 65000) / 180000, 0, 1) : 0)
    this.particles.flush(h)
    this.beams.flush(w, h)
  }
}
