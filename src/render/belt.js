import * as T from 'three'

// Shade rock in its own coordinates so the grain stays attached as it tumbles.
// Filter small ridges away as the whole asteroid approaches a single pixel.
export function basalt(light, flashes) {
  return new T.ShaderMaterial({
    uniforms: {
      sunDir: { value: light.sun },
      keyTone: { value: light.color },
      flashes: { value: flashes },
    },
    vertexShader: `
      attribute vec3 hullColor;
      varying vec3 stone, normalWorld, local, positionWorld;
      void main() {
        float variation=fract(length(instanceMatrix[0].xyz)*.2179);
        vec3 scale=vec3(.9+variation*.26,1.-variation*.32,.82+variation*.17);
        local=position;
        positionWorld=(instanceMatrix*vec4(position*scale,1.)).xyz;
        normalWorld=normalize(mat3(instanceMatrix)*(normal/scale));
        stone=hullColor*mix(vec3(.62,.67,.79),vec3(1.28,1.14,1.),variation);
        gl_Position=projectionMatrix*viewMatrix*vec4(positionWorld,1.);
      }`,
    fragmentShader: `
      uniform vec3 sunDir,keyTone;
      uniform vec4 flashes[4];
      varying vec3 stone, normalWorld, local, positionWorld;
      float hash(vec3 p){
        p=fract(p*vec3(.1031,.11369,.13787));
        p+=dot(p,p.yzx+19.19);
        return fract((p.x+p.y)*p.z);
      }
      float noise(vec3 p){
        vec3 d=fract(p);
        vec3 q=floor(p);
        d=d*d*(3.-2.*d);
        const vec2 h=vec2(1.,0.);
        vec4 a=vec4(hash(q),hash(q+h.xyy),hash(q+h.yxy),hash(q+h.xxy));
        vec4 b=vec4(hash(q+h.yyx),hash(q+h.xyx),hash(q+h.yxx),hash(q+h.xxx));
        vec4 m=mix(a,b,d.z);
        vec2 t=mix(m.xz,m.yw,d.x);
        return mix(t.x,t.y,d.y);
      }
      void main() {
        float pixel=length(fwidth(local));
        float grain=.5;
        if (pixel<.2) {
          float h=noise(local*8.6);
          float chip=noise(local*28.+h*1.74)-.5;
          float dust=noise(local*103.+2.5*h)-.5;
          grain+=(h-.5)*(1.-smoothstep(.08,.2,pixel))*.93
                +chip*(1.-smoothstep(.026,.09,pixel))*.85
                +dust*(1.-smoothstep(.008,.038,pixel))*.74;
        }
        vec3 normal=normalize(normalWorld);
        vec3 v=normalize(cameraPosition-positionWorld);
        float rim=pow(1.-abs(dot(v,normal)),3.);
        float sun=max(0.,dot(normal,sunDir));
        float relief=.72+.57*grain;
        vec3 color=stone*max(.14,.18+1.49*grain);
        vec3 fill=vec3(.071,.105,.184)*(.82+.4*normal.y);
        vec3 c=(fill+keyTone*sun*relief)*color;
        c+=vec3(.29,.52,.86)*rim*.045;
        for(int i=0;i<4;i++) {
          vec3 l=flashes[i].xyz-positionWorld;
          float intensity=max(0.,1.-length(l)/(flashes[i].w+.01));
          c+=vec3(1.,.45,.16)*color*intensity*intensity*(.37+5.*max(0.,dot(normal,normalize(l))));
        }
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  })
}
