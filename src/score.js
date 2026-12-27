// Original, procedural score for the Centauri campaign. Events follow the
// listener's clock. Phase changes come from the war, even on a manual jump.
// Every voice is short-lived and connects to the separately adjustable bus.
const departure = [
  [37, 49, 56, 63, 64],
  [33, 49, 56, 59, 64],
  [40, 47, 54, 59, 68],
  [35, 47, 54, 61, 66],
]
const approach = [
  [30, 49, 56, 61, 69],
  [35, 47, 54, 59, 68],
  [37, 49, 52, 59, 68],
  [37, 44, 54, 56, 63],
]
const front = [
  [37, 44, 52, 63, 68],
  [32, 47, 51, 59, 63],
  [33, 45, 52, 59, 64],
  [35, 42, 54, 61, 66],
  [37, 44, 56, 64, 68],
  [40, 47, 51, 59, 66],
  [30, 49, 54, 57, 64],
  [32, 44, 54, 60, 63],
]
const palette = [departure, approach, front]
const hz = (key) => 440 * 2 ** ((key - 69) / 12)

export class Score {
  constructor(ctx, destination) {
    this.c = ctx
    this.mix = destination
    const wave = (harmonics) => {
      const real = new Float32Array(harmonics.length + 1)
      const imaginary = Float32Array.from([0, ...harmonics])
      return ctx.createPeriodicWave(real, imaginary)
    }
    this.strings = wave([1, 0.59, 0.32, 0.43, 0.16, 0.12, 0.1, 0.13, 0.04, 0.02, 0.044, 0.02])
    this.horn = wave([1, 0.68, 0.55, 0.22, 0.13, 0.19, 0.08, 0.06, 0.04, 0.01])
    this.mallet = wave([1, 0.27, 0.03, 0.058, 0.018, 0.035])
    this.low = wave([1, 0.49, 0.14, 0.07])
    this.step = 0
    this.phase = -1
  }
  open(now) {
    const c = this.c
    const group = (this.group = c.createGain())
    group.gain.value = 0.001
    group.connect(this.mix)
    // Two different early reflections keep sustained voices out at the edges.
    for (const sign of [-1, 1]) {
      const tap = c.createDelay(0.5)
      tap.delayTime.value = 0.308 + sign * 0.048
      const tone = c.createBiquadFilter()
      tone.frequency.value = 1280
      const gain = c.createGain()
      gain.gain.value = 0.228
      const space = c.createStereoPanner()
      space.pan.value = sign * 0.83
      group.connect(tap).connect(tone).connect(gain).connect(space).connect(this.mix)
    }
    this.next = now + 0.025
    this.phase = -1
    this.level = 0
  }
  stop(now) {
    if (!this.group) return
    this.group.gain.cancelScheduledValues(now)
    this.group.gain.setTargetAtTime(0, now, 0.049)
    this.group = null
  }
  voice(wave, key, t, duration, gain, pan, attack, cutoff, cents = 0) {
    const c = this.c
    const osc = c.createOscillator()
    osc.setPeriodicWave(wave)
    osc.frequency.value = hz(key) * 2 ** (cents / 1200)
    const tone = c.createBiquadFilter()
    tone.Q.value = -3
    tone.frequency.setValueAtTime(Math.min(1800, cutoff * 0.46), t)
    tone.frequency.exponentialRampToValueAtTime(cutoff, t + attack + 0.021)
    tone.frequency.exponentialRampToValueAtTime(Math.max(150, cutoff * 0.32), t + duration)
    const amp = c.createGain()
    amp.gain.setValueAtTime(0.00001, t)
    amp.gain.linearRampToValueAtTime(gain, t + attack)
    amp.gain.setValueAtTime(gain * 0.89, t + Math.max(attack, duration * 0.48))
    amp.gain.exponentialRampToValueAtTime(0.00001, t + duration)
    const side = c.createStereoPanner()
    side.pan.value = pan
    osc.connect(tone).connect(amp).connect(side).connect(this.group)
    osc.start(t)
    osc.stop(t + duration + 0.02)
  }
  drum(t, level, high = false) {
    const c = this.c
    const osc = c.createOscillator()
    osc.setPeriodicWave(this.low)
    const base = high ? 87 : 44
    osc.frequency.setValueAtTime(base * 3.72, t)
    osc.frequency.exponentialRampToValueAtTime(base * 1.14, t + 0.064)
    osc.frequency.exponentialRampToValueAtTime(base * 0.86, t + 0.67)
    const amp = c.createGain()
    amp.gain.setValueAtTime(0.0001, t)
    amp.gain.linearRampToValueAtTime(level, t + 0.009)
    amp.gain.exponentialRampToValueAtTime(level * 0.25, t + 0.14)
    amp.gain.exponentialRampToValueAtTime(0.00001, t + 0.82)
    osc.connect(amp).connect(this.group)
    osc.start(t)
    osc.stop(t + 0.85)
  }
  phrase(t, interval) {
    const stage = this.phase
    const block = Math.floor(this.step / 12)
    const chords = palette[stage]
    const chord = chords[block % chords.length]
    const step = this.step % 12
    const alarm = stage === 2
    if (step === 0) {
      const length = interval * 17.5
      this.voice(this.low, chord[0] - 12, t, length, 0.229, 0, 0.28, 281)
      this.voice(
        this.horn,
        chord[0],
        t,
        length,
        0.134,
        0.06,
        alarm ? 0.16 : 0.68,
        alarm ? 820 : 504,
      )
      for (let i = 1; i < 5; i++) {
        const side = i % 2 === 0 ? 1 : -1
        const key = chord[i]
        const level = (i < 3 ? 0.071 : 0.046) * (stage === 1 ? 1.13 : 1)
        const attack = alarm ? 0.19 + i * 0.075 : 0.62 + i * 0.15
        this.voice(this.strings, key, t + 0.013 * i, length, level, side * 0.52, attack, 1640, -5.6)
        this.voice(
          this.strings,
          key,
          t + 0.038 * i,
          length,
          level * 0.85,
          -side * 0.76,
          attack * 1.24,
          2120,
          6.2,
        )
      }
      if (stage !== 0 || block % 2 === 0) this.drum(t, 0.41)
    }
    // Asymmetric accents in a twelve-pulse phrase, with a different upper
    // voice on alternate bars. No external samples are used by the score.
    if (alarm && [0, 3, 6, 8, 10].includes(step)) {
      const low = step === 0 || step === 6
      this.voice(
        this.horn,
        low ? chord[0] : chord[1],
        t,
        interval * 1.53,
        low ? 0.188 : 0.113,
        low ? -0.11 : 0.15,
        0.039,
        low ? 780 : 1250,
      )
      if (!low) this.drum(t + 0.012, step === 10 ? 0.122 : 0.188, true)
      if (step === 6) this.drum(t, 0.277)
    }
    if (stage !== 2 && [0, 6, 9].includes(step)) {
      this.voice(this.low, chord[0], t, interval * 2.54, 0.131, 0, 0.043, 470)
    }
    const answer = block % 2 === 0 ? [2, 6, 9] : [0, 4, 7, 11]
    const index = answer.indexOf(step)
    if (index >= 0) {
      const note = [3, 2, 4, 3][index]
      const bell = chord[note] + (stage === 1 ? 12 : 0)
      this.voice(
        this.mallet,
        bell,
        t,
        interval * 5.3,
        alarm ? 0.045 : 0.061,
        index % 2 ? 0.34 : -0.54,
        0.033,
        2320,
      )
    }
    if (alarm && step === 11 && block % 2 === 1) this.drum(t, 0.12)
  }
  // Resolve the campaign harmony in a single sustained chord. The entire
  // tail is scheduled once, so the camera can come to a complete stop.
  resolve(now, winner) {
    this.open(now)
    this.group.gain.setTargetAtTime(1, now, 0.12)
    const root = winner === 1 ? 33 : 37
    const keys = winner === null ? [0, 7, 14, 19] : [0, 7, 12, 15, 26]
    this.drum(now + 0.01, 0.36)
    this.voice(this.low, root - 12, now, 5.09, 0.25, 0, 0.23, 267)
    this.voice(this.horn, root, now + 0.03, 5.26, 0.16, 0, 0.4, 447)
    for (let i = 0; i < keys.length; i++) {
      const key = root + keys[i]
      const pan = i % 2 ? -0.57 : 0.57
      const at = now + 0.04 + i * 0.146
      this.voice(this.strings, key, at, 6.13, 0.07, pan, 0.75, 1390, -4)
      this.voice(this.strings, key, at + 0.06, 6.23, 0.062, -pan, 0.82, 1240, 5)
    }
    this.voice(this.mallet, root + 31, now + 1.47, 3.7, 0.059, 0.3, 0.066, 1800)
  }
  update(b, view, now) {
    if (!b.war) {
      this.stop(now)
      return
    }
    if (!this.group) this.open(now)
    const stage = b.contact >= 0 ? 2 : b.keys.some(Boolean) ? 1 : 0
    if (this.phase !== stage) {
      this.phase = stage
      this.step = 0
      this.next = now + 0.035
    }
    const target = (view.film ? 1.14 : 0.69) * (view.system >= 3 ? 0.72 : 1)
    if (this.level !== target) {
      this.group.gain.setTargetAtTime(target, now, 0.27)
      this.level = target
    }
    const interval = [0.38, 0.308, 0.241][stage]
    // Drop missed ticks when returning from a background tab. Never schedule
    // an accumulated burst of voices on a slow graphics device.
    if (this.next < now - 0.1) this.next = now + 0.01
    while (this.next <= now + 0.118) {
      this.phrase(Math.max(this.next, now + 0.004), interval)
      this.next += interval
      this.step++
    }
  }
}
