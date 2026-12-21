// Voidfront 3D — deterministic open-space fleet engagement simulation.
// Pure data + fixed-step logic. No DOM, Three.js, wall-clock or Math.random.

export const VISUAL_SCALE = 14;
export const SPACE_RADIUS = 6400;
export const MAX_SHIP_RADIUS = 5800;
export const WARP_GATE_X = 1200;
export const TEAM_NAMES = ['AEGIS', 'CRIMSON'];
export const TEAM_COLOR = ['#62e9ff', '#ff9469'];
export const TEAM_SOFT = ['#1b6f86', '#8a422b'];
// Home-system warp entries sit far outside the battle volume; ships cross the
// flank gate at ±WARP_GATE_X before fanning into their formation.
export const WARP_ENTRY = [
  { x: -5200, z: -40 },
  { x: 5200, z: 40 },
];
export const REINFORCE_ENTRY = [
  { x: -5000, z: -40 },
  { x: 5000, z: 40 },
];

export const SHIP_CLASSES = {
  lancer: {
    key: 'lancer',
    name: 'Lancer',
    role: 'Frigate',
    maxHp: 380,
    speed: 52,
    accel: 7.0,
    turnRate: 1.6,
    radius: 46,
    range: 1000,
    optimal: 800,
    strafe: 0.5,
    damage: 7,
    fireInterval: 0.36,
    projectileSpeed: 480,
    projectileLife: 3.2,
    muzzle: 56,
    height: 4.4,
    barWidth: 7.2,
    weapon: 'Pulse Repeater',
    weaponKind: 'pulse',
    tagline: 'Fast flanker · twin long-range pulse cannons',
  },
  bulwark: {
    key: 'bulwark',
    name: 'Bulwark',
    role: 'Cruiser',
    maxHp: 1100,
    speed: 34,
    accel: 4.2,
    turnRate: 0.85,
    radius: 58,
    range: 1400,
    optimal: 1120,
    strafe: 0.32,
    damage: 20,
    fireInterval: 1.15,
    projectileSpeed: 300,
    projectileLife: 5.4,
    muzzle: 85,
    height: 6.6,
    barWidth: 9.2,
    weapon: 'Plasma Battery',
    weaponKind: 'plasma',
    tagline: 'Line ship · long-range heavy plasma battery',
  },
  sovereign: {
    key: 'sovereign',
    name: 'Sovereign',
    role: 'Dreadnought',
    maxHp: 2600,
    speed: 26,
    accel: 2.8,
    turnRate: 0.42,
    radius: 105,
    range: 1900,
    optimal: 1520,
    strafe: 0.12,
    damage: 48,
    fireInterval: 3.4,
    projectileSpeed: 0,
    projectileLife: 0,
    muzzle: 120,
    height: 9.6,
    barWidth: 12.4,
    weapon: 'Spinal Lance',
    weaponKind: 'lance',
    instantBeam: true,
    tagline: 'Capital ship · trans-system spinal lance',
  },
};

const P_SOVEREIGN = ['Aegis Crown', 'Aegis Dawn', 'Aegis Light', 'Aegis Hope', 'Aegis Verge'];
const P_BULWARK = ['Halo', 'Bastion', 'Vigil', 'Rampart', 'Aegis Wall', 'Warden', 'Aegis Guard', 'Sentinel', 'Solaris', 'Vanguard'];
const P_LANCER = [
  'Aster', 'Kestrel', 'Lumen', 'Pike', 'Vesper', 'Wren', 'Corvid', 'Talon', 'Lyra', 'Orion',
  'Mica', 'Flint', 'Echo', 'Nova', 'Drift', 'Quill', 'Saber', 'Spire', 'Gale', 'Rune',
  'Aurora', 'Comet', 'Dagger', 'Fathom', 'Glimmer',
];
const E_SOVEREIGN = ['Crimson Regent', 'Crimson Dusk', 'Crimson Throne', 'Crimson Pyre', 'Crimson Herald'];
const E_BULWARK = ['Ember', 'Maw', 'Ruin', 'Cinder', 'Blight', 'Fang', 'Scourge', 'Kiln', 'Carrion', 'Torment'];
const E_LANCER = [
  'Vex', 'Rook', 'Scar', 'Wasp', 'Shard', 'Dire', 'Gloam', 'Rime', 'Hex', 'Ash',
  'Bane', 'Sable', 'Lash', 'Mord', 'Nettle', 'Onyx', 'Plume', 'Quarrel', 'Rend', 'Slag',
  'Thorn', 'Umbra', 'Viper', 'Wraith', 'Zeal',
];
const SOVEREIGN_Z = [-440, -220, 0, 220, 440];
const BULWARK_Z = [-555, -444, -333, -222, -111, 0, 111, 222, 333, 444];
const LANCER_A_Z = [-400, -300, -200, -100, 0, 100, 200, 300, 400];
const LANCER_B_Z = [-350, -250, -150, -50, 50, 150, 250, 350];
const LANCER_C_Z = [-400, -300, -200, -100, 0, 100, 200, 300];
const SOVEREIGN_X = -820;
const BULWARK_X = -650;
const LANCER_A_X = -540;
const LANCER_B_X = -450;
const LANCER_C_X = -360;

export const FLEET_ROSTER = [
  ...SOVEREIGN_Z.map((z, i) => ({ classKey: 'sovereign', name: P_SOVEREIGN[i], x: SOVEREIGN_X, z })),
  ...BULWARK_Z.map((z, i) => ({ classKey: 'bulwark', name: P_BULWARK[i], x: BULWARK_X, z })),
  ...LANCER_A_Z.map((z, i) => ({ classKey: 'lancer', name: P_LANCER[i], x: LANCER_A_X, z })),
  ...LANCER_B_Z.map((z, i) => ({ classKey: 'lancer', name: P_LANCER[i + LANCER_A_Z.length], x: LANCER_B_X, z })),
  ...LANCER_C_Z.map((z, i) => ({ classKey: 'lancer', name: P_LANCER[i + LANCER_A_Z.length + LANCER_B_Z.length], x: LANCER_C_X, z })),
];

export const ENEMY_NAMES = [...E_SOVEREIGN, ...E_BULWARK, ...E_LANCER];

export const RESERVE_WAVE_SIZE = 8;
export const RESERVE_WAVES = 5;
const RESERVE_Z = [-385, -275, -165, -55, 55, 165, 275, 385];
const RESERVE_CLASSES = ['lancer', 'lancer', 'bulwark', 'sovereign', 'bulwark', 'lancer', 'lancer', 'lancer'];

export function mulberry32(seed) {
  let t = seed >>> 0;
  return function random() {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const TAU = Math.PI * 2;

export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60).toString().padStart(2, '0');
  const sec = (total % 60).toString().padStart(2, '0');
  return `${m}:${sec}`;
}

export function wrapAngle(a) {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

function clampToSpace(x, z, limit = MAX_SHIP_RADIUS) {
  const d = Math.hypot(x, z);
  if (d <= limit) return [x, z];
  return [(x / d) * limit, (z / d) * limit];
}

export class Simulation {
  constructor(seed = 20261220) {
    this.seed = seed >>> 0;
    this.rng = mulberry32(this.seed);
    this.time = 0;
    this.nextId = 1;
    this.ships = [];
    this.projectiles = [];
    this.events = [];
    this.outcome = null;
    this.stats = {
      shotsFired: 0,
      shotsHit: 0,
      damage: [0, 0],
      kills: [0, 0],
      losses: [0, 0],
      initial: [0, 0],
      reinforcements: [0, 0],
    };
    this.wavesSent = [0, 0];
    this.waveThresholds = [33, 26, 19, 12, 6];
    this.spawnFleets();
  }

  spawnFleets() {
    FLEET_ROSTER.forEach((row, index) => {
      this.addShip(0, row.classKey, row.name, row.x, row.z, Math.PI / 2, index);
    });
    FLEET_ROSTER.forEach((row, index) => {
      this.addShip(1, row.classKey, ENEMY_NAMES[index], -row.x, -row.z, -Math.PI / 2, index);
    });
    this.stats.initial = [this.aliveCount(0), this.aliveCount(1)];
  }

  addShip(team, classKey, name, x, z, heading, slot, warpDelay = 0, reinforcement = false) {
    const cls = SHIP_CLASSES[classKey];
    const id = this.nextId++;
    const warpBase = classKey === 'sovereign' ? 5.4 : classKey === 'bulwark' ? 4.8 : 4.2;
    const warp = warpBase + (slot % 8) * 0.06 + warpDelay + (team === 1 ? 0.15 : 0) + (reinforcement ? 0.9 : 0);
    const entry = reinforcement ? REINFORCE_ENTRY[team] : WARP_ENTRY[team];
    const side = team === 0 ? -1 : 1;
    const h1 = ((id * 2654435761) >>> 0) / 4294967296;
    const h2 = ((id * 2246822519) >>> 0) / 4294967296;
    const spawnX = entry.x + side * (reinforcement ? 20 + h1 * 90 : 20 + h1 * 110);
    const spawnZ = entry.z + (h2 * 2 - 1) * (reinforcement ? 150 : 220);
    const fx = x + (h1 - 0.5) * (reinforcement ? 26 : 16);
    const fz = z + (h2 - 0.5) * (reinforcement ? 14 : 8);
    const gateX = side * WARP_GATE_X;
    const gateZ = -20 + (h1 - 0.5) * 60;
    const startHeading = Math.atan2(gateX - spawnX, gateZ - spawnZ);
    const ship = {
      id,
      team,
      slot,
      classKey,
      name,
      x: spawnX,
      z: spawnZ,
      vx: 0,
      vz: 0,
      heading: startHeading,
      landHeading: heading,
      formationX: fx,
      formationZ: fz,
      spawnX,
      spawnZ,
      gateX,
      gateZ,
      angularVel: 0,
      hp: cls.maxHp,
      maxHp: cls.maxHp,
      radius: cls.radius,
      alive: true,
      targetId: null,
      focusId: null,
      order: null,
      warp,
      warpTotal: warp,
      arrived: false,
      reinforcement,
      cooldown: 0.35 + slot * 0.03 + (team === 1 ? 0.15 : 0) + (reinforcement ? 0.25 : 0),
      hitFlash: 0,
      lastHitBy: null,
      kills: 0,
      damageDealt: 0,
      deathTime: null,
    };
    this.ships.push(ship);
    this.events.push({
      type: 'warpStart',
      id,
      team,
      classKey,
      x: fx,
      z: fz,
      spawnX,
      spawnZ,
      warp,
      reinforcement,
    });
    return ship;
  }

  spawnReinforcementWave(team) {
    const waveIndex = this.wavesSent[team];
    if (waveIndex >= RESERVE_WAVES) return 0;
    const side = team === 0 ? -1 : 1;
    const baseX = side * (1000 + (waveIndex % 2) * 38);
    const heading = team === 0 ? Math.PI / 2 : -Math.PI / 2;
    const label = team === 0 ? 'Aegis' : 'Crimson';
    RESERVE_CLASSES.forEach((classKey, i) => {
      const z = RESERVE_Z[i] + (team === 0 ? -55 : 55) + (waveIndex % 2 ? 36 : -26) * (i % 2 ? 1 : -1);
      const x = baseX + (i % 2 ? -side * 34 : 0);
      this.addShip(team, classKey, `${label} Reserve ${waveIndex + 1}-${i + 1}`, x, z, heading, i, 0.2 + i * 0.09, true);
    });
    this.stats.initial[team] += RESERVE_CLASSES.length;
    this.stats.reinforcements[team] += RESERVE_CLASSES.length;
    this.wavesSent[team]++;
    this.events.push({ type: 'reinforce', team, wave: waveIndex + 1, count: RESERVE_CLASSES.length });
    return RESERVE_CLASSES.length;
  }

  checkReinforcements() {
    for (const team of [0, 1]) {
      const alive = this.aliveCount(team);
      while (alive > 0 && this.wavesSent[team] < RESERVE_WAVES && alive <= this.waveThresholds[this.wavesSent[team]]) {
        this.spawnReinforcementWave(team);
        break;
      }
    }
  }

  shipById(id) {
    return this.ships.find((ship) => ship.id === id) || null;
  }

  aliveCount(team) {
    let count = 0;
    for (const ship of this.ships) if (ship.alive && ship.team === team) count++;
    return count;
  }

  aliveShips(team) {
    return this.ships.filter((ship) => ship.alive && (team === undefined || ship.team === team));
  }

  nearestEnemy(ship) {
    let best = null;
    let bestD2 = Infinity;
    for (const other of this.ships) {
      if (!other.alive || other.warp > 0 || other.team === ship.team) continue;
      const dx = other.x - ship.x;
      const dz = other.z - ship.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = other;
      }
    }
    return best;
  }

  drainEvents() {
    const events = this.events;
    this.events = [];
    return events;
  }

  commandMove(ids, x, z) {
    const selected = this.ships.filter((ship) => ship.alive && ship.team === 0 && ids.includes(ship.id));
    if (!selected.length) return false;
    const count = selected.length;
    const cols = Math.ceil(Math.sqrt(count));
    const rows = Math.ceil(count / cols);
    const maxR = Math.max(...selected.map((ship) => ship.radius));
    const spacing = maxR * 1.55 + 8;
    const anchor = clampToSpace(x, z, MAX_SHIP_RADIUS - maxR);
    selected.forEach((ship, index) => {
      const col = index % cols;
      const row = Math.floor(index / cols);
      const ox = (col - (cols - 1) / 2) * spacing;
      const oz = (row - (rows - 1) / 2) * spacing;
      const [tx, tz] = clampToSpace(anchor[0] + ox, anchor[1] + oz, MAX_SHIP_RADIUS);
      ship.order = { x: tx, z: tz };
      ship.focusId = null;
    });
    this.events.push({ type: 'command', x: anchor[0], z: anchor[1], team: 0, count });
    return true;
  }

  commandFocus(ids, targetId) {
    const target = this.shipById(targetId);
    if (!target || !target.alive || target.team === 0) return false;
    const selected = this.ships.filter((ship) => ship.alive && ship.team === 0 && ids.includes(ship.id));
    if (!selected.length) return false;
    for (const ship of selected) {
      ship.focusId = target.id;
      ship.order = null;
    }
    this.events.push({ type: 'focus', targetId: target.id, x: target.x, z: target.z, team: 0, count: selected.length });
    return true;
  }

  clearOrders(ids) {
    for (const ship of this.ships) {
      if (ids.includes(ship.id)) {
        ship.order = null;
        ship.focusId = null;
      }
    }
  }

  step(dt = 1 / 60) {
    if (this.outcome) return this.outcome;
    dt = clamp(dt, 0, 0.05);
    this.time += dt;

    // 1. Target acquisition and cooldown clocks.
    for (const ship of this.ships) {
      if (!ship.alive) continue;
      if (ship.warp > 0) {
        ship.warp = Math.max(0, ship.warp - dt);
        const progress = 1 - ship.warp / ship.warpTotal;
        const u = progress * progress * (3 - 2 * progress);
        // Quadratic warp corridor: off-screen home entry -> visible flank gate -> formation.
        const a = (1 - u) * (1 - u);
        const b = 2 * (1 - u) * u;
        const c = u * u;
        ship.x = a * ship.spawnX + b * ship.gateX + c * ship.formationX;
        ship.z = a * ship.spawnZ + b * ship.gateZ + c * ship.formationZ;
        const ndx = 2 * (1 - u) * (ship.gateX - ship.spawnX) + 2 * u * (ship.formationX - ship.gateX);
        const ndz = 2 * (1 - u) * (ship.gateZ - ship.spawnZ) + 2 * u * (ship.formationZ - ship.gateZ);
        ship.heading = Math.hypot(ndx, ndz) > 1 ? Math.atan2(ndx, ndz) : ship.landHeading;
        const [wx, wz] = clampToSpace(ship.x, ship.z, MAX_SHIP_RADIUS);
        ship.x = wx;
        ship.z = wz;
        if (ship.warp === 0) {
          ship.x = ship.formationX;
          ship.z = ship.formationZ;
          ship.heading = ship.landHeading;
          ship.arrived = true;
          this.events.push({
            type: 'warpArrive',
            id: ship.id,
            team: ship.team,
            classKey: ship.classKey,
            x: ship.x,
            z: ship.z,
            reinforcement: ship.reinforcement,
          });
        }
        continue;
      }
      ship.arrived = true;
      ship.cooldown -= dt;
      ship.hitFlash = Math.max(0, ship.hitFlash - dt);
      let target = ship.focusId ? this.shipById(ship.focusId) : null;
      if (target && target.warp > 0) {
        target = null;
      } else if (!target || !target.alive || target.team === ship.team) {
        if (ship.focusId) ship.focusId = null;
        target = this.nearestEnemy(ship);
      }
      ship.targetId = target ? target.id : null;
      this.moveShip(ship, target, dt);
    }

    // 2. Keep ships from overlapping in the engagement volume.
    this.separateShips();

    // 3. Weapons.
    for (const ship of this.ships) {
      if (!ship.alive || ship.cooldown > 0 || !ship.targetId) continue;
      const target = this.shipById(ship.targetId);
      if (!target || !target.alive) continue;
      this.tryFire(ship, target);
    }

    // 4. Projectile travel and impacts.
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.age += dt;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      const target = this.shipById(p.targetId);
      const hitRadius = target ? target.radius * 0.76 + (p.kind === 'plasma' ? 16.0 : 4.0) : 0;
      const hit = target && target.alive && Math.hypot(p.x - target.x, p.z - target.z) <= hitRadius;
      if (hit) {
        const source = this.shipById(p.sourceId);
        this.projectiles.splice(i, 1);
        this.stats.shotsHit++;
        this.applyDamage(target, p.damage, source, p.kind);
      } else if (p.age >= p.life || Math.hypot(p.x, p.z) > SPACE_RADIUS + 80) {
        this.projectiles.splice(i, 1);
      }
    }

    // 5. Reserve waves warp in as fleets take losses; then check outcome.
    this.checkReinforcements();
    const left0 = this.aliveCount(0);
    const left1 = this.aliveCount(1);
    if (left0 === 0 || left1 === 0) {
      const result = left1 === 0 && left0 > 0 ? 'victory' : left0 === 0 && left1 > 0 ? 'defeat' : 'draw';
      this.outcome = { result, time: this.time };
      this.events.push({ type: 'outcome', result, time: this.time });
    }
    return this.outcome;
  }

  moveShip(ship, target, dt) {
    const cls = SHIP_CLASSES[ship.classKey];
    let dirX = 0;
    let dirZ = 0;
    let desiredSpeed = 0;

    if (ship.order) {
      const dx = ship.order.x - ship.x;
      const dz = ship.order.z - ship.z;
      const d = Math.hypot(dx, dz);
      if (d <= 10) {
        ship.order = null;
      } else {
        dirX = dx / d;
        dirZ = dz / d;
        desiredSpeed = cls.speed * (d < 36 ? 0.55 : 1);
      }
    }

    if (!ship.order && target) {
      const dx = target.x - ship.x;
      const dz = target.z - ship.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d > cls.range * 0.8) {
        dirX = dx / d;
        dirZ = dz / d;
        desiredSpeed = cls.speed;
      } else if (d < cls.range * 0.48) {
        dirX = -dx / d;
        dirZ = -dz / d;
        desiredSpeed = cls.speed * 0.55;
      } else {
        const sign = ship.id % 2 ? 1 : -1;
        dirX = (-dz / d) * sign;
        dirZ = (dx / d) * sign;
        desiredSpeed = cls.speed * cls.strafe;
      }
    }

    const blend = Math.min(1, cls.accel * dt);
    ship.vx += (dirX * desiredSpeed - ship.vx) * blend;
    ship.vz += (dirZ * desiredSpeed - ship.vz) * blend;

    ship.x += ship.vx * dt;
    ship.z += ship.vz * dt;
    const [cx, cz] = clampToSpace(ship.x, ship.z, MAX_SHIP_RADIUS);
    if (cx !== ship.x || cz !== ship.z) {
      ship.x = cx;
      ship.z = cz;
    }

    const speed = Math.hypot(ship.vx, ship.vz);
    let faceX;
    let faceZ;
    if (speed > 1.6) {
      faceX = ship.vx;
      faceZ = ship.vz;
    } else if (target) {
      faceX = target.x - ship.x;
      faceZ = target.z - ship.z;
    } else {
      faceX = Math.sin(ship.heading);
      faceZ = Math.cos(ship.heading);
    }
    const desiredHeading = Math.atan2(faceX, faceZ);
    const delta = wrapAngle(desiredHeading - ship.heading);
    const maxTurn = cls.turnRate * dt;
    const turn = clamp(delta, -maxTurn, maxTurn);
    ship.heading = wrapAngle(ship.heading + turn);
    const targetAngular = turn / Math.max(dt, 1e-4);
    ship.angularVel += (targetAngular - ship.angularVel) * Math.min(1, 8 * dt);
  }

  separateShips() {
    for (let i = 0; i < this.ships.length; i++) {
      const a = this.ships[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < this.ships.length; j++) {
        const b = this.ships[j];
        if (!b.alive || b.warp > 0) continue;
        let dx = b.x - a.x;
        let dz = b.z - a.z;
        const minD = a.radius + b.radius + 4.5;
        const d2 = dx * dx + dz * dz;
        if (d2 >= minD * minD) continue;
        let d = Math.sqrt(d2);
        if (d < 0.0001) {
          dx = (a.id % 2 ? 1 : -1) * 0.1;
          dz = (b.id % 2 ? 1 : -1) * 0.1;
          d = 0.1414;
        }
        const overlap = (minD - d) * 0.5;
        const nx = dx / d;
        const nz = dz / d;
        a.x -= nx * overlap;
        a.z -= nz * overlap;
        b.x += nx * overlap;
        b.z += nz * overlap;
        [a.x, a.z] = clampToSpace(a.x, a.z, MAX_SHIP_RADIUS);
        [b.x, b.z] = clampToSpace(b.x, b.z, MAX_SHIP_RADIUS);
      }
    }
  }

  tryFire(ship, target) {
    if (ship.warp > 0 || target.warp > 0) return;
    const cls = SHIP_CLASSES[ship.classKey];
    const dx = target.x - ship.x;
    const dz = target.z - ship.z;
    const dist = Math.hypot(dx, dz);
    if (dist > cls.range + target.radius * 0.35) return;

    const heading = ship.heading;
    const muzzleX = ship.x + Math.sin(heading) * cls.muzzle;
    const muzzleZ = ship.z + Math.cos(heading) * cls.muzzle;

    this.stats.shotsFired++;
    ship.cooldown = cls.fireInterval * (0.9 + this.rng() * 0.2);

    if (cls.instantBeam) {
      const damage = cls.damage * (0.9 + this.rng() * 0.2);
      this.events.push({
        type: 'beam',
        team: ship.team,
        sourceId: ship.id,
        targetId: target.id,
        x1: muzzleX,
        z1: muzzleZ,
        x2: target.x,
        z2: target.z,
      });
      this.stats.shotsHit++;
      this.applyDamage(target, damage, ship, 'lance');
      return;
    }

    const speed = cls.projectileSpeed;
    const lead = (dist / speed) * 0.72;
    const tx = target.x + target.vx * lead;
    const tz = target.z + target.vz * lead;
    let adx = tx - muzzleX;
    let adz = tz - muzzleZ;
    const al = Math.hypot(adx, adz) || 1;
    adx /= al;
    adz /= al;

    this.projectiles.push({
      id: this.nextId++,
      team: ship.team,
      sourceId: ship.id,
      targetId: target.id,
      classKey: ship.classKey,
      kind: cls.weaponKind,
      x: muzzleX,
      z: muzzleZ,
      vx: adx * speed,
      vz: adz * speed,
      damage: cls.damage * (0.9 + this.rng() * 0.2),
      age: 0,
      life: cls.projectileLife,
    });
    this.events.push({
      type: 'fire',
      team: ship.team,
      sourceId: ship.id,
      targetId: target.id,
      classKey: ship.classKey,
      kind: cls.weaponKind,
      x: muzzleX,
      z: muzzleZ,
      vx: adx,
      vz: adz,
    });
  }

  applyDamage(target, amount, source, kind = 'pulse') {
    if (!target.alive) return;
    const real = Math.min(target.hp, Math.max(0, amount));
    target.hp = Math.max(0, target.hp - amount);
    target.hitFlash = 0.16;
    target.lastHitBy = source ? source.id : null;
    if (source) {
      source.damageDealt += real;
      this.stats.damage[source.team] += real;
    }
    this.events.push({
      type: 'hit',
      x: target.x,
      z: target.z,
      team: source ? source.team : 0,
      targetId: target.id,
      amount: real,
      kind,
    });
    if (target.hp <= 0) {
      target.alive = false;
      target.deathTime = this.time;
      this.stats.losses[target.team]++;
      if (source) {
        source.kills++;
        this.stats.kills[source.team]++;
      }
      this.events.push({
        type: 'death',
        id: target.id,
        team: target.team,
        classKey: target.classKey,
        name: target.name,
        x: target.x,
        z: target.z,
        heading: target.heading,
      });
    }
  }

  snapshot() {
    return JSON.stringify({
      time: +this.time.toFixed(6),
      outcome: this.outcome ? { result: this.outcome.result, time: +this.outcome.time.toFixed(6) } : null,
      ships: this.ships.map((s) => ({
        id: s.id,
        team: s.team,
        classKey: s.classKey,
        x: +s.x.toFixed(4),
        z: +s.z.toFixed(4),
        vx: +s.vx.toFixed(4),
        vz: +s.vz.toFixed(4),
        heading: +s.heading.toFixed(4),
        hp: +s.hp.toFixed(3),
        alive: s.alive,
        warp: +s.warp.toFixed(3),
        targetId: s.targetId,
      })),
      projectiles: this.projectiles.map((p) => ({
        id: p.id,
        team: p.team,
        x: +p.x.toFixed(3),
        z: +p.z.toFixed(3),
        kind: p.kind,
      })),
      stats: {
        shotsFired: this.stats.shotsFired,
        shotsHit: this.stats.shotsHit,
        damage: this.stats.damage.map((v) => +v.toFixed(3)),
        losses: [...this.stats.losses],
      },
    });
  }
}
