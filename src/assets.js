import files from 'virtual:assets'
import catalog from '../assets/catalog.json'
import models from '../assets/models.json'
import { gunzipSync } from 'three/addons/libs/fflate.module.js'
import { retrieve, persist } from './storage.js'
import { factions } from './catalog.js'
export { catalog, models }
const mods = new Map()
export const assetsReady = retrieve('assets')
  .then((list) => {
    if (list instanceof Map)
      for (const [key, v] of list) if (Object.hasOwn(files, key)) mods.set(key, v)
  })
  .catch(() => {})
export function modelKey(bp) {
  if (bp.modular) return 'aegis-layout-' + bp.grid.join(',')
  return catalog.hulls[catalog.plans[factions[bp.faction].shape]][bp.kind]
}
export function url(path) {
  return mods.get(path)?.url || files[path]
}
export function custom(path) {
  return mods.get(path)
}
export function bytes(path) {
  const encoded = url(path)
  const data = encoded.slice(encoded.indexOf(',') + 1)
  const raw = Uint8Array.fromBase64
    ? Uint8Array.fromBase64(data)
    : Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
  return path.endsWith('.glb') && !mods.has(path) ? gunzipSync(raw) : raw
}
export async function replaceAsset(path, mod) {
  if (!Object.hasOwn(files, path)) throw new Error('Unknown asset')
  const old = mods.get(path)
  if (mod) mods.set(path, mod)
  else mods.delete(path)
  try {
    await persist('assets', mods)
  } catch {
    if (old) mods.set(path, old)
    else mods.delete(path)
    throw new Error('Local asset storage full or unavailable')
  }
}
