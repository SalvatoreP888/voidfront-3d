import { Vector3, Quaternion } from 'three'

// One orientation and timestamp per actor. All temporary vectors are shared by
// sequential calls while filling the instance buffers.
const bow = new Vector3()
const starboard = new Vector3()
const up = new Vector3()
const previous = new Quaternion()
const target = new Quaternion()
const bank = new Quaternion()
const localX = new Vector3(1, 0, 0)

// A fighter banks into a new course quickly. A carrier should still be
// turning as its next salvo rolls down the deck. Use the same helm response
// for the exterior model and a camera mounted to the superstructure.
export function helm(kind) {
  return kind < 2 ? 5.2 : kind < 4 ? 2.35 : 1.34
}

export function orient(matrix, states, id, now, side, x, y, z, response) {
  const offset = 5 * id
  previous.fromArray(states, offset)
  const active = previous.lengthSq() > 0
  const elapsed = now - states[offset + 4]
  // Orbiting the camera while paused must not advance a ship's bank or yaw.
  if (active && elapsed <= 0.00001) return matrix.makeRotationFromQuaternion(previous)
  states[offset + 4] = now
  bow.set(x, y, z)
  if (bow.lengthSq() < 1e-8) {
    if (active) return matrix.makeRotationFromQuaternion(previous)
    bow.set(side ? -1 : 1, 0, 0)
  }
  bow.normalize()
  const tracking = active && elapsed < 1
  let roll = 0
  if (tracking) {
    up.copy(localX).applyQuaternion(previous)
    roll = (up.z * bow.x - up.x * bow.z) * 0.47
  }

  // Local +X is the nose, +Y the deck normal. At the poles, retain the last
  // lateral axis projected onto the plane perpendicular to the new heading.
  starboard.set(-bow.z, 0, bow.x)
  if (starboard.lengthSq() < 0.001) {
    starboard.set(0, 0, side ? -1 : 1)
    if (tracking) starboard.set(0, 0, 1).applyQuaternion(previous)
    starboard.addScaledVector(bow, -starboard.dot(bow))
    if (starboard.lengthSq() < 0.001) starboard.set(bow.y, -bow.x, 0)
  }
  starboard.normalize()
  up.crossVectors(starboard, bow)
  target.setFromRotationMatrix(matrix.makeBasis(bow, up, starboard))
  if (roll) target.multiply(bank.setFromAxisAngle(localX, roll))
  const q = tracking ? previous.slerp(target, 1 - Math.exp(-response * elapsed)) : target
  q.toArray(states, offset)
  return matrix.makeRotationFromQuaternion(q)
}
