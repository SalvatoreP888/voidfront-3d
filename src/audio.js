import { Score } from './score.js'
import { assetsReady, bytes, catalog } from './assets.js'
import { read, write } from './interface.js'

const clamp = (n, min, max) => Math.max(min, Math.min(max, n))
const vary = (x) => x * (0.88 + Math.random() * 0.24)
export const channels = {
  master: 'Master',
  ambience: 'Engines & travel',
  combat: 'Weapons & impacts',
  score: 'Adaptive score',
  ui: 'Interface',
}
const defaults = { master: 78, ambience: 64, combat: 81, score: 48, ui: 61 }
// Build one short, non-looping gun report on unlock. The initial crack and
// the slower shock front share the same noise, followed by a rolling tail.
// Playback rate, distance filtering and the ship's bearing vary on each shot.
function cannon(ctx) {
  const rate = ctx.sampleRate
  const buffer = ctx.createBuffer(1, Math.round(rate * 1.35), rate)
  const pcm = buffer.getChannelData(0)
  const pole = (hz) => 1 - Math.exp((-2 * Math.PI * hz) / rate)
  const hi = pole(5300),
    mid = pole(820),
    low = pole(155),
    floor = pole(44)
  let snap = 0,
    air = 0,
    body = 0,
    sub = 0,
    phase = 0
  for (let i = 0; i < pcm.length; i++) {
    const t = i / rate
    const noise = 2 * Math.random() - 1
    snap += hi * (noise - snap)
    air += mid * (snap - air)
    body += low * (air - body)
    sub += floor * (body - sub)
    phase += (2 * Math.PI * (48 + 99 * Math.exp(-t * 32))) / rate
    const crack = ((snap - air) * 0.9 + (air - body) * 2.7) * Math.exp(-t * 30)
    const wave = Math.sin(phase) * 0.46 * Math.exp(-t * 14)
    const roll = (body - sub) * 6.8 * Math.exp(-t * 3.9)
    const tail = (air - sub) * 0.86 * Math.exp(-t * 4.8)
    pcm[i] = Math.tanh(crack + wave + roll + tail) * Math.min(1, t * 450, (1.35 - t) * 10)
  }
  return buffer
}

export class Sound {
  constructor() {
    this.enabled = read('sound', true)
    this.mix = { ...defaults, ...read('mix', {}) }
    this.bank = {}
    this.loops = {}
    this.last = {}
    this.voices = []
    this.tick = -1
    this.lastSystem = -1
    this.now = () => this.ctx.currentTime
  }
  unlock() {
    if (!this.enabled || !window.AudioContext) return
    if (!this.ctx) {
      try {
        this.init(new AudioContext({ latencyHint: 'interactive' }))
      } catch {
        this.enabled = false
        return
      }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {})
  }
  init(ctx) {
    this.ctx = ctx
    this.lines = {}
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -15
    limiter.knee.value = 14
    limiter.ratio.value = 9
    limiter.attack.value = 0.004
    limiter.release.value = 0.28
    this.out = ctx.createGain()
    this.out.gain.value = 0.85
    this.out.connect(ctx.destination)
    limiter.connect(this.out)
    for (const key in channels) {
      const g = (this.lines[key] = ctx.createGain())
      g.gain.value = this.mix[key] * 0.01
      g.connect(key === 'master' ? limiter : this.lines.master)
    }
    this.bank.report = cannon(ctx)
    this.score = new Score(ctx, this.lines.score)
    // Short, filtered reflections give heavy weapons a sense of size.
    const echo = ctx.createDelay(0.42)
    echo.delayTime.value = 0.178
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 980
    const send = ctx.createGain()
    send.gain.value = 0.16
    this.lines.combat.connect(echo).connect(filter).connect(send).connect(this.lines.master)
    this.ready = assetsReady.then(() =>
      Promise.all(Object.keys(catalog.audio).map((k) => this.load(k))),
    )
  }
  async load(key) {
    if (!this.ctx) return
    try {
      const raw = bytes(catalog.audio[key])
      this.bank[key] = await this.ctx.decodeAudioData(
        raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength),
      )
      return true
    } catch {
      return false
    }
  }
  set(key, value) {
    this.mix[key] = clamp(value, 0, 100)
    write('mix', this.mix)
    if (this.ctx) this.lines[key].gain.setTargetAtTime(value * 0.01, this.now(), 0.02)
  }
  toggle() {
    this.enabled = !this.enabled
    write('sound', this.enabled)
    this.unlock()
    if (this.ctx) this.out.gain.setTargetAtTime(this.enabled ? 0.85 : 0, this.now(), 0.012)
    this.beep()
  }
  play(
    key,
    gain = 1,
    rate = 1,
    pan = 0,
    line = 'combat',
    fade = 0,
    cutoff = 0,
    delay = 0,
    flyTo = null,
  ) {
    if (!this.enabled || !this.ctx || !this.bank[key] || gain <= 0) return
    const c = this.ctx,
      now = this.now(),
      t = now + delay
    this.voices = this.voices.filter((end) => end > now)
    if (this.voices.length > 32 && line === 'combat') return
    const src = c.createBufferSource(),
      amp = c.createGain(),
      stereo = c.createStereoPanner()
    src.buffer = this.bank[key]
    src.playbackRate.value = rate
    const duration = fade ? Math.min(fade, src.buffer.duration / rate) : src.buffer.duration / rate
    amp.gain.setValueAtTime(0.0001, t)
    amp.gain.linearRampToValueAtTime(gain, t + 0.007)
    amp.gain.setValueAtTime(gain, t + duration * 0.38)
    amp.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    stereo.pan.value = clamp(pan, -1, 1)
    if (flyTo !== null) {
      stereo.pan.setValueAtTime(clamp(pan, -1, 1), t)
      stereo.pan.linearRampToValueAtTime(flyTo, t + duration * 0.74)
      src.playbackRate.setValueAtTime(rate * 1.15, t)
      src.playbackRate.exponentialRampToValueAtTime(rate * 0.68, t + duration * 0.84)
    }
    if (cutoff) {
      const f = c.createBiquadFilter()
      f.frequency.value = cutoff
      src.connect(f).connect(amp)
    } else src.connect(amp)
    amp.connect(stereo).connect(this.lines[line])
    src.start(t)
    src.stop(t + duration + 0.012)
    this.voices.push(t + duration)
  }
  beep(close = false) {
    if (this.filming) return
    this.unlock()
    if (!this.ctx || !this.enabled) return
    const click = () => {
      this.play(close ? 'close' : 'open', 0.14, 1.45, 0, 'ui', 0.17, 2200)
      this.play('metal', 0.092, 1.52, 0, 'ui', 0.1)
    }
    if (this.bank.open) click()
    else this.ready.then(click)
  }
  audition(key) {
    this.unlock()
    this.ready?.then(() => this.play(key, 0.52, 1, 0, 'ui', 2.6))
  }
  reset() {
    this.lastSystem = -1
    this.last = {}
    this.tick = -1
    this.inCombat = false
    this.lastFlyby = -1
    this.flyCut = null
    this.round = null
    this.stop()
  }
  conclude(winner) {
    this.stop()
    if (!this.enabled || !this.ctx || this.mix.score <= 0 || document.hidden) return
    this.score.resolve(this.now(), winner)
    this.resolving = true
  }
  stop() {
    this.resolving = false
    if (!this.ctx) return
    const t = this.now()
    this.score?.stop(t)
    for (const loop of Object.values(this.loops)) {
      loop.gain.gain.setTargetAtTime(0, t, 0.058)
      loop.src.stop(t + 0.39)
    }
    this.loops = {}
  }
  bed(key, volume, rate, cut) {
    if (!this.bank[key]) return
    const c = this.ctx,
      t = this.now()
    let loop = this.loops[key]
    if (!loop) {
      const src = c.createBufferSource(),
        gain = c.createGain(),
        filter = c.createBiquadFilter()
      src.buffer = this.bank[key]
      src.loop = true
      src.playbackRate.value = rate
      gain.gain.value = 0
      filter.frequency.value = cut
      src.connect(filter).connect(gain).connect(this.lines.ambience)
      src.start(t)
      loop = this.loops[key] = { src, gain, filter }
    }
    if (loop.level !== volume) {
      loop.gain.gain.setTargetAtTime(volume, t, 0.43)
      loop.level = volume
    }
    if (Math.abs(rate - (loop.rate || 0)) > 0.015) {
      loop.src.playbackRate.setTargetAtTime(rate, t, 0.24)
      loop.rate = rate
    }
  }
  // A short downward pitch sweep adds weight to a nearby pressure wave.
  // It goes through the same channel controls and limiter as the samples.
  pressure(t, amplitude, channel = 'combat') {
    const osc = this.ctx.createOscillator()
    const gain = this.ctx.createGain()
    osc.frequency.setValueAtTime(105, t)
    osc.frequency.exponentialRampToValueAtTime(44, t + 0.091)
    osc.frequency.exponentialRampToValueAtTime(29, t + 0.88)
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.linearRampToValueAtTime(amplitude, t + 0.018)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.1)
    osc.connect(gain).connect(this.lines[channel])
    osc.start(t)
    osc.stop(t + 1.12)
  }
  // Choose nearby audible events rather than mixing a voice for every muzzle.
  update(b, view, running) {
    if (this.resolving && view.ending && this.enabled && !document.hidden) return
    if (!this.ctx || !this.enabled || !running || document.hidden) {
      if (this.score?.group || Object.keys(this.loops).length) this.stop()
      return
    }
    const t = this.now(),
      id = view.system
    if (this.mix.score > 0) this.score.update(b, view, t)
    else this.score.stop(t)
    const warp = id >= 3
    const battle = b.war ? id === 1 && b.contact >= 0 : b.shots.length > 0
    const close = view.distance < 1060
    const helm = view.mode === 'Chase' || view.mode === 'Follow' ? view.follow : view.subject
    const fighter = b.war && close && b.a.flight[helm] > 0
    const capital = b.war && b.a.r[helm] > 135 && view.distance < 2350
    this.bed('idle', warp ? 0.062 : 0.1, warp ? 0.68 : 0.44, 290)
    this.bed(
      'drive',
      capital ? 0.173 : close ? 0.109 : 0.048,
      warp ? 0.78 : fighter ? 0.83 : capital ? 0.33 : close ? 0.52 : 0.37,
      520,
    )
    this.bed(
      'thrust',
      warp ? 0.51 : battle ? 0.24 : close ? 0.19 : 0.065,
      warp ? 1.15 : fighter ? 1.24 : capital ? 0.54 : 0.73,
      1250,
    )
    this.bed('spool', warp ? 0.27 : id !== 1 && b.war ? 0.087 : 0.018, warp ? 0.89 : 0.35, 1550)
    if (id !== this.lastSystem) {
      if (warp || this.lastSystem >= 3) {
        this.pressure(t + 0.04, 0.42, 'ambience')
        this.play('jump', 0.43, warp ? 0.59 : 0.43, 0, 'ambience', 2.1, 3000)
        this.play('rumble', 0.86, 0.73, 0, 'ambience')
        this.play('flyby', 0.36, 1.52, warp ? -0.42 : 0.36, 'ambience', 1.89)
      } else if (this.lastSystem >= 0) this.play('flyby', 0.32, 1.08, 0.34, 'ambience', 1.65)
      this.lastSystem = id
    }
    const shot = b.war && view.mode === 'Director' && view.shot
    if (
      shot &&
      this.flyCut !== shot &&
      shot.u > 0.27 &&
      shot.u < 0.63 &&
      ['Gate', 'Pass', 'Approach', 'Formation', 'Flyby', 'Dogfight'].includes(shot.kind)
    ) {
      const sign = shot.kind === 'Pass' ? 1 : -shot.sign
      this.flyCut = shot
      this.play(
        'flyby',
        fighter ? 0.32 : 0.52,
        fighter ? 1.32 : 0.83,
        -sign * 0.88,
        'ambience',
        2.13,
        4100,
        0,
        sign * 0.92,
      )
      this.play('drive', 0.24, 0.71, -sign * 0.42, 'ambience', 1.45, 1160, 0.11, sign * 0.56)
    }
    if (fighter && b.a.hangar[helm] && b.a.enter[helm] !== this.last.launch) {
      // The magnetic latch, engines and following pair cross the field
      // in sequence. Time the cue to the observed aircraft on its rail.
      const pan = Math.sign(b.a.rallyY[helm])
      this.last.launch = b.a.enter[helm]
      this.play('metal', 0.24, 0.78, -pan * 0.31, 'ambience', 0.52, 1900)
      this.pressure(t + 0.04, 0.14, 'ambience')
      this.play('spool', 0.24, 1.4, pan * 0.28, 'ambience', 1.22, 3200, 0.08)
      this.play('thrust', 0.44, 1.25, -pan * 0.41, 'ambience', 1.37, 4000, 0.23, pan * 0.65)
      this.play('flyby', 0.36, 1.65, pan * 0.8, 'ambience', 1.45, 3100, 0.66, -pan * 0.73)
    }
    if (shot?.round) {
      const p = shot.round
      if (view.missile && this.round !== p) {
        this.round = p
        const dir = p.side ? -1 : 1
        this.play('drive', 0.42, 1.27, dir * 0.43, 'combat', 1.83, 3800, 0, -dir * 0.21)
        this.play('thrust', 0.33, 0.86, dir * 0.26, 'combat', 1.41, 2900)
      }
      if (this.round === p && b.tick >= p.at) {
        this.round = null
        if (b.a.hitAt[p.j] >= p.at) {
          this.pressure(t + 0.01, 0.43)
          this.play('metal', 0.47, 0.64, 0, 'combat', 1.35, 3100)
          this.play('thump', 0.51, 0.78, 0, 'combat', 1.42, 2700)
        }
      }
    }
    const pass = view.fleet.pass
    if (pass && !warp && pass.i !== this.lastFlyby && t >= (this.last.flyby || 0)) {
      const v = clamp(95 / pass.depth, 0.28, 1)
      const dir = Math.sign(pass.lateral)
      this.lastFlyby = pass.i
      this.last.flyby = t + vary(0.97)
      this.play(
        'flyby',
        v * 0.42,
        vary(1.28),
        pass.pan - 0.38 * dir,
        'ambience',
        1.12,
        2400,
        0,
        dir * 0.89,
      )
      this.play('thrust', v * 0.26, vary(0.93), pass.pan, 'ambience', 0.67, 1200, 0, dir)
    }
    if (this.tick === b.tick) return
    const prev = this.tick
    this.tick = b.tick
    if (b.war && id !== 1) return
    if (battle && !this.inCombat) {
      this.play('thump', 0.47, 0.54)
      this.inCombat = true
    }
    const m = view.camera.matrixWorldInverse.elements
    const eye = view.camera.position
    const nearby = (x, y, z) => {
      const dx = x - eye.x,
        dy = y - eye.y,
        dz = z - eye.z
      const distance = Math.sqrt(dx * dx + dy * dy + dz * dz)
      const lateral = m[0] * dx + m[4] * dy + m[8] * dz
      return {
        distance,
        pan: clamp(lateral / (distance * 0.62 + 1), -0.91, 0.91),
        volume: clamp(630 / (340 + distance), 0.063, 1),
      }
    }
    const nearest = {}
    const events = b.fx
    const gap = Math.max(1, Math.floor(events.length / 1700))
    for (let i = events.length - 1; i >= 0; i -= gap) {
      const p = events[i]
      if (p.t <= prev) break
      const group =
        p.type === 'blast' ? 'blast' : p.type === 'flash' || p.type === 'beam' ? 'gun' : 'hit'
      const info = nearby(p.x, p.z || 0, p.y)
      if (!nearest[group] || info.distance < nearest[group].distance)
        nearest[group] = { ...info, type: p.type, size: p.size }
    }
    if (b.war) {
      const stride = Math.max(1, Math.floor(b.cast.length / 1200))
      for (let i = b.cast.length - 1; i >= 0; i -= stride) {
        const p = b.cast[i]
        if (p.t <= prev) break
        const info = nearby(p.x, p.z, p.y)
        if (!nearest.gun || info.distance < nearest.gun.distance)
          nearest.gun = { ...info, type: p.k, size: b.a.r[p.i] }
      }
    }
    for (const [k, e] of Object.entries(nearest)) {
      if (t < (this.last[k] || 0)) continue
      const v = e.volume * (view.distance > 26000 ? 0.55 : 1),
        p = e.pan,
        far = e.distance > 1800
      const cutoff = far ? 780 : e.distance < 570 ? 5600 : 2900
      if (k === 'blast') {
        this.last[k] = t + vary(far ? 0.54 : 0.32)
        if (!far && (e.size >= 21 || e.distance < 310) && t >= (this.last.shock || 0)) {
          this.pressure(t + 0.024, 0.36 * v)
          this.last.shock = t + 0.68
        }
        this.play(
          Math.random() < 0.48 ? 'blast' : 'break',
          0.59 * v,
          vary(e.size >= 25 ? 0.67 : 0.91),
          p,
          'combat',
          1.74,
          cutoff,
        )
        this.play('rumble', 0.46 * Math.sqrt(v), vary(0.86), p * 0.51, 'combat', 2.15, 0, 0.04)
        this.play('metal', v * 0.33, vary(0.68), p, 'combat', 0.58, 2600, 0.11)
      } else if (k === 'gun') {
        const heavy = !far && e.size > 38 && e.distance < 980
        if (e.size < 4) {
          // A short, light paired report leaves headroom for naval guns.
          this.last[k] = t + vary(far ? 0.41 : 0.19)
          const spore = e.type === 'acid'
          const key = spore ? 'spore' : 'laser'
          const pitch = spore ? 0.85 : 1.31
          const burst = v * (spore ? 0.117 : 0.185)
          this.play(key, burst, vary(pitch), p, 'combat', 0.22, cutoff)
          this.play(key, burst * 0.73, vary(pitch), p * 0.91, 'combat', 0.19, cutoff, 0.067)
          continue
        }
        // Leave room between distant reports. At the battery itself, the
        // weight of the deck comes through after the initial crack.
        this.last[k] = t + vary(heavy ? 0.158 : far ? 0.46 : 0.235) + Math.random() * 0.076
        const key =
          {
            acid: 'spore',
            rail: 'rail',
            beam: 'beam',
            missile: 'thrust',
            plasma: 'rail',
            lens: 'beam',
            ion: 'laser',
          }[e.type] || 'slug'
        if (key === 'rail' || key === 'slug') {
          this.play(
            'report',
            (heavy ? 0.78 : 0.48) * v,
            vary(heavy ? 0.82 : 1.23),
            p,
            'combat',
            0,
            cutoff,
          )
          this.play(
            key,
            (key === 'rail' ? 0.31 : 0.18) * v,
            vary(heavy ? 0.75 : 1.1),
            p,
            'combat',
            0.48,
            cutoff,
            0.015,
          )
        } else if (key === 'spore') {
          this.play('thrust', 0.33 * v, vary(1.42), p, 'combat', 0.54, cutoff)
          this.play(key, 0.073 * v, vary(0.47), p, 'combat', 0.49, far ? 590 : 1350)
        } else {
          this.play(
            key,
            0.46 * v,
            vary(heavy ? 0.57 : 0.78),
            p,
            'combat',
            heavy ? 0.88 : 0.56,
            cutoff,
          )
        }
        if (heavy && t >= (this.last.shock || 0)) {
          this.pressure(t + 0.048, 0.21 * v)
          this.play('metal', 0.13 * v, vary(0.59), p * 0.61, 'combat', 0.85, 1480, 0.12)
          this.last.shock = t + 0.52
        }
      } else {
        this.last[k] = t + vary(far ? 0.52 : 0.24)
        this.play(
          e.type === 'shield' ? 'shield' : 'metal',
          v * (e.type === 'shield' ? 0.13 : 0.32),
          vary(0.79),
          p,
          'combat',
          0.42,
          cutoff,
        )
      }
    }
  }
}
