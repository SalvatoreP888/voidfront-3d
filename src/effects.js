import * as THREE from 'three';
import { teamMaterials } from './models.js';
import { TEAM_COLOR, VISUAL_SCALE, WARP_GATE_X, mulberry32 } from './sim.js';

const UP = new THREE.Vector3(0, 1, 0);
const clamp01 = (v) => Math.max(0, Math.min(1, v));

function makeGlowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.2, 'rgba(255,255,255,0.92)');
  grad.addColorStop(0.48, 'rgba(255,236,210,0.42)');
  grad.addColorStop(0.76, 'rgba(255,210,160,0.12)');
  grad.addColorStop(1, 'rgba(255,180,120,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class Effects {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'fx';
    this.group.scale.setScalar(VISUAL_SCALE);
    scene.add(this.group);
    this.rng = mulberry32(0x51f15e);
    this.particles = [];
    this.rings = [];
    this.beams = [];
    this.debris = [];
    this.flashes = [];
    this.waypoints = [];
    this.fireballs = [];
    this.warpColumns = [];
    this.warpSlots = [];
    this.warpCapacity = 72;
    this.glowTexture = makeGlowTexture();
    this.initParticles();
    this.initRings();
    this.initBeams();
    this.initDebris();
    this.initFlashes();
    this.initFireballs();
    this.initWaypoints();
    this.initWarpColumns();
    this.initWarpPortals();
    this.initWarpRifts();
  }

  initParticles() {
    this.maxParticles = 1900;
    this.posAttr = new Float32Array(this.maxParticles * 3);
    this.colAttr = new Float32Array(this.maxParticles * 3);
    for (let i = 0; i < this.maxParticles; i++) this.posAttr[i * 3 + 1] = -999;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.posAttr, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colAttr, 3).setUsage(THREE.DynamicDrawUsage));
    const material = new THREE.PointsMaterial({
      size: 0.9,
      map: this.glowTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
      toneMapped: false,
    });
    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    this.group.add(this.points);
  }

  initRings() {
    const geometry = new THREE.RingGeometry(0.82, 1, 48);
    geometry.rotateX(-Math.PI / 2);
    for (let i = 0; i < 44; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.visible = false;
      mesh.renderOrder = 3;
      this.group.add(mesh);
      this.rings.push({ mesh, material, active: false, life: 0, maxLife: 1, startR: 1, endR: 5, delay: 0, opacity: 1 });
    }
  }

  initBeams() {
    const coreGeo = new THREE.CylinderGeometry(0.1, 0.1, 1, 6, 1, true);
    const haloGeo = new THREE.CylinderGeometry(0.46, 0.46, 1, 6, 1, true);
    for (let i = 0; i < 12; i++) {
      const coreMat = new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      });
      const haloMat = new THREE.MeshBasicMaterial({
        color: '#62e9ff',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      });
      const core = new THREE.Mesh(coreGeo, coreMat);
      const halo = new THREE.Mesh(haloGeo, haloMat);
      core.visible = false;
      halo.visible = false;
      this.group.add(core, halo);
      this.beams.push({ core, halo, coreMat, haloMat, active: false, life: 0, maxLife: 0.28 });
    }
  }

  initDebris() {
    const geometry = new THREE.TetrahedronGeometry(1, 0);
    for (let i = 0; i < 64; i++) {
      const team = i % 2;
      const mats = teamMaterials(team);
      const mesh = new THREE.Mesh(geometry, i % 4 === 0 ? mats.glow : mats.dark);
      mesh.visible = false;
      mesh.castShadow = true;
      this.group.add(mesh);
      this.debris.push({
        mesh,
        active: false,
        life: 0,
        maxLife: 1.4,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        size: 0.4,
      });
    }
  }

  initFlashes() {
    for (let i = 0; i < 30; i++) {
      const material = new THREE.SpriteMaterial({
        map: this.glowTexture,
        color: '#ffffff',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
      });
      const sprite = new THREE.Sprite(material);
      sprite.visible = false;
      sprite.renderOrder = 14;
      this.group.add(sprite);
      this.flashes.push({ sprite, material, active: false, life: 0, maxLife: 1, startScale: 1, endScale: 4, peak: 0.8 });
    }
  }

  initFireballs() {
    const geo = new THREE.IcosahedronGeometry(1, 0);
    for (let i = 0; i < 36; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: '#ff9a3d',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(geo, material);
      mesh.visible = false;
      mesh.renderOrder = 12;
      this.group.add(mesh);
      this.fireballs.push({ mesh, material, active: false, life: 0, maxLife: 0.42, size: 1 });
    }
  }

  spawnFireball(x, z, size = 1, color = '#ff9a3d') {
    const slot = this.fireballs.find((f) => !f.active) || this.fireballs[0];
    slot.active = true;
    slot.life = slot.maxLife = 0.38 + 0.07 * Math.min(2, size);
    slot.size = size;
    slot.mesh.position.set(x, 2.0, z);
    slot.mesh.rotation.set(this.rng() * 3, this.rng() * 3, this.rng() * 3);
    slot.mesh.scale.setScalar(0.7 * size);
    slot.material.color.set(color);
    slot.material.opacity = 0.7;
    slot.mesh.visible = true;
  }

  spawnFlash(x, y, z, color, startScale, endScale, life, peak = 0.85) {
    const slot = this.flashes.find((f) => !f.active) || this.flashes[0];
    slot.active = true;
    slot.life = slot.maxLife = life;
    slot.startScale = startScale;
    slot.endScale = endScale;
    slot.peak = peak;
    slot.sprite.position.set(x, y, z);
    slot.sprite.scale.setScalar(startScale);
    slot.material.color.set(color).multiplyScalar(1.06);
    slot.material.opacity = peak;
    slot.sprite.visible = true;
  }

  initWarpPortals() {
    this.warpDummy = new THREE.Object3D();
    this.warpColor = new THREE.Color();
    this.warpSlots = Array.from({ length: this.warpCapacity }, () => ({
      active: false, arrive: false, x: 0, z: 0, team: 0, age: 0, duration: 1.6, burst: 0.34,
    }));
    const ringGeo = new THREE.RingGeometry(0.7, 1, 48);
    const floorGeo = ringGeo.clone();
    floorGeo.rotateX(-Math.PI / 2);
    const beamGeo = new THREE.CylinderGeometry(0.25, 0.5, 1, 6, 1, true);
    beamGeo.translate(0, 0.5, 0);
    const mkMat = (opacity) => new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mkInstanced = (geo, mat, order) => {
      const mesh = new THREE.InstancedMesh(geo, mat, this.warpCapacity);
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.renderOrder = order;
      const zero = new THREE.Object3D();
      zero.scale.setScalar(0.0001);
      zero.updateMatrix();
      for (let i = 0; i < this.warpCapacity; i++) {
        mesh.setMatrixAt(i, zero.matrix);
        mesh.setColorAt(i, this.warpColor.set('#000000'));
      }
      this.group.add(mesh);
      return mesh;
    };
    this.warpRingVert = mkInstanced(ringGeo, mkMat(0.8), 16);
    this.warpRingFloor = mkInstanced(floorGeo, mkMat(0.5), 15);
    this.warpBeam = mkInstanced(beamGeo, mkMat(0.0001), 14);
    this.warpBeam.visible = false;
  }

  initWarpRifts() {
    this.warpRifts = [];
    for (let team = 0; team < 2; team++) {
      const group = new THREE.Group();
      const color = TEAM_COLOR[team];
      const outerMat = new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      });
      const arcMatA = new THREE.MeshBasicMaterial({
        color: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.25),
        transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      });
      const arcMatB = outerMat.clone();
      const outer = new THREE.Mesh(new THREE.TorusGeometry(21, 0.7, 4, 56), outerMat);
      outer.rotation.y = Math.PI / 2;
      const arcA = new THREE.Mesh(new THREE.TorusGeometry(18.2, 0.85, 4, 36, Math.PI * 1.28), arcMatA);
      arcA.rotation.y = Math.PI / 2;
      const arcB = new THREE.Mesh(new THREE.TorusGeometry(14.8, 0.68, 4, 30, Math.PI * 1.05), arcMatB);
      arcB.rotation.y = Math.PI / 2;
      arcB.rotation.x = Math.PI;
      const glowMat = new THREE.SpriteMaterial({
        map: this.glowTexture, color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      });
      const glow = new THREE.Sprite(glowMat);
      glow.scale.set(40, 40, 1);
      const coreMat = new THREE.MeshBasicMaterial({
        color: color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      });
      const core = new THREE.Mesh(new THREE.RingGeometry(4.4, 5.8, 28), coreMat);
      core.rotation.y = Math.PI / 2;
      group.add(glow, outer, arcA, arcB, core);
      group.visible = false;
      // Flank gates sit far from the formations at world x = +/- WARP_GATE_X.
      group.position.set((team === 0 ? -1 : 1) * (WARP_GATE_X / VISUAL_SCALE), 7.5, -1.43);
      this.group.add(group);
      this.warpRifts.push({ team, group, outer, arcA, arcB, core, glow, outerMat, arcMatA, arcMatB, coreMat, glowMat, active: false, persistent: true, boost: 0, age: 0, duration: 4.2, fade: 0.8 });
    }
  }

  openWarpRifts(duration = 4.2) {
    for (const rift of this.warpRifts) {
      rift.active = true;
      rift.persistent = true;
      rift.boost = 1;
      rift.age = 0;
      rift.duration = duration;
      rift.group.visible = true;
      rift.group.scale.setScalar(0.25);
    }
    this.warpRiftTime = 0;
  }

  boostWarpRifts(team, amount = 1) {
    const rift = this.warpRifts[team];
    if (!rift) return;
    rift.active = true;
    rift.persistent = true;
    rift.group.visible = true;
    rift.boost = Math.max(rift.boost, amount);
  }

  initWarpColumns() {
    const geo = new THREE.CylinderGeometry(0.24, 0.5, 5.8, 6, 1, true);
    geo.translate(0, 2.9, 0);
    for (let i = 0; i < 12; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(geo, material);
      mesh.visible = false;
      mesh.renderOrder = 11;
      this.group.add(mesh);
      this.warpColumns.push({ mesh, material, active: false, life: 0, maxLife: 0.7, peak: 0.6 });
    }
  }

  spawnWarpStart() {
    // Ships now visibly streak in from the Sol / Nidus warp corridors; the
    // persistent flank rifts and stretched hulls carry the entry moment.
  }

  spawnWarpArrive(local) {
    const color = TEAM_COLOR[local.team] || '#62e9ff';
    const hot = this.colorVec(color).lerp(new THREE.Color('#ffffff'), 0.5);
    // Only capitals flare a full portal ring; lancers arrive in a small spark burst.
    if (local.classKey !== 'lancer') {
      const slot = this.warpSlots.find((s) => !s.active) || this.warpSlots.reduce((a, b) => (a.age > b.age ? a : b));
      slot.active = true;
      slot.arrive = true;
      slot.x = local.x;
      slot.z = local.z;
      slot.team = local.team;
      slot.age = 0;
      slot.duration = local.classKey === 'sovereign' ? 0.6 : 0.48;
      slot.burst = 0.12;
    }
    const count = local.classKey === 'sovereign' ? 14 : local.classKey === 'bulwark' ? 8 : 4;
    for (let i = 0; i < count; i++) {
      const a = this.rng() * Math.PI * 2;
      const speed = 3.2 + this.rng() * 7.5;
      this.spawnParticle(local.x, 1.0 + this.rng() * 1.0, local.z, Math.cos(a) * speed, 1.5 + this.rng() * 4, Math.sin(a) * speed, 0.35 + this.rng() * 0.4, i % 3 === 0 ? hot : this.colorVec(color), 1.25);
    }
  }

  initWaypoints() {
    const coreGeo = new THREE.CylinderGeometry(0.055, 0.055, 5.4, 5);
    coreGeo.translate(0, 2.7, 0);
    const headGeo = new THREE.ConeGeometry(0.3, 0.95, 4);
    headGeo.rotateX(Math.PI);
    headGeo.translate(0, 4.85, 0);
    const baseGeo = new THREE.RingGeometry(0.34, 0.68, 4, 1);
    baseGeo.rotateX(-Math.PI / 2);
    const crossGeo = new THREE.PlaneGeometry(2.5, 0.13);
    crossGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: '#62e9ff',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const group = new THREE.Group();
      const core = new THREE.Mesh(coreGeo, material);
      const head = new THREE.Mesh(headGeo, material);
      const base = new THREE.Mesh(baseGeo, material);
      base.position.y = 0.05;
      const crossA = new THREE.Mesh(crossGeo, material);
      const crossB = new THREE.Mesh(crossGeo, material);
      crossA.rotation.y = Math.PI / 4;
      crossB.rotation.y = -Math.PI / 4;
      crossA.position.y = 0.09;
      crossB.position.y = 0.09;
      group.add(core, head, base, crossA, crossB);
      group.visible = false;
      this.group.add(group);
      this.waypoints.push({ group, material, base, active: false, life: 0, maxLife: 0.9 });
    }
  }

  spawnWaypoint(x, z, team) {
    const slot = this.waypoints.find((w) => !w.active) || this.waypoints[0];
    slot.active = true;
    slot.life = slot.maxLife = 0.9;
    slot.group.position.set(x, 0.08, z);
    slot.group.scale.setScalar(1);
    slot.material.color.set(TEAM_COLOR[team]).multiplyScalar(1.5);
    slot.material.opacity = 0.95;
    slot.base.rotation.y = 0;
    slot.group.visible = true;
  }

  colorVec(color) {
    return new THREE.Color(color);
  }

  spawnParticle(x, y, z, vx, vy, vz, life, color, brightness = 1) {
    if (this.particles.length >= this.maxParticles) return;
    this.particles.push({
      x,
      y,
      z,
      vx,
      vy,
      vz,
      life,
      maxLife: life,
      r: color.r * brightness,
      g: color.g * brightness,
      b: color.b * brightness,
    });
  }

  spawnRing(x, z, { color = '#62e9ff', startR = 0.6, endR = 4, life = 0.5, delay = 0, opacity = 1, y = 0.12 } = {}) {
    const slot = this.rings.find((ring) => !ring.active && ring.delay <= 0) || this.rings.reduce((a, b) => (a.life < b.life ? a : b));
    slot.active = true;
    slot.life = life;
    slot.maxLife = life;
    slot.startR = startR;
    slot.endR = endR;
    slot.delay = delay;
    slot.opacity = opacity;
    slot.mesh.position.set(x, y, z);
    slot.mesh.visible = delay <= 0;
    slot.material.color.set(color).multiplyScalar(1.28);
    slot.material.opacity = delay <= 0 ? opacity : 0;
    slot.mesh.scale.setScalar(startR);
  }

  spawnPulse(x, z, team = 0) {
    this.spawnRing(x, z, { color: TEAM_COLOR[team], startR: 1.2, endR: 6.2, life: 0.75, opacity: 0.85 });
    this.spawnRing(x, z, { color: '#eafcff', startR: 0.3, endR: 2.4, life: 0.5, opacity: 0.65 });
  }

  spawnMuzzle(evt) {
    const teamAccent = TEAM_COLOR[evt.team];
    const color = this.colorVec(evt.team === 0 ? '#aef7ff' : '#ffd0ae');
    const dirX = evt.vx || 0;
    const dirZ = evt.vz || 0;
    const count = evt.kind === 'plasma' ? 10 : 5;
    for (let i = 0; i < count; i++) {
      const spread = 0.8;
      const vx = dirX * (3 + this.rng() * 8) + (this.rng() - 0.5) * spread * 5;
      const vz = dirZ * (3 + this.rng() * 8) + (this.rng() - 0.5) * spread * 5;
      const vy = (this.rng() - 0.2) * 1.8;
      this.spawnParticle(evt.x, 1.45, evt.z, vx, vy, vz, 0.22 + this.rng() * 0.2, color, 1.35);
    }
    const size = evt.kind === 'plasma' ? 3.6 : 2.2;
    this.spawnFlash(evt.x, 1.55, evt.z, teamAccent, 0.7, size * 0.85, 0.12, 0.48);
  }

  spawnHit(evt) {
    const teamAccent = TEAM_COLOR[evt.team];
    const teamColor = this.colorVec(teamAccent);
    const hot = this.colorVec(evt.kind === 'lance' ? '#ffffff' : '#ffe0b8');
    const count = evt.kind === 'lance' ? 24 : evt.kind === 'plasma' ? 15 : 8;
    for (let i = 0; i < count; i++) {
      const angle = this.rng() * Math.PI * 2;
      const speed = (evt.kind === 'lance' ? 6 : 3) + this.rng() * 9;
      this.spawnParticle(
        evt.x,
        1.5 + (this.rng() - 0.5) * 0.9,
        evt.z,
        Math.cos(angle) * speed,
        1 + this.rng() * 5,
        Math.sin(angle) * speed,
        0.3 + this.rng() * 0.5,
        i % 3 === 0 ? hot : teamColor,
        1.45
      );
    }
    const flashEnd = evt.kind === 'lance' ? 7.6 : evt.kind === 'plasma' ? 4.0 : 2.5;
    this.spawnFlash(evt.x, 1.7, evt.z, evt.kind === 'plasma' ? '#ffb878' : teamAccent, 0.7, flashEnd, evt.kind === 'pulse' ? 0.16 : 0.24, evt.kind === 'pulse' ? 0.5 : 0.68);
    const size = evt.kind === 'lance' ? 4.4 : evt.kind === 'plasma' ? 3.2 : 2.1;
    this.spawnRing(evt.x, evt.z, { color: teamAccent, startR: 0.4, endR: size, life: 0.34, opacity: 0.8 });
  }

  spawnDeath(evt) {
    const teamColor = this.colorVec(TEAM_COLOR[evt.team]);
    const fire = this.colorVec('#ffe2bc');
    const hot = this.colorVec('#ffffff');
    const scale = evt.classKey === 'sovereign' ? 2.1 : evt.classKey === 'bulwark' ? 1.45 : 1;
    const sparks = Math.min(80, Math.round(30 * scale));
    for (let i = 0; i < sparks; i++) {
      const angle = this.rng() * Math.PI * 2;
      const speed = (5 + this.rng() * 13) * (0.8 + scale * 0.25);
      const color = i % 5 === 0 ? hot : i % 2 === 0 ? fire : teamColor;
      this.spawnParticle(
        evt.x + (this.rng() - 0.5) * scale,
        1.4 + this.rng() * 1.4,
        evt.z + (this.rng() - 0.5) * scale,
        Math.cos(angle) * speed,
        2 + this.rng() * 9 * scale,
        Math.sin(angle) * speed,
        0.6 + this.rng() * 0.9,
        color,
        1.45
      );
    }
    // Debris shards.
    const shards = evt.classKey === 'sovereign' ? 16 : evt.classKey === 'bulwark' ? 11 : 7;
    for (let i = 0; i < shards; i++) this.spawnDebris(evt.x, evt.z, evt.team, scale);
    // Cluster of jagged additive fire chunks, hot flash, and layered shockwaves.
    const chunks = [
      [1.02, 0.0, -0.25, '#fff1c9'],
      [0.8, 0.55, -0.4, '#ffc15f'],
      [0.62, -0.45, 0.3, '#ff8a36'],
      [0.5, 0.25, 0.55, '#ff6b2a'],
      [0.4, -0.3, -0.5, '#ffd27a'],
    ];
    for (const [m, dx, dz, color] of chunks) {
      this.spawnFireball(evt.x + dx * scale * 2.4, evt.z + dz * scale * 2.4, scale * m * 1.4, color);
    }
    if (scale > 1.2) this.spawnFireball(evt.x + 0.9 * scale, evt.z - 0.5 * scale, scale * 1.0, '#ffb04a');
    this.spawnFlash(evt.x, 2.2, evt.z, '#fff0d4', 2.0 * scale, 7.5 * scale, 0.22, 0.82);
    this.spawnFlash(evt.x, 2.0, evt.z, '#ff8a36', 2.7 * scale, 11 * scale, 0.38, 0.52);
    this.spawnFlash(evt.x, 1.9, evt.z, TEAM_COLOR[evt.team], 3.0 * scale, 10 * scale, 0.44, 0.24);
    this.spawnRing(evt.x, evt.z, { color: '#fff0dc', startR: 0.7, endR: 7.8 * scale, life: 0.34, opacity: 0.82 });
    this.spawnRing(evt.x, evt.z, { color: TEAM_COLOR[evt.team], startR: 1.6, endR: 12.0 * scale, life: 0.52, delay: 0.04, opacity: 0.48 });
    this.spawnRing(evt.x, evt.z, { color: '#ffc38c', startR: 3.0, endR: 14.0 * scale, life: 0.66, delay: 0.1, opacity: 0.2 });
  }

  spawnDebris(x, z, team, scale) {
    const slot = this.debris.find((item) => !item.active);
    if (!slot) return;
    slot.active = true;
    slot.life = 1.35 + this.rng() * 0.9;
    slot.maxLife = slot.life;
    const angle = this.rng() * Math.PI * 2;
    const speed = (5 + this.rng() * 8) * (0.8 + scale * 0.2);
    slot.vx = Math.cos(angle) * speed;
    slot.vy = 4 + this.rng() * 7 * scale;
    slot.vz = Math.sin(angle) * speed;
    slot.rx = (this.rng() - 0.5) * 9;
    slot.ry = (this.rng() - 0.5) * 9;
    slot.rz = (this.rng() - 0.5) * 9;
    slot.size = (0.72 + this.rng() * 0.62) * (0.8 + scale * 0.42);
    slot.mesh.position.set(x + (this.rng() - 0.5) * 1.8, 1.4 + this.rng() * 1.2, z + (this.rng() - 0.5) * 1.8);
    slot.mesh.rotation.set(this.rng() * 3, this.rng() * 3, this.rng() * 3);
    slot.mesh.scale.setScalar(slot.size);
    slot.mesh.visible = true;
  }

  spawnBeam(evt) {
    const slot = this.beams.find((beam) => !beam.active) || this.beams[0];
    slot.active = true;
    slot.life = slot.maxLife = 0.3;
    const start = new THREE.Vector3(evt.x1, 1.5, evt.z1);
    const end = new THREE.Vector3(evt.x2, 1.45, evt.z2);
    const mid = start.clone().add(end).multiplyScalar(0.5);
    const dir = end.clone().sub(start);
    const length = dir.length();
    const quat = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize());
    const base = evt.team === 0 ? '#bdf8ff' : '#ffd5b8';
    slot.core.position.copy(mid);
    slot.core.quaternion.copy(quat);
    slot.core.scale.set(1, length, 1);
    slot.core.visible = true;
    slot.coreMat.color.set(evt.team === 0 ? '#c8f7ff' : '#ffe4cd');
    slot.coreMat.opacity = 0.9;
    slot.halo.position.copy(mid);
    slot.halo.quaternion.copy(quat);
    slot.halo.scale.set(1, length, 1);
    slot.halo.visible = true;
    slot.haloMat.color.set(base);
    slot.haloMat.opacity = 0.42;
    // A few sparks at the firing origin and a hard flash on the target.
    const color = this.colorVec(TEAM_COLOR[evt.team]);
    for (let i = 0; i < 12; i++) {
      const a = this.rng() * Math.PI * 2;
      this.spawnParticle(evt.x1, 1.6, evt.z1, Math.cos(a) * 5, 1 + this.rng() * 2.4, Math.sin(a) * 5, 0.25 + this.rng() * 0.3, color, 1.45);
    }
    const mx = (evt.x1 + evt.x2) / 2;
    const mz = (evt.z1 + evt.z2) / 2;
    this.spawnFlash(mx, 1.7, mz, TEAM_COLOR[evt.team], 1.8, 5.2, 0.2, 0.26);
    this.spawnFlash(evt.x2, 1.7, evt.z2, '#ffedcd', 1.1, 5.2, 0.22, 0.72);
  }

  handleEvent(evt) {
    if (!evt) return;
    // FX live in a uniformly scaled group; convert world coordinates into local space.
    const local = { ...evt };
    const inv = 1 / VISUAL_SCALE;
    for (const key of ['x', 'z', 'x1', 'z1', 'x2', 'z2']) {
      if (typeof local[key] === 'number') local[key] *= inv;
    }
    if (evt.type === 'fire') this.spawnMuzzle(local);
    else if (evt.type === 'hit') this.spawnHit(local);
    else if (evt.type === 'death') this.spawnDeath(local);
    else if (evt.type === 'beam') this.spawnBeam(local);
    else if (evt.type === 'warpStart') this.spawnWarpStart(local);
    else if (evt.type === 'warpArrive') this.spawnWarpArrive(local);
    else if (evt.type === 'command') this.spawnOrderPulse(local.x, local.z, local.team ?? 0);
    else if (evt.type === 'focus') {
      this.spawnRing(local.x, local.z, { color: '#ffb079', startR: 0.8, endR: 7.4, life: 0.55, opacity: 0.8 });
      this.spawnRing(local.x, local.z, { color: '#fff0dc', startR: 2.0, endR: 3.2, life: 0.3, opacity: 0.55 });
    }
  }

  clear() {
    this.particles.length = 0;
    for (const ring of this.rings) {
      ring.active = false;
      ring.delay = 0;
      ring.mesh.visible = false;
    }
    for (const beam of this.beams) {
      beam.active = false;
      beam.core.visible = false;
      beam.halo.visible = false;
    }
    for (const d of this.debris) {
      d.active = false;
      d.mesh.visible = false;
    }
    for (const f of this.flashes) {
      f.active = false;
      f.sprite.visible = false;
      f.life = 0;
    }
    for (const f of this.fireballs) {
      f.active = false;
      f.mesh.visible = false;
      f.life = 0;
    }
    for (const w of this.waypoints) {
      w.active = false;
      w.group.visible = false;
      w.life = 0;
    }
    for (const c of this.warpColumns) {
      c.active = false;
      c.mesh.visible = false;
      c.life = 0;
      c.material.opacity = 0;
    }
    for (const w of this.warpSlots) w.active = false;
    for (const rift of this.warpRifts) {
      rift.active = false;
      rift.boost = 0;
      rift.age = 0;
      if (rift.group) rift.group.visible = false;
    }
    this.posAttr.fill(0);
    this.colAttr.fill(0);
    for (let i = 0; i < this.maxParticles; i++) this.posAttr[i * 3 + 1] = -999;
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }

  spawnOrderPulse(x, z, team = 0) {
    const color = TEAM_COLOR[team];
    this.spawnWaypoint(x, z, team);
    this.spawnRing(x, z, { color, startR: 1.0, endR: 5.2, life: 0.62, opacity: 0.42 });
    this.spawnRing(x, z, { color, startR: 3.2, endR: 6.4, life: 0.7, delay: 0.1, opacity: 0.22 });
    const c = this.colorVec(color);
    for (let i = 0; i < 10; i++) {
      const a = this.rng() * Math.PI * 2;
      this.spawnParticle(x, 0.6 + this.rng() * 1.2, z, Math.cos(a) * (1 + this.rng() * 2), 1.8 + this.rng() * 2.4, Math.sin(a) * (1 + this.rng() * 2), 0.35 + this.rng() * 0.3, c, 1.2);
    }
  }

  spawnQuadRing(x, z, color, startR, endR, life, opacity) {
    this.spawnRing(x, z, { color, startR, endR, life, opacity });
  }

  update(dt, time) {
    // Particles.
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles[i] = this.particles[this.particles.length - 1];
        this.particles.pop();
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 7.5 * dt;
      p.vx *= 0.985;
      p.vz *= 0.985;
      if (p.y < 0.35) {
        p.y = 0.35;
        p.vy *= -0.28;
      }
    }
    this.posAttr.fill(0);
    this.colAttr.fill(0);
    for (let i = 0; i < this.maxParticles; i++) {
      this.posAttr[i * 3 + 1] = -999;
    }
    const count = Math.min(this.particles.length, this.maxParticles);
    for (let i = 0; i < count; i++) {
      const p = this.particles[i];
      const fade = clamp01(p.life / p.maxLife);
      const boost = 0.35 + fade * 0.9;
      this.posAttr[i * 3] = p.x;
      this.posAttr[i * 3 + 1] = p.y;
      this.posAttr[i * 3 + 2] = p.z;
      this.colAttr[i * 3] = p.r * boost;
      this.colAttr[i * 3 + 1] = p.g * boost;
      this.colAttr[i * 3 + 2] = p.b * boost;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;

    // Rings.
    for (const ring of this.rings) {
      if (!ring.active) continue;
      if (ring.delay > 0) {
        ring.delay -= dt;
        if (ring.delay <= 0) ring.mesh.visible = true;
        continue;
      }
      ring.life -= dt;
      if (ring.life <= 0) {
        ring.active = false;
        ring.mesh.visible = false;
        continue;
      }
      const progress = 1 - ring.life / ring.maxLife;
      const eased = 1 - Math.pow(1 - progress, 3);
      const radius = ring.startR + (ring.endR - ring.startR) * eased;
      ring.mesh.scale.setScalar(radius);
      ring.material.opacity = Math.pow(1 - progress, 1.8) * ring.opacity;
    }

    // Beams.
    for (const beam of this.beams) {
      if (!beam.active) continue;
      beam.life -= dt;
      if (beam.life <= 0) {
        beam.active = false;
        beam.core.visible = false;
        beam.halo.visible = false;
        continue;
      }
      const fade = beam.life / beam.maxLife;
      beam.coreMat.opacity = fade * 0.9;
      beam.haloMat.opacity = fade * 0.42;
      const width = 0.75 + fade * 0.6;
      beam.core.scale.x = 0.8 + fade * 0.4;
      beam.core.scale.z = 0.8 + fade * 0.4;
      beam.halo.scale.x = 0.8 + fade * 0.6;
      beam.halo.scale.z = 0.8 + fade * 0.6;
    }

    // Debris.
    for (const d of this.debris) {
      if (!d.active) continue;
      d.life -= dt;
      if (d.life <= 0) {
        d.active = false;
        d.mesh.visible = false;
        continue;
      }
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y += d.vy * dt;
      d.mesh.position.z += d.vz * dt;
      d.vy -= 13 * dt;
      if (d.mesh.position.y < 0.25) {
        d.mesh.position.y = 0.25;
        d.vy *= -0.35;
        d.vx *= 0.7;
        d.vz *= 0.7;
      }
      d.mesh.rotation.x += d.rx * dt;
      d.mesh.rotation.y += d.ry * dt;
      d.mesh.rotation.z += d.rz * dt;
      const shrink = Math.min(1, d.life / (d.maxLife * 0.4));
      d.mesh.scale.setScalar(d.size * shrink);
    }

    // Hot flashes.
    for (const f of this.flashes) {
      if (!f.active) continue;
      f.life -= dt;
      if (f.life <= 0) {
        f.active = false;
        f.sprite.visible = false;
        continue;
      }
      const progress = 1 - f.life / f.maxLife;
      const eased = 1 - Math.pow(1 - progress, 2.4);
      const scale = f.startScale + (f.endScale - f.startScale) * eased;
      f.sprite.scale.setScalar(scale);
      f.material.opacity = Math.pow(1 - progress, 1.35) * f.peak;
    }

    // Faceted expanding fireballs.
    for (const f of this.fireballs) {
      if (!f.active) continue;
      f.life -= dt;
      if (f.life <= 0) {
        f.active = false;
        f.mesh.visible = false;
        continue;
      }
      const progress = 1 - f.life / f.maxLife;
      const eased = 1 - Math.pow(1 - progress, 2.2);
      const size = (0.75 + eased * 2.65) * f.size;
      f.mesh.scale.setScalar(size);
      f.mesh.position.y = 2.0 + progress * 0.85;
      f.mesh.rotation.x += dt * 2.4;
      f.mesh.rotation.y += dt * 3.1;
      f.material.opacity = Math.pow(1 - progress, 1.2) * 0.66;
    }

    // Tactical waypoint beacons for move orders.
    for (const w of this.waypoints) {
      if (!w.active) continue;
      w.life -= dt;
      if (w.life <= 0) {
        w.active = false;
        w.group.visible = false;
        continue;
      }
      const progress = 1 - w.life / w.maxLife;
      const pulse = 1 + 0.07 * Math.sin(progress * Math.PI * 5);
      w.group.scale.set(pulse, 1, pulse);
      w.base.rotation.y = progress * 2.4;
      w.material.opacity = Math.pow(1 - progress, 1.25) * 0.95;
    }

    // Persistent flank rifts — the Sol and Nidus corridors stay open all battle.
    for (const rift of this.warpRifts) {
      if (!rift.active) continue;
      rift.age += dt;
      rift.boost = Math.max(0, rift.boost - dt * 0.42);
      const open = Math.min(1, rift.age / 0.55);
      const ease = 1 - Math.pow(1 - open, 3);
      const pulse = 0.5 + 0.5 * Math.sin(rift.age * 3.1 + rift.team * 1.7);
      const boost = rift.boost;
      const persistent = rift.persistent;
      let alpha = 1;
      let scale = 0.25 + 0.75 * ease;
      if (persistent) {
        alpha = (0.25 + 0.14 * pulse) * open + boost * 0.55;
        scale *= 1 + boost * 0.06 + Math.sin(rift.age * 2.3 + rift.team) * 0.025;
      } else if (rift.age > rift.duration) {
        const out = Math.min(1, (rift.age - rift.duration) / rift.fade);
        alpha *= 1 - out;
        scale *= 1 + out * 0.35;
        if (out >= 1) {
          rift.active = false;
          rift.group.visible = false;
          continue;
        }
      }
      rift.group.scale.setScalar(scale);
      rift.outerMat.opacity = 0.66 * alpha;
      rift.arcMatA.opacity = 0.95 * alpha;
      rift.arcMatB.opacity = 0.74 * alpha;
      rift.coreMat.opacity = 0.8 * alpha;
      rift.glowMat.opacity = 0.34 * alpha;
      rift.arcA.rotation.x += dt * (0.9 + boost * 2.4);
      rift.arcB.rotation.x -= dt * (1.4 + boost * 3.2);
      rift.outer.rotation.x += dt * 0.12;
    }

    // Instanced fleet warp portals: collapsing vertical + floor gates and a tractor column.
    {
      const d = this.warpDummy;
      let dirty = false;
      for (let i = 0; i < this.warpCapacity; i++) {
        const slot = this.warpSlots[i];
        if (!slot.active) {
          d.position.set(0, -9999, 0);
          d.scale.setScalar(0.0001);
          d.quaternion.identity();
          d.updateMatrix();
          this.warpRingVert.setMatrixAt(i, d.matrix);
          this.warpRingFloor.setMatrixAt(i, d.matrix);
          this.warpBeam.setMatrixAt(i, d.matrix);
          this.warpRingVert.setColorAt(i, this.warpColor.set('#000000'));
          this.warpRingFloor.setColorAt(i, this.warpColor.set('#000000'));
          this.warpBeam.setColorAt(i, this.warpColor.set('#000000'));
          continue;
        }
        slot.age += dt;
        dirty = true;
        if (slot.arrive) {
          const at = slot.age / slot.duration;
          if (at >= 1) {
            slot.active = false;
            d.position.set(0, -9999, 0);
            d.quaternion.identity();
            d.scale.setScalar(0.0001);
            d.updateMatrix();
            this.warpRingVert.setMatrixAt(i, d.matrix);
            this.warpRingFloor.setMatrixAt(i, d.matrix);
            this.warpBeam.setMatrixAt(i, d.matrix);
            this.warpRingVert.setColorAt(i, this.warpColor.set('#000000'));
            this.warpRingFloor.setColorAt(i, this.warpColor.set('#000000'));
            this.warpBeam.setColorAt(i, this.warpColor.set('#000000'));
            continue;
          }
          const eased = 1 - Math.pow(1 - at, 2.1);
          const ringScale = 2.0 + 8.2 * eased;
          const bright = (1 - at) * 1.05;
          const base = this.warpColor.set(TEAM_COLOR[slot.team] || '#62e9ff');
          d.quaternion.identity();
          d.position.set(slot.x, 3.6, slot.z);
          d.scale.set(ringScale, ringScale, ringScale);
          d.updateMatrix();
          this.warpRingVert.setMatrixAt(i, d.matrix);
          this.warpRingVert.setColorAt(i, this.warpColor.copy(base).multiplyScalar(bright * 1.15));
          d.position.set(slot.x, 0.1, slot.z);
          d.scale.set(ringScale * 1.05, 1, ringScale * 1.05);
          d.updateMatrix();
          this.warpRingFloor.setMatrixAt(i, d.matrix);
          this.warpRingFloor.setColorAt(i, this.warpColor.copy(base).multiplyScalar(bright * 0.8));
          d.position.set(slot.x, -9999, slot.z);
          d.scale.setScalar(0.0001);
          d.updateMatrix();
          this.warpBeam.setMatrixAt(i, d.matrix);
          this.warpBeam.setColorAt(i, this.warpColor.set('#000000'));
          continue;
        }
        const t = Math.min(1, slot.age / slot.duration);
        let ringScale;
        let height;
        let bright;
        let ringY = 2.6;
        let beamWidth;
        if (slot.age <= slot.duration) {
          const k = Math.pow(1 - t, 1.5);
          ringScale = 0.75 + 13.2 * k;
          height = 0.35 + 0.95 * Math.min(1, t * 3.2);
          bright = 0.5 + 0.5 * Math.min(1, t * 2.6);
          beamWidth = 0.7 + 0.45 * k;
        } else {
          const b = Math.min(1, (slot.age - slot.duration) / slot.burst);
          ringScale = 0.75 + b * 5.2;
          ringY = 1.9 + b * 0.5;
          height = Math.max(0, 1.25 * (1 - b));
          bright = Math.max(0, (1 - b) * 1.1);
          beamWidth = 0.8;
          if (b >= 1) {
            slot.active = false;
          }
        }
        const base = this.warpColor.set(TEAM_COLOR[slot.team] || '#62e9ff');
        d.quaternion.identity();
        d.position.set(slot.x, ringY, slot.z);
        d.scale.set(ringScale, ringScale, ringScale);
        d.updateMatrix();
        this.warpRingVert.setMatrixAt(i, d.matrix);
        this.warpRingVert.setColorAt(i, this.warpColor.copy(base).multiplyScalar(bright * 1.12));
        d.position.set(slot.x, 0.1, slot.z);
        d.scale.set(ringScale * 1.05, 1, ringScale * 1.05);
        d.updateMatrix();
        this.warpRingFloor.setMatrixAt(i, d.matrix);
        this.warpRingFloor.setColorAt(i, this.warpColor.copy(base).multiplyScalar(bright * 0.78));
        d.position.set(slot.x, 0.12, slot.z);
        d.scale.set(beamWidth, Math.max(0.001, height * 5.8), beamWidth);
        d.updateMatrix();
        this.warpBeam.setMatrixAt(i, d.matrix);
        this.warpBeam.setColorAt(i, this.warpColor.copy(base).lerp(new THREE.Color('#ffffff'), 0.25).multiplyScalar(bright * 1.1));
      }
      if (dirty) {
        this.warpRingVert.instanceMatrix.needsUpdate = true;
        this.warpRingFloor.instanceMatrix.needsUpdate = true;
        this.warpBeam.instanceMatrix.needsUpdate = true;
        if (this.warpRingVert.instanceColor) this.warpRingVert.instanceColor.needsUpdate = true;
        if (this.warpRingFloor.instanceColor) this.warpRingFloor.instanceColor.needsUpdate = true;
        if (this.warpBeam.instanceColor) this.warpBeam.instanceColor.needsUpdate = true;
      }
    }

    // Warp-in tractor columns (legacy pool kept idle).
    for (const c of this.warpColumns) {
      if (!c.active) continue;
      c.life -= dt;
      if (c.life <= 0) {
        c.active = false;
        c.mesh.visible = false;
        c.material.opacity = 0;
        continue;
      }
      const progress = 1 - c.life / c.maxLife;
      const envelope = Math.min(1, progress * 8) * Math.pow(1 - progress, 1.4);
      c.material.opacity = envelope * c.peak;
      const width = 0.55 + Math.sin(progress * Math.PI) * 0.85;
      c.mesh.scale.set(width, 0.65 + progress * 0.7, width);
      c.mesh.rotation.y += dt * 1.8;
    }
  }
}
