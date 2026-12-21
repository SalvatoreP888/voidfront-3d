import * as THREE from 'three';
import { SHIP_CLASSES, TEAM_COLOR } from './sim.js';

const geometryCache = new Map();

function geo(key, make) {
  let geometry = geometryCache.get(key);
  if (!geometry) {
    geometry = make();
    geometry.userData.shared = true;
    geometryCache.set(key, geometry);
  }
  return geometry;
}

// Round shapes are flattened vertically for a low-poly fleet silhouette.
function hullZ(rFront, rBack, length, segments, key) {
  return geo(key, () => {
    const g = new THREE.CylinderGeometry(rFront, rBack, length, segments, 1);
    g.rotateY(Math.PI / segments);
    g.rotateX(Math.PI / 2);
    return g;
  });
}
function coneZ(radius, height, segments, key) {
  return geo(key, () => {
    const g = new THREE.ConeGeometry(radius, height, segments, 1);
    g.rotateY(Math.PI / segments);
    g.rotateX(Math.PI / 2);
    return g;
  });
}
function plumeGeo(radius, height, key) {
  return geo(key, () => {
    const g = new THREE.ConeGeometry(radius, height, 6, 1, true);
    g.rotateX(-Math.PI / 2);
    return g;
  });
}
function unitBox() {
  return geo('box', () => new THREE.BoxGeometry(1, 1, 1));
}
function unitOcta() {
  return geo('octa', () => new THREE.OctahedronGeometry(1, 0));
}
function unitTetra() {
  return geo('tetra', () => new THREE.TetrahedronGeometry(1, 0));
}

const materialCache = new Map();

export function teamMaterials(team) {
  if (materialCache.has(team)) return materialCache.get(team);
  const accent = TEAM_COLOR[team];
  const hullColor = team === 0 ? '#b9cdd7' : '#d29a7e';
  const plateColor = team === 0 ? '#7896a5' : '#9c6449';
  const darkColor = team === 0 ? '#192a37' : '#2e1819';
  const glowTint = team === 0 ? '#0a2531' : '#3a1c11';
  const mats = {
    hull: new THREE.MeshStandardMaterial({ color: hullColor, emissive: glowTint, emissiveIntensity: 0.34, roughness: 0.5, metalness: team === 0 ? 0.34 : 0.28, flatShading: true }),
    plate: new THREE.MeshStandardMaterial({ color: plateColor, emissive: glowTint, emissiveIntensity: 0.28, roughness: 0.55, metalness: 0.45, flatShading: true }),
    dark: new THREE.MeshStandardMaterial({ color: darkColor, roughness: 0.62, metalness: 0.55, flatShading: true }),
    accent: new THREE.MeshStandardMaterial({
      color: accent,
      emissive: accent,
      emissiveIntensity: 1.15,
      roughness: 0.3,
      metalness: 0.35,
      flatShading: true,
    }),
    glow: new THREE.MeshBasicMaterial({
      color: new THREE.Color(accent).multiplyScalar(1.15),
      toneMapped: false,
    }),
    engine: new THREE.MeshBasicMaterial({
      color: new THREE.Color(TEAM_COLOR[team]).multiplyScalar(0.92),
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    }),
    engineCore: new THREE.MeshBasicMaterial({
      color: team === 0 ? '#b9f0ff' : '#ffd2ae',
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    }),
  };
  materialCache.set(team, mats);
  return mats;
}

const hitMaterial = new THREE.MeshBasicMaterial({
  transparent: true,
  opacity: 0,
  depthWrite: false,
  colorWrite: false,
});

function addMesh(group, geometry, material, x, y, z, opts = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  if (opts.rotX) mesh.rotation.x = opts.rotX;
  if (opts.rotY) mesh.rotation.y = opts.rotY;
  if (opts.rotZ) mesh.rotation.z = opts.rotZ;
  if (opts.scale) {
    if (Array.isArray(opts.scale)) mesh.scale.set(...opts.scale);
    else mesh.scale.setScalar(opts.scale);
  }
  mesh.castShadow = opts.castShadow !== false && material !== undefined && !material.transparent;
  mesh.receiveShadow = false;
  group.add(mesh);
  return mesh;
}
function addBox(group, material, sx, sy, sz, x, y, z, opts = {}) {
  return addMesh(group, unitBox(), material, x, y, z, { ...opts, scale: [sx, sy, sz] });
}

function addPlumes(group, mats, plumes, entries) {
  entries.forEach((entry, index) => {
    const outer = addMesh(group, plumeGeo(entry.r, entry.len, `plume:${entry.r}:${entry.len}`), mats.engine, entry.x, entry.y, entry.z);
    const core = addMesh(group, plumeGeo(entry.r * 0.48, entry.len * 0.72, `core:${entry.r}:${entry.len}`), mats.engineCore, entry.x, entry.y, entry.z + entry.len * 0.14);
    outer.castShadow = false;
    core.castShadow = false;
    plumes.push({
      outer,
      core,
      phase: index * 1.7 + entries.length * 0.11,
      baseR: entry.r,
      baseLen: entry.len,
      coreR: entry.r * 0.48,
      coreLen: entry.len * 0.72,
    });
  });
}

function addTurret(group, mats, turrets, x, y, z, scale = 1, barrels = 1) {
  const turret = new THREE.Group();
  turret.position.set(x, y, z);
  const base = new THREE.Mesh(geo('turret-base', () => new THREE.CylinderGeometry(0.48, 0.66, 0.34, 8)), mats.dark);
  base.position.y = 0.17;
  base.castShadow = true;
  turret.add(base);
  const ring = new THREE.Mesh(geo('turret-ring', () => new THREE.CylinderGeometry(0.3, 0.42, 0.18, 8)), mats.plate);
  ring.position.y = 0.42;
  ring.castShadow = true;
  turret.add(ring);
  const offsets = barrels === 2 ? [-0.19, 0.19] : [0];
  const barrelGeo = geo(`barrel:${barrels}`, () => {
    const g = new THREE.CylinderGeometry(0.1, 0.15, 2.1, 6);
    g.rotateX(Math.PI / 2);
    return g;
  });
  for (const ox of offsets) {
    const barrel = new THREE.Mesh(barrelGeo, mats.dark);
    barrel.position.set(ox, 0.35, 0.95);
    barrel.castShadow = true;
    turret.add(barrel);
    // Accent ring near the muzzle.
    const sleeve = new THREE.Mesh(geo('barrel-sleeve', () => new THREE.CylinderGeometry(0.155, 0.155, 0.26, 6)), mats.accent);
    sleeve.rotation.x = Math.PI / 2;
    sleeve.position.set(ox, 0.35, 1.78);
    turret.add(sleeve);
  }
  turret.scale.setScalar(scale);
  group.add(turret);
  turrets.push({ group: turret, phase: turrets.length * 0.9, recoil: 0 });
  return turret;
}

function addHitProxy(group, ship, radius) {
  // `radius` is in model-local units; the fleet root applies VISUAL_SCALE.
  const hit = new THREE.Mesh(geo('hit-proxy', () => new THREE.SphereGeometry(1, 12, 8)), hitMaterial);
  hit.position.set(0, 1.5, 0);
  hit.scale.set(radius * 1.05, 2.6, radius * 1.35);
  hit.userData.shipId = ship.id;
  hit.userData.pickProxy = true;
  group.add(hit);
  return hit;
}

function buildLancer(group, mats, turrets, plumes) {
  // Sleek interceptor: four-sided nose, swept wing blades and twin engines.
  addMesh(group, coneZ(0.82, 4.0, 4, 'l-cone'), mats.hull, 0, 1.12, 0.35, { scale: [1.25, 0.56, 1] });
  addMesh(group, hullZ(0.82, 0.55, 2.0, 6, 'l-body'), mats.plate, 0, 1.12, -1.35, { scale: [1.18, 0.6, 1] });
  addBox(group, mats.dark, 0.42, 0.16, 2.6, 0, 1.47, -0.45);
  addMesh(group, unitOcta(), mats.accent, 0, 1.46, 0.68, { scale: [0.36, 0.17, 0.8] });
  // swept wings
  addBox(group, mats.plate, 2.25, 0.14, 1.25, -1.35, 1.04, -1.15, { rotY: -0.34 });
  addBox(group, mats.plate, 2.25, 0.14, 1.25, 1.35, 1.04, -1.15, { rotY: 0.34 });
  addBox(group, mats.dark, 0.72, 0.12, 0.82, -2.15, 1.0, -1.46, { rotY: -0.34 });
  addBox(group, mats.dark, 0.72, 0.12, 0.82, 2.15, 1.0, -1.46, { rotY: 0.34 });
  addBox(group, mats.glow, 0.88, 0.035, 0.14, -1.32, 1.13, -0.86, { rotY: -0.34, castShadow: false });
  addBox(group, mats.glow, 0.88, 0.035, 0.14, 1.32, 1.13, -0.86, { rotY: 0.34, castShadow: false });
  // canards
  addBox(group, mats.dark, 0.7, 0.1, 0.38, -0.66, 1.18, 1.02, { rotY: -0.25 });
  addBox(group, mats.dark, 0.7, 0.1, 0.38, 0.66, 1.18, 1.02, { rotY: 0.25 });
  // engine pods + plumes
  addMesh(group, hullZ(0.34, 0.42, 1.28, 6, 'l-engine'), mats.dark, -0.88, 1.08, -3.15);
  addMesh(group, hullZ(0.34, 0.42, 1.28, 6, 'l-engine'), mats.dark, 0.88, 1.08, -3.15);
  addMesh(group, unitOcta(), mats.glow, -0.88, 1.08, -3.86, { scale: [0.26, 0.26, 0.11], castShadow: false });
  addMesh(group, unitOcta(), mats.glow, 0.88, 1.08, -3.86, { scale: [0.26, 0.26, 0.11], castShadow: false });
  addPlumes(group, mats, plumes, [
    { x: -0.88, y: 1.08, z: -4.7, r: 0.4, len: 2.25 },
    { x: 0.88, y: 1.08, z: -4.7, r: 0.4, len: 2.25 },
  ]);
  // twin light cannons under the nose
  addMesh(group, hullZ(0.08, 0.11, 1.25, 6, 'l-gun'), mats.dark, -0.42, 0.92, 1.9);
  addMesh(group, hullZ(0.08, 0.11, 1.25, 6, 'l-gun'), mats.dark, 0.42, 0.92, 1.9);
  return { height: SHIP_CLASSES.lancer.height, hitRadius: 3.5 };
}

function buildBulwark(group, mats, turrets, plumes) {
  // Workhorse cruiser: faceted hull, side armor pods, twin turrets and triple drive.
  addMesh(group, hullZ(1.08, 1.62, 6.2, 6, 'b-hull'), mats.hull, 0, 1.18, 0, { scale: [1, 0.62, 1] });
  addMesh(group, hullZ(1.08, 1.08, 2.4, 6, 'b-prow'), mats.hull, 0, 1.18, 3.5, { scale: [1, 0.62, 1] });
  addMesh(group, coneZ(1.08, 2.0, 6, 'b-ram'), mats.plate, 0, 1.18, 4.75, { scale: [1, 0.62, 1] });
  // side armor pods
  addBox(group, mats.dark, 1.02, 0.86, 4.65, -2.08, 1.06, -0.15, { rotY: -0.05 });
  addBox(group, mats.dark, 1.02, 0.86, 4.65, 2.08, 1.06, -0.15, { rotY: 0.05 });
  addBox(group, mats.plate, 0.9, 0.18, 3.4, -2.1, 1.55, -0.1);
  addBox(group, mats.plate, 0.9, 0.18, 3.4, 2.1, 1.55, -0.1);
  addBox(group, mats.glow, 0.12, 0.06, 3.2, -2.62, 1.24, -0.25, { castShadow: false });
  addBox(group, mats.glow, 0.12, 0.06, 3.2, 2.62, 1.24, -0.25, { castShadow: false });
  // dorsal deck and bridge
  addBox(group, mats.plate, 1.4, 0.34, 3.95, 0, 1.83, -0.55);
  addMesh(group, hullZ(0.64, 0.96, 1.65, 6, 'b-bridge'), mats.hull, 0, 2.45, -1.25, { scale: [1, 0.8, 1] });
  addBox(group, mats.glow, 0.82, 0.12, 0.18, 0, 2.56, -0.58, { castShadow: false });
  addBox(group, mats.dark, 0.11, 0.85, 0.11, 0, 3.45, -1.35);
  addMesh(group, unitOcta(), mats.glow, 0, 3.93, -1.35, { scale: [0.12, 0.12, 0.12], castShadow: false });
  // fins
  addBox(group, mats.plate, 0.15, 0.78, 1.75, -1.82, 1.95, -2.35, { rotZ: 0.24 });
  addBox(group, mats.plate, 0.15, 0.78, 1.75, 1.82, 1.95, -2.35, { rotZ: -0.24 });
  // two dual-barrel turrets
  addTurret(group, mats, turrets, 0, 2.02, 1.04, 0.86, 2);
  addTurret(group, mats, turrets, -0.04, 2.02, -1.35, 0.72, 1);
  // engine cluster and plumes
  for (const x of [-1.3, 0, 1.3]) {
    addMesh(group, hullZ(0.42, 0.56, 1.4, 6, 'b-engine'), mats.dark, x, 1.12, -3.55);
    addMesh(group, unitOcta(), mats.glow, x, 1.12, -4.23, { scale: [0.27, 0.27, 0.1], castShadow: false });
  }
  addPlumes(group, mats, plumes, [
    { x: -1.3, y: 1.12, z: -5.15, r: 0.5, len: 2.3 },
    { x: 0, y: 1.12, z: -5.15, r: 0.56, len: 2.55 },
    { x: 1.3, y: 1.12, z: -5.15, r: 0.5, len: 2.3 },
  ]);
  return { height: SHIP_CLASSES.bulwark.height, hitRadius: 5.2 };
}

function buildSovereign(group, mats, turrets, plumes) {
  // Fleet flagship: tapered armored wedge, triple heavy turrets, command spire and four drives.
  addMesh(group, hullZ(1.28, 2.65, 8.8, 6, 's-hull'), mats.hull, 0, 1.42, -0.8, { scale: [1, 0.44, 1] });
  addMesh(group, hullZ(1.28, 1.28, 3.3, 4, 's-prow'), mats.hull, 0, 1.42, 5.05, { scale: [1, 0.46, 1] });
  addMesh(group, coneZ(1.26, 2.8, 4, 's-ram'), mats.plate, 0, 1.42, 7.1, { scale: [1, 0.44, 1] });
  // broad armored sponsons
  addBox(group, mats.dark, 1.85, 0.56, 6.1, -2.65, 1.16, -1.25, { rotY: -0.03 });
  addBox(group, mats.dark, 1.85, 0.56, 6.1, 2.65, 1.16, -1.25, { rotY: 0.03 });
  addBox(group, mats.plate, 1.25, 0.22, 4.8, -2.9, 1.56, -1.35);
  addBox(group, mats.plate, 1.25, 0.22, 4.8, 2.9, 1.56, -1.35);
  addBox(group, mats.plate, 0.5, 0.35, 4.6, -3.72, 1.2, -1.55);
  addBox(group, mats.plate, 0.5, 0.35, 4.6, 3.72, 1.2, -1.55);
  // layered dorsal deck
  addBox(group, mats.plate, 2.1, 0.42, 6.5, 0, 2.2, -1.1);
  addBox(group, mats.hull, 1.35, 0.32, 3.1, 0, 2.55, -1.35);
  // flank glow lines
  addBox(group, mats.glow, 0.13, 0.07, 5.3, -3.95, 1.4, -1.45, { castShadow: false });
  addBox(group, mats.glow, 0.13, 0.07, 5.3, 3.95, 1.4, -1.45, { castShadow: false });
  addBox(group, mats.glow, 0.46, 0.045, 1.9, 0, 2.42, 2.35, { castShadow: false });
  // command spire
  addMesh(group, hullZ(0.66, 1.08, 1.75, 6, 's-bridge'), mats.hull, 0, 3.05, -2.35, { scale: [1, 0.8, 1] });
  addBox(group, mats.glow, 0.84, 0.13, 0.19, 0, 3.18, -1.63, { castShadow: false });
  addBox(group, mats.dark, 0.12, 1.18, 0.12, 0, 4.38, -2.42);
  addMesh(group, unitOcta(), mats.accent, 0, 5.04, -2.42, { scale: [0.15, 0.15, 0.15] });
  addBox(group, mats.glow, 0.55, 0.03, 0.03, 0, 4.8, -2.42, { castShadow: false });
  // twin tail fins
  addBox(group, mats.plate, 0.17, 1.32, 2.3, -2.12, 2.42, -4.35, { rotZ: 0.2 });
  addBox(group, mats.plate, 0.17, 1.32, 2.3, 2.12, 2.42, -4.35, { rotZ: -0.2 });
  // three heavy turrets
  addTurret(group, mats, turrets, 0, 2.45, 1.55, 1.06, 2);
  addTurret(group, mats, turrets, -0.55, 2.74, -0.35, 0.85, 2);
  addTurret(group, mats, turrets, 0.55, 2.74, -0.35, 0.85, 2);
  addTurret(group, mats, turrets, 0, 2.46, -2.75, 0.8, 2);
  // secondary broadside guns
  for (const side of [-1, 1]) {
    addBox(group, mats.dark, 0.24, 0.22, 1.5, side * 3.3, 1.76, 1.05);
    addBox(group, mats.dark, 0.24, 0.22, 1.5, side * 3.3, 1.76, -2.15);
    addBox(group, mats.glow, 0.13, 0.13, 0.15, side * 3.3, 1.76, 1.83, { castShadow: false });
    addBox(group, mats.glow, 0.13, 0.13, 0.15, side * 3.3, 1.76, -2.87, { castShadow: false });
  }
  // four main engines
  for (const x of [-2.0, -0.68, 0.68, 2.0]) {
    addMesh(group, hullZ(0.5, 0.64, 1.62, 6, 's-engine'), mats.dark, x, 1.4, -6.0);
    addMesh(group, unitOcta(), mats.glow, x, 1.4, -6.86, { scale: [0.32, 0.32, 0.1], castShadow: false });
  }
  addPlumes(group, mats, plumes, [
    { x: -2.0, y: 1.4, z: -8.2, r: 0.6, len: 3.0 },
    { x: -0.68, y: 1.4, z: -8.2, r: 0.66, len: 3.25 },
    { x: 0.68, y: 1.4, z: -8.2, r: 0.66, len: 3.25 },
    { x: 2.0, y: 1.4, z: -8.2, r: 0.6, len: 3.0 },
  ]);
  return { height: SHIP_CLASSES.sovereign.height, hitRadius: 7.7 };
}

export function createShipModel(ship) {
  const group = new THREE.Group();
  const mats = teamMaterials(ship.team);
  const turrets = [];
  const plumes = [];
  let meta;
  if (ship.classKey === 'lancer') meta = buildLancer(group, mats, turrets, plumes);
  else if (ship.classKey === 'bulwark') meta = buildBulwark(group, mats, turrets, plumes);
  else meta = buildSovereign(group, mats, turrets, plumes);

  const hitProxy = addHitProxy(group, ship, meta.hitRadius);
  group.userData = {
    shipId: ship.id,
    team: ship.team,
    classKey: ship.classKey,
    turrets,
    plumes,
    hitProxy,
    height: meta.height,
    bank: 0,
    recoil: 0,
    spawnFlash: 0,
  };

  return group;
}

export { unitTetra };
