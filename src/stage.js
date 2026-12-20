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
  const radius = 950;
  const detail = 3;
  const group = new THREE.Group();
  group.position.set(1160, -524, -1350);
  group.rotation.set(0.88, 0.15, 0.38);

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
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.2, radius * 0.014, 4, 180), ringMatA);
  const ringB = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.38, radius * 0.007, 4, 180), ringMatB);
  ringA.scale.z = 0.32;
  ringB.scale.z = 0.32;
  group.add(ringA, ringB);
  group.userData.spin = mesh;
  return group;
}

function makeMoon() {
  const geo = new THREE.IcosahedronGeometry(48, 1);
  const material = new THREE.MeshStandardMaterial({
    color: '#7b82b0',
    emissive: '#2c3158',
    emissiveIntensity: 0.62,
    roughness: 0.92,
    metalness: 0.04,
    flatShading: true,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(-1439, -1275, -999);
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

    this.camera = new THREE.PerspectiveCamera(42, 1, 1, 14000);
    this.camera.position.set(0, 1640, 1860);
    this.homePosition = new THREE.Vector3(0, 980, 1100);
    this.homeTarget = new THREE.Vector3(0, 0, 0);
    this.startPosition = this.camera.position.clone();

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(this.homeTarget);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.rotateSpeed = 0.42;
    this.controls.zoomSpeed = 0.78;
    this.controls.panSpeed = 0.85;
    this.controls.minDistance = 220;
    this.controls.maxDistance = 3600;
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
    this.introDuration = 2.05;
    this.introActive = true;
    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.battlePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    this.buildLights();
    this.buildBackdrop();
    this.buildPlanets();
    this.buildAsteroidField();

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.2, 0.4, 0.86);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.resize();
  }

  buildLights() {
    this.scene.add(new THREE.HemisphereLight(0xa6dcff, 0x060913, 0.86));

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
  }

  buildBackdrop() {
    const rng = mulberry32(0x51a7f1e);
    const starTex = makeStarTexture();

    // Deep starfield shell — three brightness tiers for depth.
    const starCount = 3200;
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    const color = new THREE.Color();
    for (let i = 0; i < starCount; i++) {
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(2 * rng() - 1);
      const radius = 2300 + rng() * 3000;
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
    band.position.set(-220, -940, -2400);
    band.scale.set(4200, 820, 1);
    this.scene.add(band);

    // Teal, violet and ember nebula washes fill open space around the fleets.
    const nebulaDefs = [
      {
        stops: [[0, 'rgba(60, 172, 215, 0.32)'], [0.42, 'rgba(30, 96, 142, 0.15)'], [1, 'rgba(0, 0, 0, 0)']],
        color: '#5ac9ee',
        pos: [-1073, -765, -1358],
        scale: [2450, 1400],
        opacity: 0.55,
      },
      {
        stops: [[0, 'rgba(58, 166, 206, 0.26)'], [0.45, 'rgba(28, 88, 128, 0.12)'], [1, 'rgba(0, 0, 0, 0)']],
        color: '#64cdea',
        pos: [-620, -980, -520],
        scale: [1750, 950],
        opacity: 0.42,
      },
      {
        stops: [[0, 'rgba(112, 86, 190, 0.24)'], [0.5, 'rgba(60, 45, 120, 0.11)'], [1, 'rgba(0, 0, 0, 0)']],
        color: '#a48cff',
        pos: [29, -894, -1737],
        scale: [2700, 1400],
        opacity: 0.34,
      },
      {
        stops: [[0, 'rgba(210, 112, 72, 0.26)'], [0.46, 'rgba(118, 54, 38, 0.12)'], [1, 'rgba(0, 0, 0, 0)']],
        color: '#ff9f76',
        pos: [930, -1130, -680],
        scale: [1850, 950],
        opacity: 0.36,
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
    const dustCount = 520;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      const a = rng() * Math.PI * 2;
      const r = 240 + Math.sqrt(rng()) * 1450;
      dustPos[i * 3] = Math.cos(a) * r;
      dustPos[i * 3 + 1] = -380 + rng() * 760;
      dustPos[i * 3 + 2] = Math.sin(a) * r * 0.85 - 160;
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
    this.scene.add(gasGiant);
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
    halo.scale.set(3050, 3050, 1);
    this.scene.add(halo);

    this.moon = makeMoon();
    this.scene.add(this.moon);
  }

  buildAsteroidField() {
    const rng = mulberry32(0xa57e201d);
    const count = 170;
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
      const depth = -Math.abs(rng() * 2000 + 560);
      const spread = rng() - 0.5;
      const x = spread * (1700 + rng() * 1800);
      const y = -500 + rng() * 700;
      const z = depth;
      const size = 3 + Math.pow(rng(), 2.4) * 24;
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
    this.scene.add(mesh);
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
    // Leave a little breathing room above the bottom HUD strip.
    this.camera.setViewOffset(width, height, 0, Math.round(height * (80 / 900)), width, height);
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
      const ease = 1 - Math.pow(1 - this.intro, 3);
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
    if (this.moon) this.moon.rotation.y += dt * 0.03;
  }

  render() {
    this.composer.render();
  }
}
