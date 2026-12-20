import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createShipModel } from './models.js';
import { SHIP_CLASSES, TEAM_COLOR, VISUAL_SCALE, wrapAngle } from './sim.js';

const hitMaterial = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });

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

function segmentRingGeometry(inner, outer, segments = 4, gap = 0.42) {
  const parts = [];
  const step = (Math.PI * 2) / segments;
  for (let i = 0; i < segments; i++) {
    const arc = step - gap;
    const g = new THREE.RingGeometry(inner, outer, 18, 1, i * step + gap * 0.5, arc);
    g.rotateX(-Math.PI / 2);
    parts.push(g);
  }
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

function billboardBar(width, color) {
  const group = new THREE.Group();
  const outlineGeo = new THREE.PlaneGeometry(width + 0.9, 1.14);
  const outlineMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.88,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const outline = new THREE.Mesh(outlineGeo, outlineMat);
  outline.renderOrder = 20;
  group.add(outline);

  const bgGeo = new THREE.PlaneGeometry(width + 0.42, 0.8);
  const bgMat = new THREE.MeshBasicMaterial({
    color: '#020910',
    transparent: true,
    opacity: 0.96,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const bg = new THREE.Mesh(bgGeo, bgMat);
  bg.position.z = 0.006;
  bg.renderOrder = 21;
  group.add(bg);

  const fillGeo = new THREE.PlaneGeometry(width, 0.56);
  fillGeo.translate(width / 2, 0, 0);
  const fillMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 1,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const fill = new THREE.Mesh(fillGeo, fillMat);
  fill.position.x = -width / 2;
  fill.position.z = 0.012;
  fill.renderOrder = 22;
  group.add(fill);
  return { group, fill, fillMat, outlineMat };
}

export class FleetView {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.root = new THREE.Group();
    this.root.name = 'fleets';
    this.root.scale.setScalar(VISUAL_SCALE);
    scene.add(this.root);
    this.markerRoot = new THREE.Group();
    this.markerRoot.name = 'markers';
    this.markerRoot.scale.setScalar(VISUAL_SCALE);
    scene.add(this.markerRoot);
    this.healthRoot = new THREE.Group();
    this.healthRoot.name = 'health-bars';
    this.healthRoot.scale.setScalar(VISUAL_SCALE);
    scene.add(this.healthRoot);
    this.projectileRoot = new THREE.Group();
    this.projectileRoot.name = 'projectiles';
    this.projectileRoot.scale.setScalar(VISUAL_SCALE);
    scene.add(this.projectileRoot);

    this.shipViews = new Map();
    this.projectileViews = new Map();
    this.projectilePools = new Map();
    this.pickTargets = [];
    this.glowTexture = makeRadialTexture([
      [0, 'rgba(255, 255, 255, 0.95)'],
      [0.25, 'rgba(255, 255, 255, 0.65)'],
      [0.6, 'rgba(255, 255, 255, 0.16)'],
      [1, 'rgba(255, 255, 255, 0)'],
    ]);

    // Selection brackets — segmented arcs floating in space, no base markers.
    this.markerGeometry = segmentRingGeometry(0.84, 0.925, 4, 0.56);
    this.markerGeometry2 = segmentRingGeometry(0.7, 0.735, 4, 1.02);

    // Persistent target-lock brackets — corner chevrons instead of a circle.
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
    this.targetPulseMats = { bracketMat, crossMat };
    this.targetPulse.visible = false;
    this.markerRoot.add(this.targetPulse);
  }

  reset() {
    for (const view of this.shipViews.values()) {
      view.model.visible = false;
      view.bar.group.visible = false;
      view.marker.visible = false;
      view.dead = false;
      view.spawn = 1;
      view.recoil = 0;
      view.turretAim.fill(0);
    }
    for (const mesh of this.projectileViews.values()) {
      mesh.visible = false;
      this.projectileRoot.remove(mesh);
      const pool = this.projectilePools.get(mesh.userData.poolKey);
      if (pool) pool.free.push(mesh);
    }
    this.projectileViews.clear();
    this.targetPulse.visible = false;
    this.pickTargets = [...this.shipViews.values()].map((v) => v.hitProxy);
  }

  ensureShipView(ship) {
    let view = this.shipViews.get(ship.id);
    if (view) return view;
    const cls = SHIP_CLASSES[ship.classKey];
    const localRadius = cls.radius / VISUAL_SCALE;
    const model = createShipModel(ship);
    model.rotation.order = 'YXZ';
    this.root.add(model);
    const hitProxy = model.userData.hitProxy;
    hitProxy.material = hitMaterial;
    hitProxy.updateMatrixWorld(true);

    const markerMat = new THREE.MeshBasicMaterial({
      color: TEAM_COLOR[ship.team],
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const marker = new THREE.Mesh(this.markerGeometry, markerMat);
    marker.position.y = 0.08;
    marker.renderOrder = 24;
    marker.visible = false;
    this.markerRoot.add(marker);
    const markerInner = new THREE.Mesh(this.markerGeometry2, markerMat);
    markerInner.position.y = 0.01;
    markerInner.renderOrder = 24;
    marker.add(markerInner);

    const bar = billboardBar(cls.barWidth, TEAM_COLOR[ship.team]);
    bar.group.visible = false;
    this.healthRoot.add(bar.group);

    view = {
      shipId: ship.id,
      team: ship.team,
      classKey: ship.classKey,
      radius: localRadius,
      model,
      hitProxy,
      marker,
      markerMat,
      markerBase: localRadius * 1.24,
      bar,
      barWidth: cls.barWidth,
      barHeight: cls.height * 0.8 + 0.6,
      lift: (((ship.id * 7) % 5) - 2) * 0.42,
      dead: false,
      spawn: 1,
      recoil: 0,
      turretAim: model.userData.turrets.map(() => 0),
      bobPhase: ship.id * 1.37,
    };
    this.shipViews.set(ship.id, view);
    this.pickTargets.push(hitProxy);
    return view;
  }

  handleEvent(evt) {
    if (evt.type === 'fire' || evt.type === 'beam') {
      const view = this.shipViews.get(evt.sourceId);
      if (view) view.recoil = 1;
    }
  }

  syncProjectiles(sim, time) {
    const inv = 1 / VISUAL_SCALE;
    const aliveIds = new Set();
    for (const proj of sim.projectiles) {
      aliveIds.add(proj.id);
      let mesh = this.projectileViews.get(proj.id);
      if (!mesh) {
        mesh = this.acquireProjectileMesh(proj.team, proj.kind);
        mesh.visible = true;
        this.projectileRoot.add(mesh);
        this.projectileViews.set(proj.id, mesh);
      }
      mesh.position.set(proj.x * inv, 1.48, proj.z * inv);
      mesh.rotation.y = Math.atan2(proj.vx, proj.vz);
      const pulse = 1 + 0.09 * Math.sin(time * 18 + proj.id * 1.7);
      mesh.scale.setScalar(pulse);
    }
    for (const [id, mesh] of this.projectileViews) {
      if (!aliveIds.has(id)) {
        mesh.visible = false;
        this.projectileRoot.remove(mesh);
        const pool = this.projectilePools.get(mesh.userData.poolKey);
        if (pool) pool.free.push(mesh);
        this.projectileViews.delete(id);
      }
    }
  }

  acquireProjectileMesh(team, kind) {
    const key = `${team}:${kind}`;
    let pool = this.projectilePools.get(key);
    if (!pool) {
      const geometry = (kind === 'plasma'
        ? new THREE.CylinderGeometry(0.34, 0.28, 2.9, 6)
        : new THREE.CylinderGeometry(0.13, 0.13, 3.3, 5)
      ).rotateX(Math.PI / 2);
      const material = new THREE.MeshBasicMaterial({
        color: new THREE.Color(TEAM_COLOR[team]).lerp(new THREE.Color('#ffffff'), 0.42).multiplyScalar(1.55),
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const glowMaterial = new THREE.SpriteMaterial({
        map: this.glowTexture,
        color: new THREE.Color(TEAM_COLOR[team]).lerp(new THREE.Color('#ffffff'), 0.12).multiplyScalar(1.25),
        transparent: true,
        opacity: 0.56,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      pool = { free: [], geometry, material, glowMaterial, kind };
      this.projectilePools.set(key, pool);
    }
    const existing = pool.free.pop();
    if (existing) return existing;
    const group = new THREE.Group();
    const core = new THREE.Mesh(pool.geometry, pool.material);
    core.frustumCulled = false;
    const glow = new THREE.Sprite(pool.glowMaterial);
    const glowSize = kind === 'plasma' ? 4.2 : 2.7;
    glow.scale.set(glowSize, glowSize, 1);
    glow.frustumCulled = false;
    group.add(core, glow);
    group.userData = { poolKey: key, core, glow };
    return group;
  }

  sync(sim, events, dt, time, selectedIds, inspectedId, hoverId) {
    const inv = 1 / VISUAL_SCALE;
    const focusTargets = new Set();
    for (const id of selectedIds) {
      const ship = sim.shipById(id);
      if (ship && ship.alive && ship.focusId) focusTargets.add(ship.focusId);
    }
    let singleTargetId = null;

    for (const ship of sim.ships) {
      const view = this.ensureShipView(ship);
      if (!ship.alive) {
        if (!view.dead) {
          view.dead = true;
          view.model.visible = false;
          view.bar.group.visible = false;
          view.marker.visible = false;
        }
        continue;
      }
      view.dead = false;
      const lx = ship.x * inv;
      const lz = ship.z * inv;
      const warping = ship.warp > 0;
      view.spawn = Math.min(1, view.spawn + dt * 2.8);
      const spawnEase = 1 - Math.pow(1 - view.spawn, 3);
      const baseScale = 0.98 + spawnEase * 0.16;
      const warpProgress = warping ? 1 - ship.warp / ship.warpTotal : 1;
      const appear = warping ? Math.max(0, (warpProgress - 0.45) / 0.55) : 1;
      const warpEase = 1 - Math.pow(1 - appear, 2.2);
      const warpScale = 0.2 + 0.8 * warpEase;
      view.model.visible = !warping || appear > 0.02;
      const hover = 0.24 + view.lift + Math.sin(time * 0.55 + view.bobPhase) * 0.12;
      view.model.position.set(lx, hover, lz);
      view.model.rotation.y = ship.heading;
      const bank = THREE.MathUtils.clamp(-ship.angularVel * 0.22, -0.2, 0.2);
      view.model.rotation.z += (bank - view.model.rotation.z) * Math.min(1, 3.2 * dt);
      view.model.rotation.x = Math.cos(time * 0.5 + view.bobPhase) * 0.014;
      if (warping) {
        view.model.scale.set(baseScale * warpScale, baseScale * warpScale, baseScale * warpScale * (1.85 - 0.85 * warpEase));
      } else {
        view.model.scale.setScalar(baseScale);
      }

      const cls = SHIP_CLASSES[ship.classKey];
      const speedRatio = Math.hypot(ship.vx, ship.vz) / cls.speed;
      const userData = view.model.userData;
      for (const plume of userData.plumes) {
        plume.outer.visible = !warping;
        plume.core.visible = !warping;
      }
      for (const plume of userData.plumes) {
        const flicker = 0.5 + 0.5 * Math.sin(time * 27 + plume.phase);
        const shimmer = 0.5 + 0.5 * Math.sin(time * 12 + plume.phase * 1.7);
        const stretch = 0.72 + speedRatio * 0.34 + flicker * 0.13 + shimmer * 0.04;
        const width = 0.86 + flicker * 0.12;
        plume.outer.scale.set(width, width, stretch);
        const corePulse = 0.82 + (0.5 + 0.5 * Math.sin(time * 31 + plume.phase * 2.1)) * 0.13;
        plume.core.scale.set(corePulse, corePulse, stretch * 0.82);
      }

      if (warping) {
        view.marker.visible = false;
        view.bar.group.visible = false;
        continue;
      }
      const target = ship.targetId ? sim.shipById(ship.targetId) : null;
      const targetAngle = target ? Math.atan2(target.x - ship.x, target.z - ship.z) : ship.heading;
      userData.turrets.forEach((turret, index) => {
        const localDesired = wrapAngle(targetAngle - ship.heading);
        const current = view.turretAim[index] || 0;
        const next = current + wrapAngle(localDesired - current) * Math.min(1, 3.2 * dt);
        turret.group.rotation.y = next;
        view.turretAim[index] = next;
        if (turret.baseZ === undefined) turret.baseZ = turret.group.position.z;
        turret.group.position.z = turret.baseZ - view.recoil * 0.24;
      });
      if (view.recoil > 0) view.recoil = Math.max(0, view.recoil - dt * 5.5);

      const selected = selectedIds.has(ship.id);
      const inspected = inspectedId === ship.id;
      const hovered = hoverId === ship.id;
      const focusedHere = focusTargets.has(ship.id);
      const showMarker = selected || inspected || hovered;
      view.marker.visible = showMarker;
      if (showMarker) {
        view.marker.position.set(lx, 0.08 + view.lift, lz);
        const pulse = 1 + 0.03 * Math.sin(time * 3.4 + view.bobPhase);
        const scale = view.markerBase * pulse;
        view.marker.scale.set(scale, 1, scale);
        view.marker.rotation.y = time * (selected ? 0.32 : 0.16);
        if (ship.team === 1) view.markerMat.color.set('#ffb079');
        else view.markerMat.color.set('#93f2ff');
        view.markerMat.opacity = selected ? 1.0 : inspected ? 0.9 : 0.6;
      }

      const showBar =
        selected ||
        inspected ||
        focusedHere ||
        hovered ||
        ship.hp < ship.maxHp - 0.01;
      view.bar.group.visible = showBar;
      if (showBar) {
        view.bar.group.position.set(lx, view.barHeight + view.lift, lz);
        view.bar.group.quaternion.copy(this.camera.quaternion);
        const ratio = Math.max(0, Math.min(1, ship.hp / ship.maxHp));
        view.bar.fill.scale.x = Math.max(0.001, ratio);
        const low = ratio < 0.3;
        view.bar.fillMat.color.set(low ? '#ff5470' : TEAM_COLOR[ship.team]);
        view.bar.outlineMat.color.set(TEAM_COLOR[ship.team]);
      }
      if (focusedHere) singleTargetId = ship.id;
    }

    if (singleTargetId) {
      const targetView = this.shipViews.get(singleTargetId);
      const targetShip = sim.shipById(singleTargetId);
      if (targetView && targetShip && targetShip.alive) {
        this.targetPulse.visible = true;
        this.targetPulse.position.set(targetShip.x * inv, 0.12 + targetView.lift, targetShip.z * inv);
        const scale = targetView.radius * 1.5 * (1 + 0.035 * Math.sin(time * 4.4));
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

    this.syncProjectiles(sim, time);
  }
}
