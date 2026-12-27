import * as T from 'three'
import { DEAD, LIVE, stationDrop, systems } from '../simulation/theater.js'
import { helm, orient } from './attitude.js'
import { wreckDrift } from './fracture.js'
import { directWar } from './director.js'
import { flightMembers } from './flights.js'
import { activeFronts, sectorAt } from '../simulation/fronts.js'

export const cap = (x, a, b) => Math.min(b, Math.max(a, x))
export const shipAt = (b, id) => (b.war ? b.ship(id) : b.ships[id])
export const live = (b, id) =>
  id != null && (b.war ? id >= 0 && id < b.n && b.a.phase[id] !== DEAD : b.ships[id]?.dead === null)
const up = new T.Vector3(0, 1, 0)
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const vec = new T.Vector3()
const center = new T.Vector3()
const mount = new T.Matrix4()
const eye = new T.Vector3()
const forward = new T.Vector3()
const deckUp = new T.Vector3()

export class CameraRig {
  constructor() {
    this.camera = new T.PerspectiveCamera(48, 1, 0.7, 5600000)
    this.focus = new T.Vector3()
    this.goal = new T.Vector3()
    this.ray = new T.Raycaster()
    this.plane = new T.Plane()
    this.keys = new Set()
    this.reset()
  }
  reset() {
    this.moment = null
    this.mode = 'Director'
    this.film = false
    this.deck = this.mounted = false
    this.shot = this.ending = this.loss = null
    this.pinnedFront = -1
    this.cutOffset = 0
    this.focal = 48
    this.offsetX = this.offsetY = this.bank = 0
    this.tempo = 1
    this.follow = -1
    this.tracking = 0
    this.front = -1
    this.subject = -1
    this.system = -1
    this.distance = this.radius = 3400
    this.yaw = this.azimuth = 0
    this.pitch = this.altitude = 0.41
    this.focusTick = -500
    this.selected = []
    this.destination = null
    this.pointer = null
    this.hover = -1
    this.snap = true
    this.segment = ''
    this.keys.clear()
    this.transition = 0
    this.jumpCut = false
    this.lastLock = -1
    this.trackedAt = new T.Vector3()
    this.shake = 0
  }
  resize(w, h) {
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.width = w
    this.height = h
  }
  positionAt(b, id, lead = 0) {
    const a = b.war ? b.a : null,
      s = a ? null : b.ships[id]
    if (a)
      this.goal.set(a.x[id] + a.vx[id] * lead, a.z[id] + a.vz[id] * lead, a.y[id] + a.vy[id] * lead)
    else this.goal.set(s.x + s.vx * lead, (s.z || 0) + (s.vz || 0) * lead, s.y + s.vy * lead)
  }
  setSystem(id) {
    if (id === this.system) return
    this.jumpCut = id >= 3 || this.system >= 3
    this.transition = this.reduced || this.system < 0 ? 0 : 1
    this.system = id
    this.snap = true
  }
  manual(id) {
    this.setSystem(id)
    this.mode = 'Fleet'
    this.subject = -1
    this.front = -1
  }
  sector(war, id) {
    this.setSystem(1)
    this.front = id
    this.mode = 'Front'
    this.subject = -1
    const n = war.nodes[id]
    this.goal.set(n.fireX, n.fireZ, n.fireY)
    this.azimuth = Math.atan(0.18 * Math.cos(n.id * 1.431)) + (id % 2 ? -0.09 : 0.09)
    this.altitude = 0.177
    this.radius = this.frontRadius(n)
    this.snap = true
    this.transition = this.reduced ? 0 : 0.48
  }
  frontRadius(n) {
    return (
      Math.min(3070, 1570 + Math.sqrt(n.presence[0] + n.presence[1]) * 9) *
      Math.max(1, 1.43 / this.camera.aspect)
    )
  }
  nextFront(war) {
    const hot = activeFronts(war)
    if (!hot.length) return this.sector(war, 1)
    const current =
      this.front >= 0 ? this.front : sectorAt(this.focus.x, this.focus.z, this.focus.y)
    this.sector(war, hot[(hot.indexOf(current) + 1) % hot.length])
  }
  waypoint(system, x, y, z, radius = 2200) {
    this.setSystem(system)
    this.mode = 'Free'
    this.front = -1
    this.goal.set(x, z, y)
    this.azimuth = 0
    this.radius = radius
    this.altitude = 0.79
    this.subject = -1
  }
  observe(body) {
    this.subject = -1
    this.mode = 'Orbit'
    this.follow = -1
    this.tracking = 0
    this.front = -1
    this.body = body
    this.azimuth = body.isStar ? 0 : Math.atan2(body.mesh.position.x, body.mesh.position.z) + 2.03
    this.altitude = 0.34
    this.radius = Math.max(810, body.r * 4.45) * Math.max(1, 1.08 / this.camera.aspect)
    body.mesh.getWorldPosition(this.goal)
    this.snap = true
    this.transition = this.reduced ? 0 : 0.65
  }
  lock(b, id, chase = false, deck = false, formation = false) {
    if (!live(b, id)) return
    this.tracking = 0
    this.follow = id
    this.division = formation && b.war && b.a.flight[id] ? flightMembers(b, id) : null
    this.subject = -1
    this.deck = !!(b.war && chase && deck)
    this.front = b.war ? b.wings[b.a.group[id]].site : -1
    this.mode = chase ? 'Chase' : 'Follow'
    const s = shipAt(b, id)
    this.radius = this.division
      ? 104 * Math.max(1, 1.24 / this.camera.aspect)
      : Math.max(b.war && b.a.flight[id] ? 12 : 32, (s.r || s.d.r) * (chase ? 5.35 : 7))
    this.azimuth = s.side ? 0.76 : -0.76
    this.altitude = 0.3
    this.snap =
      formation ||
      this.mounted ||
      this.reduced ||
      this.system < 0 ||
      (b.war && this.system !== s.system)
  }
  // The previous deck position can be inside the explosion or looking
  // past it. Frame the actual loss, then reveal the surrounding exchange.
  lostShip(b) {
    const s = shipAt(b, this.follow)
    this.follow = this.subject = this.front = -1
    this.tracking = 0
    this.deck = false
    this.mode = 'Free'
    if (!s || s.dead == null) return
    const origin = new T.Vector3(s.x, s.z || 0, s.y)
    const radius = Math.max(this.distance, (s.r || s.d.r) * 5, 49)
    if (b.war && s.system === 1) {
      const id = sectorAt(s.x, s.y, s.z)
      const n = b.nodes[id]
      const d = Math.hypot(n.fireX - s.x, n.fireY - s.y, n.fireZ - s.z)
      if (d < 4600 && radius <= this.frontRadius(n)) this.front = id
    }
    this.mode = 'Wreck'
    this.loss = {
      id: s.id,
      drift: new T.Vector3(s.vx, s.vz || 0, s.vy).multiplyScalar(b.war ? wreckDrift : 0),
      name: s.name,
      start: s.dead / 60,
      origin,
      radius,
      yaw: this.yaw,
      pitch: this.pitch,
    }
  }
  pullBack(b, t) {
    const { start, origin, radius, yaw, pitch } = this.loss
    const n = this.front >= 0 ? b.nodes[this.front] : null
    const age = t - start
    const u = this.reduced ? 1 : cap((age - 0.28) / 2.65, 0, 1)
    const move = u * u * (3 - 2 * u)
    const wide = n ? this.frontRadius(n) : Math.max(radius, b.war ? 1540 : 560)
    this.goal.copy(origin).addScaledVector(this.loss.drift, Math.min(1.95, age) * (1 - move))
    this.radius = radius + (wide - radius) * move
    if (n) {
      // Shift the focus only once the frame is wide enough for both.
      this.goal.lerp(center.set(n.fireX, n.fireZ, n.fireY), move * move)
      const bearing = Math.atan(0.18 * Math.cos(n.id * 1.431))
      const direction = Math.cos(yaw - bearing) < 0 ? Math.PI : 0
      this.azimuth = yaw + wrap(bearing + direction - yaw) * move
      this.altitude = pitch + (0.177 - pitch) * move
      // When a ship breaks up beside a relay, arc above or below it.
      // Otherwise the camera can pass directly through the station.
      const dz = origin.y - (n.z - stationDrop)
      const gap = Math.hypot(origin.x - n.x, dz, origin.z - n.y)
      const avoid = cap((1250 - gap) / 850, 0, 1) * Math.sin(Math.PI * u) ** 2 * (dz < 0 ? -1 : 1)
      this.goal.y += avoid * Math.min(265, this.radius * 0.52)
      this.altitude = cap(this.altitude + avoid * 0.35, -1.55, 1.55)
      this.focal = 48 - 14 * move
    }
    this.snap = true
    if (age >= 3.1) this.mode = n ? 'Front' : 'Free'
  }
  // Bolt the lens to the hull. Use the same smoothed pose the renderer
  // uses for this frame, including when paused or after a steep bank.
  deckCamera(b, id, t, dolly = 0.5) {
    const a = b.a
    const r = a.r[id]
    const type = a.type[id]
    if (!this.fleet && this.mountId !== id) {
      this.mountId = id
      this.mountState = new Float32Array(5)
    }
    const posture = this.fleet?.attitudes ?? this.mountState
    const stopped = a.vx[id] ** 2 + a.vy[id] ** 2 + a.vz[id] ** 2 < 4
    orient(
      mount,
      posture,
      this.fleet ? id : 0,
      t,
      a.side[id],
      stopped ? 0 : a.vx[id],
      stopped ? 0 : a.vz[id],
      stopped ? 0 : a.vy[id],
      helm(b.templates[type].bp.kind),
    )
    const model = this.fleet?.models.get(this.fleet.kinds[type])
    const height = model?.geometry.boundingBox.max.y ?? 0.32
    eye
      .set(-0.48 + 0.24 * dolly, height + 0.12 - 0.085 * dolly, 0.13 - 0.14 * dolly)
      .applyMatrix4(mount)
    forward.set(1, -0.307 + 0.117 * dolly, -0.113 + 0.075 * dolly).transformDirection(mount)
    deckUp.set(0, 1, 0).transformDirection(mount)
    this.mounted = true
    this.positionAt(b, id, t - b.tick / 60)
    this.radius = Math.max(4, r * 2.3)
    this.goal.addScaledVector(eye, r).addScaledVector(forward, this.radius)
    this.azimuth = Math.atan2(-forward.x, -forward.z)
    this.altitude = -Math.asin(cap(forward.y, -1, 1))
    this.focal = 68 - dolly * 10 + (this.camera.aspect < 0.9 ? 13 : 0)
    this.snap = true
  }
  director(front = -1) {
    this.moment = null
    this.pinnedFront = front
    this.passageOffset = 0
    this.cutOffset = 0
    this.mode = 'Director'
    this.front = -1
    this.focusTick = -500
    this.segment = ''
  }
  // Edit camera time only. Neither switching fronts nor cutting the next
  // shot changes the battle time or generates a gameplay order.
  cut(b, front) {
    const next = this.shot?.next
    const pin = front ?? this.pinnedFront
    const auto = front === -1
    const passage = this.passageOffset
    this.director(pin)
    if (b.contact < 0 && !auto) this.passageOffset = (passage || 0) + 1
    if (b.contact >= 0 && !auto) {
      const elapsed = (b.tick - b.contact) / 60
      this.cutOffset = (front === undefined && Number.isFinite(next) ? next : 0) - elapsed
    }
    this.still = null
    this.snap = true
  }
  // The opening travels with real command ships. If one is lost, pick a survivor
  // where weapons are actually firing, with occasional wide shots for orientation.
  directorId(b, side) {
    if (b.war && (this.mode === 'Front' || this.mode === 'Wreck') && this.front >= 0) {
      const n = b.nodes[this.front]
      const a = b.a
      let pick = -1,
        best = -1
      for (let i = 0; i < b.n; i++) {
        if (a.phase[i] !== LIVE || sectorAt(a.x[i], a.y[i], a.z[i]) !== n.id) continue
        const d2 = (a.x[i] - n.fireX) ** 2 + (a.y[i] - n.fireY) ** 2 + (a.z[i] - n.fireZ) ** 2
        const rank = (a.r[i] + (b.tick - a.fireAt[i] < 120 ? 90 : 0)) / (1 + d2 / 12500000)
        if (rank > best) {
          best = rank
          pick = i
        }
      }
      if (pick >= 0) return pick
    }
    const flag = b.war ? b.commandShip(side) : b.flag[side]
    if (live(b, flag) && (!b.war || b.a.system[flag] === 1)) return flag
    if (b.war) {
      const a = b.a
      let pick = -1,
        best = -1
      for (let i = 0; i < b.n; i++) {
        if (a.phase[i] === DEAD || a.side[i] !== side) continue
        const rank =
          a.r[i] + (a.phase[i] === LIVE ? 100 : 0) + (b.tick - a.fireAt[i] < 120 ? 100 : 0)
        if (rank > best) {
          pick = i
          best = rank
        }
      }
      return pick
    }
    return b.ships.find((s) => s.side === side && s.dead === null)?.id ?? -1
  }
  autoFrame(b, t) {
    if (!b.war) {
      this.setSystem(b.config.map)
      const f = this.directorId(b, 0),
        g = this.directorId(b, 1)
      if (f < 0 || g < 0) return
      const p = b.ships[f],
        q = b.ships[g]
      this.goal.set((p.x + q.x) * 0.5, (p.z + q.z) * 0.5, (p.y + q.y) * 0.5)
      this.radius =
        Math.max(
          390,
          Math.hypot(q.x - p.x, q.y - p.y) * 0.95,
          Math.sqrt(b.n || b.ships.length) * 68,
        ) * Math.max(1, 1.42 / this.camera.aspect)
      this.azimuth = 0.42 * Math.sin(t * 0.145)
      this.altitude = b.wide ? 0.84 : 0.28 + 0.22 * (1 + Math.sin(t * 0.27))
      if (t > 4.3 && t % 15 > 10) {
        this.positionAt(b, f)
        this.radius = Math.max(108, p.d.r * 7)
        this.azimuth = -0.9
        this.altitude = 0.25
      }
      return
    }
    directWar(this, b, t)
  }
  safeFrame() {
    const clear = this.height < 551 ? 196 : this.width < 761 ? 230 : 282
    return cap((0.63 * this.height) / (this.height - clear), 0.91, 1.66)
  }
  fleetFrame(b) {
    if (!b.war) this.setSystem(b.config.map)
    else if (this.system < 0) this.setSystem(0)
    if (b.war && this.system <= 2) {
      this.front = -1
      this.subject = -1
      this.altitude = 1.33
      this.azimuth = 0
      if (this.system === 1) {
        this.goal.set(0, 0, 5040)
        this.radius = Math.max(740000 * this.safeFrame(), 804000 / this.camera.aspect)
      } else {
        const [x, y, z] = systems[this.system].origin
        this.goal.set(x * 0.72, z * 0.53, y * 0.6)
        this.radius = Math.max(694000, 784000 / this.camera.aspect)
      }
      return
    }
    let minX = 1e8,
      minY = 1e8,
      minZ = 1e8,
      maxX = -1e8,
      maxY = -1e8,
      maxZ = -1e8
    const a = b.a
    for (let i = 0; i < (a ? b.n : b.ships.length); i++) {
      if (a ? a.phase[i] === DEAD || a.system[i] !== this.system : b.ships[i].dead !== null)
        continue
      const x = a ? a.x[i] : b.ships[i].x,
        y = a ? a.y[i] : b.ships[i].y,
        z = a ? a.z[i] : b.ships[i].z || 0
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
      minZ = Math.min(minZ, z)
      maxZ = Math.max(maxZ, z)
    }
    const flat = minX > maxX
    const dx = flat ? 10200 : maxX - minX + 320,
      dy = flat ? 5800 : maxY - minY + 320,
      dz = flat ? 0 : maxZ - minZ
    this.goal.set((minX + maxX) / 2, (minZ + maxZ) / 2, (minY + maxY) / 2)
    this.azimuth = 0
    this.altitude = 1.26
    this.radius = Math.max(dy * 1.43 + dz * 0.62, (dx * 1.43) / this.camera.aspect, 480)
  }
  updateCamera(b, dt, lead) {
    const t = b.tick / 60 + lead
    if (
      b.war &&
      this.system >= 3 &&
      (this.mode === 'Fleet' || this.mode === 'Free') &&
      !b.traffic[this.system - 3][3] &&
      b.firstArrival[this.system - 3] >= 0
    )
      this.manual(1)
    if ((this.mode === 'Follow' || this.mode === 'Chase') && !live(b, this.follow)) {
      const newLead = this.division && b.a.lead[this.follow]
      const wingman =
        this.division && (live(b, newLead) ? newLead : this.division.find((id) => live(b, id)))
      if (wingman != null) this.follow = wingman
      else this.lostShip(b)
    }
    this.focal = 48
    this.missile = null
    this.mounted = false
    this.bank = this.offsetX = this.offsetY = 0
    this.tempo = 1
    this.caption = ''
    if (this.mode === 'Director') this.autoFrame(b, t)
    else if (this.mode === 'Wreck') this.pullBack(b, t)
    else if (this.mode === 'Fleet') this.fleetFrame(b)
    else if (this.mode === 'Orbit') this.body.mesh.getWorldPosition(this.goal)
    else if (this.mode === 'Front') {
      this.focal = 34
      const n = b.nodes[this.front]
      this.goal.set(n.fireX, n.fireZ, n.fireY)
    } else if (this.mode === 'Follow' || this.mode === 'Chase') {
      const id = this.follow
      this.setSystem(b.war ? b.a.system[id] : b.config.map)
      this.positionAt(b, id)
      if (this.mode === 'Chase' && this.deck && b.war) this.deckCamera(b, id, t)
      else if (this.mode === 'Chase') {
        const s = shipAt(b, id)
        const vx = s.vx || 0,
          vy = s.vy || 0,
          vz = s.vz || 0
        this.azimuth =
          Math.hypot(vx, vy) > 1 ? Math.atan2(-vx, -vy) : ((s.side ? 1 : -1) * Math.PI) / 2
        const slope = Math.atan2(vz, Math.hypot(vx, vy))
        // Looking straight down the wake flattens both arms of a V into one row.
        if (this.division) this.azimuth += s.side ? -0.25 : 0.25
        this.altitude = cap((this.division ? 0.56 : 0.23) - slope, -0.92, 1.22)
      }
    }
    if (this.mode === 'Free' && this.keys.size) {
      const travel = this.radius * dt * (this.keys.has('ShiftLeft') ? 1.9 : 0.51)
      const press = (k) => Number(this.keys.has('Key' + k))
      const east = press('D') - press('A'),
        north = press('W') - press('S')
      this.goal.x += travel * (Math.cos(this.azimuth) * east - Math.sin(this.azimuth) * north)
      this.goal.z -= travel * (Math.sin(this.azimuth) * east + Math.cos(this.azimuth) * north)
      this.goal.y += travel * (press('E') - press('Q'))
    }
    const aimed = this.mode === 'Director' && b.war
    const ease =
      this.snap || (aimed && (this.subject >= 0 || this.front < 0 || this.shot?.line))
        ? 1
        : 1 - Math.exp(-dt * (this.mode === 'Director' ? 2.5 : 8.5))
    const id =
      this.mode === 'Chase' || this.mode === 'Follow'
        ? this.follow
        : this.mode === 'Director' &&
            b.war &&
            live(b, this.subject) &&
            b.a.system[this.subject] === this.system
          ? this.subject
          : -1
    // Follow velocity exactly while easing only the offset from a camera change.
    // Otherwise fast ships run out of the frame as the camera catches up.
    if (id >= 0 && !this.mounted) {
      this.positionAt(b, id, lead)
      const flight = aimed ? this.shot?.members : this.division
      if (flight && b.war) {
        // Weight nearby survivors. A disabled fighter falling astern
        // cannot drag the lens back across the system.
        const a = b.a
        let dx = 0,
          dy = 0,
          dz = 0,
          total = 1
        for (const j of flight) {
          if (j === id || !live(b, j) || a.system[j] !== this.system) continue
          const x = a.x[j] + a.vx[j] * lead - this.goal.x
          const y = a.z[j] + a.vz[j] * lead - this.goal.y
          const z = a.y[j] + a.vy[j] * lead - this.goal.z
          const weight = cap((175 ** 2 - (x * x + y * y + z * z)) / 125 ** 2, 0, 1)
          dx += weight * x
          dy += weight * y
          dz += weight * z
          total += weight
        }
        // The section can stretch out in a turn. Keep its leader framed
        // as we move closer, even when the rest are still pulling around.
        const safe =
          (aimed && this.shot.kind === 'Dogfight' ? 0.095 : 0.28) *
          this.radius *
          Math.min(1, this.camera.aspect)
        const weight = Math.min(1 / total, safe / Math.max(1, Math.hypot(dx, dy, dz)))
        this.goal.x += dx * weight
        this.goal.y += dy * weight
        this.goal.z += dz * weight
      }
      if (this.lastLock === id && !this.snap) this.focus.add(this.goal).sub(this.trackedAt)
      this.trackedAt.copy(this.goal)
    }
    this.lastLock = this.mounted ? -1 : id
    this.radius = cap(this.radius, 4, 3200000)
    if (ease === 1) {
      // An exact cut also keeps a paused deck shot still across redraws.
      this.distance = this.radius
      this.yaw = this.azimuth
      this.pitch = this.altitude
      this.focus.copy(this.goal)
    } else {
      this.distance *= Math.pow(this.radius / this.distance, ease)
      this.yaw += wrap(this.azimuth - this.yaw) * ease
      this.pitch += (this.altitude - this.pitch) * ease
      this.focus.lerp(this.goal, ease)
    }
    const r = this.distance,
      x = Math.sin(this.yaw) * Math.cos(this.pitch),
      y = Math.sin(this.pitch),
      z = Math.cos(this.yaw) * Math.cos(this.pitch)
    this.camera.position.set(x, y, z).multiplyScalar(r).add(this.focus)
    vec.copy(this.focus)
    if (this.shake > 0.0001 && !this.reduced) {
      vec.x += this.shake * r * Math.sin(t * 73)
      vec.y += this.shake * r * Math.sin(t * 57)
      this.shake *= Math.exp(-dt * 8)
    }
    const near = cap(this.distance * 0.00075, 0.7, 400)
    const camera = this.camera
    const ox = -this.offsetX * this.width * 0.5
    const oy = this.offsetY * this.height * 0.5
    if (
      Math.abs(camera.near - near) > near * 0.05 ||
      camera.fov !== this.focal ||
      (camera.view?.enabled &&
        (camera.view.offsetX !== ox ||
          camera.view.offsetY !== oy ||
          camera.view.fullWidth !== this.width ||
          camera.view.fullHeight !== this.height)) ||
      (!camera.view?.enabled && (ox || oy))
    ) {
      camera.near = near
      camera.fov = this.focal
      if (ox || oy) camera.setViewOffset(this.width, this.height, ox, oy, this.width, this.height)
      else camera.clearViewOffset()
    }
    camera.up.copy(this.mounted && !this.reduced ? deckUp : up)
    camera.lookAt(vec)
    if (this.bank) camera.rotateZ(this.bank)
    this.camera.updateMatrixWorld()
    this.snap = false
    this.transition = Math.max(0, this.transition - dt * 2.6)
    if (this.reduced) this.tempo = 1
  }
  orbit(dx, dy, pan) {
    this.front = -1
    if (pan) {
      this.mode = 'Free'
      const units = (this.distance * 0.89) / this.height
      this.goal.addScaledVector(vec.setFromMatrixColumn(this.camera.matrixWorld, 0), -dx * units)
      this.goal.addScaledVector(vec.setFromMatrixColumn(this.camera.matrixWorld, 1), dy * units)
    } else {
      if (this.mode !== 'Orbit')
        this.mode = this.mode === 'Follow' || this.mode === 'Chase' ? 'Follow' : 'Free'
      this.azimuth -= dx * 0.005
      this.altitude = cap(this.altitude + dy * 0.005, -1.55, 1.55)
    }
  }
  zoom(x, y, factor) {
    if (this.mounted && this.mode === 'Chase') {
      this.mode = 'Follow'
      this.deck = false
    }
    if (!['Follow', 'Chase', 'Orbit'].includes(this.mode)) {
      this.front = -1
      this.mode = 'Free'
      const p = this.world(x, y)
      if (p && Math.hypot(p.x - this.goal.x, p.y - this.goal.z) < this.radius * 1.8) {
        center.set(p.x, p.z, p.y)
        this.goal.lerp(center, cap(1 - 1 / factor, -0.18, 0.28))
      }
    }
    this.radius = cap(this.radius / factor, this.mode === 'Orbit' ? this.body.r * 1.14 : 4, 3200000)
    if (this.mode === 'Orbit' && this.radius > this.body.r * 30) this.mode = 'Free'
  }
  movePoint(x, y, b, ship) {
    const aim = this.destination
    const point = this.world(x, y, aim?.floor ?? ship.z)
    point.x = cap(point.x, -b.span, b.span)
    point.y = cap(point.y, -b.height, b.height)
    point.z = aim?.altitude ?? ship.z
    return point
  }
  world(x, y, altitude = this.focus.y) {
    this.ray.setFromCamera(
      { x: (2 * x) / this.width - 1, y: 1 - (2 * y) / this.height },
      this.camera,
    )
    this.plane.set(up, -altitude)
    if (!this.ray.ray.intersectPlane(this.plane, vec)) this.ray.ray.at(this.distance, vec)
    return { x: vec.x, y: vec.z, z: vec.y }
  }
}
