import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { TABLE_RADIUS, TEAM_COLOR, mulberry32 } from './sim.js';

function makeTableTexture(renderer) {
  const size = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;
  const R = size * 0.49;

  const bg = g.createRadialGradient(cx, cy, R * 0.08, cx, cy, R);
  bg.addColorStop(0, '#1a4560');
  bg.addColorStop(0.42, '#113147');
  bg.addColorStop(0.8, '#081d2e');
  bg.addColorStop(1, '#030a12');
  g.fillStyle = bg;
  g.fillRect(0, 0, size, size);

  g.save();
  g.beginPath();
  g.arc(cx, cy, R, 0, Math.PI * 2);
  g.clip();

  // Fine tactical square grid.
  const step = 46;
  for (let i = 0; i <= size; i += step) {
    const major = Math.round(i / step) % 4 === 0;
    g.strokeStyle = major ? 'rgba(86, 205, 238, 0.15)' : 'rgba(72, 170, 202, 0.065)';
    g.lineWidth = major ? 2 : 1;
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i, size);
    g.stroke();
    g.beginPath();
    g.moveTo(0, i);
    g.lineTo(size, i);
    g.stroke();
  }

  // Radial spokes.
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    const major = k % 6 === 0;
    g.strokeStyle = major ? 'rgba(120, 225, 255, 0.22)' : 'rgba(100, 190, 220, 0.09)';
    g.lineWidth = major ? 2.2 : 1;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * R * 0.09, cy + Math.sin(a) * R * 0.09);
    g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
    g.stroke();
  }

  // Concentric range rings.
  for (let k = 1; k <= 10; k++) {
    const rr = (k / 10) * R;
    const major = k === 5 || k === 10 || k === 2;
    g.strokeStyle = major ? 'rgba(104, 221, 250, 0.32)' : 'rgba(88, 175, 205, 0.13)';
    g.lineWidth = major ? 2.5 : 1.4;
    g.beginPath();
    g.arc(cx, cy, rr, 0, Math.PI * 2);
    g.stroke();
  }

  // Dashed inner orbit ring.
  g.strokeStyle = 'rgba(160, 238, 255, 0.28)';
  g.lineWidth = 1.6;
  g.setLineDash([12, 16]);
  g.beginPath();
  g.arc(cx, cy, R * 0.3, 0, Math.PI * 2);
  g.stroke();
  g.setLineDash([]);

  // Central emblem.
  g.strokeStyle = 'rgba(150, 235, 255, 0.42)';
  g.lineWidth = 2.4;
  g.beginPath();
  g.arc(cx, cy, R * 0.075, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.arc(cx, cy, R * 0.115, 0.2, 1.45);
  g.stroke();
  g.beginPath();
  g.arc(cx, cy, R * 0.115, 1.9, 3.14);
  g.stroke();
  g.beginPath();
  g.arc(cx, cy, R * 0.115, 3.6, 4.85);
  g.stroke();
  g.beginPath();
  g.arc(cx, cy, R * 0.115, 5.3, 6.48);
  g.stroke();
  g.fillStyle = 'rgba(120, 227, 255, 0.12)';
  g.beginPath();
  g.moveTo(cx, cy - R * 0.04);
  g.lineTo(cx + R * 0.04, cy);
  g.lineTo(cx, cy + R * 0.04);
  g.lineTo(cx - R * 0.04, cy);
  g.closePath();
  g.fill();
  g.strokeStyle = 'rgba(146, 236, 255, 0.45)';
  g.lineWidth = 1.6;
  g.stroke();

  // Faction rim arcs: cyan starboard (left) and amber port (right).
  g.lineWidth = 16;
  g.strokeStyle = 'rgba(68, 225, 255, 0.28)';
  g.beginPath();
  g.arc(cx, cy, R * 0.955, Math.PI * 0.78, Math.PI * 1.22);
  g.stroke();
  g.strokeStyle = 'rgba(255, 140, 92, 0.28)';
  g.beginPath();
  g.arc(cx, cy, R * 0.955, -Math.PI * 0.22, Math.PI * 0.22);
  g.stroke();

  // Rim tick marks.
  for (let k = 0; k < 120; k++) {
    const a = (k / 120) * Math.PI * 2;
    const major = k % 10 === 0;
    const r1 = R * (major ? 0.905 : 0.928);
    const r2 = R * 0.982;
    g.strokeStyle = major ? 'rgba(173, 240, 255, 0.42)' : 'rgba(130, 213, 235, 0.2)';
    g.lineWidth = major ? 2.4 : 1.2;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    g.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
    g.stroke();
  }

  // Subtle constellation dust on the board.
  const rng = mulberry32(0x71a8);
  for (let i = 0; i < 170; i++) {
    const a = rng() * Math.PI * 2;
    const rr = Math.sqrt(rng()) * R * 0.93;
    const x = cx + Math.cos(a) * rr;
    const y = cy + Math.sin(a) * rr;
    const alpha = 0.08 + rng() * 0.17;
    g.fillStyle = `rgba(155, 236, 255, ${alpha.toFixed(3)})`;
    const s = rng() > 0.85 ? 3.2 : 1.6;
    g.fillRect(x, y, s, s);
  }
  g.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return texture;
}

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

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#02060d');
    this.scene.fog = new THREE.FogExp2('#02060d', 0.00125);

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 1000);
    this.camera.position.set(0, 168, 186);
    this.homePosition = new THREE.Vector3(0, 104, 108);
    this.homeTarget = new THREE.Vector3(0, 1.2, 0);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(this.homeTarget);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.rotateSpeed = 0.55;
    this.controls.zoomSpeed = 0.85;
    this.controls.panSpeed = 0.8;
    this.controls.minDistance = 30;
    this.controls.maxDistance = 235;
    this.controls.minPolarAngle = 0.28;
    this.controls.maxPolarAngle = 1.37;
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: null,
    };
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.controls.enabled = false;
    this.intro = 0;
    this.introDuration = 1.35;
    this.introActive = true;
    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.tablePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    this.buildLights();
    this.buildBackdrop();
    this.buildTable();

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.18, 0.36, 0.86);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.resize();
  }

  buildLights() {
    this.scene.add(new THREE.HemisphereLight(0xa6e9ff, 0x0a111c, 1.0));
    const key = new THREE.DirectionalLight(0xffead6, 1.82);
    key.position.set(46, 108, 58);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -88;
    key.shadow.camera.right = 88;
    key.shadow.camera.top = 88;
    key.shadow.camera.bottom = -88;
    key.shadow.camera.near = 10;
    key.shadow.camera.far = 260;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.035;
    this.scene.add(key);
    this.keyLight = key;

    const fill = new THREE.DirectionalLight(0x4eb8ff, 1.35);
    fill.position.set(-72, 46, -46);
    this.scene.add(fill);

    const ember = new THREE.DirectionalLight(0xff9a6e, 0.95);
    ember.position.set(82, 56, 74);
    this.scene.add(ember);
  }

  buildBackdrop() {
    const rng = mulberry32(0x5ca1e);

    // Starfield shell.
    const starCount = 1500;
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    const color = new THREE.Color();
    for (let i = 0; i < starCount; i++) {
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(2 * rng() - 1);
      const radius = 360 + rng() * 190;
      const x = radius * Math.sin(phi) * Math.cos(theta);
      const y = radius * Math.cos(phi) * 0.7 + 30;
      const z = radius * Math.sin(phi) * Math.sin(theta);
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      const tint = rng();
      if (tint > 0.86) color.set('#ffd9b0');
      else if (tint > 0.62) color.set('#9ee8ff');
      else color.set('#dfefff');
      const brightness = 0.4 + rng() * 0.8;
      colors[i * 3] = color.r * brightness;
      colors[i * 3 + 1] = color.g * brightness;
      colors[i * 3 + 2] = color.b * brightness;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const starMat = new THREE.PointsMaterial({
      size: 1.75,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      sizeAttenuation: true,
      fog: false,
      toneMapped: false,
    });
    this.stars = new THREE.Points(starGeo, starMat);
    this.scene.add(this.stars);

    // Soft nebula washes.
    const nebA = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: makeNebulaTexture([
          [0, 'rgba(56, 155, 205, 0.36)'],
          [0.45, 'rgba(30, 85, 130, 0.16)'],
          [1, 'rgba(0, 0, 0, 0)'],
        ]),
        color: '#79dcff',
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
        fog: false,
        opacity: 0.75,
      })
    );
    nebA.scale.set(300, 170, 1);
    nebA.position.set(-137, -141, -330);
    this.scene.add(nebA);

    const nebB = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: makeNebulaTexture([
          [0, 'rgba(140, 86, 165, 0.24)'],
          [0.5, 'rgba(105, 50, 80, 0.12)'],
          [1, 'rgba(0, 0, 0, 0)'],
        ]),
        color: '#c792ff',
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
        fog: false,
        opacity: 0.55,
      })
    );
    nebB.scale.set(250, 150, 1);
    nebB.position.set(131, -141, -340);
    this.scene.add(nebB);

    // A quiet low-poly ringed world in the distance.
    const planet = new THREE.Group();
    const sphere = new THREE.Mesh(
      new THREE.IcosahedronGeometry(13, 1),
      new THREE.MeshStandardMaterial({
        color: '#2d6086',
        emissive: '#123954',
        emissiveIntensity: 0.95,
        roughness: 0.86,
        metalness: 0.08,
        flatShading: true,
      })
    );
    sphere.position.set(-94, -94, -200);
    planet.add(sphere);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(21, 0.32, 5, 96),
      new THREE.MeshStandardMaterial({
        color: '#5f7f9e',
        emissive: '#33506e',
        emissiveIntensity: 0.8,
        roughness: 0.75,
        metalness: 0.35,
        flatShading: true,
      })
    );
    ring.position.copy(sphere.position);
    ring.rotation.x = 1.05;
    ring.rotation.z = 0.32;
    planet.add(ring);
    sphere.rotation.set(0.45, 0.2, -0.35);
    this.planet = sphere;
    this.scene.add(planet);

    const moon = new THREE.Mesh(
      new THREE.IcosahedronGeometry(6, 1),
      new THREE.MeshStandardMaterial({
        color: '#7e84b2',
        emissive: '#363b70',
        emissiveIntensity: 0.9,
        roughness: 0.88,
        metalness: 0.05,
        flatShading: true,
      })
    );
    moon.position.set(86, -97, -214);
    moon.rotation.set(0.4, 0.9, 0.2);
    this.moon = moon;
    this.scene.add(moon);

    // Floating dust above the tactical table.
    const dustCount = 260;
    const dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * 80;
      dustPositions[i * 3] = Math.cos(a) * r;
      dustPositions[i * 3 + 1] = 1 + rng() * 32;
      dustPositions[i * 3 + 2] = Math.sin(a) * r;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    const dustMat = new THREE.PointsMaterial({
      size: 0.22,
      color: '#82dcff',
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
      toneMapped: false,
    });
    this.dust = new THREE.Points(dustGeo, dustMat);
    this.scene.add(this.dust);
  }

  buildTable() {
    const table = new THREE.Group();
    table.name = 'tactical-table';
    this.scene.add(table);

    const bodyMat = new THREE.MeshStandardMaterial({ color: '#0c1c29', roughness: 0.52, metalness: 0.72 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(TABLE_RADIUS + 0.6, TABLE_RADIUS + 3.2, 2.8, 96, 1), bodyMat);
    body.position.y = -1.42;
    body.receiveShadow = true;
    body.castShadow = false;
    table.add(body);

    const lowerTrim = new THREE.Mesh(
      new THREE.TorusGeometry(TABLE_RADIUS + 3.25, 0.5, 6, 128),
      new THREE.MeshStandardMaterial({ color: '#132f41', roughness: 0.42, metalness: 0.8, emissive: '#0b2f42', emissiveIntensity: 0.45 })
    );
    lowerTrim.rotation.x = Math.PI / 2;
    lowerTrim.position.y = -2.55;
    table.add(lowerTrim);

    const gridTex = makeTableTexture(this.renderer);
    const topMat = new THREE.MeshStandardMaterial({
      map: gridTex,
      emissiveMap: gridTex,
      emissive: new THREE.Color('#58d7ff'),
      emissiveIntensity: 0.52,
      roughness: 0.56,
      metalness: 0.44,
    });
    const top = new THREE.Mesh(new THREE.CircleGeometry(TABLE_RADIUS, 96), topMat);
    top.rotation.x = -Math.PI / 2;
    top.position.y = 0.015;
    top.receiveShadow = true;
    table.add(top);

    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(TABLE_RADIUS + 0.45, 0.34, 8, 160),
      new THREE.MeshStandardMaterial({
        color: '#275368',
        emissive: '#3fb8e0',
        emissiveIntensity: 0.44,
        roughness: 0.36,
        metalness: 0.72,
      })
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.12;
    table.add(rim);

    // Team-colored arcs hugging opposite sides of the rim.
    const arcGeo = new THREE.TorusGeometry(TABLE_RADIUS + 1.0, 0.17, 6, 64, Math.PI * 0.34);
    arcGeo.rotateX(Math.PI / 2);
    for (const [team, rot] of [
      [0, Math.PI],
      [1, 0],
    ]) {
      const arc = new THREE.Mesh(
        arcGeo,
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(TEAM_COLOR[team]).multiplyScalar(1.25),
          transparent: true,
          opacity: 0.75,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        })
      );
      arc.rotation.y = rot;
      arc.position.y = 0.22;
      table.add(arc);
    }

    // Four small corner pylons just outside the playable rim.
    for (let i = 0; i < 4; i++) {
      const angle = Math.PI / 4 + i * (Math.PI / 2);
      const px = Math.cos(angle) * (TABLE_RADIUS + 4.4);
      const pz = Math.sin(angle) * (TABLE_RADIUS + 4.4);
      const pylon = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.1, 1.2, 6), bodyMat);
      base.position.y = 0.2;
      pylon.add(base);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.62, 3.4, 6), new THREE.MeshStandardMaterial({ color: '#183849', metalness: 0.7, roughness: 0.4, emissive: '#0a2a3b', emissiveIntensity: 0.5 }));
      mast.position.y = 2.2;
      pylon.add(mast);
      const beacon = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.5, 0),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(i % 2 ? TEAM_COLOR[1] : TEAM_COLOR[0]).multiplyScalar(1.6),
          toneMapped: false,
        })
      );
      beacon.position.y = 4.3;
      pylon.add(beacon);
      pylon.position.set(px, -0.4, pz);
      table.add(pylon);
    }
    this.tableGroup = table;
  }

  cancelIntro() {
    if (!this.introActive) return;
    this.introActive = false;
    this.intro = 1;
    this.controls.enabled = true;
  }

  resize() {
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.setViewOffset(width, height, 0, Math.round(height * (132 / 900)), width, height);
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

  raycastTable(clientX, clientY) {
    this.pointerToNdc(clientX, clientY);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const point = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.tablePlane, point) ? point : null;
  }

  pan(dx, dz, dt) {
    // Camera-relative WASD panning across the tabletop plane.
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const speed = 46 * dt;
    const move = new THREE.Vector3()
      .addScaledVector(right, dx * speed)
      .addScaledVector(forward, -dz * speed);
    const target = this.controls.target.clone().add(move);
    const radius = Math.hypot(target.x, target.z);
    if (radius > TABLE_RADIUS - 1) {
      const scale = (TABLE_RADIUS - 1) / radius;
      target.x *= scale;
      target.z *= scale;
    }
    target.y = 1.2;
    const delta = target.clone().sub(this.controls.target);
    this.controls.target.add(delta);
    this.camera.position.add(delta);
  }

  update(dt, time) {
    if (this.introActive) {
      this.intro = Math.min(1, this.intro + dt / this.introDuration);
      const ease = 1 - Math.pow(1 - this.intro, 3);
      const start = new THREE.Vector3(0, 168, 186);
      this.camera.position.lerpVectors(start, this.homePosition, ease);
      this.camera.lookAt(0, 1.2, 0);
      this.controls.target.copy(this.homeTarget);
      if (this.intro >= 1) {
        this.introActive = false;
        this.controls.enabled = true;
      }
    } else {
      this.controls.update();
    }
    if (this.dust) this.dust.rotation.y = time * 0.018;
    if (this.planet) this.planet.rotation.y += dt * 0.025;
    if (this.moon) this.moon.rotation.y += dt * 0.04;
    if (this.stars) this.stars.rotation.y = time * 0.0035;
  }

  render() {
    this.composer.render();
  }
}
