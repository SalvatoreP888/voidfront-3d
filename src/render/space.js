import * as T from 'three'
import { catalog, url, assetsReady } from '../assets.js'
import { systems } from '../simulation/theater.js'

const tau = Math.PI * 2
const raw = (list, key) => url(catalog[list][key])
const textureCache = new Map()
const pending = new WeakMap()
export const texture = (key) => {
  if (!textureCache.has(key)) {
    let t
    const ready = new Promise((resolve) => {
      t = new T.TextureLoader().load(
        raw('planets', key),
        () => resolve(true),
        undefined,
        () => resolve(false),
      )
    })
    pending.set(t, ready)
    t.wrapS = T.RepeatWrapping
    textureCache.set(key, t)
  }
  return textureCache.get(key)
}
export function discardMaps() {
  for (const t of textureCache.values()) t.dispose()
  textureCache.clear()
}
export function randomSource(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
const planetVertex = `
 varying vec3 n,p;
 varying vec2 st;
 void main(){
   st=uv;
   n=normalize(mat3(modelMatrix)*normal);
   p=(modelMatrix*vec4(position,1.)).xyz;
   gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
 }`
const spaceVertex = `
 varying vec3 vDir;
 void main(){
   vDir=position;
   gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;
 }`
function skybox(map, soft) {
  const geometry = new T.BoxGeometry(2, 2, 2)
  const m = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    depthTest: false,
    defines: soft ? { FAST: 1 } : {},
    uniforms: {
      deep: { value: map },
      stars: { value: texture('stars') },
      tone: { value: new T.Vector3() },
      warp: { value: 0 },
      clock: { value: 0 },
    },
    vertexShader: spaceVertex,
    fragmentShader: `
      varying vec3 vDir;
      uniform samplerCube deep;
      uniform sampler2D stars;
      uniform vec3 tone;
      uniform float warp,clock;
      void main(){
        vec3 d=normalize(vDir);
        vec3 vacuum=textureCube(deep,d).rgb;
        #ifdef FAST
        vec3 dust=vec3(.038,.048,.071);
        #else
        vec2 uv=vec2(atan(d.x,d.z)*.15915494+.5,asin(d.y)*.31830989+.5);
        vec3 dust=texture2D(stars,uv).rgb;
        #endif
        float clouds=dot(vacuum,vec3(.28,.64,.24));
        vec3 c=vacuum*.36+tone*clouds*.88+dust*.29;
        c+=vec3(.006,.012,.028);
        if(warp > .5){
          // A cylinder in eye directions, aligned to the jump axis. Changing
          // heading or rolling the camera moves the vanishing point in 3D.
          float r=max(.014,length(d.yz));
          float a=atan(d.y,d.z);
          float depth=log(1.+abs(d.x)/r);
          float t=clock*1.32;
          float swirl=a+.21*depth-.12*t;
          float ribbon=sin(6.*swirl+1.2*sin(11.*swirl+t*.38)+.46*sin(21.*swirl));
          float rush=sin(depth*18.+t*10.+ribbon*2.+.33*sin(11.*a+t));
          float ray=pow(.5+.5*ribbon,4.);
          float wake=smoothstep(.03,.22,r)*(1.-smoothstep(.28,.97,r));
          float mist=dot(textureCube(deep,vec3(.43*sin(depth+t*.46),d.y/r,d.z/r)).rgb,vec3(.49));
          float flare=pow(abs(d.x),82.);
          c=vec3(.005,.012,.034)+tone*(.039+.135*pow(abs(d.x),8.));
          c+=tone*(mist*.47+ray*(.047+.013*rush))*wake;
          c+=tone*(.093+.052*ray)*flare+vec3(.41,.66,.9)*pow(abs(d.x),570.);
        }
        gl_FragColor=vec4(c,1.);
      }`,
  })
  const mesh = new T.Mesh(geometry, m)
  mesh.frustumCulled = false
  mesh.renderOrder = -20
  return mesh
}
function stars(soft) {
  const random = randomSource(293),
    positions = [],
    mags = []
  for (let i = 0; i < (soft ? 4850 : 15000); i++) {
    const a = random() * tau,
      y = random() * 2 - 1,
      k = Math.sqrt(1 - y * y)
    positions.push(Math.cos(a) * k, y, Math.sin(a) * k)
    mags.push(0.13 + Math.pow(random(), 8) * 0.85, random())
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('lum', new T.Float32BufferAttribute(mags, 2))
  const material = new T.ShaderMaterial({
    vertexShader: `
      attribute vec2 lum;
      varying vec2 l;
      void main(){
        l=lum;
        gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;
        gl_PointSize=.8+2.7*l.x;
      }`,
    fragmentShader: `
      varying vec2 l;
      void main(){
        float a=max(0.,1.-length(gl_PointCoord-.5)*2.);
        vec3 col=mix(vec3(.5,.76,1.),vec3(1.,.88,.74),l.y);
        gl_FragColor=vec4(col,a*a*l.x);
      }`,
    depthWrite: false,
    depthTest: false,
    transparent: false,
    blending: T.AdditiveBlending,
  })
  const points = new T.Points(g, material)
  points.renderOrder = -19
  points.frustumCulled = false
  return points
}
export function halo(color, width, alpha, star = false) {
  const material = new T.ShaderMaterial({
    uniforms: { tint: { value: new T.Color(color) }, opacity: { value: alpha } },
    vertexShader: `
      varying vec2 pt;
      void main() {
        pt=uv-.5;
        vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.);
        p.xy+=position.xy*vec2(length(modelMatrix[0].xyz),length(modelMatrix[1].xyz));
        ${
          star
            ? `
          // Put the glow behind the whole star. Near the limb a plane through
          // its centre can resolve to the same depth as the photosphere.
          if (p.z<-.01) p.xyz*=1.+.15*length(modelMatrix[0].xyz)/-p.z;
        `
            : ''
        }
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      uniform vec3 tint;
      uniform float opacity;
      varying vec2 pt;
      void main(){
        float d=length(pt)*2.;
        float v=pow(max(0.,1.-d),4.);
        ${star ? 'v+=.43*exp(-abs(pt.y)*210.)*max(0.,1.-d);' : ''}
        gl_FragColor=vec4(tint,v*opacity);
      }`,
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  })
  const plane = new T.Mesh(new T.PlaneGeometry(1, 1), material)
  plane.scale.setScalar(width)
  return plane
}
export function sphere(map, r, color, star = false) {
  const earth = map === 'earth'
  const ocean = earth || map === 'pelagos'
  const material = new T.ShaderMaterial({
    uniforms: {
      ground: { value: texture(map) },
      lightDir: { value: new T.Vector3() },
      tint: { value: new T.Color(color || 0x363c48) },
      clouds: { value: ocean ? texture('clouds') : null },
      cities: { value: earth ? texture('cities') : null },
      time: { value: 0 },
    },
    defines: {
      ...(earth ? { EARTH: 1 } : {}),
      ...(star ? { STAR: 1 } : {}),
      ...(map === 'nidus' ? { ALIEN: 1 } : {}),
      ...(ocean ? { OCEAN: 1 } : {}),
    },
    vertexShader: planetVertex,
    fragmentShader: `
      varying vec3 n,p;
      varying vec2 st;
      uniform vec3 lightDir,tint;
      uniform sampler2D ground,cities,clouds;
      uniform float time;
      void main(){
        vec3 normal=normalize(n);
        vec3 v=normalize(cameraPosition-p);
        vec3 c=texture2D(ground,st).rgb;
        float limb=1.-max(0.,dot(v,normal));
        #ifdef STAR
          // The green channel contains much more surface detail than the
          // almost saturated red in the colour map. Advect the granulation
          // underneath the larger, slower sunspot groups.
          float tide=texture2D(ground,st*vec2(3.,1.)+vec2(.0031*time,0.)).g;
          float grain=texture2D(ground,st*vec2(8.,1.)+vec2(-.0057*time+.013*tide,0.)).g;
          float activity=smoothstep(.08,.93,c.g*.64+tide*.23+grain*.13);
          vec3 deep=vec3(1.,.07,.008)+tint*vec3(0.,.52,.23);
          vec3 crest=mix(tint,vec3(1.,.95,.73),.54);
          c=mix(deep,crest,.14+.77*activity)*(.87+.14*grain+.06*c.r);
          c*=1.-limb*limb*vec3(.24,.46,.68);
          c+=tint*.12*smoothstep(.88,1.,limb);
        #else
          float l=dot(normal,lightDir);
          float day=smoothstep(-.14,.13,l);
          float air=pow(limb,3.);
          #ifdef ALIEN
            vec3 magma=c*smoothstep(.69,.96,c.r);
          #endif
          #ifdef OCEAN
            float cloud=texture2D(clouds,st+vec2(time*.00054,0.)).r;
            float water=smoothstep(.02,.25,c.b-c.r);
            float glint=pow(max(0.,dot(reflect(-lightDir,normal),v)),64.);
            c=mix(c*vec3(.9,1.04,1.2),vec3(.94,.98,1.),cloud*.82)+glint*water*.55;
          #endif
          c*=.048+day*(.19+.96*sqrt(max(0.,l)));
          c+=sqrt(tint)*(.033+air*.93)*(.18+day*.82);
          c+=vec3(.55,.81,1.)*pow(limb,12.)*(day*.76+.12);
          #ifdef EARTH
            c+=texture2D(cities,st).rgb*vec3(1.12,.84,.62)*(1.-day);
          #endif
          #ifdef ALIEN
            c+=magma*(.70-.58*day);
          #endif
        #endif
        gl_FragColor=vec4(c,1.);
      }`,
  })
  const columns = r > 3150 ? 144 : r > 1480 ? 86 : r > 540 ? 48 : 32,
    rows = columns / 2
  const mesh = new T.Mesh(new T.SphereGeometry(r, columns, rows), material)
  if (star) {
    mesh.add(halo(color, r * 12.4, 0.81, true))
    const corona = new T.ShaderMaterial({
      uniforms: material.uniforms,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: planetVertex,
      fragmentShader: `
        varying vec3 n,p;
        varying vec2 st;
        uniform vec3 tint;
        uniform sampler2D ground;
        uniform float time;
        void main(){
          // The tangent distance works at the wide map lens and in close orbit.
          vec3 outward=normalize(n);
          vec3 eye=normalize(cameraPosition-p);
          float h=length(cross(outward,eye))*1.21-1.;
          if(h<-.013 || h>.2) discard;
          float limb=max(0.,h);
          vec2 uv=st*vec2(5.,1.);
          float cell=texture2D(ground,uv+vec2(time*.002,0.)).g;
          float curl=texture2D(ground,uv*vec2(3.,1.)+vec2(.02*cell-time*.004,0.)).g;
          float v=clamp(.53*cell+.47*curl,0.,1.);
          float heat=exp(-limb*(92.-64.*v))*(.1+v*v);
          heat+=pow(v,3.)*.47*exp(-15.*limb);
          heat*=smoothstep(-.013,0.,h)*(1.-smoothstep(.09,.2,h));
          gl_FragColor=vec4(tint*vec3(1.32,.92,.71),heat);
        }`,
    })
    mesh.add(new T.Mesh(new T.SphereGeometry(r * 1.21, 92, 50), corona))
  } else if (color) {
    const m = new T.ShaderMaterial({
      vertexShader: planetVertex,
      uniforms: { tint: { value: new T.Color(color) }, lightDir: material.uniforms.lightDir },
      side: T.BackSide,
      depthWrite: false,
      transparent: true,
      blending: T.AdditiveBlending,
      fragmentShader: `
        varying vec3 n,p;
        uniform vec3 tint,lightDir;
        void main(){
          vec3 d=normalize(n);
          float ndv=abs(dot(normalize(cameraPosition-p),d));
          float glow=pow(smoothstep(.03,.39,ndv),3.);
          float a=.22+.78*smoothstep(-.28,.42,dot(d,lightDir));
          gl_FragColor=vec4(sqrt(tint),glow*a*.92);
        }`,
    })
    mesh.add(new T.Mesh(new T.SphereGeometry(r * 1.086, columns, rows), m))
  }
  return mesh
}
const ringSystems = {
  Saturn: { outer: 2.2, tint: 0xead0a0, tilt: 0.47 },
  Caelum: { outer: 1.96, tint: 0xc6e5f8, tilt: -0.72 },
  'The Maw': { outer: 2.3, tint: 0xca94ff, tilt: 1.03 },
}
function rings(r, spec) {
  const g = new T.RingGeometry(1.27 * r, spec.outer * r, 128, 1)
  const m = new T.ShaderMaterial({
    uniforms: { dustTint: { value: new T.Color(spec.tint) } },
    vertexShader: planetVertex,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    fragmentShader: `
      varying vec2 st;
      uniform vec3 dustTint;
      void main(){
        float s=length(st-.5)*2.;
        float dust=.59+.15*sin(s*91.)+.1*sin(s*312.)+.13*sin(s*506.);
        dust*=1.-.95*step(.808,s)*step(s,.831);
        gl_FragColor=vec4(sqrt(dustTint),dust);
      }`,
  })
  const mesh = new T.Mesh(g, m)
  mesh.rotation.x = Math.PI / 2
  return mesh
}
function orbit(r) {
  const points = []
  for (let j = 0; j < 384; j++)
    points.push(new T.Vector3(r * Math.cos((j * tau) / 384), 0, r * Math.sin((j * tau) / 384)))
  return new T.LineLoop(
    new T.BufferGeometry().setFromPoints(points),
    new T.LineBasicMaterial({
      color: 0x82cdff,
      transparent: true,
      opacity: 0.115,
      depthWrite: false,
    }),
  )
}
export function disposeTree(node) {
  node.traverse((o) => {
    o.geometry?.dispose()
    o.material?.dispose()
  })
  node.removeFromParent()
}
// Pick enough longitude segments for a subpixel silhouette. Very distant
// planets, their atmosphere shells and the two suns can otherwise account
// for more triangles than every ship in the frame combined.
const center = new T.Vector3()
function sphereDetail(layer, diameter) {
  const { mesh, full, levels } = layer
  const segments =
    diameter < 14
      ? 16
      : diameter < 46
        ? 24
        : diameter < 95
          ? 36
          : diameter < 190
            ? 54
            : diameter < 380
              ? 80
              : 144
  if (segments >= full.parameters.widthSegments) {
    mesh.geometry = full
    return
  }
  if (!levels.has(segments)) {
    levels.set(segments, new T.SphereGeometry(full.parameters.radius, segments, segments / 2))
  }
  mesh.geometry = levels.get(segments)
}

export class Space {
  async init(soft = false) {
    this.soft = soft
    await assetsReady
    this.scene = new T.Scene()
    const faces = ['px', 'nx', 'py', 'ny', 'pz', 'nz'].map((k) => raw('sky', k))
    const cube = new T.CubeTextureLoader().loadAsync(faces)
    this.groups = new Map()
    for (let i = 0; i < systems.length; i++) this.create(i)
    this.cube = await cube
    this.sky = skybox(this.cube, soft)
    this.stars = stars(soft)
    this.scene.add(this.sky, this.stars)
    const ready = await Promise.all([...textureCache.values()].map((t) => pending.get(t)))
    if (ready.includes(false))
      throw Error('A planet map could not be decoded. Check the asset library.')
    if (soft) {
      // Keep planetary depth when the automatic setting renders the sky
      // at a lower resolution. Passing fleets can disappear behind a limb.
      this.target = new T.WebGLRenderTarget(1, 1, {
        stencilBuffer: false,
        depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
      })
      const mat = new T.ShaderMaterial({
        uniforms: {
          map: { value: this.target.texture },
          depthMap: { value: this.target.depthTexture },
        },
        depthWrite: true,
        depthFunc: T.AlwaysDepth,
        vertexShader: 'varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader:
          'uniform sampler2D map,depthMap;varying vec2 st;void main(){gl_FragColor=texture2D(map,st);gl_FragDepth=texture2D(depthMap,st).r;}',
      })
      this.blit = new T.Mesh(new T.PlaneGeometry(2, 2), mat)
      this.blit.frustumCulled = false
    }
  }
  render(renderer, camera, w, h, still = false) {
    if (this.current) {
      const focal = camera.projectionMatrix.elements[5] * h * (this.target && !still ? 0.61 : 1)
      for (const { mesh, layers } of this.current.items) {
        center.setFromMatrixPosition(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
        const scale = (this.current.group.scale.x * focal) / Math.max(1, -center.z)
        for (const layer of layers) sphereDetail(layer, layer.full.parameters.radius * scale)
      }
    }
    if (!this.target || still) {
      renderer.render(this.scene, camera)
      return
    }
    this.target.setSize(Math.ceil(w * 0.61), Math.ceil(h * 0.61))
    renderer.setRenderTarget(this.target)
    renderer.clear()
    renderer.render(this.scene, camera)
    renderer.setRenderTarget(null)
    renderer.render(this.blit, camera)
  }
  create(id) {
    const spec = systems[id]
    const group = new T.Group()
    const items = []
    const [ox, oy, oz] = spec.origin
    group.position.set(ox, oz, oy)
    const add = (
      name,
      map,
      r,
      color,
      distance = 0,
      angle = 0,
      incl = 0,
      isStar = false,
      parent,
    ) => {
      const mesh = sphere(map, r, color, isStar)
      // Tilt the spin axis once. The rings stay in the equatorial plane
      // while the surface rotates under them.
      const ring = ringSystems[name]
      mesh.rotation.order = 'ZXY'
      mesh.rotation.z = ring?.tilt ?? (map === 'keystone' ? -0.36 : 0.17)
      if (ring) mesh.add(rings(r, ring))
      const path = distance ? orbit(distance) : null
      if (path) group.add(path)
      group.add(mesh)
      const layers = [mesh, ...mesh.children]
        .filter((m) => m.geometry?.isBufferGeometry && m.geometry.type === 'SphereGeometry')
        .map((m) => ({ mesh: m, full: m.geometry, levels: new Map() }))
      const item = { name, mesh, layers, distance, angle, incl, r, isStar, path, parent }
      items.push(item)
      return item
    }
    add(spec.star, 'sun', spec.size, spec.color, 0, 0, 0, true)
    for (const [name, map, r, x, y, z, color] of spec.bodies) {
      // Resolve a plane through the star and the initial world position.
      // Moons stay relative to the parent, including the inclined orbit.
      const distance = Math.hypot(x - ox, y - oy, z - oz)
      const angle = Math.atan2(Math.hypot(y - oy, z - oz), x - ox)
      const incl = Math.atan2(z - oz, y - oy)
      const body = add(name, map, r, color, distance, angle, incl, map === 'sun')
      if (name === 'Earth') add('Luna', 'moon', 1172, null, 11220, 2.6, 0.16, false, body)
      if (name === 'Saturn')
        add('Titan', 'mercury', 1270, 0xffac5b, 20700, -0.63, 0.065, false, body)
    }
    this.groups.set(id, { group, items })
  }
  update(id, seconds, guides, war) {
    const warp = id > 2
    if (!warp && !this.groups.has(id)) this.create(id)
    if (this.active !== id) {
      this.current?.group.removeFromParent()
      this.active = id
      this.current = this.groups.get(id)
      if (this.current) this.scene.add(this.current.group)
      this.sky.material.uniforms.tone.value.set(
        ...[
          [0.48, 0.73, 1.1],
          [0.57, 0.81, 1.14],
          [1.29, 0.35, 0.21],
          [0.1, 0.6, 1.6],
          [1.3, 0.34, 0.13],
        ][id],
      )
      this.sky.material.uniforms.warp.value = warp ? 1 : 0
      this.stars.visible = !warp
    }
    this.sky.material.uniforms.clock.value = seconds
    if (warp) return
    const { items, group } = this.current
    const [x, y, z] = systems[id].origin
    group.scale.setScalar(war ? 1 : 0.11)
    if (war) group.position.set(x, z, y)
    else group.position.set(x * 0.11, z * 0.11 - 2000, y * 0.11 - 6900)
    for (const b of items) {
      const { mesh, path, r, distance, angle, incl, parent } = b
      if (distance) {
        const a = angle + seconds * (parent ? 0.00084 : 0.000073) * (36000 / distance) ** 1.24
        const z = Math.sin(a) * distance
        mesh.position.set(Math.cos(a) * distance, z * Math.sin(incl), z * Math.cos(incl))
        if (parent) mesh.position.add(parent.mesh.position)
        path.rotation.x = -incl
        path.visible = !!guides && war
        if (parent) path.position.copy(parent.mesh.position)
        mesh.material.uniforms.lightDir.value.copy(mesh.position).negate().normalize()
      }
      mesh.material.uniforms.time.value = seconds
      mesh.rotation.y = seconds * (0.006 + 5 / r)
    }
    group.updateMatrixWorld()
  }
  dispose() {
    for (const { group, items } of this.groups.values()) {
      for (const item of items)
        for (const { mesh, full, levels } of item.layers) {
          mesh.geometry = full
          for (const level of levels.values()) level.dispose()
        }
      disposeTree(group)
    }
    if (this.target) {
      this.target.dispose()
      disposeTree(this.blit)
    }
    this.cube.dispose()
    disposeTree(this.scene)
  }
}
