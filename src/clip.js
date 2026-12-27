import { download, time, tool } from './interface.js'

// Copy the WebGL frame before the browser releases its drawing buffer. Only
// the game and its mix enter this stream. No document, desktop or mic access.
export class ClipRecorder {
  constructor(sound, notify) {
    this.sound = sound
    this.notify = notify
    this.available = !!(
      HTMLCanvasElement.prototype.captureStream && window.MediaRecorder?.isTypeSupported
    )
  }
  controls() {
    if (!this.available) return ''
    return (
      tool('clip', 'Record up to 60 seconds (Shift + R)', 'record') +
      tool('saveClip', 'Download last clip', 'save')
    )
  }
  refresh() {
    const button = document.querySelector('[data-act=clip]')
    if (!button) return
    const save = document.querySelector('[data-act=saveClip]')
    save.hidden = !this.latest || !!this.job
    const active = !!this.job
    const label = active
      ? 'Stop and save clip (Shift + R)'
      : 'Play and record up to 60 seconds (Shift + R)'
    button.title = label
    button.setAttribute('aria-label', label)
    button.setAttribute('aria-pressed', String(active))
    button.disabled = !!this.job?.closing
    if (active) this.showTime(performance.now())
    else delete button.dataset.duration
  }
  showTime(now) {
    const job = this.job
    const sec = Math.min(60, Math.floor((now - job.start) / 1000))
    const counter = document.querySelector('[data-act=clip]')
    if (counter) counter.dataset.duration = sec + 's'
    job.second = sec
  }
  save() {
    if (this.latest) download(this.latest.file, this.latest.name)
  }
  start(tick) {
    if (this.job || !this.available) return false
    const video = document.createElement('canvas')
    const top = this.crop()
    const width = innerWidth,
      height = Math.max(2, innerHeight - 2 * top)
    const scale = Math.min(
      devicePixelRatio || 1,
      1920 / Math.max(width, height),
      Math.sqrt(2073600 / (width * height)),
    )
    video.width = Math.max(2, 2 * Math.floor((width * scale) / 2))
    video.height = Math.max(2, 2 * Math.floor((height * scale) / 2))
    const ctx = video.getContext('2d', { alpha: false })
    const job = (this.job = {
      video,
      ctx,
      frames: 0,
      tick,
      parts: [],
      start: performance.now(),
      last: -Infinity,
    })
    const sound = this.sound
    try {
      sound.unlock()
      const muted = !sound.ctx || !sound.enabled
      const codecs = muted ? 'vp8' : 'vp8,opus'
      const mimeType = ['video/webm;codecs=' + codecs, 'video/webm', 'video/mp4'].find((type) =>
        MediaRecorder.isTypeSupported(type),
      )
      if (!ctx || !mimeType) throw Error('No encoder')
      // A stable output size survives adaptive resolution changes and rotation.
      const stream = (job.stream = video.captureStream(30))
      if (!muted) {
        job.bus = sound.ctx.createMediaStreamDestination()
        sound.out.connect(job.bus)
        stream.addTrack(job.bus.stream.getAudioTracks()[0])
      }
      const recorder = (job.recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: Math.min(12500000, Math.max(3400000, video.width * video.height * 7)),
        audioBitsPerSecond: 160000,
      }))
      recorder.ondataavailable = (e) => {
        if (e.data.size) job.parts.push(e.data)
      }
      recorder.onstop = () => this.complete(job)
      recorder.onerror = () => this.complete(job, true)
      recorder.start(1000)
      sound.filming = true
      this.refresh()
      job.timer = setTimeout(() => this.stop(), 60000)
      this.notify(
        muted ? 'Recording without audio · Shift + R to save' : 'Recording · Shift + R to save',
      )
      return true
    } catch {
      this.complete(job, true)
      return false
    }
  }
  crop() {
    const matte = document.querySelector('.matte')
    return matte ? parseFloat(getComputedStyle(matte).borderTopWidth) : 0
  }
  frame(source, now) {
    const job = this.job
    if (!job || job.closing || now - job.last < 31) return
    job.last = now
    if (now - job.start >= (job.second + 1) * 1000) this.showTime(now)
    const { ctx, video } = job
    if (job.w !== innerWidth || job.h !== innerHeight) {
      job.w = innerWidth
      job.h = innerHeight
      job.crop = this.crop() / innerHeight
    }
    const w = source.width,
      h = source.height,
      trim = h * job.crop
    const fit = Math.min(video.width / w, video.height / (h - 2 * trim))
    const dw = w * fit,
      dh = (h - 2 * trim) * fit
    try {
      ctx.fillRect(0, 0, video.width, video.height)
      ctx.drawImage(
        source,
        0,
        trim,
        w,
        h - 2 * trim,
        (video.width - dw) / 2,
        (video.height - dh) / 2,
        dw,
        dh,
      )
      job.frames++
    } catch {
      this.complete(job, true)
    }
  }
  stop() {
    const job = this.job
    if (!job || job.closing) return
    job.closing = true
    this.refresh()
    if (job.recorder.state !== 'inactive') job.recorder.stop()
  }
  complete(job, failed = false) {
    if (job !== this.job) return
    clearTimeout(job.timer)
    this.sound.filming = false
    if (job.bus) this.sound.out.disconnect(job.bus)
    for (const track of job.stream?.getTracks() || []) track.stop()
    this.job = null
    if (!failed && job.frames > 0 && job.parts.length > 0) {
      const type = job.recorder.mimeType.split(';')[0]
      const file = new Blob(job.parts, { type })
      const name =
        'Voidfront-2-' +
        time(job.tick).replaceAll(':', '-') +
        '.' +
        (type === 'video/mp4' ? 'mp4' : 'webm')
      this.latest = { file, name }
      this.save()
      this.notify('Clip ready · ' + name)
    } else this.notify('Could not record a clip on this device')
    this.refresh()
  }
}
