import './style.css';
import { Simulation, SHIP_CLASSES, SPACE_RADIUS } from './sim.js';
import { Stage } from './stage.js';
import { FleetView } from './fleetView.js';
import { Effects } from './effects.js';
import { Hud } from './hud.js';
import { SwarmView } from './swarm.js';

const canvas = document.getElementById('stage');
const stage = new Stage(canvas);
const effects = new Effects(stage.scene);
const fleetView = new FleetView(stage.scene, stage.camera);
const swarm = new SwarmView(stage.scene);

let baseSeed = 0x5eed;
let sim = new Simulation(baseSeed);
const state = {
  paused: false,
  speed: 1,
  selectedIds: new Set(),
  inspectedId: null,
  hoverId: null,
  outcomeShown: false,
  ready: false,
  initialised: false,
};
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
  fleetView.sync(sim, [], 0, sim.time, state.selectedIds, state.inspectedId, state.hoverId);
  swarm.sync(sim, sim.time);
  hud.update(sim, {
    selectedIds: state.selectedIds,
    inspectedId: state.inspectedId,
    paused: state.paused,
    speed: state.speed,
  });
  updateDebug();
}

function restart() {
  baseSeed = (baseSeed + 1) >>> 0;
  bindSimulation(new Simulation(baseSeed));
  stage.cancelIntro();
}

function togglePause() {
  if (sim.outcome) return;
  state.paused = !state.paused;
  updateDebug();
}

function selectAll() {
  if (sim.outcome) return;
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
  if (sim.outcome) return;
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
  if (sim.outcome) return;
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
  if (stage.introActive) stage.cancelIntro();
  if (event.button === 0 || event.button === 2) {
    pointerDown = { x: event.clientX, y: event.clientY, button: event.button };
    canvas.classList.add('dragging');
    if (event.button === 0) state.hoverId = null;
  }
});

window.addEventListener('pointermove', (event) => {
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
  if (!pointerDown) return;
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
window.addEventListener('resize', () => stage.resize());

function drainEvents() {
  const events = sim.drainEvents();
  for (const evt of events) {
    effects.handleEvent(evt);
    fleetView.handleEvent(evt);
  }
}

function advanceSimulation(dt) {
  const FIXED = 1 / 60;
  const steps = Math.max(1, Math.min(60 * 360, Math.round(dt / FIXED)));
  for (let i = 0; i < steps; i++) {
    if (sim.outcome) break;
    sim.step(FIXED);
    drainEvents();
  }
  pruneSelection();
  fleetView.sync(sim, [], 0, sim.time, state.selectedIds, state.inspectedId, state.hoverId);
  swarm.sync(sim, sim.time);
  if (sim.outcome && !state.outcomeShown) {
    state.outcomeShown = true;
    hud.showOutcome(sim);
  }
  hud.update(sim, {
    selectedIds: state.selectedIds,
    inspectedId: state.inspectedId,
    paused: state.paused,
    speed: state.speed,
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
  stage,
  fleetView,
  swarm,
  effects,
  hud,
  restart,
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

bindSimulation(sim);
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

  // Camera pan with WASD / arrows.
  if (!stage.introActive) {
    const dx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const dz = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
    if (dx || dz) stage.pan(dx, dz, realDt);
  }

  stage.update(realDt, elapsed);

  if (!state.paused && !sim.outcome) {
    accumulator += realDt * state.speed;
    const FIXED = 1 / 60;
    let steps = 0;
    while (accumulator >= FIXED && steps < 8) {
      sim.step(FIXED);
      drainEvents();
      accumulator -= FIXED;
      steps++;
      if (sim.outcome) {
        accumulator = 0;
        break;
      }
    }
    if (steps >= 8) accumulator = 0;
  }

  pruneSelection();
  fleetView.sync(sim, [], state.paused ? 0 : realDt, sim.time, state.selectedIds, state.inspectedId, state.hoverId);
  swarm.sync(sim, sim.time);
  effects.update(state.paused ? 0 : realDt, sim.time);
  hud.update(sim, {
    selectedIds: state.selectedIds,
    inspectedId: state.inspectedId,
    paused: state.paused,
    speed: state.speed,
  });

  if (sim.outcome && !state.outcomeShown) {
    state.outcomeShown = true;
    hud.showOutcome(sim);
  }

  stage.render();
  if (!state.ready) {
    state.ready = true;
    document.documentElement.dataset.ready = 'true';
  }
}

requestAnimationFrame(frame);
