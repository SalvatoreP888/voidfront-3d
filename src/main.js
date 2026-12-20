import './style.css';
import { Simulation, SHIP_CLASSES, SPACE_RADIUS } from './sim.js';
import { Stage } from './stage.js';
import { FleetView } from './fleetView.js';
import { Effects } from './effects.js';
import { Hud } from './hud.js';
import { SwarmView } from './swarm.js';
import {
  SYSTEMS,
  WAR_STORAGE_KEY,
  createWarState,
  hydrateWarState,
  serializeWarState,
  resetWarState,
  applyBattleResult,
  warSummary,
  frontLine,
} from './war.js';
import { WarMapUI } from './warUi.js';

const canvas = document.getElementById('stage');
const stage = new Stage(canvas);
const effects = new Effects(stage.scene);
const fleetView = new FleetView(stage.scene, stage.camera);
const swarm = new SwarmView(stage.scene);

function loadWar() {
  try {
    const raw = localStorage.getItem(WAR_STORAGE_KEY);
    return raw ? hydrateWarState(raw) : createWarState();
  } catch {
    return createWarState();
  }
}
let war = loadWar();
let baseSeed = 0x5eed;
let sim = new Simulation(baseSeed);
const state = {
  mode: 'theater',
  systemId: null,
  paused: false,
  speed: 1,
  selectedIds: new Set(),
  inspectedId: null,
  hoverId: null,
  outcomeShown: false,
  ready: false,
  initialised: false,
};
function systemById(id) {
  return SYSTEMS.find((system) => system.id === id) || null;
}
function persistWar() {
  try {
    localStorage.setItem(WAR_STORAGE_KEY, serializeWarState(war));
  } catch {
    // Storage may be unavailable in private contexts; the war still lives in memory.
  }
}
const keys = new Set();
let pointerDown = null;

const hud = new Hud({
  onPause: () => togglePause(),
  onSpeed: () => {
    state.speed = state.speed === 1 ? 2 : 1;
    updateDebug();
  },
  onRestart: () => restart(),
  onSelectAll: () => selectAll(),
  onWarMap: () => returnToTheater(),
});

const warMapUI = new WarMapUI({
  onDeploy: (systemId) => startBattle(systemId),
  onReset: () => resetWar(),
});

function updateDebug() {
  if (!window.__VF3D) return;
  window.__VF3D.state.paused = state.paused;
  window.__VF3D.state.speed = state.speed;
}

function syncViewsFirstFrame() {
  fleetView.sync(sim, [], 0, sim.time, state.selectedIds, state.inspectedId, state.hoverId);
}

function bindSimulation(nextSim) {
  sim = nextSim;
  state.selectedIds.clear();
  state.inspectedId = null;
  state.hoverId = null;
  state.paused = false;
  state.speed = 1;
  state.outcomeShown = false;
  effects.clear();
  fleetView.reset();
  hud.hideOutcome();
  hud._last = {};
  const events = sim.drainEvents();
  for (const evt of events) {
    effects.handleEvent(evt);
    fleetView.handleEvent(evt);
  }
  if (state.mode === 'battle' && sim.ships.some((s) => s.warp > 0)) effects.openWarpRifts(4.3);
  fleetView.sync(sim, [], 0, sim.time, state.selectedIds, state.inspectedId, state.hoverId);
  swarm.sync(sim, sim.time);
  hud.update(sim, {
    selectedIds: state.selectedIds,
    inspectedId: state.inspectedId,
    paused: state.paused,
    speed: state.speed,
    system: systemById(state.systemId),
  });
  updateDebug();
}

function setBattleWorldVisible(visible) {
  for (const root of [fleetView.root, fleetView.markerRoot, fleetView.healthRoot, fleetView.projectileRoot, effects.group]) {
    root.visible = visible;
  }
  for (const mesh of swarm.meshes) mesh.visible = visible;
}

function refreshWarUI() {
  if (typeof stage.setTheaterOwnership === 'function') stage.setTheaterOwnership(war);
  if (typeof warMapUI !== 'undefined') warMapUI.render(war);
}

function startBattle(systemId) {
  const system = systemById(systemId);
  if (!system) return;
  state.mode = 'battle';
  state.systemId = systemId;
  state.outcomeShown = false;
  document.body.dataset.mode = 'battle';
  stage.enterBattle(systemId);
  setBattleWorldVisible(true);
  const seed = baseSeed;
  baseSeed = (baseSeed + 1) >>> 0;
  bindSimulation(new Simulation(seed));
  hud.notify('WARPING IN', `${system.name} · both fleets arriving`);
  updateDebug();
}

function returnToTheater() {
  state.mode = 'theater';
  state.systemId = null;
  state.outcomeShown = false;
  state.paused = false;
  state.selectedIds.clear();
  state.inspectedId = null;
  state.hoverId = null;
  document.body.dataset.mode = 'theater';
  hud.hideOutcome();
  hud.dismissToast();
  effects.clear();
  stage.setMode('theater');
  setBattleWorldVisible(false);
  refreshWarUI();
  updateDebug();
}

function resetWar() {
  war = resetWarState();
  persistWar();
  refreshWarUI();
  if (state.mode === 'theater') stage.setTheaterOwnership(war);
  updateDebug();
}

function resolveCampaign() {
  const system = systemById(state.systemId);
  const result = sim.outcome?.result === 'victory' ? 'victory' : sim.outcome?.result === 'defeat' ? 'defeat' : 'draw';
  const resultInfo = applyBattleResult(war, state.systemId, result);
  persistWar();
  refreshWarUI();
  const nextId = frontLine(war);
  const next = nextId ? systemById(nextId) : null;
  return {
    systemName: system ? system.name : state.systemId,
    result,
    resultInfo,
    summary: resultInfo.summary,
    nextFrontName: next ? next.name : null,
  };
}

function showOutcomeIfNeeded() {
  if (!sim.outcome || state.outcomeShown || state.mode !== 'battle') return;
  state.outcomeShown = true;
  const campaign = resolveCampaign();
  hud.showOutcome(sim, campaign);
}

function restart() {
  if (state.mode !== 'battle') return;
  const seed = baseSeed;
  baseSeed = (baseSeed + 1) >>> 0;
  bindSimulation(new Simulation(seed));
  stage.cancelIntro();
}

function togglePause() {
  if (state.mode !== 'battle' || sim.outcome) return;
  state.paused = !state.paused;
  updateDebug();
}

function selectAll() {
  if (state.mode !== 'battle' || sim.outcome) return;
  state.selectedIds = new Set(sim.aliveShips(0).map((ship) => ship.id));
  state.inspectedId = null;
  hud.dismissToast();
  flashAllButton();
}

function flashAllButton() {
  const btn = document.getElementById('allBtn');
  btn.classList.add('active');
  setTimeout(() => btn.classList.remove('active'), 220);
}

function pickShipAt(clientX, clientY) {
  const hits = stage.raycastObjects(clientX, clientY, fleetView.pickTargets);
  for (const hit of hits) {
    const id = hit.object.userData.shipId;
    const ship = sim.shipById(id);
    if (ship && ship.alive) {
      const view = fleetView.shipViews.get(id);
      if (view && view.model.visible) return ship;
    }
  }
  return null;
}

function pruneSelection() {
  let changed = false;
  for (const id of [...state.selectedIds]) {
    const ship = sim.shipById(id);
    if (!ship || !ship.alive) {
      state.selectedIds.delete(id);
      changed = true;
    }
  }
  if (state.inspectedId) {
    const ship = sim.shipById(state.inspectedId);
    if (!ship || !ship.alive) {
      state.inspectedId = null;
      changed = true;
    }
  }
  if (state.hoverId) {
    const ship = sim.shipById(state.hoverId);
    if (!ship || !ship.alive) {
      state.hoverId = null;
      changed = true;
    }
  }
  return changed;
}

function handleSelect(event) {
  if (state.mode !== 'battle' || sim.outcome) return;
  const ship = pickShipAt(event.clientX, event.clientY);
  const additive = event.shiftKey || event.ctrlKey || event.metaKey;
  if (ship && ship.team === 0) {
    state.inspectedId = null;
    if (additive) {
      if (state.selectedIds.has(ship.id)) state.selectedIds.delete(ship.id);
      else state.selectedIds.add(ship.id);
    } else {
      state.selectedIds = new Set([ship.id]);
    }
  } else if (ship) {
    state.inspectedId = ship.id;
    if (!additive) state.selectedIds.clear();
  } else if (!additive) {
    state.selectedIds.clear();
    state.inspectedId = null;
  }
  hud.dismissToast();
}

function handleCommand(event) {
  if (state.mode !== 'battle' || sim.outcome) return;
  let selected = [...state.selectedIds].filter((id) => {
    const ship = sim.shipById(id);
    return ship && ship.alive;
  });
  if (!selected.length) {
    selected = sim.aliveShips(0).map((ship) => ship.id);
    state.selectedIds = new Set(selected);
  }
  const ship = pickShipAt(event.clientX, event.clientY);
  if (ship && ship.team === 1) {
    if (sim.commandFocus(selected, ship.id)) {
      const cls = SHIP_CLASSES[ship.classKey];
      hud.notify('FOCUS FIRE', `${ship.name} · ${cls.role}`);
    }
  } else {
    const point = stage.raycastPlane(event.clientX, event.clientY);
    if (!point) return;
    if (Math.hypot(point.x, point.z) > SPACE_RADIUS) return;
    if (sim.commandMove(selected, point.x, point.z)) {
      hud.notify('MOVE ORDER', `${selected.length} ship${selected.length === 1 ? '' : 's'}`);
    }
  }
  const events = sim.drainEvents();
  for (const evt of events) {
    effects.handleEvent(evt);
    fleetView.handleEvent(evt);
  }
}

canvas.addEventListener('pointerdown', (event) => {
  if (state.mode !== 'battle') return;
  if (stage.introActive) stage.cancelIntro();
  if (event.button === 0 || event.button === 2) {
    pointerDown = { x: event.clientX, y: event.clientY, button: event.button };
    canvas.classList.add('dragging');
    if (event.button === 0) state.hoverId = null;
  }
});

window.addEventListener('pointermove', (event) => {
  if (state.mode !== 'battle') return;
  if (pointerDown) return;
  if (event.target !== canvas) {
    if (state.hoverId !== null) state.hoverId = null;
    canvas.classList.remove('hovering');
    return;
  }
  const ship = pickShipAt(event.clientX, event.clientY);
  state.hoverId = ship ? ship.id : null;
  canvas.classList.toggle('hovering', !!ship);
});

window.addEventListener('pointerup', (event) => {
  if (state.mode !== 'battle' || !pointerDown) return;
  const down = pointerDown;
  pointerDown = null;
  canvas.classList.remove('dragging');
  if (event.target !== canvas) return;
  const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y);
  if (moved <= 6) {
    if (down.button === 0) handleSelect(event);
    else if (down.button === 2) handleCommand(event);
  }
});

canvas.addEventListener('pointerleave', () => {
  state.hoverId = null;
  canvas.classList.remove('hovering');
});

canvas.addEventListener('contextmenu', (event) => event.preventDefault());

window.addEventListener('keydown', (event) => {
  if (event.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName)) return;
  if (state.mode !== 'battle') return;
  const code = event.code;
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
    keys.add(code);
    if (stage.introActive) stage.cancelIntro();
    event.preventDefault();
    return;
  }
  if (code === 'Space') {
    if (event.target && event.target.tagName === 'BUTTON') return;
    event.preventDefault();
    togglePause();
  } else if (code === 'KeyR' && !event.metaKey && !event.ctrlKey && !event.altKey) {
    if (event.target && event.target.tagName === 'BUTTON') return;
    restart();
  } else if (code === 'KeyE') {
    selectAll();
  } else if (code === 'Escape') {
    state.selectedIds.clear();
    state.inspectedId = null;
  } else if (code === 'Digit1') {
    state.speed = 1;
    updateDebug();
  } else if (code === 'Digit2') {
    state.speed = 2;
    updateDebug();
  }
});

window.addEventListener('keyup', (event) => {
  keys.delete(event.code);
});

window.addEventListener('blur', () => keys.clear());
window.addEventListener('resize', () => {
  stage.resize();
  stage.setCompactView(window.innerWidth <= 900);
});

function drainEvents() {
  const events = sim.drainEvents();
  for (const evt of events) {
    effects.handleEvent(evt);
    fleetView.handleEvent(evt);
    if (evt.type === 'reinforce') {
      const label = evt.team === 0 ? 'AEGIS' : 'CRIMSON';
      hud.notify('REINFORCEMENTS', `${label} reserve wave ${evt.wave} warping in · ${evt.count} ships`);
    }
  }
}

function advanceSimulation(dt) {
  if (state.mode !== 'battle') return;
  const FIXED = 1 / 60;
  const steps = Math.max(1, Math.min(60 * 600, Math.round(dt / FIXED)));
  for (let i = 0; i < steps; i++) {
    if (sim.outcome) break;
    sim.step(FIXED);
    drainEvents();
    effects.update(FIXED, sim.time);
    if (sim.outcome) break;
  }
  pruneSelection();
  fleetView.sync(sim, [], 0, sim.time, state.selectedIds, state.inspectedId, state.hoverId);
  swarm.sync(sim, sim.time);
  showOutcomeIfNeeded();
  hud.update(sim, {
    selectedIds: state.selectedIds,
    inspectedId: state.inspectedId,
    paused: state.paused,
    speed: state.speed,
    system: systemById(state.systemId),
  });
  stage.render();
}

window.__VF3D = {
  get ready() {
    return state.ready;
  },
  state,
  get sim() {
    return sim;
  },
  get war() {
    return war;
  },
  get warState() {
    return warSummary(war);
  },
  stage,
  fleetView,
  swarm,
  effects,
  hud,
  restart,
  startBattle,
  returnToTheater,
  resetWar,
  selectAll,
  togglePause,
  pickShipAt,
  projectShip(id) {
    const ship = sim.shipById(id);
    if (!ship) return null;
    return stage.projectPoint(ship.x, 5.0, ship.z);
  },
  projectPoint(x, y, z) {
    return stage.projectPoint(x, y, z);
  },
  advance(seconds) {
    advanceSimulation(seconds);
  },
  commandMove(x, z) {
    const ids = [...state.selectedIds];
    return sim.commandMove(ids.length ? ids : sim.aliveShips(0).map((s) => s.id), x, z);
  },
  commandFocus(id) {
    const ids = [...state.selectedIds];
    return sim.commandFocus(ids.length ? ids : sim.aliveShips(0).map((s) => s.id), id);
  },
  selectShip(id) {
    const ship = sim.shipById(id);
    if (!ship || !ship.alive) return;
    if (ship.team === 0) {
      state.selectedIds = new Set([id]);
      state.inspectedId = null;
    } else {
      state.inspectedId = id;
      state.selectedIds.clear();
    }
  },
  drainEvents,
  snapCamera(x, y, z) {
    stage.cancelIntro();
    stage.camera.position.set(x, y, z);
    stage.controls.target.set(0, 1.2, 0);
    stage.controls.update();
  },
  setHudVisible(visible) {
    document.querySelectorAll('.topbar, .fleet-card, .selection-card, .footbar, .toast').forEach((el) => {
      el.style.visibility = visible ? '' : 'hidden';
    });
  },
};

stage.setCompactView(window.innerWidth <= 900);
bindSimulation(sim);
refreshWarUI();
returnToTheater();
state.initialised = true;

let lastNow = performance.now();
let elapsed = 0;
let accumulator = 0;
let firstFrame = true;

function frame(now) {
  requestAnimationFrame(frame);
  const realDt = firstFrame ? 0 : Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
  firstFrame = false;
  lastNow = now;
  elapsed += realDt;

  // Camera pan with WASD / arrows (battle space only).
  if (state.mode === 'battle' && !stage.introActive) {
    const dx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const dz = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
    if (dx || dz) stage.pan(dx, dz, realDt);
  }

  stage.update(realDt, elapsed);

  if (state.mode === 'battle') {
    if (!state.paused && !sim.outcome) {
      accumulator += realDt * state.speed;
      const FIXED = 1 / 60;
      let steps = 0;
      while (accumulator >= FIXED && steps < 10) {
        sim.step(FIXED);
        drainEvents();
        accumulator -= FIXED;
        steps++;
        if (sim.outcome) {
          accumulator = 0;
          break;
        }
      }
      if (steps >= 10) accumulator = 0;
    }

    pruneSelection();
    fleetView.sync(sim, [], state.paused ? 0 : realDt, sim.time, state.selectedIds, state.inspectedId, state.hoverId);
    swarm.sync(sim, sim.time);
    effects.update(state.paused ? 0 : realDt, sim.time);
    showOutcomeIfNeeded();
    hud.update(sim, {
      selectedIds: state.selectedIds,
      inspectedId: state.inspectedId,
      paused: state.paused,
      speed: state.speed,
      system: systemById(state.systemId),
    });
  }

  stage.render();
  if (!state.ready) {
    state.ready = true;
    document.documentElement.dataset.ready = 'true';
  }
}

requestAnimationFrame(frame);
