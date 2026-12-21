import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SPACE_RADIUS, mulberry32 } from './sim.js';

function makeNebulaTexture(stops) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [offset, color] of stops) grad.addColorStop(offset, color);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeStarTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.3, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.65, 'rgba(210,235,255,0.22)');
  grad.addColorStop(1, 'rgba(180,220,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeGasGiant() {
  const radius = 1650;
  const detail = 3;
  const group = new THREE.Group();
  group.position.set(3700, -1100, -6000);
  group.rotation.set(0.92, 0.18, 0.34);

  const base = new THREE.IcosahedronGeometry(radius, detail).toNonIndexed();
  const pos = base.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const palette = ['#1a3d58', '#275b78', '#3a7897', '#224f6c', '#16354e', '#4e8dab', '#2c6786'].map((hex) => new THREE.Color(hex));
  const sunDir = new THREE.Vector3(-1.0, 0.46, 0.06).normalize();
  const localSun = sunDir.clone().applyQuaternion(group.quaternion.clone().invert());
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const centroid = new THREE.Vector3();
  const temp = new THREE.Color();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    normal.crossVectors(ab, ac).normalize();
    centroid.copy(a).add(b).add(c).multiplyScalar(1 / 3);
    if (normal.dot(centroid) < 0) normal.negate();
    const cy = centroid.y / radius;
    const band = Math.sin(cy * 13 + Math.sin(cy * 27) * 0.5 + Math.sin(cy * 5.5) * 0.4);
    const idx = Math.min(palette.length - 1, Math.max(0, Math.floor((band * 0.5 + 0.5) * palette.length)));
    const lambert = Math.max(0, normal.dot(localSun));
    const shade = 0.24 + 0.96 * Math.pow(lambert, 0.8) + 0.1 * Math.pow(1 - Math.abs(lambert), 3);
    temp.copy(palette[idx]).multiplyScalar(shade);
    for (let k = 0; k < 3; k++) {
      colors[(i + k) * 3] = temp.r;
      colors[(i + k) * 3 + 1] = temp.g;
      colors[(i + k) * 3 + 2] = temp.b;
    }
  }
  base.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  const mesh = new THREE.Mesh(base, material);
  group.add(mesh);

  const ringMatA = new THREE.MeshBasicMaterial({
    color: '#4f7596',
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  const ringMatB = new THREE.MeshBasicMaterial({
    color: '#35546e',
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.24, radius * 0.018, 4, 200), ringMatA);
  const ringB = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.44, radius * 0.009, 4, 200), ringMatB);
  ringA.scale.z = 0.32;
  ringB.scale.z = 0.32;
  group.add(ringA, ringB);
  group.userData.spin = mesh;
  group.userData.ringMats = [ringMatA, ringMatB];
  return group;
}


// Far solar-system bodies: faceted low-poly spheres with baked band/terminator
// lighting, so they stay crisp without lights or extra draw calls.
function makeFarPlanet(radius, detail, paletteHex, position, rotation = [0, 0, 0], bandFreq = 9) {
  const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation));
  const base = new THREE.IcosahedronGeometry(radius, detail).toNonIndexed();
  const pos = base.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const palette = paletteHex.map((hex) => new THREE.Color(hex));
  const sunDir = new THREE.Vector3(-1.0, 0.46, 0.06).normalize();
  const localSun = sunDir.clone().applyQuaternion(quat.clone().invert());
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), normal = new THREE.Vector3();
  const centroid = new THREE.Vector3(), temp = new THREE.Color();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
    ab.subVectors(b, a); ac.subVectors(c, a);
    normal.crossVectors(ab, ac).normalize();
    centroid.copy(a).add(b).add(c).multiplyScalar(1 / 3);
    if (normal.dot(centroid) < 0) normal.negate();
    const cy = centroid.y / radius;
    const band = Math.sin(cy * bandFreq + Math.sin(cy * bandFreq * 2.1 + 1.3) * 0.55);
    const idx = Math.min(palette.length - 1, Math.max(0, Math.floor((band * 0.5 + 0.5) * palette.length)));
    const lambert = Math.max(0, normal.dot(localSun));
    const shade = 0.2 + 1.0 * Math.pow(lambert, 0.8) + 0.12 * Math.pow(1 - Math.abs(lambert), 3);
    temp.copy(palette[idx]).multiplyScalar(shade);
    for (let k = 0; k < 3; k++) {
      colors[(i + k) * 3] = temp.r;
      colors[(i + k) * 3 + 1] = temp.g;
      colors[(i + k) * 3 + 2] = temp.b;
    }
  }
  base.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(base, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);
  return mesh;
}

function makeStarCore(radius, paletteHex, position) {
  const base = new THREE.IcosahedronGeometry(radius, 2).toNonIndexed();
  const pos = base.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const palette = paletteHex.map((hex) => new THREE.Color(hex));
  const temp = new THREE.Color();
  for (let i = 0; i < pos.count; i += 3) {
    const x = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3 / radius;
    const y = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3 / radius;
    const z = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3 / radius;
    const swirl = Math.sin(x * 5.1 + y * 3.7 + z * 4.3) + Math.sin(x * 11.3 - z * 8.1);
    const idx = Math.min(palette.length - 1, Math.max(0, Math.floor((swirl * 0.25 + 0.5) * palette.length)));
    temp.copy(palette[idx]).multiplyScalar(0.95 + 0.22 * (swirl * 0.5 + 0.5));
    for (let k = 0; k < 3; k++) {
      colors[(i + k) * 3] = temp.r;
      colors[(i + k) * 3 + 1] = temp.g;
      colors[(i + k) * 3 + 2] = temp.b;
    }
  }
  base.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(base, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false }));
  mesh.position.set(...position);
  return mesh;
}

const PLANET_PALETTES = {
  sol: ['#1f6f96', '#2f8fb8', '#54b0d0', '#236f8a', '#1a5470', '#78cfe4', '#3b98b4'],
  alpha: ['#34305f', '#4b4488', '#7261a6', '#3c356e', '#26224d', '#937dc8', '#584b91'],
  nidus: ['#42141a', '#682022', '#8e2f2b', '#52181c', '#300d11', '#b34a37', '#732723'],
};

function bakePlanetColors(geometry, quaternion, paletteHex) {
  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const palette = paletteHex.map((hex) => new THREE.Color(hex));
  const sunDir = new THREE.Vector3(-1.0, 0.46, 0.06).normalize();
  const localSun = sunDir.clone().applyQuaternion(quaternion.clone().invert());
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const centroid = new THREE.Vector3();
  const temp = new THREE.Color();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    normal.crossVectors(ab, ac).normalize();
    centroid.copy(a).add(b).add(c).multiplyScalar(1 / 3);
    if (normal.dot(centroid) < 0) normal.negate();
    const cy = centroid.y / 1700;
    const band = Math.sin(cy * 13 + Math.sin(cy * 27) * 0.5 + Math.sin(cy * 5.5) * 0.4);
    const idx = Math.min(palette.length - 1, Math.max(0, Math.floor((band * 0.5 + 0.5) * palette.length)));
    const lambert = Math.max(0, normal.dot(localSun));
    const shade = 0.24 + 0.96 * Math.pow(lambert, 0.8) + 0.1 * Math.pow(1 - Math.abs(lambert), 3);
    temp.copy(palette[idx]).multiplyScalar(shade);
    for (let k = 0; k < 3; k++) {
      colors[(i + k) * 3] = temp.r;
      colors[(i + k) * 3 + 1] = temp.g;
      colors[(i + k) * 3 + 2] = temp.b;
    }
  }
  return new THREE.BufferAttribute(colors, 3);
}

function makeLabelTexture(title, sub) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const g = canvas.getContext('2d');
  g.textAlign = 'center';
  g.shadowColor = 'rgba(120, 220, 255, 0.8)';
  g.shadowBlur = 16;
  g.fillStyle = '#eafcff';
  g.font = '700 56px Segoe UI, Arial, sans-serif';
  g.fillText(title, 256, 56);
  g.shadowBlur = 4;
  g.fillStyle = 'rgba(151, 210, 236, 0.86)';
  g.font = '600 22px Segoe UI, Arial, sans-serif';
  g.fillText(sub, 256, 97);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function ownerHex(owner) {
  return owner === 'aegis' ? '#62e9ff' : owner === 'crimson' ? '#ffb079' : '#d9d2ff';
}

function makeMoon() {
  const geo = new THREE.IcosahedronGeometry(120, 1);
  const material = new THREE.MeshStandardMaterial({
    color: '#7b82b0',
    emissive: '#2c3158',
    emissiveIntensity: 0.62,
    roughness: 0.92,
    metalness: 0.04,
    flatShading: true,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(2400, -1600, -3600);
  return mesh;
}

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#01040a');
    this.battleSkyGroup = new THREE.Group();
    this.battleSkyGroup.name = 'battle-sky';
    this.scene.add(this.battleSkyGroup);
    this.mode = 'battle';
    this.theaterPosition = new THREE.Vector3(0, 760, 1350);
    this.theaterTarget = new THREE.Vector3(0, 0, -20);
    this.battleStartPosition = new THREE.Vector3(0, 4900, 6350);
    this.battleHomePosition = new THREE.Vector3(0, 1700, 2220);

    this.camera = new THREE.PerspectiveCamera(42, 1, 1, 26000);
    this.camera.position.copy(this.battleStartPosition);
    this.homePosition = this.battleHomePosition.clone();
    this.homeTarget = new THREE.Vector3(0, 0, 0);
    this.startPosition = this.camera.position.clone();
    this.introDuration = 3.8;

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(this.homeTarget);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.rotateSpeed = 0.42;
    this.controls.zoomSpeed = 0.78;
    this.controls.panSpeed = 0.85;
    this.controls.minDistance = 220;
    this.controls.maxDistance = 10000;
    this.controls.minPolarAngle = 0.18;
    this.controls.maxPolarAngle = 1.46;
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: null,
    };
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.controls.enabled = false;
    this.intro = 0;
    this.introDuration = 3.8;
    this.introActive = true;
    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.battlePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    this.buildLights();
    this.buildBackdrop();
    this.buildPlanets();
    this.buildSolarSystem();
    this.buildAsteroidField();
    this.buildTheater();

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.2, 0.4, 0.86);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.resize();
    this.setMode('theater', { instant: true });
  }

  buildLights() {
    this.hemi = new THREE.HemisphereLight(0xa6dcff, 0x060913, 0.86);
    this.scene.add(this.hemi);

    const key = new THREE.DirectionalLight(0xe7f1ff, 2.1);
    key.position.set(-1050, 900, 560);
    this.scene.add(key);

    const coolFill = new THREE.DirectionalLight(0x4dabff, 0.7);
    coolFill.position.set(-900, 250, -640);
    this.scene.add(coolFill);

    const emberRim = new THREE.DirectionalLight(0xff996d, 1.15);
    emberRim.position.set(900, 420, -620);
    this.scene.add(emberRim);

    const lowFill = new THREE.DirectionalLight(0x3a6fbf, 0.42);
    lowFill.position.set(600, -300, 700);
    this.scene.add(lowFill);

    const frontFill = new THREE.DirectionalLight(0xbfe4ff, 0.5);
    frontFill.position.set(120, 620, 1300);
    this.scene.add(frontFill);
    this.lights = { key, coolFill, emberRim, lowFill, frontFill };
  }

  buildBackdrop() {
    const rng = mulberry32(0x51a7f1e);
    const starTex = makeStarTexture();

    // Deep starfield shell — three brightness tiers for depth.
    const starCount = 4200;
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    const color = new THREE.Color();
    for (let i = 0; i < starCount; i++) {
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(2 * rng() - 1);
      const radius = 3600 + rng() * 7200;
      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radius * Math.cos(phi);
      positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
      const tint = rng();
      if (tint > 0.88) color.set('#ffd6ad');
      else if (tint > 0.64) color.set('#9fe6ff');
      else color.set('#e3f2ff');
      const brightness = 0.3 + Math.pow(rng(), 2.2) * 1.25;
      colors[i * 3] = color.r * brightness;
      colors[i * 3 + 1] = color.g * brightness;
      colors[i * 3 + 2] = color.b * brightness;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const starMat = new THREE.PointsMaterial({
      size: 9.5,
      map: starTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
      fog: false,
      toneMapped: false,
    });
    this.stars = new THREE.Points(starGeo, starMat);
    this.scene.add(this.stars);

    // Faint diagonal galactic band.
    const band = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: makeNebulaTexture([
          [0, 'rgba(138, 164, 232, 0.18)'],
          [0.4, 'rgba(92, 112, 180, 0.1)'],
          [1, 'rgba(0, 0, 0, 0)'],
        ]),
        color: '#9aaee8',
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
        fog: false,
        opacity: 0.5,
        rotation: -0.38,
      })
    );
    band.position.set(-350, -1400, -4700);
    band.scale.set(8200, 1500, 1);
    this.scene.add(band);

    // Teal, violet and ember nebula washes fill open space around the fleets.
    const nebulaDefs = [
      {
        stops: [[0, 'rgba(60, 172, 215, 0.3)'], [0.42, 'rgba(30, 96, 142, 0.14)'], [1, 'rgba(0, 0, 0, 0)']],
        color: '#5ac9ee',
        pos: [-2700, -1700, -3600],
        scale: [5600, 3100],
        opacity: 0.48,
      },
      {
        stops: [[0, 'rgba(58, 166, 206, 0.22)'], [0.45, 'rgba(28, 88, 128, 0.1)'], [1, 'rgba(0, 0, 0, 0)']],
        color: '#64cdea',
        pos: [-1000, -1500, -1800],
        scale: [3600, 1900],
        opacity: 0.36,
      },
      {
        stops: [[0, 'rgba(112, 86, 190, 0.25)'], [0.5, 'rgba(60, 45, 120, 0.11)'], [1, 'rgba(0, 0, 0, 0)']],
        color: '#a48cff',
        pos: [500, -2100, -5300],
        scale: [6400, 3300],
        opacity: 0.36,
      },
      {
        stops: [[0, 'rgba(210, 112, 72, 0.24)'], [0.46, 'rgba(118, 54, 38, 0.11)'], [1, 'rgba(0, 0, 0, 0)']],
        color: '#ff9f76',
        pos: [2500, -1900, -3200],
        scale: [4400, 2300],
        opacity: 0.32,
      },
    ];
    this.nebulae = [];
    for (const def of nebulaDefs) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: makeNebulaTexture(def.stops),
          color: def.color,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          transparent: true,
          fog: false,
          opacity: def.opacity,
        })
      );
      sprite.position.set(...def.pos);
      sprite.scale.set(def.scale[0], def.scale[1], 1);
      this.scene.add(sprite);
      this.nebulae.push(sprite);
    }

    // Drifting dust near the engagement volume.
    const dustCount = 620;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      const a = rng() * Math.PI * 2;
      const r = 500 + Math.sqrt(rng()) * 3900;
      dustPos[i * 3] = Math.cos(a) * r;
      dustPos[i * 3 + 1] = -520 + rng() * 1100;
      dustPos[i * 3 + 2] = Math.sin(a) * r * 0.8 - 1400;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustMat = new THREE.PointsMaterial({
      size: 3.6,
      map: starTex,
      color: '#9ad7ff',
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
      toneMapped: false,
    });
    this.dust = new THREE.Points(dustGeo, dustMat);
    this.scene.add(this.dust);
  }

  buildPlanets() {
    const gasGiant = makeGasGiant();
    this.planet = gasGiant.userData.spin;
    this.planetGroup = gasGiant;
    this.planetRingMats = gasGiant.userData.ringMats;
    this.planetGeometry = this.planet.geometry;
    this.planetColorAttrs = {
      sol: bakePlanetColors(this.planetGeometry, gasGiant.quaternion, PLANET_PALETTES.sol),
      alpha: bakePlanetColors(this.planetGeometry, gasGiant.quaternion, PLANET_PALETTES.alpha),
      nidus: bakePlanetColors(this.planetGeometry, gasGiant.quaternion, PLANET_PALETTES.nidus),
    };
    this.battleSkyGroup.add(gasGiant);

    // Atmospheric halo behind the giant's limb.
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: makeNebulaTexture([
          [0, 'rgba(70, 150, 220, 0.34)'],
          [0.58, 'rgba(45, 100, 170, 0.18)'],
          [0.8, 'rgba(28, 64, 120, 0.06)'],
          [1, 'rgba(0, 0, 0, 0)'],
        ]),
        color: '#78b8ff',
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
        fog: false,
        opacity: 0.55,
      })
    );
    halo.position.copy(gasGiant.position);
    halo.scale.set(4850, 4850, 1);
    halo.material.opacity = 0.42;
    this.halo = halo;
    this.battleSkyGroup.add(halo);

    this.moon = makeMoon();
    this.battleSkyGroup.add(this.moon);

    // Distant sun glints (binary for Alpha Centauri).
    const sunTex = makeNebulaTexture([
      [0, 'rgba(255, 255, 255, 1)'],
      [0.09, 'rgba(255, 246, 226, 0.95)'],
      [0.24, 'rgba(255, 214, 156, 0.42)'],
      [0.52, 'rgba(255, 170, 100, 0.12)'],
      [1, 'rgba(0, 0, 0, 0)'],
    ]);
    const makeSunSprite = (position, scale) => {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: sunTex,
          color: '#ffe5b0',
          transparent: true,
          opacity: 0.6,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
          toneMapped: false,
        })
      );
      sprite.position.set(...position);
      sprite.scale.set(scale, scale, 1);
      this.battleSkyGroup.add(sprite);
      return sprite;
    };
    // Alpha Centauri binary: huge faceted stellar cores wrapped in soft corona sprites.
    const coreA = makeStarCore(400, ['#fff3cf', '#ffd27a', '#ffb347', '#ffe7a8', '#ff9d42'], [-1800, -900, -4200]);
    const coreB = makeStarCore(230, ['#f0fbff', '#bfe8ff', '#7cc8ff', '#dcf5ff', '#8fd8ff'], [-1100, -600, -4400]);
    const corePulseA = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: sunTex, color: '#ffd38a', transparent: true, opacity: 0.42,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false,
      })
    );
    corePulseA.position.copy(coreA.position);
    corePulseA.scale.set(1450, 1450, 1);
    const corePulseB = corePulseA.clone();
    corePulseB.material = corePulseA.material.clone();
    corePulseB.material.color.set('#9fd6ff');
    corePulseB.material.opacity = 0.34;
    corePulseB.position.copy(coreB.position);
    corePulseB.scale.set(780, 780, 1);
    this.battleSkyGroup.add(coreA, coreB, corePulseA, corePulseB);
    this.sunCores = [coreA, coreB];

    this.sunA = makeSunSprite([-1800, -900, -4200], 2300);
    this.sunB = makeSunSprite([-1100, -600, -4400], 1250);
  }

  buildSolarSystem() {
    const g = this.battleSkyGroup;
    // Ice giant with a thin tilted ring, upper centre between the suns and gas giant.
    const ice = makeFarPlanet(460, 2, ['#1f4f6c', '#2c6f8d', '#4196b2', '#255a72', '#174058', '#6fc1d5', '#347f99'], [1200, -1900, -5600], [0.35, 0.2, -0.25], 7.5);
    g.add(ice);
    const iceRing = new THREE.Mesh(
      new THREE.TorusGeometry(460 * 1.6, 460 * 0.012, 4, 110),
      new THREE.MeshBasicMaterial({ color: '#7fd1e6', transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
    );
    iceRing.position.copy(ice.position);
    iceRing.rotation.set(1.16, 0.18, 0.34);
    iceRing.scale.z = 0.34;
    g.add(iceRing);
    this.iceGiant = ice;
    this.iceRing = iceRing;

    // Warm rocky inner world and a small outer moon.
    g.add(makeFarPlanet(230, 2, ['#5f4034', '#8d6048', '#b78358', '#74503d', '#4a3128', '#d7a272'], [-2350, -1320, -3250], [0.25, 0.5, 0.1], 6.5));
    g.add(makeFarPlanet(120, 1, ['#53627a', '#7d8ea6', '#a8b7c9', '#3e4b5e'], [2400, -1600, -3600], [0.4, 0.2, 0.3], 4.0));

    // Giant orbital lanes + asteroid belt around the Alpha Centauri barycentre.
    const orbitGroup = new THREE.Group();
    orbitGroup.position.set(-1500, -700, -4700);
    orbitGroup.rotation.set(0.2, 0.0, -0.12);
    g.add(orbitGroup);
    const orbitDefs = [
      [1250, '#c8a77e', 0.1, 6],
      [2200, '#8fa9c9', 0.075, 5],
      [3300, '#a18bd0', 0.055, 4],
    ];
    for (const [radius, color, opacity, thickness] of orbitDefs) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(radius - thickness, radius + thickness, 220),
        new THREE.MeshBasicMaterial({
          color, transparent: true, opacity, blending: THREE.AdditiveBlending,
          depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      orbitGroup.add(ring);
    }
    this.systemOrbitGroup = orbitGroup;

    const rng = mulberry32(0x0b17a1);
    const beltCount = 210;
    const beltGeo = new THREE.IcosahedronGeometry(1, 0);
    const beltMat = new THREE.MeshStandardMaterial({ color: '#6a7887', roughness: 0.94, metalness: 0.12, flatShading: true });
    const belt = new THREE.InstancedMesh(beltGeo, beltMat, beltCount);
    belt.frustumCulled = false;
    const dummy = new THREE.Object3D();
    const shade = new THREE.Color();
    for (let i = 0; i < beltCount; i++) {
      const a = rng() * Math.PI * 2;
      const rr = 2650 + (rng() - 0.5) * 440;
      dummy.position.set(Math.cos(a) * rr, (rng() - 0.5) * 70, Math.sin(a) * rr);
      dummy.rotation.set(rng() * 6.28, rng() * 6.28, rng() * 6.28);
      const s = 6 + Math.pow(rng(), 2.2) * 26;
      dummy.scale.set(s * (0.7 + rng() * 0.5), s * (0.6 + rng() * 0.5), s * (0.7 + rng() * 0.5));
      dummy.updateMatrix();
      belt.setMatrixAt(i, dummy.matrix);
      const v = 0.68 + rng() * 0.55;
      shade.setRGB(0.28 * v, 0.33 * v, 0.4 * v);
      belt.setColorAt(i, shade);
    }
    belt.instanceMatrix.needsUpdate = true;
    if (belt.instanceColor) belt.instanceColor.needsUpdate = true;
    orbitGroup.add(belt);
    this.systemBelt = belt;
  }

  buildAsteroidField() {
    const rng = mulberry32(0xa57e201d);
    const count = 130;
    const geo = new THREE.IcosahedronGeometry(1, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: '#5a6977',
      roughness: 0.94,
      metalness: 0.14,
      flatShading: true,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const depth = -Math.abs(rng() * 3900 + 1550);
      const spread = rng() - 0.5;
      const x = spread * (3000 + rng() * 5400);
      const y = -650 + rng() * 900;
      const z = depth;
      const size = 5 + Math.pow(rng(), 2.4) * 30;
      dummy.position.set(x, y, z);
      dummy.rotation.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
      dummy.scale.set(size * (0.7 + rng() * 0.6), size * (0.6 + rng() * 0.5), size * (0.7 + rng() * 0.6));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      const shade = 0.6 + rng() * 0.7;
      color.setRGB(0.3 * shade, 0.38 * shade, 0.45 * shade);
      mesh.setColorAt(i, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    this.asteroids = mesh;
    this.asteroidMat = mat;
    this.battleSkyGroup.add(mesh);
  }

  buildTheater() {
    const group = new THREE.Group();
    group.name = 'theater';
    group.visible = false;
    this.scene.add(group);
    this.theaterGroup = group;
    this.theaterSystems = {};
    this.theaterLanes = [];
    const glowTex = makeNebulaTexture([
      [0, 'rgba(255, 255, 255, 0.95)'],
      [0.3, 'rgba(255, 255, 255, 0.48)'],
      [0.68, 'rgba(255, 255, 255, 0.12)'],
      [1, 'rgba(255, 255, 255, 0)'],
    ]);
    this.theaterGlowTex = glowTex;

    const defs = [
      {
        id: 'sol', x: -560, name: 'SOL', sub: 'SYSTEM 01',
        starColor: '#ffd88a', starRadius: 26, orbitColor: '#5b8fb0',
        planets: ['#5aa6c8', '#7fc2d6', '#b9d4c4', '#e0b36e'],
        strongholds: 6, scale: 0.94, tiltX: 0.1, tiltZ: -0.05,
      },
      {
        id: 'alpha', x: 0, name: 'ALPHA CENTAURI', sub: 'SYSTEM 02',
        starColor: '#ffb36b', companionColor: '#8fd8ff', starRadius: 22, orbitColor: '#9a84c7',
        planets: ['#d7a76a', '#a88bd8', '#62b8b5', '#e08c7a'],
        strongholds: 3, scale: 0.86, tiltX: -0.12, tiltZ: 0.06,
      },
      {
        id: 'nidus', x: 560, name: 'NIDUS EXPANSE', sub: 'SYSTEM 03',
        starColor: '#ff6f5c', companionColor: '#b552ff', starRadius: 28, orbitColor: '#a35a55',
        planets: ['#b44a4a', '#793a64', '#d08059', '#5d2a45'],
        strongholds: 7, scale: 1.06, tiltX: 0.17, tiltZ: 0.03,
      },
    ];
    const orbitRadii = [76, 120, 164];
    const orbitSizes = [8.5, 12.5, 9.5];
    for (const def of defs) {
      const sys = new THREE.Group();
      sys.position.set(def.x, 0, 0);
      sys.scale.setScalar(def.scale);
      sys.rotation.x = def.tiltX;
      sys.rotation.z = def.tiltZ;
      group.add(sys);

      const auraMat = new THREE.MeshBasicMaterial({
        color: '#ffd88a',
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const aura = new THREE.Mesh(new THREE.RingGeometry(210, 215, 96), auraMat);
      aura.rotation.x = -Math.PI / 2;
      aura.position.y = -2;
      sys.add(aura);

      const star = new THREE.Mesh(
        new THREE.IcosahedronGeometry(def.starRadius, 1),
        new THREE.MeshBasicMaterial({ color: def.starColor, toneMapped: false })
      );
      sys.add(star);
      if (def.companionColor) {
        const companion = new THREE.Mesh(
          new THREE.IcosahedronGeometry(13, 1),
          new THREE.MeshBasicMaterial({ color: def.companionColor, toneMapped: false })
        );
        companion.position.set(34, 8, -6);
        sys.add(companion);
      }
      const starGlow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: def.starColor,
          transparent: true,
          opacity: 0.55,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        })
      );
      starGlow.scale.set(def.starRadius * 7.4, def.starRadius * 7.4, 1);
      sys.add(starGlow);

      const planets = [];
      orbitRadii.forEach((radius, i) => {
        const ringMat = new THREE.MeshBasicMaterial({
          color: def.orbitColor,
          transparent: true,
          opacity: 0.26,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        });
        const ring = new THREE.Mesh(new THREE.RingGeometry(radius - 0.65, radius + 0.65, 96), ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = -0.6;
        sys.add(ring);
        const color = def.planets[i];
        const mesh = new THREE.Mesh(
          new THREE.IcosahedronGeometry(orbitSizes[i], 1),
          new THREE.MeshStandardMaterial({
            color,
            emissive: new THREE.Color(color).multiplyScalar(0.2),
            emissiveIntensity: 0.7,
            roughness: 0.88,
            metalness: 0.05,
            flatShading: true,
          })
        );
        sys.add(mesh);
        planets.push({
          mesh,
          radius,
          angle: i * 1.9 + (def.x % 13) * 0.07 + 0.4,
          speed: (0.075 + i * 0.03) * (def.x < 0 ? 1 : -1),
          bob: i * 1.3 + def.x * 0.01,
        });
      });

      const strongholds = [];
      const holdCount = def.strongholds;
      for (let k = 0; k < holdCount; k++) {
        const station = new THREE.Group();
        const darkMat = new THREE.MeshStandardMaterial({
          color: '#29313c', roughness: 0.55, metalness: 0.55, flatShading: true,
        });
        const glowMat = new THREE.MeshStandardMaterial({
          color: '#ffd88a', emissive: '#ffd88a', emissiveIntensity: 0.95, roughness: 0.4, metalness: 0.2, flatShading: true,
        });
        const ring = new THREE.Mesh(new THREE.TorusGeometry(6.4, 1.7, 4, 10), glowMat);
        ring.rotation.x = Math.PI / 2;
        const core = new THREE.Mesh(new THREE.OctahedronGeometry(3.6, 0), darkMat);
        const spur = new THREE.Mesh(new THREE.BoxGeometry(13, 0.55, 2.6), darkMat);
        spur.rotation.y = k * 1.1;
        station.add(ring, core, spur);
        const beacon = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: glowTex, color: '#ffd88a', transparent: true, opacity: 0.55,
            blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
          })
        );
        beacon.scale.set(28, 28, 1);
        station.add(beacon);
        sys.add(station);
        strongholds.push({
          group: station, angle: (k / holdCount) * Math.PI * 2 + 0.35,
          radius: 190, glowMat, beacon, darkMat,
          speed: 0.028 * (holdCount > 4 ? 1 : -1),
        });
      }

      // Small fleet pickets to show who is massing in the system.
      const fleetTokens = [];
      const dartGeo = new THREE.ConeGeometry(2.7, 8.5, 4);
      dartGeo.rotateX(Math.PI / 2);
      const tokenCount = def.id === 'alpha' ? 8 : 4;
      for (let k = 0; k < tokenCount; k++) {
        const mat = new THREE.MeshBasicMaterial({ color: '#62e9ff', transparent: true, opacity: 0.9, toneMapped: false });
        const mesh = new THREE.Mesh(dartGeo, mat);
        sys.add(mesh);
        fleetTokens.push({ mesh, mat, slot: k, angle: k * 0.22, radius: 222 + (k % 2) * 8, speed: def.id === 'alpha' ? 0.16 : 0.06 });
      }

      const label = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: makeLabelTexture(def.name, def.sub),
          transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
        })
      );
      label.position.set(0, 150, -30);
      label.scale.set(236, 59, 1);
      label.renderOrder = 31;
      sys.add(label);

      this.theaterSystems[def.id] = { def, group: sys, auraMat, star, starGlow, planets, strongholds, fleetTokens, label, labelKey: '' };
    }

    // Warp corridors: armadas pour from Sol and Nidus INTO Alpha Centauri.
    const gateXs = [-560 + 222, 0 - 222, 0 + 222, 560 - 222];
    const gateColors = ['#7ceaff', '#8fc4ff', '#ffb079', '#ffb079'];
    gateXs.forEach((gx, gi) => {
      const gate = new THREE.Mesh(
        new THREE.TorusGeometry(19, 2.4, 4, 18),
        new THREE.MeshBasicMaterial({
          color: gateColors[gi], transparent: true, opacity: 0.86, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
        })
      );
      gate.position.set(gx, 0, 0);
      gate.rotation.y = Math.PI / 2;
      group.add(gate);
      const gateGlow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex, color: gateColors[gi], transparent: true, opacity: 0.34,
          blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
        })
      );
      gateGlow.position.set(gx, 0, 0);
      gateGlow.scale.set(86, 86, 1);
      group.add(gateGlow);
    });
    const laneDefs = [
      { start: [-560 + 222, 0, 0], end: [0 - 222, 0, 0], arch: 150, z: -34, color: '#7ceaff' },
      { start: [560 - 222, 0, 0], end: [0 + 222, 0, 0], arch: 150, z: -34, color: '#ffb079' },
    ];
    const moverGeo = new THREE.ConeGeometry(5.6, 15.5, 4);
    moverGeo.rotateX(Math.PI / 2);
    laneDefs.forEach((lane, li) => {
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(...lane.start),
        new THREE.Vector3((lane.start[0] + lane.end[0]) * 0.5, lane.arch, lane.z),
        new THREE.Vector3(...lane.end)
      );
      const laneMat = new THREE.MeshBasicMaterial({
        color: lane.color, transparent: true, opacity: 0.46, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      });
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 2.0, 5, false), laneMat);
      group.add(tube);
      const movers = [];
      for (let i = 0; i < 5; i++) {
        const mesh = new THREE.Mesh(
          moverGeo,
          new THREE.MeshBasicMaterial({ color: lane.color, transparent: true, opacity: 0.92, toneMapped: false })
        );
        mesh.scale.set(1.1, 1.1, 1.25);
        group.add(mesh);
        movers.push({ mesh, offset: i / 5 + li * 0.09 });
      }
      this.theaterLanes.push({ curve, movers, color: lane.color });
    });

    // Alpha Centauri is the constant battlefield: split Aegis/Crimson war arcs,
    // roving flak bursts and clashing pickets.
    const alphaGroup = this.theaterSystems.alpha.group;
    const alphaBattle = { arcs: [], flashes: [], flashesGroup: new THREE.Group() };
    for (const [side, color, start] of [[0, '#62e9ff', 0.1], [1, '#ffb079', Math.PI + 0.1]]) {
      const arcMat = new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      });
      const arcGeo = new THREE.RingGeometry(210, 222, 40, 1, start, Math.PI - 0.24);
      arcGeo.rotateX(-Math.PI / 2);
      const arc = new THREE.Mesh(arcGeo, arcMat);
      arc.position.y = 4;
      alphaGroup.add(arc);
      alphaBattle.arcs.push({ arc, mat: arcMat, side });
    }
    this.scene.add(alphaBattle.flashesGroup);
    for (let i = 0; i < 6; i++) {
      const color = i % 2 ? '#ffb079' : '#7ceaff';
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex, color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
        })
      );
      alphaBattle.flashesGroup.add(sprite);
      alphaBattle.flashes.push({ sprite, phase: i / 6 + i * 0.07, angle: i * 1.7, color });
    }
    this.alphaBattle = alphaBattle;
  }

  applyTheaterPalette() {
    this.scene.background.set('#02040b');
    if (this.stars) this.stars.material.color.set('#e8f2ff');
    if (this.dust) this.dust.material.color.set('#7fb6da');
    const palette = [['#4fa9d2', 0.34], ['#7967d4', 0.34], ['#b7649e', 0.2], ['#e58f72', 0.14]];
    if (this.nebulae) {
      this.nebulae.forEach((sprite, i) => {
        if (!palette[i]) return;
        sprite.material.color.set(palette[i][0]);
        sprite.material.opacity = palette[i][1];
      });
    }
  }

  applySystemTheme(systemId) {
    const themes = {
      sol: {
        bg: '#020a16', starTint: '#f2f8ff', planetAttr: 'sol',
        ringA: '#8ac9e2', ringB: '#5695b0', halo: '#9cdeff', haloOpacity: 0.62,
        moonColor: '#8d9fd2', moonEmissive: '#343e78',
        nebs: [['#5cd3f2', 0.5], ['#ffd28a', 0.36], ['#7ea8ff', 0.3], ['#ffb37c', 0.26]],
        key: ['#fff0d0', 2.28], cool: ['#63b8ff', 0.78], ember: ['#ffb060', 1.25],
        sunA: { color: '#ffe0a0', opacity: 0.74, scale: 2450 }, sunB: { color: '#d6f0ff', opacity: 0.5, scale: 1320 },
        dust: '#b6e4ff', asteroid: '#63798a', starMat: '#f2f8ff', moonTint: null,
      },
      alpha: {
        bg: '#05030c', starTint: '#efe4ff', planetAttr: 'alpha',
        ringA: '#9a84c7', ringB: '#66568c', halo: '#b096ff', haloOpacity: 0.52,
        moonColor: '#b29cd8', moonEmissive: '#45316e',
        nebs: [['#44c6e6', 0.46], ['#ffb36b', 0.35], ['#b08cff', 0.42], ['#ff8d70', 0.24]],
        key: ['#f0e6ff', 2.0], cool: ['#6f7cff', 0.78], ember: ['#ffa06e', 1.12],
        sunA: { color: '#ffd09a', opacity: 0.58, scale: 2400 }, sunB: { color: '#9fdcff', opacity: 0.55, scale: 1300 },
        dust: '#c0b1ff', asteroid: '#6a6078', starMat: '#efe4ff', moonTint: null,
      },
      nidus: {
        bg: '#0a0306', starTint: '#ffd7cc', planetAttr: 'nidus',
        ringA: '#b06055', ringB: '#7a3d38', halo: '#ff7e66', haloOpacity: 0.5,
        moonColor: '#b07878', moonEmissive: '#5a2424',
        nebs: [['#ff6d58', 0.42], ['#ff9a6d', 0.3], ['#b15cff', 0.34], ['#ff4e44', 0.32]],
        key: ['#ffe2d6', 2.0], cool: ['#b4566a', 0.7], ember: ['#ff7a55', 1.45],
        sunA: { color: '#ff8a63', opacity: 0.72, scale: 2500 }, sunB: { color: '#ff5a3c', opacity: 0.22, scale: 1250 },
        dust: '#ffb09e', asteroid: '#6b4a4a', starMat: '#ffd7cc', moonTint: null,
      },
    };
    const t = themes[systemId] || themes.sol;
    this.theme = systemId;
    this.scene.background.set(t.bg);
    if (this.stars) this.stars.material.color.set(t.starMat);
    if (this.dust) this.dust.material.color.set(t.dust);
    if (this.nebulae) {
      this.nebulae.forEach((sprite, i) => {
        const def = t.nebs[i];
        if (!def) return;
        sprite.material.color.set(def[0]);
        sprite.material.opacity = def[1];
      });
    }
    if (this.planetGeometry && this.planetColorAttrs[t.planetAttr]) {
      this.planetGeometry.setAttribute('color', this.planetColorAttrs[t.planetAttr]);
      this.planetGeometry.attributes.color.needsUpdate = true;
    }
    if (this.planetRingMats) {
      this.planetRingMats[0].color.set(t.ringA);
      this.planetRingMats[1].color.set(t.ringB);
    }
    if (this.halo) {
      this.halo.material.color.set(t.halo);
      this.halo.material.opacity = t.haloOpacity;
    }
    if (this.moon) {
      this.moon.material.color.set(t.moonColor);
      this.moon.material.emissive.set(t.moonEmissive);
    }
    if (this.asteroidMat) this.asteroidMat.color.set(t.asteroid);
    if (this.lights) {
      this.lights.key.color.set(t.key[0]);
      this.lights.key.intensity = t.key[1];
      this.lights.coolFill.color.set(t.cool[0]);
      this.lights.coolFill.intensity = t.cool[1];
      this.lights.emberRim.color.set(t.ember[0]);
      this.lights.emberRim.intensity = t.ember[1];
    }
    if (this.sunA) {
      this.sunA.material.color.set(t.sunA.color);
      this.sunA.material.opacity = t.sunA.opacity;
      this.sunA.scale.set(t.sunA.scale, t.sunA.scale, 1);
    }
    if (this.sunB) {
      this.sunB.material.color.set(t.sunB.color);
      this.sunB.material.opacity = t.sunB.opacity;
      this.sunB.scale.set(t.sunB.scale, t.sunB.scale, 1);
    }
  }

  setCompactView(compact) {
    this.compactView = !!compact;
    if (!this.theaterSystems) return;
    for (const sys of Object.values(this.theaterSystems)) {
      if (sys.label) sys.label.visible = !this.compactView;
    }
  }

  setTheaterOwnership() {
    if (!this.theaterSystems) return;
    const info = {
      sol: { owner: 'aegis', label: 'SYSTEM 01 · AEGIS HOMEWORLD' },
      alpha: { owner: 'neutral', label: 'SYSTEM 02 · CONSTANT BATTLEFIELD' },
      nidus: { owner: 'crimson', label: 'SYSTEM 03 · CRIMSON HOMEWORLD' },
    };
    for (const [id, sys] of Object.entries(this.theaterSystems)) {
      const meta = info[id] || info.alpha;
      const color = ownerHex(meta.owner);
      sys.auraMat.color.set(color);
      sys.auraMat.opacity = meta.owner === 'neutral' ? 0.3 : 0.36;
      for (const sh of sys.strongholds) {
        sh.glowMat.color.set(color);
        sh.glowMat.emissive.set(color);
        sh.beacon.material.color.set(color);
        sh.beacon.material.opacity = meta.owner === 'neutral' ? 0.42 : 0.56;
      }
      sys.fleetTokens.forEach((token) => {
        const side = meta.owner === 'neutral' ? (token.slot % 2 === 0 ? 'aegis' : 'crimson') : meta.owner;
        token.mat.color.set(side === 'crimson' ? '#ffb079' : '#62e9ff');
      });
      if (sys.labelKey !== meta.label) {
        sys.labelKey = meta.label;
        const oldMap = sys.label.material.map;
        sys.label.material.map = makeLabelTexture(sys.def.name, meta.label);
        sys.label.material.needsUpdate = true;
        if (oldMap) oldMap.dispose();
      }
    }
    this.theaterLanes.forEach((lane, li) => {
      const color = li === 0 ? '#7ceaff' : '#ffb079';
      lane.movers.forEach((mover) => mover.mesh.material.color.set(color));
    });
  }

  setMode(mode, { instant = true } = {}) {
    this.mode = mode;
    const theater = mode === 'theater';
    if (this.theaterGroup) this.theaterGroup.visible = theater;
    if (this.battleSkyGroup) this.battleSkyGroup.visible = !theater;
    this.controls.enablePan = !theater;
    this.controls.minDistance = theater ? 480 : 220;
    this.controls.maxDistance = theater ? 2700 : 10000;
    if (theater) {
      this.introActive = false;
      this.intro = 1;
      this.camera.position.copy(this.theaterPosition);
      this.controls.target.copy(this.theaterTarget);
      this.camera.lookAt(this.theaterTarget);
      this.controls.enabled = true;
      this.applyTheaterPalette();
    }
    this.resize();
  }

  enterBattle(systemId) {
    this.mode = 'battle';
    if (this.theaterGroup) this.theaterGroup.visible = false;
    if (this.battleSkyGroup) this.battleSkyGroup.visible = true;
    this.controls.enablePan = true;
    this.controls.minDistance = 220;
    this.controls.maxDistance = 10000;
    this.applySystemTheme(systemId || 'alpha');
    this.intro = 0;
    this.introDuration = 3.8;
    this.introActive = true;
    this.startPosition.copy(this.battleStartPosition);
    this.camera.position.copy(this.battleStartPosition);
    this.controls.target.copy(this.homeTarget);
    this.camera.lookAt(this.homeTarget);
    this.controls.enabled = false;
    this.resize();
  }

  updateTheater(dt, time) {
    if (!this.theaterSystems) return;
    for (const [id, sys] of Object.entries(this.theaterSystems)) {
      sys.auraMat.opacity = (sys.auraMat.opacity > 0.3 ? 0.4 : 0.24) + Math.sin(time * 1.1 + sys.def.x * 0.01) * 0.05;
      sys.star.rotation.y += dt * 0.22;
      sys.starGlow.material.opacity = 0.5 + Math.sin(time * 1.6 + sys.def.x * 0.01) * 0.07;
      for (const p of sys.planets) {
        p.angle += p.speed * dt;
        p.mesh.position.set(Math.cos(p.angle) * p.radius, Math.sin(time * 0.5 + p.bob) * 1.8 + 1.5, Math.sin(p.angle) * p.radius);
        p.mesh.rotation.y += dt * 0.35;
      }
      for (const sh of sys.strongholds) {
        sh.angle += sh.speed * dt;
        sh.group.position.set(Math.cos(sh.angle) * sh.radius, 8 + Math.sin(time * 0.7 + sh.angle) * 2.2, Math.sin(sh.angle) * sh.radius * 0.9);
        sh.group.rotation.y = -sh.angle * 1.4;
        sh.group.rotation.x = Math.sin(time * 0.4 + sh.angle) * 0.25;
        sh.beacon.material.opacity = 0.44 + Math.sin(time * 2.2 + sh.angle * 2) * 0.1;
      }
      for (const token of sys.fleetTokens) {
        const a = time * token.speed * (id === 'alpha' ? -1 : 1) + token.slot * 0.24 + 1.05 + sys.def.x * 0.002;
        token.mesh.position.set(Math.cos(a) * token.radius, 7 + (token.slot % 2) * 5, Math.sin(a) * token.radius);
        token.mesh.rotation.y = -a;
        token.mesh.rotation.z = 0.08 * Math.sin(time + token.slot);
      }
    }
    if (this.alphaBattle) {
      for (const a of this.alphaBattle.arcs) {
        const spin = a.side === 0 ? 1 : -1;
        a.arc.rotation.y = time * 0.24 * spin;
        a.mat.opacity = 0.5 + 0.28 * Math.sin(time * 3.2 + a.side * 2.1);
      }
      for (const f of this.alphaBattle.flashes) {
        const cycle = (time * 0.55 + f.phase) % 1;
        const ang = f.angle + time * (f.phase > 0.5 ? 0.4 : -0.35);
        const rad = 52 + 118 * Math.sqrt(cycle);
        f.sprite.position.set(Math.cos(ang) * rad, 14 + Math.sin(cycle * Math.PI) * 26, Math.sin(ang) * rad * 0.9);
        const env = Math.sin(cycle * Math.PI);
        f.sprite.material.opacity = env * 0.62;
        const sc = 26 + 58 * env;
        f.sprite.scale.set(sc, sc, 1);
      }
    }
    for (const lane of this.theaterLanes) {
      for (const mover of lane.movers) {
        const t = (time * 0.085 + mover.offset) % 1;
        const pos = lane.curve.getPointAt(t);
        const tangent = lane.curve.getTangentAt(t);
        mover.mesh.position.copy(pos);
        mover.mesh.rotation.y = Math.atan2(tangent.x, tangent.z);
        mover.mesh.material.opacity = 0.3 + Math.sin(t * Math.PI) * 0.62;
        const sc = 1.1 + Math.sin(t * Math.PI) * 0.5;
        mover.mesh.scale.set(sc, sc, sc * 1.15);
      }
    }
  }

  cancelIntro() {
    if (!this.introActive) return;
    this.introActive = false;
    this.intro = 1;
    this.camera.position.copy(this.homePosition);
    this.controls.target.copy(this.homeTarget);
    this.camera.lookAt(this.homeTarget);
    this.controls.enabled = true;
  }

  resize() {
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    // Leave breathing room above the bottom HUD strip; the theater map sits above the system cards.
    const offsetBase = this.mode === 'theater' ? 75 : 0;
    this.camera.setViewOffset(width, height, 0, Math.round(height * (offsetBase / 900)), width, height);
    this.camera.updateProjectionMatrix();
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.composer.setSize(width, height);
  }

  projectPoint(x, y, z) {
    const vec = new THREE.Vector3(x, y, z).project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: rect.left + (vec.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-vec.y * 0.5 + 0.5) * rect.height,
      visible: vec.z < 1 && vec.z > -1,
    };
  }

  pointerToNdc(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    return this.ndc;
  }

  raycastObjects(clientX, clientY, objects) {
    this.pointerToNdc(clientX, clientY);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    return this.raycaster.intersectObjects(objects, false);
  }

  raycastPlane(clientX, clientY) {
    this.pointerToNdc(clientX, clientY);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const point = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.battlePlane, point) ? point : null;
  }

  pan(dx, dz, dt) {
    // Camera-relative WASD panning across the engagement plane.
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const speed = 520 * dt;
    const move = new THREE.Vector3()
      .addScaledVector(right, dx * speed)
      .addScaledVector(forward, -dz * speed);
    const target = this.controls.target.clone().add(move);
    const radius = Math.hypot(target.x, target.z);
    const limit = SPACE_RADIUS * 0.8;
    if (radius > limit) {
      target.x *= limit / radius;
      target.z *= limit / radius;
    }
    target.y = 0;
    const delta = target.clone().sub(this.controls.target);
    this.controls.target.add(delta);
    this.camera.position.add(delta);
  }

  update(dt, time) {
    if (this.introActive) {
      this.intro = Math.min(1, this.intro + dt / this.introDuration);
      const ease = this.intro * this.intro * (3 - 2 * this.intro);
      this.camera.position.lerpVectors(this.startPosition, this.homePosition, ease);
      this.camera.lookAt(this.homeTarget);
      this.controls.target.copy(this.homeTarget);
      if (this.intro >= 1) {
        this.introActive = false;
        this.controls.enabled = true;
      }
    } else {
      this.controls.update();
    }
    if (this.dust) this.dust.rotation.y = time * 0.012;
    if (this.stars) this.stars.rotation.y = time * 0.0018;
    if (this.mode === 'theater') this.updateTheater(dt, time);
    if (this.moon) this.moon.rotation.y += dt * 0.03;
  }

  render() {
    this.composer.render();
  }
}
