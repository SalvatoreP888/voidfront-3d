import * as T from 'three'
import { catalog, url, custom } from '../assets.js'

// Project two moving 3D endpoints into a screen-aligned ribbon. A small minimum
// width keeps tracers readable when zoomed out. Clip at the eye before projection.
const ribbonVertex = `
 attribute vec3 tail;
 attribute vec3 head;
 attribute vec3 tint;
 attribute vec3 power;
 varying vec3 c;
 varying vec3 p;
 uniform vec2 viewport;
 void main() {
   c=tint*power.y;
   vec4 a=viewMatrix*vec4(tail,1.);
   vec4 b=viewMatrix*vec4(head,1.);
   if(a.z>-.8&&b.z>-.8){gl_Position=vec4(2.,2.,1.,1.);return;}
   if(a.z>-.8)a=mix(a,b,(-.8-a.z)/(b.z-a.z));
   if(b.z>-.8)b=mix(b,a,(-.8-b.z)/(a.z-b.z));
   vec4 av=projectionMatrix*a,bv=projectionMatrix*b;
   vec2 dir=(bv.xy/bv.w-av.xy/av.w)*viewport;
   vec2 ortho=vec2(-dir.y,dir.x)/max(length(dir),.01);
   vec4 v=mix(av,bv,uv.x);
   float w=clamp(projectionMatrix[1][1]*viewport.y*power.x/v.w,1.9,98.);
   v.xy+=ortho*(uv.y-.5)*w*v.w*2./viewport;
   // Interpolate the signed lateral offset and width in pixels. The
   // perspective divide cancels in their ratio even when a ribbon reaches
   // the width cap at one endpoint. Ordinary UVs show a diagonal seam.
   p=vec3(mix(uv.x,.84,power.z),(2.*uv.y-1.)*w*v.w,w*v.w);
   gl_Position=v;
 }`
const ribbonFragment = `
 varying vec3 c;
 varying vec3 p;
 void main(){
   float x=p.x;
   float d=abs(p.y)/max(.0001,p.z);
   float plume=smoothstep(0.,.85,x)*(1.-.53*smoothstep(.92,1.,x));
   float glow=.61*pow(max(0.,1.-d),2.);
   float core=1.-smoothstep(.02,.34,d);
   gl_FragColor=vec4((c*(glow+core)+vec3(core*.33)*c.g)*plume,1.);
 }`
export function upload(attr, count) {
  attr.clearUpdateRanges()
  if (count) attr.addUpdateRange(0, count * attr.itemSize)
  attr.needsUpdate = true
}
const blend = { transparent: true, depthWrite: false, blending: T.AdditiveBlending }
export const blue = [0.21, 0.75, 1],
  orange = [1, 0.285, 0.09],
  fire = [1, 0.42, 0.09],
  white = [1, 0.87, 0.66]
export const teamHue = [blue, orange]
export class Ribbons {
  constructor(scene, max = 13000) {
    const g = new T.InstancedBufferGeometry()
    const quad = new T.PlaneGeometry(1, 1)
    g.index = quad.index
    g.attributes = quad.attributes
    this.max = max
    for (const key of ['tail', 'head', 'tint', 'power']) {
      const attr = new T.InstancedBufferAttribute(new Float32Array(max * 3), 3)
      attr.setUsage(T.DynamicDrawUsage)
      this[key] = attr
      g.setAttribute(key, attr)
    }
    this.size = new T.Vector2()
    this.object = new T.Mesh(
      g,
      new T.ShaderMaterial({
        ...blend,
        side: T.DoubleSide,
        forceSinglePass: true,
        uniforms: { viewport: { value: this.size } },
        vertexShader: ribbonVertex,
        fragmentShader: ribbonFragment,
      }),
    )
    this.object.frustumCulled = false
    this.object.renderOrder = 3
    scene.add(this.object)
    this.count = 0
  }
  add(x, y, z, X, Y, Z, width, rgb, brightness = 1, continuous = false) {
    if (this.count >= this.max) return
    const n = this.count++
    this.tail.setXYZ(n, x, y, z)
    this.head.setXYZ(n, X, Y, Z)
    this.power.setXYZ(n, width, brightness, Number(continuous))
    this.tint.setXYZ(n, rgb[0], rgb[1], rgb[2])
  }
  flush(w, h) {
    this.size.set(w, h)
    this.object.geometry.instanceCount = this.count
    if (this.count)
      for (const item of [this.tail, this.head, this.tint, this.power]) upload(item, this.count)
    this.count = 0
  }
}
const dotVertex = `
 attribute vec3 params;
 attribute vec3 tint;
 varying vec3 c;
 varying float kind;
 uniform float height;
 void main(){
   vec4 p=modelViewMatrix*vec4(position,1.);
   gl_Position=projectionMatrix*p;
   float size=projectionMatrix[1][1]*params.x*height/(-2.*p.z);
   gl_PointSize=clamp(size,params.z<0.?1.82:1.,740.);
   c=tint*params.y;
   kind=params.z;
 }`
const dotFragment = `
 varying vec3 c;
 varying float kind;
 uniform sampler2D sheet;
 uniform bool whiteMatte;
 void main(){
   vec2 pt=gl_PointCoord-.5;
   float r=length(pt)*2.;
   if(r>=1.)discard;
   if(kind>=1.) {
     // The stock 4x4 sheet uses white as its matte. Recover the hot
     // component in linear coverage, retaining alpha on replacement PNGs.
     float frame=kind-1.;
     float lo=floor(frame), hi=min(lo+1.,15.);
     vec2 coord=gl_PointCoord*.974+.013;
     vec2 uv=(coord+vec2(mod(lo,4.),floor(lo*.25)))*.25;
     vec2 uv2=(coord+vec2(mod(hi,4.),floor(hi*.25)))*.25;
     vec4 a=texture2D(sheet,vec2(uv.x,1.-uv.y));
     vec4 b=texture2D(sheet,vec2(uv2.x,1.-uv2.y));
     float blend=fract(frame);
     vec4 texel=mix(a,b,blend);
     float alpha=texel.a;
     vec3 flame=texel.rgb;
     if(whiteMatte) {
       float density=clamp(1.-texel.b,0.,1.);
       float heat=clamp((texel.r-texel.b)*1.36,0.,1.);
       alpha=density*(.48+.65*heat);
       flame=mix(vec3(.41,.072,.016),vec3(1.2,.51,.117),heat);
       flame+=max(0.,texel.g-texel.b)*vec3(.34,.55,.48);
     }
     alpha*=1.-smoothstep(.73,1.,r);
     gl_FragColor=vec4(c*flame,alpha);
   } else {
     float power=1.-r;
     float glow=kind<0.?min(1.,power*1.8):pow(power,3.7);
     if(kind==0.)glow+=.15*exp(-abs(pt.y)*77.)*power;
     gl_FragColor=vec4(c*glow,1.);
   }
 }`
export class Sparks {
  constructor(scene, max) {
    this.count = 0
    this.max = max
    const g = new T.BufferGeometry()
    for (const key of ['position', 'params', 'tint']) {
      const attr = new T.BufferAttribute(new Float32Array(max * 3), 3)
      attr.setUsage(T.DynamicDrawUsage)
      this[key] = attr
      g.setAttribute(key, attr)
    }
    const uniforms = {
      height: { value: 720 },
      sheet: { value: new T.TextureLoader().load(url(catalog.effects.burst)) },
      whiteMatte: { value: !custom(catalog.effects.burst) },
    }
    this.object = new T.Points(
      g,
      new T.ShaderMaterial({
        ...blend,
        uniforms,
        vertexShader: dotVertex,
        fragmentShader: dotFragment,
      }),
    )
    this.object.frustumCulled = false
    this.object.renderOrder = 4
    scene.add(this.object)
  }
  add(x, y, z, size, rgb, brightness = 1, kind = 0) {
    if (this.count >= this.max) return
    const i = this.count++
    this.position.setXYZ(i, x, y, z)
    this.params.setXYZ(i, size, brightness, kind)
    this.tint.setXYZ(i, rgb[0], rgb[1], rgb[2])
  }
  flush(h) {
    this.object.geometry.setDrawRange(0, this.count)
    this.object.material.uniforms.height.value = h
    if (this.count)
      for (const attr of [this.position, this.params, this.tint]) upload(attr, this.count)
    this.count = 0
  }
}

// A distant ship is a single engine light. Store the side in the sign of
// the exposure so a full orbital view streams five floats per light in one
// upload. A soft falloff keeps subpixel hulls out of the foreground.
export class Contacts {
  constructor(scene, data) {
    this.count = 0
    const g = new T.BufferGeometry()
    this.buffer = new T.InterleavedBuffer(data, 5).setUsage(T.DynamicDrawUsage)
    g.setAttribute('position', new T.InterleavedBufferAttribute(this.buffer, 3, 0))
    g.setAttribute('light', new T.InterleavedBufferAttribute(this.buffer, 2, 3))
    this.object = new T.Points(
      g,
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: T.NormalBlending,
        uniforms: { height: { value: 720 }, orbit: { value: 0 } },
        vertexShader: `
        attribute vec2 light;
        uniform float orbit;
        uniform float height;
        varying vec4 tint;
        void main() {
          vec4 p=modelViewMatrix*vec4(position,1.);
          gl_Position=projectionMatrix*p;
          float size=projectionMatrix[1][1]*light.x*height/(-2.*p.z);
          // At system scale a single pixel can contain dozens of engines.
          // Feather small lights without removing ships from the pick list.
          float detail=smoothstep(.08,.92,size);
          gl_PointSize=clamp(size,1.29+.57*detail+.6*orbit,6.);
          float v=abs(light.y);
          vec3 side=light.y<0.?vec3(1.,.30,.095):vec3(.21,.75,1.);
          tint=vec4(side*min(1.14,.48+v*.39+detail*.21+.15*orbit),min(1.,v*(.58+.80*detail+.19*orbit)));
        }`,
        fragmentShader: `
        varying vec4 tint;
        void main(){
          float d=length(gl_PointCoord-.5)*2.;
          if(d>1.)discard;
          gl_FragColor=vec4(tint.rgb,tint.a*(1.-.68*d));
        }`,
      }),
    )
    this.object.frustumCulled = false
    this.object.renderOrder = 2
    scene.add(this.object)
  }
  add(x, y, z, r, side, power) {
    const a = this.buffer.array
    const p = this.count++ * 5
    a[p] = x
    a[p + 1] = y
    a[p + 2] = z
    a[p + 3] = r
    a[p + 4] = side ? -power : power
  }
  flush(h, orbit = 0) {
    const g = this.object.geometry
    g.setDrawRange(0, this.count)
    this.object.material.uniforms.height.value = h
    this.object.material.uniforms.orbit.value = orbit
    if (this.count) {
      this.buffer.clearUpdateRanges()
      this.buffer.addUpdateRange(0, 5 * this.count)
      this.buffer.needsUpdate = true
    }
    this.count = 0
  }
}
