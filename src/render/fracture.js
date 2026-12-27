import * as T from 'three'

// Follow the same fragments in the explosion, manual camera and Director.
export const wreckDrift = 0.18

// Keep unrelated explosions out of the lens. A camera riding a 4-unit
// interceptor can be only 14 units away at the instant the hull fails.
export const effectNear = (size, subject) => Math.max(subject ? 1 : 28, size * 1.5)

// Keep a triangle intact when a ship comes apart. Adjacent triangles on
// opposite sides of a break need independent vertices. Only build this
// version of the model once, the first time it breaks up near the camera.
export function wreckGeometry(source, capacity) {
  const pieces = source.index ? source.toNonIndexed() : source.clone()
  const p = pieces.attributes.position
  const pivots = new T.BufferAttribute(new Float32Array(3 * p.count), 3)
  for (let i = 0; i < p.count; i += 3) {
    const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3
    const z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3
    // Keep bow and engine blocks whole, split the armoured flanks away
    // from the spine. Movement is in the vessel's local coordinate system.
    const along = x < -0.54 ? -0.76 : x > 0.54 ? 0.76 : x < -0.17 ? -0.36 : x > 0.17 ? 0.36 : 0
    const wing = Math.abs(along) > 0.6 || Math.abs(z) < 0.14 ? 0 : z < 0 ? -0.27 : 0.27
    const bias = Math.sin(41 * along + 15 * wing + 7)
    for (let j = i; j < i + 3; j++) pivots.setXYZ(j, along, bias, wing)
  }
  pieces.setAttribute('pivot', pivots)
  const time = new T.InstancedBufferAttribute(new Float32Array(capacity), 1)
  pieces.setAttribute('age', time.setUsage(T.DynamicDrawUsage))
  return pieces
}

export const disintegrate = `
  vec3 section=vec3(pivot.x,0.,pivot.z);
  float spin=pivot.y;
  float t=max(0.,age-.036-.039*spin);
  vec3 axis=normalize(vec3(.62*spin+.2, .53-pivot.x, .17+1.65*pivot.z+spin*.37));
  float speed=clamp(1.06-.76*abs(section.x)+1.7*abs(section.z),.26,1.75);
  float angle=t*speed*(.4+1.69*abs(spin))*sign(spin);
  float s=sin(angle), c=cos(angle);
  mat3 r=mat3(c)+mat3(
    0.,axis.z,-axis.y,
    -axis.z,0.,axis.x,
    axis.y,-axis.x,0.
  )*s+(1.-c)*outerProduct(axis,axis);
  vec3 drift=vec3(pivot.x*.54+spin*.13,spin*.44,pivot.z*1.65+.15*axis.x);
  pos=section+r*(pos-section)+drift*t*(1.+.56*speed);
  facing=r*facing;
  float seam=min(abs(abs(position.x)-.54),abs(abs(position.x)-.17));
  if (abs(position.x)<.54) seam=min(seam,abs(abs(position.z)-.14));
  heat=vec3(age,seam,spin);
`
export const scorch = `
  float t=heat.x;
  float crack=hash(floor(vec2(vH.x+vH.y*.59,vH.z-vH.y)*41.));
  float hot=exp(-max(0.,heat.y-.045*crack)*31.);
  float fire=exp(-t*(1.6+heat.z*.49));
  c*=mix(1.,.19+.24*crack,smoothstep(.02,.62,t));
  c+=vec3(1.,.22,.027)*hot*(.94+1.67*crack)*fire;
  c+=vec3(1.,.35,.096)*(.33+.21*crack)*exp(-t*5.);
  if(t>1.24 && crack<clamp((t-1.24)/.7,0.,1.)) discard;
`
