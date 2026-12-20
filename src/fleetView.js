import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createShipModel } from './models.js';
import { SHIP_CLASSES, TEAM_COLOR, wrapAngle } from './sim.js';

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
    this.projectileViews = new Map();
    this.projectilePools = new Map();
    this.pickTargets = [];
    this.glowTexture = makeRadialTexture([
      [0, 'rgba(255, 255, 255, 0.95)'],
      [0.25, 'rgba(255, 255, 255, 0.65)'],
      [0.6, 'rgba(255, 255, 255, 0.16)'],
      [1, 'rgba(255, 255, 255, 0)'],
    ]);

    // Selection brackets — segmented target rings, unmistakable next to plain team rings.
    this.markerGeometry = segmentRingGeometry(0.84, 0.925, 4, 0.56);
    this.markerGeometry2 = segmentRingGeometry(0.7, 0.735, 4, 1.02);

    const teamRingGeo = new THREE.RingGeometry(0.88, 1, 56);
    teamRingGeo.rotateX(-Math.PI / 2);
    this.teamRingGeometry = teamRingGeo;
    this.teamRingMaterials = [0, 1].map((team) =>
      new THREE.MeshBasicMaterial({
        color: TEAM_COLOR[team],
        transparent: true,
        opacity: team === 0 ? 0.13 : 0.12,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      })
    );

    const contactGeo = new THREE.PlaneGeometry(1, 1);
    contactGeo.rotateX(-Math.PI / 2);
    this.contactGeometry = contactGeo;
    this.contactMaterial = new THREE.MeshBasicMaterial({
      map: makeRadialTexture([
        [0, 'rgba(0, 0, 0, 0.9)'],
        [0.42, 'rgba(0, 0, 0, 0.5)'],
        [1, 'rgba(0, 0, 0, 0)'],
      ]),
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      color: '#000000',
      toneMapped: false,
    });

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
      view.model.visible = true;
      view.bar.group.visible = false;
      view.marker.visible = false;
      view.teamRing.visible = false;
      view.contact.visible = false;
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
    markerInner.position.y = 0.09;
    markerInner.renderOrder = 24;
    marker.add(markerInner);

    const bar = billboardBar(cls.barWidth, TEAM_COLOR[ship.team]);
    bar.group.visible = false;
    this.healthRoot.add(bar.group);

    const contact = new THREE.Mesh(this.contactGeometry, this.contactMaterial);
    contact.position.y = 0.03;
    contact.renderOrder = 1;
    contact.scale.set(cls.radius * 2.25, 1, cls.radius * 1.62);
    this.markerRoot.add(contact);

    const teamRing = new THREE.Mesh(this.teamRingGeometry, this.teamRingMaterials[ship.team]);
    teamRing.position.y = 0.045;
    teamRing.renderOrder = 2;
    teamRing.scale.set(cls.radius * 1.24, 1, cls.radius * 1.24);
    this.markerRoot.add(teamRing);

    view = {
      shipId: ship.id,
      team: ship.team,
      classKey: ship.classKey,
      radius: cls.radius,
      model,
      hitProxy,
      marker,
      markerMat,
      markerBase: cls.radius * 1.24,
      bar,
      barWidth: cls.barWidth,
      barHeight: cls.height + 1.08,
      teamRing,
      teamRingBase: cls.radius * 1.24,
      contact,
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
      mesh.position.set(proj.x, 1.48, proj.z);
      mesh.rotation.y = Math.atan2(proj.vx, proj.vz);
      const pulse = 1 + 0.09 * Math.sin(time * 28 + proj.id * 1.7);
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
          view.teamRing.visible = false;
          view.contact.visible = false;
        }
        continue;
      }
      view.dead = false;
      view.model.visible = true;
      view.teamRing.visible = true;
      view.contact.visible = true;
      view.teamRing.position.set(ship.x, 0.045, ship.z);
      const ringPulse = 1 + 0.02 * Math.sin(time * 1.5 + view.bobPhase);
      view.teamRing.scale.set(view.teamRingBase * ringPulse, 1, view.teamRingBase * ringPulse);
      view.teamRing.rotation.y = time * (ship.team === 0 ? 0.1 : -0.1);
      view.contact.position.set(ship.x, 0.03, ship.z);
      view.spawn = Math.min(1, view.spawn + dt * 2.8);
      const spawnEase = 1 - Math.pow(1 - view.spawn, 3);
      view.model.position.set(ship.x, 0.24 + Math.sin(time * 1.05 + view.bobPhase) * 0.11, ship.z);
      view.model.rotation.y = ship.heading;
      const bank = THREE.MathUtils.clamp(-ship.angularVel * 0.045, -0.22, 0.22);
      view.model.rotation.z += (bank - view.model.rotation.z) * Math.min(1, 5 * dt);
      view.model.rotation.x = Math.cos(time * 0.9 + view.bobPhase) * 0.012;
      view.model.scale.setScalar(0.98 + spawnEase * 0.16);

      const cls = SHIP_CLASSES[ship.classKey];
      const speedRatio = Math.hypot(ship.vx, ship.vz) / cls.speed;
      const userData = view.model.userData;
      for (const plume of userData.plumes) {
        const flicker = 0.5 + 0.5 * Math.sin(time * 43 + plume.phase);
        const shimmer = 0.5 + 0.5 * Math.sin(time * 19 + plume.phase * 1.7);
        const stretch = 0.76 + speedRatio * 0.34 + flicker * 0.14 + shimmer * 0.04;
        const width = 0.88 + flicker * 0.12;
        plume.outer.scale.set(width, width, stretch);
        const corePulse = 0.84 + (0.5 + 0.5 * Math.sin(time * 47 + plume.phase * 2.1)) * 0.12;
        plume.core.scale.set(corePulse, corePulse, stretch * 0.82);
      }

      const target = ship.targetId ? sim.shipById(ship.targetId) : null;
      const targetAngle = target ? Math.atan2(target.x - ship.x, target.z - ship.z) : ship.heading;
      userData.turrets.forEach((turret, index) => {
        const localDesired = wrapAngle(targetAngle - ship.heading);
        const current = view.turretAim[index] || 0;
        const next = current + wrapAngle(localDesired - current) * Math.min(1, 6 * dt);
        turret.group.rotation.y = next;
        view.turretAim[index] = next;
        if (turret.baseZ === undefined) turret.baseZ = turret.group.position.z;
        turret.group.position.z = turret.baseZ - view.recoil * 0.24;
      });
      if (view.recoil > 0) view.recoil = Math.max(0, view.recoil - dt * 8.5);

      const selected = selectedIds.has(ship.id);
      const inspected = inspectedId === ship.id;
      const hovered = hoverId === ship.id;
      const focusedHere = focusTargets.has(ship.id);
      const showMarker = selected || inspected || hovered;
      view.marker.visible = showMarker;
      if (showMarker) {
        view.marker.position.set(ship.x, 0.08, ship.z);
        const pulse = 1 + 0.03 * Math.sin(time * 4.6 + view.bobPhase);
        const scale = view.markerBase * pulse;
        view.marker.scale.set(scale, 1, scale);
        view.marker.rotation.y = time * (selected ? 0.45 : 0.22);
        if (ship.team === 1) view.markerMat.color.set('#ffb079');
        else view.markerMat.color.set('#62e9ff');
        view.markerMat.opacity = selected ? 0.86 : inspected ? 0.8 : 0.52;
      }

      const showBar =
        selected ||
        inspected ||
        focusedHere ||
        hovered ||
        ship.hp < ship.maxHp - 0.01;
      view.bar.group.visible = showBar;
      if (showBar) {
        view.bar.group.position.set(ship.x, view.barHeight, ship.z);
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
        this.targetPulse.position.set(targetShip.x, 0.125, targetShip.z);
        const scale = targetView.radius * 1.5 * (1 + 0.035 * Math.sin(time * 5));
        this.targetPulse.scale.set(scale, 1, scale);
        this.targetPulse.rotation.y = 0;
        this.targetPulseMats.bracketMat.opacity = 0.82 + 0.15 * Math.sin(time * 6);
        this.targetPulseMats.crossMat.opacity = 0.6 + 0.2 * Math.sin(time * 6 + 1.4);
      } else {
        this.targetPulse.visible = false;
      }
    } else {
      this.targetPulse.visible = false;
    }

    this.syncProjectiles(sim, time);
  }
}
