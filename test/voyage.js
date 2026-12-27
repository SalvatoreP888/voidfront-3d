// Enter combat by sailing the real route. Cache only the first shot for
// identical starting rosters, and give each test an independent restored war.
import assert from 'node:assert/strict'
import { War } from '../src/simulation/war.js'
import { campaign, gateX, cruiseSpeed, warDuration } from '../src/simulation/theater.js'

const records = new Map()
export function waitFor(w, predicate, seconds = warDuration) {
  const end = w.tick + 60 * seconds
  while (!w.result && w.tick < end && !predicate(w)) w.step()
  assert.ok(predicate(w), 'condition not reached by ' + w.tick / 60 + 's')
  return w
}

export function contact(w, after = 0) {
  waitFor(w, () => w.contact >= 0)
  assert.ok(w.contact / 60 > (gateX - 6000) / cruiseSpeed, 'fire before fleets could meet')
  const end = w.contact + 60 * after
  if (end > w.tick) waitFor(w, () => w.tick >= end)
  return w
}

export function engagement(size, after = 0) {
  if (!records.has(size)) {
    const w = contact(new War(campaign(size)))
    records.set(size, w.snapshot())
  }
  return contact(War.restore(structuredClone(records.get(size))), after)
}
