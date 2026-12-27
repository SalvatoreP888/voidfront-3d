// Bake the signature worlds offline. Sample XYZ on a unit sphere so that
// the longitude seam wraps and neither pole stretches into a pinwheel.
import { spawnSync } from 'node:child_process'
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js'

const perlin = new ImprovedNoise()
const noise = (x, y, z) => perlin.noise(x, y, z)
const clamp = (v) => Math.min(1, Math.max(0, v))
function smooth(a, b, v) {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
function fractal(x, y, z, octaves) {
  let h = 0
  let gain = 1
  for (let i = 0; i < octaves; i++) {
    h += noise(x, y, z) * gain
    gain *= 0.53
    const old = x
    x = z * 2.08 + 3.5
    z = y * 2.08 + 62
    y = old * 2.08
  }
  return h
}
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)

// Archipelagos rise through bands of turquoise shelf. Give mountain ridges
// a little local contrast without baking the direction of the star into the map.
function pelagos(x, y, z) {
  const shelf = fractal(31 + x * 2.9, y * 3.9, z * 3, 8)
  const erosion = fractal(26 * x, 22 * y + 58, 22 * z, 5)
  const h = shelf + erosion * 0.21
  const ice = smooth(0.953, 0.981, Math.abs(y) + h * 0.022 + erosion * 0.016)
  let c = mix([4, 22, 50], [10, 86, 119], smooth(-0.89, 0.19, h))
  c = mix(c, [44, 188, 177], smooth(0.1, 0.39, h))
  if (h > 0.31) {
    const rock = fractal(71 * x + 42, 65 * y, 71 * z, 4)
    const snow = smooth(0.79, 1.03, h + 0.23 * Math.abs(y) + rock * 0.32)
    const land = mix([35, 57, 61], [165, 139, 95], clamp(0.37 + rock + erosion * 0.48))
    const beach = mix([193, 197, 159], land, smooth(0.335, 0.395, h))
    c = mix(c, mix(beach, [186, 208, 220], snow), smooth(0.31, 0.345, h))
  }
  return mix(c, [184, 210, 219], ice)
}

// Branching faults, broken at different scales, carry hot lava through ash.
// The game reads the bright red end of the map as emission after sunset.
function nidus(x, y, z) {
  const strata = fractal(5 * x, 4 * y - 7, 5 * z, 7)
  const basalt = fractal(30 * x + 58, 28 * y, 25 * z, 5)
  const crust = fractal(102 * x, 88 * y - 5, 94 * z, 3)
  const a = 3.8 * x + strata * 0.37
  const b = 4.5 * y + basalt * 0.062
  const c = 4 * z + 37 + strata * 0.17
  const depth = Math.abs(fractal(a, b, c, 5))
  const rifts = Math.abs(fractal(2.2 * b, 2.2 * c, 2.2 * a, 4))
  const active = smooth(-0.42, 0.26, strata + basalt * 0.21)
  const heat =
    active * (1 - smooth(0.004, 0.094, depth)) +
    (1 - smooth(0, 0.036, rifts)) * smooth(-0.22, 0.48, basalt) * 0.82
  const iron = clamp(0.55 + strata * 0.5 + basalt * 0.65 + crust * 0.46)
  const stone = mix([21, 18, 26], [143, 70, 43], iron)
  const ash = mix(stone, [197, 54, 16], (1 - smooth(0, 0.22, depth)) * active)
  const magma = mix([250, 57, 5], [255, 217, 96], smooth(0.52, 1.12, heat))
  return mix(ash, magma, smooth(0.07, 0.64, heat))
}

// Make the gas giant on the southern front recognizable in a wide shot.
// Warp the winds around two long-lived storms at different latitudes.
function keystone(x, y, z) {
  const eddy = fractal(x * 9, y * 19, z * 9 + 81, 6)
  const wind = y + 0.025 * eddy + 0.043 * noise(x * 3, y * 8, z * 3)
  const storm = Math.min(
    (x + 0.18) ** 2 + 2.9 * (y - 0.32) ** 2 + (z - 0.93) ** 2,
    (x - 0.31) ** 2 + 3.6 * (y + 0.22) ** 2 + (z + 0.92) ** 2,
  )
  const eye = Math.sqrt(storm) + eddy * 0.029
  const swirl = smooth(0.24, 0.11, eye)
  const t = wind + (Math.sin(eye * 45) * 0.035 + y * 0.15) * swirl
  const haze = fractal(x * 1.6, t * 28, z * 1.6, 6)
  const band = 0.27 * Math.sin(t * 25 + haze * 1.5) + 0.16 * Math.cos(t * 58)
  const jet = clamp(0.5 + band + 0.39 * haze + 0.085 * eddy)
  const c = mix([25, 31, 68], [105, 177, 193], smooth(0, 0.73, jet))
  const ice = mix(c, [239, 226, 207], smooth(0.55, 1, jet))
  return mix(ice, [23, 25, 49], smooth(0.1, 0.04, eye))
}

const width = 2048
const height = width / 2
for (const surface of [pelagos, nidus, keystone]) {
  const rgb = new Uint8ClampedArray(width * height * 3)
  for (let j = 0; j < height; j++) {
    const phi = ((j + 0.5) * Math.PI) / height
    const r = Math.sin(phi)
    const y = Math.cos(phi)
    for (let i = 0; i < width; i++) {
      const angle = ((i + 0.5) * 2 * Math.PI) / width
      rgb.set(surface(r * Math.cos(angle), y, r * Math.sin(angle)), (j * width + i) * 3)
    }
  }
  const path = `assets/planets/2k_${surface.name}.webp`
  const result = spawnSync(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-y',
      '-f',
      'rawvideo',
      '-pixel_format',
      'rgb24',
      '-video_size',
      `${width}x${height}`,
      '-i',
      'pipe:0',
      '-frames:v',
      '1',
      '-c:v',
      'libwebp',
      '-quality',
      '91',
      path,
    ],
    { input: rgb },
  )
  if (result.error) throw result.error
  if (result.status !== 0) throw Error(result.stderr.toString())
  console.log('Wrote', path)
}
