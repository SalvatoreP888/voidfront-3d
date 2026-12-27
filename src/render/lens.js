import * as T from 'three'

// Composite the *resolved* WebGL frame, preserving the renderer's native
// antialiasing and the sRGB output of player-supplied materials. The bright
// pass runs at 1/16th resolution so subpixel fleets stay crisp, without
// rendering another copy of hundreds of thousands of ships.
const vertexShader = `
  varying vec2 st;
  void main(){
    st=uv;
    gl_Position=vec4(position.xy,0.,1.);
  }`
function pass(uniforms, fragment, transparent = false) {
  const plane = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms,
      vertexShader,
      transparent,
      depthTest: false,
      depthWrite: false,
      fragmentShader: `varying vec2 st;\n${fragment}`,
    }),
  )
  plane.frustumCulled = false
  return plane
}
const common = `
  uniform float transition, warp, mood;
  float vignette(vec2 uv) {
    vec2 p=uv*2.-1.;
    return smoothstep(.23,1.9,dot(p,p))*(.27+.12*mood);
  }
  vec3 gate() { return mix(vec3(.008,.024,.056),vec3(.73,.91,1.),warp); }
`
const glow = `
  uniform sampler2D frame;
  uniform vec2 texel;
  vec3 extract(vec2 uv) {
    vec3 c=texture2D(frame,uv).rgb;
    float l=dot(c,vec3(.27,.6,.13));
    float peak=max(max(c.r,c.g),c.b);
    return c*c*smoothstep(.46,.97,.45*l+.55*peak);
  }
  void main(){
    vec2 uv=st;
    vec2 q=texel;
    vec3 c=extract(uv+q)+extract(uv-q);
    c+=extract(uv+vec2(q.x,-q.y))+extract(uv+vec2(-q.x,q.y));
    gl_FragColor=vec4(c*.25,1.);
  }`
const blur = `
  uniform sampler2D frame;
  uniform vec2 axis;
  void main(){
    vec3 c=texture2D(frame,st).rgb*.227027;
    c+=(texture2D(frame,st+axis*1.384615).rgb+texture2D(frame,st-axis*1.384615).rgb)*.316216;
    c+=(texture2D(frame,st+axis*3.230769).rgb+texture2D(frame,st-axis*3.230769).rgb)*.07027;
    gl_FragColor=vec4(c,1.);
  }`
const final =
  common +
  `
  uniform sampler2D scene,lights;
  uniform float clock, stretch;
  void main(){
    vec3 raw=texture2D(scene,st).rgb;
    vec3 filtered=texture2D(lights,st).rgb;
    vec2 x=vec2(stretch,0.);
    vec3 glare=.52*(texture2D(lights,st+x).rgb+texture2D(lights,st-x).rgb);
    glare+=.28*(texture2D(lights,st+2.3*x).rgb+texture2D(lights,st-2.3*x).rgb);
    glare+=.13*(texture2D(lights,st+3.8*x).rgb+texture2D(lights,st-3.8*x).rgb);
    vec3 c=raw;
    float l=dot(raw,vec3(.242,.68,.078));
    c+=vec3(.002,.009,.018)*smoothstep(.022,.3,l)*(1.-l);
    c=mix(c,c*c*(3.-2.*c),.125+.066*mood);
    c+=.013*vec3(.34,.52,1.);
    c+=filtered*(.49+.31*mood)*(1.-.83*c);
    c+=glare*(.075+.046*mood)*(1.-.91*raw)*vec3(.83,.93,1.);
    c*=1.-vignette(st);
    float grain=fract(52.982*fract(dot(gl_FragCoord.xy+clock,vec2(.06711056,.00583715))))-.5;
    c+=grain*(.005+.008*mood);
    c=mix(c,gate(),transition*transition*.81);
    gl_FragColor=vec4(c,1.);
  }`

export class Lens {
  constructor() {
    const uniforms = (this.uniforms = {
      transition: { value: 0 },
      warp: { value: 0 },
      mood: { value: 0 },
    })
    this.simple = pass(
      uniforms,
      common +
        `
      void main(){
        float change=transition*transition;
        gl_FragColor=vec4(gate()*change,max(vignette(st),.73*change));
      }`,
      true,
    )
    this.a = new T.WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false })
    this.b = this.a.clone()
    this.extract = pass({ frame: { value: null }, texel: { value: new T.Vector2() } }, glow)
    this.scatter = pass({ frame: { value: null }, axis: { value: new T.Vector2() } }, blur)
    this.composite = pass(
      {
        ...uniforms,
        scene: { value: null },
        lights: { value: this.a.texture },
        clock: { value: 0 },
        stretch: { value: 0 },
      },
      final,
    )
  }
  resize(w, h) {
    if (this.image && this.image.image.width === w && this.image.image.height === h) return
    this.image?.dispose()
    this.image = new T.FramebufferTexture(w, h)
    this.image.magFilter = this.image.minFilter = T.LinearFilter
    this.extract.material.uniforms.frame.value = this.image
    this.extract.material.uniforms.texel.value.set(1 / w, 1 / h)
    this.composite.material.uniforms.scene.value = this.image
    this.composite.material.uniforms.stretch.value = Math.min(0.032, 23 / w)
    for (const target of [this.a, this.b]) target.setSize(Math.ceil(w / 4), Math.ceil(h / 4))
  }
  render(renderer, cam, time) {
    const { w, h, camera } = cam
    this.uniforms.transition.value = cam.transition
    this.uniforms.warp.value = cam.jumpCut ? 1 : 0
    this.uniforms.mood.value = cam.film ? 1 : 0
    const scenic =
      cam.film ||
      cam.mode === 'Director' ||
      cam.mode === 'Orbit' ||
      cam.mode === 'Chase' ||
      cam.mode === 'Follow'
    if (cam.soft || !scenic || (cam.quality === 0 && cam.scale < 0.8 && !cam.film)) {
      if (!cam.soft || cam.transition > 0 || cam.film) renderer.render(this.simple, camera)
      return
    }
    this.resize(w, h)
    renderer.copyFramebufferToTexture(this.image)
    renderer.setRenderTarget(this.a)
    renderer.render(this.extract, camera)
    const blur = this.scatter.material.uniforms
    blur.axis.value.set(1.27 / this.a.width, 0)
    blur.frame.value = this.a.texture
    renderer.setRenderTarget(this.b)
    renderer.render(this.scatter, camera)
    blur.axis.value.set(0, 0.92 / this.a.height)
    blur.frame.value = this.b.texture
    renderer.setRenderTarget(this.a)
    renderer.render(this.scatter, camera)
    renderer.setRenderTarget(null)
    this.composite.material.uniforms.clock.value = cam.reduced ? 0 : Math.floor(time * 24) % 256
    renderer.render(this.composite, camera)
  }
}
