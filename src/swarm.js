import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TEAM_COLOR, mulberry32 } from './sim.js';

// Tiny non-simulated strike craft escorts. Purely visual scale dressing: they
// never take damage, never appear as pick targets, and never touch sim state.
function craftGeometry() {
  const nose = new THREE.ConeGeometry(0.75, 3.0, 4);
  nose.rotateX(Math.PI / 2);
  const wing = new THREE.BoxGeometry(3.0, 0.2, 1.25);
  wing.translate(0, 0, -0.65);
  const tail = new THREE.BoxGeometry(0.5, 0.5, 1.3);
  tail.translate(0, 0, -1.3);
  return mergeGeometries([nose, wing, tail], false);
}

export class SwarmView {
  constructor(scene) {
    this.scene = scene;
    this.count = 60;
    this.rng = mulberry32(0x5a1a3c);
    const geo = craftGeometry();
    const perTeam = this.count;
    this.meshes = [];
    for (let team = 0; team < 2; team++) {
      const material = new THREE.MeshStandardMaterial({
        color: team === 0 ? '#8fc4d6' : '#c99379',
        emissive: TEAM_COLOR[team],
        emissiveIntensity: 0.22,
        metalness: 0.35,
        roughness: 0.5,
        flatShading: true,
      });
      const mesh = new THREE.InstancedMesh(geo, material, perTeam);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      const color = new THREE.Color();
      for (let i = 0; i < perTeam; i++) {
        const shade = 0.68 + this.rng() * 0.5;
        color.set(TEAM_COLOR[team]).lerp(new THREE.Color(team === 0 ? '#cfe7ee' : '#e3bfa8'), this.rng() * 0.55).multiplyScalar(shade);
        mesh.setColorAt(i, color);
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      scene.add(mesh);
      this.meshes.push(mesh);
    }
    this.items = [];
    for (let team = 0; team < 2; team++) {
      const teamItems = [];
      for (let i = 0; i < perTeam; i++) {
        let anchorClass;
        let anchorIndex;
        if (i < 24) {
          anchorClass = 'sovereign'; anchorIndex = i % 4; // 6 escorts around each Sovereign
        } else if (i < 48) {
          anchorClass = 'bulwark'; anchorIndex = (i - 24) % 8; // 3 around each Bulwark
        } else {
          anchorClass = 'lancer'; anchorIndex = (i - 48) % 12; // 1 around each Lancer
        }
        const angle = (i / perTeam) * Math.PI * 2 + this.rng() * 1.6;
        teamItems.push({
          anchorClass,
          anchorIndex,
          angle,
          orbitSpeed: (this.rng() > 0.5 ? 1 : -1) * (0.025 + this.rng() * 0.05),
          radiusX: 46 + this.rng() * 115,
          radiusZ: 36 + this.rng() * 92,
          altitude: -46 + this.rng() * 94,
          bob: this.rng() * Math.PI * 2,
          scale: 0.72 + this.rng() * 0.55,
          yaw: (this.rng() - 0.5) * 0.5,
          pitch: (this.rng() - 0.5) * 0.22,
        });
      }
      this.items.push(teamItems);
    }
    this.dummy = new THREE.Object3D();
  }

  sync(sim, time) {
    const dummy = this.dummy;
    for (let team = 0; team < 2; team++) {
      const mesh = this.meshes[team];
      const teamItems = this.items[team];
      for (let i = 0; i < teamItems.length; i++) {
        const item = teamItems[i];
        let anchor = null;
        let count = 0;
        for (const ship of sim.ships) {
          if (ship.team !== team || !ship.alive || ship.warp > 0 || ship.classKey !== item.anchorClass) continue;
          if (count === item.anchorIndex) { anchor = ship; break; }
          count++;
        }
        if (!anchor) anchor = sim.ships.find((ship) => ship.team === team && ship.alive && ship.warp === 0 && ship.classKey === item.anchorClass) || null;
        if (!anchor) {
          dummy.position.set(0, -9999, 0);
          dummy.scale.setScalar(0.001);
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
          continue;
        }
        const a = item.angle + time * item.orbitSpeed;
        const rx = Math.max(item.radiusX, anchor.radius + 38);
        const rz = Math.max(item.radiusZ, anchor.radius + 30);
        const x = anchor.x + Math.cos(a) * rx;
        const z = anchor.z + Math.sin(a) * rz;
        const y = item.altitude + Math.sin(time * 0.5 + item.bob) * 5;
        dummy.position.set(x, y, z);
        dummy.rotation.set(item.pitch, anchor.heading + item.yaw, Math.sin(a) * 0.16);
        dummy.scale.set(item.scale * 2.35, item.scale * 1.75, item.scale * 4.7);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
