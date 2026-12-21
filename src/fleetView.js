import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createShipModel, teamMaterials } from './models.js';
import { SHIP_CLASSES, TEAM_COLOR, VISUAL_SCALE } from './sim.js';

const ZERO_MATRIX = new THREE.Matrix4().makeScale(0.0001, 0.0001, 0.0001).setPosition(0, -9999, 0);
const PICK_Y = 30;
const CLASS_SCALE = { sovereign: VISUAL_SCALE * 1.98, bulwark: VISUAL_SCALE * 1.48, lancer: VISUAL_SCALE * 1.24 };
const PICK_RADIUS = { sovereign: 190, bulwark: 118, lancer: 70 };
const ROLE_KEYS = ['hull', 'plate', 'dark', 'accent', 'glow'];
const CAPACITY = { sovereign: 12, bulwark: 24, lancer: 56 };
const PICK_HEIGHT = 0.6;

function makeRadialTexture(stops, size = 128) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  for (const [offset, color] of stops) grad.addColorStop(offset, color);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function markerGeometry() {
  const parts = [];
  const addRing = (inner, outer, segments, gap) => {
    const step = (Math.PI * 2) / segments;
    for (let i = 0; i < segments; i++) {
      const gapRad = gap / inner;
      const arc = step - gapRad;
      const g = new THREE.RingGeometry(inner, outer, 10, 1, i * step + gapRad * 0.5, arc);
      g.rotateX(-Math.PI / 2);
      parts.push(g);
    }
  };
  addRing(0.86, 1.0, 4, 0.47);
  addRing(0.62, 0.665, 4, 0.3);
  return mergeGeometries(parts, false);
}

function cornerBracketGeometry(size = 0.94, arm = 0.3, thick = 0.06) {
  const parts = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const hx = new THREE.PlaneGeometry(arm, thick);
      hx.rotateX(-Math.PI / 2);
      hx.translate(sx * (size - arm / 2), 0, sz * size);
      parts.push(hx);
      const hz = new THREE.PlaneGeometry(thick, arm);
      hz.rotateX(-Math.PI / 2);
      hz.translate(sx * size, 0, sz * (size - arm / 2));
      parts.push(hz);
    }
  }
  return mergeGeometries(parts, false);
}

function cleanGeometry(source) {
  let g = source.index ? source.toNonIndexed() : source.clone();
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal') g.deleteAttribute(key);
  }
  return g;
}

// Bake one representative model per class/team into merged world-scale geometries.
function bakeShip(classKey, team) {
  const model = createShipModel({ id: 1, team, classKey });
  model.updateMatrixWorld(true);
  const mats = teamMaterials(team);
  const roleParts = { hull: [], plate: [], dark: [], accent: [], glow: [] };
  const plumeOuter = [];
  const plumeCore = [];
  const ms = CLASS_SCALE[classKey];
  const scaleM = new THREE.Matrix4().makeScale(ms, ms, ms);
  const tmp = new THREE.Matrix4();
  model.traverse((obj) => {
    if (!obj.isMesh) return;
    if (obj.userData?.pickProxy || obj.material.colorWrite === false) return;
    let target = null;
    let role = null;
    for (const key of ROLE_KEYS) {
      if (obj.material === mats[key]) {
        role = key;
        break;
      }
    }
    if (role) target = roleParts[role];
    else if (obj.material === mats.engine) target = plumeOuter;
    else if (obj.material === mats.engineCore) target = plumeCore;
    if (!target) return;
    tmp.multiplyMatrices(scaleM, obj.matrixWorld);
    const g = cleanGeometry(obj.geometry);
    g.applyMatrix4(tmp);
    target.push(g);
  });
  const merged = {};
  for (const key of ROLE_KEYS) {
    merged[key] = roleParts[key].length ? mergeGeometries(roleParts[key], false) : null;
  }
  merged.plumeOuter = plumeOuter.length ? mergeGeometries(plumeOuter, false) : null;
  merged.plumeCore = plumeCore.length ? mergeGeometries(plumeCore, false) : null;
  return merged;
}

function zeroInstance(mesh, index) {
  mesh.setMatrixAt(index, ZERO_MATRIX);
}

function hideInstanced(mesh, index) {
  mesh.setMatrixAt(index, ZERO_MATRIX);
  if (mesh.instanceColor) {
    mesh.setColorAt(index, new THREE.Color(0, 0, 0));
    mesh.instanceColor.needsUpdate = true;
  }
}

export class FleetView {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.root = new THREE.Group();
    this.root.name = 'armada';
    scene.add(this.root);
    this.markerRoot = new THREE.Group();
    this.markerRoot.name = 'markers';
    scene.add(this.markerRoot);
    this.healthRoot = new THREE.Group();
    this.healthRoot.name = 'health-bars';
    scene.add(this.healthRoot);
    this.projectileRoot = new THREE.Group();
    this.projectileRoot.name = 'projectiles';
    scene.add(this.projectileRoot);

    this.shipViews = new Map();
    this.buckets = new Map();
    this.pickTargets = [];
    this.glowTexture = makeRadialTexture([
      [0, 'rgba(255, 255, 255, 0.98)'],
      [0.22, 'rgba(255, 255, 255, 0.7)'],
      [0.58, 'rgba(255, 255, 255, 0.17)'],
      [1, 'rgba(255, 255, 255, 0)'],
    ]);
    this.tmpObject = new THREE.Object3D();
    this.tmpColor = new THREE.Color();
    this.tmpMatrix = new THREE.Matrix4();
    this.tmpVec = new THREE.Vector3();
    this.rightVec = new THREE.Vector3();

    this.buildBuckets();
    this.buildMarkerPool();
    this.buildTargetPulse();
    this.buildBarPool();
    this.buildProjectileBuckets();
  }

  buildBuckets() {
    for (const team of [0, 1]) {
      const mats = teamMaterials(team);
      for (const classKey of ['sovereign', 'bulwark', 'lancer']) {
        const cap = CAPACITY[classKey];
        const baked = bakeShip(classKey, team);
        const meshes = {};
        for (const role of ROLE_KEYS) {
          if (!baked[role]) continue;
          const mesh = new THREE.InstancedMesh(baked[role], mats[role], cap);
          mesh.frustumCulled = false;
          mesh.castShadow = false;
          for (let i = 0; i < cap; i++) zeroInstance(mesh, i);
          mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          mesh.instanceMatrix.needsUpdate = true;
          mesh.name = `${team}:${classKey}:${role}`;
          this.root.add(mesh);
          meshes[role] = mesh;
        }
        const plumeMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(TEAM_COLOR[team]).lerp(new THREE.Color('#ffffff'), 0.12).multiplyScalar(1.25),
          transparent: true,
          opacity: 0.52,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        });
        const coreMat = new THREE.MeshBasicMaterial({
          color: team === 0 ? '#d6fbff' : '#ffe2c8',
          transparent: true,
          opacity: 0.62,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        });
        const plumeMesh = new THREE.InstancedMesh(baked.plumeOuter, plumeMat, cap);
        const coreMesh = new THREE.InstancedMesh(baked.plumeCore, coreMat, cap);
        for (const mesh of [plumeMesh, coreMesh]) {
          mesh.frustumCulled = false;
          for (let i = 0; i < cap; i++) zeroInstance(mesh, i);
          mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          mesh.instanceMatrix.needsUpdate = true;
          mesh.renderOrder = 4;
          this.root.add(mesh);
        }
        plumeMesh.name = `${team}:${classKey}:plume`;
        coreMesh.name = `${team}:${classKey}:plume-core`;
        this.buckets.set(`${team}:${classKey}`, {
          team,
          classKey,
          capacity: cap,
          used: 0,
          slotViews: [],
          meshes,
          plumeMesh,
          coreMesh,
          plumeMat,
          coreMat,
        });
      }
    }
  }

  buildMarkerPool() {
    this.markerCapacity = 160;
    const mat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.markers = new THREE.InstancedMesh(markerGeometry(), mat, this.markerCapacity);
    this.markers.frustumCulled = false;
    this.markers.renderOrder = 24;
    this.markers.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < this.markerCapacity; i++) hideInstanced(this.markers, i);
    this.markers.instanceMatrix.needsUpdate = true;
    this.markersPrev = 0;
    this.markerRoot.add(this.markers);
  }

  buildTargetPulse() {
    this.targetPulse = new THREE.Group();
    const bracketMat = new THREE.MeshBasicMaterial({
      color: '#ffe08a',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const crossMat = new THREE.MeshBasicMaterial({
      color: '#fff4cf',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const brackets = new THREE.Mesh(cornerBracketGeometry(0.94, 0.3, 0.062), bracketMat);
    brackets.position.y = 0.02;
    const crossGeo = new THREE.PlaneGeometry(0.66, 0.045);
    crossGeo.rotateX(-Math.PI / 2);
    const crossA = new THREE.Mesh(crossGeo, crossMat);
    const crossB = new THREE.Mesh(crossGeo, crossMat);
    crossA.rotation.y = Math.PI / 4;
    crossB.rotation.y = -Math.PI / 4;
    crossA.position.y = 0.025;
    crossB.position.y = 0.025;
    brackets.renderOrder = 25;
    crossA.renderOrder = 25;
    crossB.renderOrder = 25;
    this.targetPulse.add(brackets, crossA, crossB);
    this.targetPulse.visible = false;
    this.targetPulseMats = { bracketMat, crossMat };
    this.markerRoot.add(this.targetPulse);
  }

  buildBarPool() {
    this.barCapacity = 240;
    const makeMat = (opacity) => new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const edge = 1;
    this.barOutline = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), makeMat(0.92), this.barCapacity);
    this.barBg = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), makeMat(0.95), this.barCapacity);
    this.barFill = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0), makeMat(1), this.barCapacity);
    this.barOutline.material.color.set('#ffffff');
    this.barBg.material.color.set('#020910');
    this.barFill.material.color.set('#ffffff');
    const layer = (mesh, order) => {
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < this.barCapacity; i++) hideInstanced(mesh, i);
      mesh.instanceMatrix.needsUpdate = true;
      this.healthRoot.add(mesh);
    };
    layer(this.barOutline, 20);
    layer(this.barBg, 21);
    layer(this.barFill, 22);
    this.barsPrev = 0;
    void edge;
  }

  buildProjectileBuckets() {
    this.projectileBuckets = new Map();
    const boltPulse = new THREE.OctahedronGeometry(1, 0);
    boltPulse.scale(1, 1, 0.55);
    const boltPlasma = new THREE.OctahedronGeometry(1, 0);
    boltPlasma.scale(1, 1, 0.55);
    const haloGeo = new THREE.PlaneGeometry(1, 1);
    for (const team of [0, 1]) {
      for (const kind of ['pulse', 'plasma']) {
        const cap = 420;
        const boltMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(TEAM_COLOR[team]).lerp(new THREE.Color('#ffffff'), 0.2).multiplyScalar(1.0),
          transparent: true,
          opacity: 0.64,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        });
        const glowMat = new THREE.MeshBasicMaterial({
          map: this.glowTexture,
          color: new THREE.Color(TEAM_COLOR[team]).lerp(new THREE.Color('#ffffff'), 0.04).multiplyScalar(1.02),
          transparent: true,
          opacity: 0.42,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          depthTest: true,
          toneMapped: false,
        });
        const bolt = new THREE.InstancedMesh(kind === 'pulse' ? boltPulse : boltPlasma, boltMat, cap);
        const glow = new THREE.InstancedMesh(haloGeo, glowMat, cap);
        for (const mesh of [bolt, glow]) {
          mesh.frustumCulled = false;
          mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          for (let i = 0; i < cap; i++) zeroInstance(mesh, i);
          mesh.instanceMatrix.needsUpdate = true;
          mesh.renderOrder = 5;
          this.projectileRoot.add(mesh);
        }
        bolt.renderOrder = 6;
        glow.renderOrder = 5;
        this.projectileBuckets.set(`${team}:${kind}`, { cap, used: 0, prev: 0, bolt, glow });
      }
    }
  }

  reset() {
    for (const bucket of this.buckets.values()) {
      bucket.used = 0;
      bucket.slotViews = [];
      const all = [...Object.values(bucket.meshes), bucket.plumeMesh, bucket.coreMesh];
      for (const mesh of all) {
        for (let i = 0; i < bucket.capacity; i++) zeroInstance(mesh, i);
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
    for (let i = 0; i < this.markerCapacity; i++) hideInstanced(this.markers, i);
    this.markers.instanceMatrix.needsUpdate = true;
    this.markersPrev = 0;
    for (const mesh of [this.barOutline, this.barBg, this.barFill]) {
      for (let i = 0; i < this.barCapacity; i++) hideInstanced(mesh, i);
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.barsPrev = 0;
    for (const bucket of this.projectileBuckets.values()) {
      for (const mesh of [bucket.bolt, bucket.glow]) {
        for (let i = 0; i < bucket.cap; i++) zeroInstance(mesh, i);
        mesh.instanceMatrix.needsUpdate = true;
      }
      bucket.used = 0;
      bucket.prev = 0;
    }
    this.shipViews.clear();
    this.targetPulse.visible = false;
  }

  ensureShipView(ship) {
    let view = this.shipViews.get(ship.id);
    if (view) return view;
    const bucket = this.buckets.get(`${ship.team}:${ship.classKey}`);
    if (!bucket || bucket.used >= bucket.capacity) return null;
    const cls = SHIP_CLASSES[ship.classKey];
    const slot = bucket.used++;
    view = {
      shipId: ship.id,
      team: ship.team,
      classKey: ship.classKey,
      slot,
      bucket,
      radius: PICK_RADIUS[ship.classKey] || cls.radius * 1.35,
      height: cls.height * CLASS_SCALE[ship.classKey],
      barW: cls.barWidth * 8.2,
      lift: (((ship.id * 7) % 5) - 2) * 9.5,
      bobPhase: ship.id * 1.37,
      hidden: true,
      dead: false,
      visible: true,
      warping: true,
      warpProgress: 0,
      x: ship.x,
      z: ship.z,
      y: 0,
    };
    bucket.slotViews[slot] = view;
    this.shipViews.set(ship.id, view);
    return view;
  }

  hideView(view) {
    const { bucket, slot } = view;
    for (const mesh of [...Object.values(bucket.meshes), bucket.plumeMesh, bucket.coreMesh]) {
      mesh.setMatrixAt(slot, ZERO_MATRIX);
      mesh.instanceMatrix.needsUpdate = true;
    }
    view.hidden = true;
    view.visible = false;
  }

  writeShipMatrix(view, matrix) {
    const { bucket, slot } = view;
    for (const mesh of Object.values(bucket.meshes)) mesh.setMatrixAt(slot, matrix);
  }

  sync(sim, events, dt, time, selectedIds, inspectedId, hoverId) {
    const camera = this.camera;
    const focusTargets = new Set();
    for (const id of selectedIds) {
      const ship = sim.shipById(id);
      if (ship && ship.alive && ship.focusId) focusTargets.add(ship.focusId);
    }
    let singleTargetId = null;
    const dummy = this.tmpObject;
    let damaged = false;

    for (const ship of sim.ships) {
      const view = this.ensureShipView(ship);
      if (!view) continue;
      if (!ship.alive) {
        if (!view.dead) {
          view.dead = true;
          this.hideView(view);
        }
        continue;
      }
      view.dead = false;
      view.hidden = false;
      const cls = SHIP_CLASSES[ship.classKey];
      const warping = ship.warp > 0;
      const warpProgress = warping ? 1 - ship.warp / ship.warpTotal : 1;
      view.warping = warping;
      view.warpProgress = warpProgress;
      view.x = ship.x;
      view.z = ship.z;
      view.visible = !warping || warpProgress > 0.03;
      const h = ((ship.id * 2654435761) >>> 0) / 4294967296;
      const hover = 4 + view.lift + Math.sin(time * 0.55 + view.bobPhase) * 1.8;
      let y = hover;
      let heading = ship.heading;
      let pitch = Math.cos(time * 0.5 + view.bobPhase) * 0.016;
      let bank = THREE.MathUtils.clamp(-ship.angularVel * 0.26, -0.2, 0.2);
      let sx = 1;
      let sy = 1;
      let sz = 1;
      let warpStreak = 0;
      if (warping) {
        const settle = 1 - Math.pow(1 - warpProgress, 1.8);
        const appear = Math.min(1, warpProgress * 5.0);
        warpStreak = Math.sin(Math.min(1, warpProgress * 1.04) * Math.PI);
        sx = appear * (0.82 + 0.18 * settle);
        sy = appear * (0.62 + 0.38 * settle);
        sz = appear * (0.88 + 1.1 * warpStreak * (0.5 + h * 0.5));
        y = 8 + view.lift + Math.sin(warpProgress * Math.PI) * 5;
        bank = 0;
        pitch = 0;
      }
      view.y = y;
      view.appear = !warping;
      dummy.position.set(ship.x, y, ship.z);
      dummy.rotation.order = 'YXZ';
      dummy.rotation.set(pitch, heading, bank);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      const matrix = dummy.matrix;
      this.writeShipMatrix(view, matrix);
      // Engine plumes: steady flicker, or huge warp wake while streaking in.
      dummy.position.set(ship.x, y, ship.z);
      dummy.rotation.order = 'YXZ';
      dummy.rotation.set(pitch, heading, bank);
      const speedRatio = Math.min(1, Math.hypot(ship.vx, ship.vz) / cls.speed);
      const flicker = 0.5 + 0.5 * Math.sin(time * 27 + view.bobPhase);
      const pz = warping
        ? sz * (0.95 + 0.6 * warpStreak)
        : 0.92 + speedRatio * 0.2 + flicker * 0.08;
      dummy.scale.set(sx * 1.05, sy * 1.05, pz);
      dummy.updateMatrix();
      view.bucket.plumeMesh.setMatrixAt(view.slot, dummy.matrix);
      dummy.scale.set(sx * 0.86, sy * 0.86, pz * 0.8);
      dummy.updateMatrix();
      view.bucket.coreMesh.setMatrixAt(view.slot, dummy.matrix);
      if (ship.hp < ship.maxHp - 0.01) damaged = true;
    }

    for (const bucket of this.buckets.values()) {
      for (const mesh of Object.values(bucket.meshes)) mesh.instanceMatrix.needsUpdate = true;
      bucket.plumeMesh.instanceMatrix.needsUpdate = true;
      bucket.coreMesh.instanceMatrix.needsUpdate = true;
    }

    // ---------- Selection / hover markers (instanced) ----------
    const md = dummy;
    let mi = 0;
    const markerColor = this.tmpColor;
    const addMarker = (ship, brightness, spin) => {
      if (mi >= this.markerCapacity) return;
      const view = this.shipViews.get(ship.id);
      if (!view || !view.visible || view.warping) return;
      const r = view.radius * 1.38 * (1 + 0.03 * Math.sin(time * 3.4 + view.bobPhase));
      md.position.set(ship.x, view.y + 3, ship.z);
      md.rotation.set(0, time * spin, 0);
      md.scale.set(r, 1, r);
      md.updateMatrix();
      this.markers.setMatrixAt(mi, md.matrix);
      markerColor.set(TEAM_COLOR[ship.team]);
      markerColor.multiplyScalar(brightness);
      this.markers.setColorAt(mi, markerColor);
      mi++;
    };
    for (const ship of sim.ships) {
      if (!ship.alive || !selectedIds.has(ship.id)) continue;
      addMarker(ship, 1.05, 0.34);
      if (ship.focusId) focusTargets.add(ship.focusId);
    }
    if (inspectedId) {
      const ship = sim.shipById(inspectedId);
      if (ship && ship.alive) addMarker(ship, 0.8, 0.18);
    }
    if (hoverId) {
      const ship = sim.shipById(hoverId);
      if (ship && ship.alive) addMarker(ship, 0.58, 0.16);
    }
    for (let i = mi; i < this.markersPrev; i++) hideInstanced(this.markers, i);
    this.markersPrev = mi;
    this.markers.instanceMatrix.needsUpdate = true;
    if (this.markers.instanceColor) this.markers.instanceColor.needsUpdate = true;

    // ---------- Persistent focus reticle ----------
    for (const id of focusTargets) {
      if (!singleTargetId) singleTargetId = id;
    }
    if (singleTargetId) {
      const targetShip = sim.shipById(singleTargetId);
      const tv = this.shipViews.get(singleTargetId);
      if (targetShip && targetShip.alive && tv && tv.visible && !tv.warping) {
        this.targetPulse.visible = true;
        this.targetPulse.position.set(targetShip.x, tv.y + 4, targetShip.z);
        const scale = tv.radius * 1.72 * (1 + 0.035 * Math.sin(time * 4.4));
        this.targetPulse.scale.set(scale, 1, scale);
        this.targetPulse.rotation.y = 0;
        this.targetPulseMats.bracketMat.opacity = 0.82 + 0.15 * Math.sin(time * 5.4);
        this.targetPulseMats.crossMat.opacity = 0.6 + 0.2 * Math.sin(time * 5.4 + 1.4);
      } else {
        this.targetPulse.visible = false;
      }
    } else {
      this.targetPulse.visible = false;
    }

    // ---------- Instanced billboard health bars ----------
    const right = this.rightVec.setFromMatrixColumn(camera.matrixWorld, 0);
    const camQ = camera.quaternion;
    const barColor = this.tmpColor;
    const bd = dummy;
    let bi = 0;
    const setBar = (mesh, index) => {
      bd.updateMatrix();
      mesh.setMatrixAt(index, bd.matrix);
    };
    if (damaged || selectedIds.size || inspectedId || hoverId || focusTargets.size) {
      for (const ship of sim.ships) {
        if (!ship.alive) continue;
        const view = this.shipViews.get(ship.id);
        if (!view || !view.visible || view.warping) continue;
        const selected = selectedIds.has(ship.id);
        const inspected = inspectedId === ship.id;
        const hovered = hoverId === ship.id;
        const focused = focusTargets.has(ship.id);
        const hurt = ship.hp < ship.maxHp - 0.01;
        if (!(selected || inspected || hovered || focused || hurt)) continue;
        if (bi >= this.barCapacity) break;
        const ndc = this.tmpVec.set(ship.x, view.y, ship.z).project(camera);
        if (ndc.z > 1 || ndc.x < -0.94 || ndc.x > 0.94 || ndc.y < -0.88 || ndc.y > 0.94) continue;
        const ratio = Math.max(0, Math.min(1, ship.hp / ship.maxHp));
        const barW = view.barW;
        const barY = view.y + view.height * 0.55 + 7;
        bd.quaternion.copy(camQ);
        bd.position.set(ship.x, barY, ship.z);
        bd.scale.set(barW + 7, 11.2, 1);
        setBar(this.barOutline, bi);
        barColor.set(TEAM_COLOR[ship.team]).multiplyScalar(0.96);
        this.barOutline.setColorAt(bi, barColor);
        bd.scale.set(barW + 1.6, 7.2, 1);
        setBar(this.barBg, bi);
        const fillW = Math.max(0.01, (barW - 2.4) * ratio);
        bd.position.set(
          ship.x - right.x * (barW / 2 - 1.2),
          barY - right.y * (barW / 2 - 1.2),
          ship.z - right.z * (barW / 2 - 1.2)
        );
        bd.scale.set(fillW, 5.2, 1);
        setBar(this.barFill, bi);
        barColor.set(ratio < 0.3 ? '#ff5470' : TEAM_COLOR[ship.team]).multiplyScalar(1.08);
        this.barFill.setColorAt(bi, barColor);
        bi++;
      }
    }
    for (let i = bi; i < this.barsPrev; i++) {
      hideInstanced(this.barOutline, i);
      hideInstanced(this.barBg, i);
      hideInstanced(this.barFill, i);
    }
    this.barsPrev = bi;
    for (const mesh of [this.barOutline, this.barBg, this.barFill]) mesh.instanceMatrix.needsUpdate = true;
    if (this.barOutline.instanceColor) this.barOutline.instanceColor.needsUpdate = true;
    if (this.barFill.instanceColor) this.barFill.instanceColor.needsUpdate = true;

    this.syncProjectiles(sim, time);
  }

  syncProjectiles(sim, time) {
    for (const bucket of this.projectileBuckets.values()) bucket.used = 0;
    const dummy = this.tmpObject;
    const camQ = this.camera.quaternion;
    const projY = 34;
    for (const proj of sim.projectiles) {
      const bucket = this.projectileBuckets.get(`${proj.team}:${proj.kind}`);
      if (!bucket || bucket.used >= bucket.cap) continue;
      const idx = bucket.used++;
      const pulse = proj.kind === 'pulse';
      const hv = ((proj.id * 2654435761) >>> 0) / 4294967296;
      const len = (pulse ? 88 : 128) * (0.72 + hv * 0.52);
      const thick = (pulse ? 1.3 : 4.0) * (0.82 + hv * 0.34);
      const glowSize = (pulse ? 13 : 27) * (0.8 + hv * 0.4);
      const jy = projY + (hv - 0.5) * 11;
      dummy.quaternion.identity();
      dummy.position.set(proj.x, jy, proj.z);
      dummy.rotation.set(0, Math.atan2(proj.vx, proj.vz), 0);
      dummy.scale.set(thick, thick, len);
      dummy.updateMatrix();
      bucket.bolt.setMatrixAt(idx, dummy.matrix);
      dummy.quaternion.copy(camQ);
      dummy.position.set(proj.x, jy, proj.z);
      dummy.scale.set(glowSize, glowSize, 1);
      dummy.updateMatrix();
      bucket.glow.setMatrixAt(idx, dummy.matrix);
    }
    for (const bucket of this.projectileBuckets.values()) {
      for (let i = bucket.used; i < bucket.prev; i++) {
        zeroInstance(bucket.bolt, i);
        zeroInstance(bucket.glow, i);
      }
      bucket.prev = bucket.used;
      bucket.bolt.instanceMatrix.needsUpdate = true;
      bucket.glow.instanceMatrix.needsUpdate = true;
    }
  }

  handleEvent() {}

  pick(sim, project, clientX, clientY) {
    let best = null;
    let bestScore = 1;
    for (const ship of sim.ships) {
      if (!ship.alive || ship.warp > 0) continue;
      const view = this.shipViews.get(ship.id);
      if (!view || !view.visible) continue;
      const c = project(ship.x, PICK_Y, ship.z);
      if (!c.visible) continue;
      const e = project(ship.x + view.radius, PICK_Y, ship.z);
      const rx = Math.max(14, Math.hypot(e.x - c.x, e.y - c.y));
      const ry = rx * PICK_HEIGHT;
      const dx = (clientX - c.x) / (rx * 1.08);
      const dy = (clientY - c.y) / (ry * 1.08);
      const score = dx * dx + dy * dy;
      if (score <= 1 && score < bestScore) {
        bestScore = score;
        best = ship;
      }
    }
    return best;
  }
}
