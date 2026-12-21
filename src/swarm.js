import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TEAM_COLOR, mulberry32 } from './sim.js';

// Tiny non-simulated strike-craft escort clouds. Purely visual scale dressing:
// they never take damage, never appear as pick targets, and never touch sim state.
function craftGeometry() {
  const nose = new THREE.ConeGeometry(0.8, 3.4, 4);
  nose.rotateX(Math.PI / 2);
  const wing = new THREE.BoxGeometry(3.4, 0.2, 1.4);
  wing.translate(0, 0, -0.65);
  const tail = new THREE.BoxGeometry(0.55, 0.55, 1.5);
  tail.translate(0, 0, -1.45);
  const top = new THREE.BoxGeometry(0.4, 0.7, 1.1);
  top.translate(0, 0.45, -0.9);
  return mergeGeometries([nose, wing, tail, top], false);
}

export class SwarmView {
  constructor(scene) {
    this.scene = scene;
    this.count = 160;
    this.rng = mulberry32(0x5a1a7c);
    const geo = craftGeometry();
    const perTeam = this.count;
    this.meshes = [];
    for (let team = 0; team < 2; team++) {
      const material = new THREE.MeshStandardMaterial({
        color: team === 0 ? '#9dcbd9' : '#ca947a',
        emissive: TEAM_COLOR[team],
        emissiveIntensity: 0.18,
        metalness: 0.35,
        roughness: 0.52,
        flatShading: true,
      });
      const mesh = new THREE.InstancedMesh(geo, material, perTeam);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      const color = new THREE.Color();
      for (let i = 0; i < perTeam; i++) {
        const shade = 0.7 + this.rng() * 0.5;
        color
          .set(TEAM_COLOR[team])
          .lerp(new THREE.Color(team === 0 ? '#d4ebf1' : '#e7c3ad'), this.rng() * 0.55)
          .multiplyScalar(shade);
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
        let ordinal;
        if (i < 40) {
          anchorClass = 'sovereign';
          ordinal = i;
        } else if (i < 104) {
          anchorClass = 'bulwark';
          ordinal = i - 40;
        } else {
          anchorClass = 'lancer';
          ordinal = i - 104;
        }
        teamItems.push({
          anchorClass,
          ordinal,
          angle: (i / perTeam) * Math.PI * 2 + this.rng() * 2.2,
          orbitSpeed: (this.rng() > 0.5 ? 1 : -1) * (0.018 + this.rng() * 0.045),
          radiusX: 70 + this.rng() * 165,
          radiusZ: 50 + this.rng() * 125,
          altitude: -62 + this.rng() * 124,
          bob: this.rng() * Math.PI * 2,
          scale: 0.72 + this.rng() * 0.55,
          yaw: (this.rng() - 0.5) * 0.55,
          pitch: (this.rng() - 0.5) * 0.22,
          rollSpeed: (this.rng() - 0.5) * 0.6,
        });
      }
      this.items.push(teamItems);
    }
    this.dummy = new THREE.Object3D();
  }

  sync(sim, time) {
    const dummy = this.dummy;
    const fleets = [
      { sovereign: [], bulwark: [], lancer: [] },
      { sovereign: [], bulwark: [], lancer: [] },
    ];
    for (const ship of sim.ships) {
      if (!ship.alive || ship.warp > 0) continue;
      fleets[ship.team][ship.classKey].push(ship);
    }
    for (let team = 0; team < 2; team++) {
      const mesh = this.meshes[team];
      const teamItems = this.items[team];
      const fleet = fleets[team];
      for (let i = 0; i < teamItems.length; i++) {
        const item = teamItems[i];
        const list = fleet[item.anchorClass];
        const anchor = list.length ? list[item.ordinal % list.length] : null;
        if (!anchor) {
          dummy.position.set(0, -9999, 0);
          dummy.scale.setScalar(0.0001);
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
          continue;
        }
        const a = item.angle + time * item.orbitSpeed;
        const rx = Math.max(item.radiusX, anchor.radius + 55);
        const rz = Math.max(item.radiusZ, anchor.radius + 40);
        const x = anchor.x + Math.cos(a) * rx;
        const z = anchor.z + Math.sin(a) * rz * 1.35;
        const y = 6 + item.altitude + Math.sin(time * 0.5 + item.bob) * 6;
        dummy.position.set(x, y, z);
        dummy.rotation.set(
          item.pitch,
          anchor.heading + item.yaw + Math.sin(time * 0.7 + item.bob) * 0.15,
          Math.sin(time * item.rollSpeed + item.bob) * 0.22
        );
        dummy.scale.set(item.scale * 3.5, item.scale * 2.7, item.scale * 7.0);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
