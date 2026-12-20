// Three-system theater of war. Pure state + rules so the campaign logic can be
// unit-tested without a browser or the 3D layer.

export const SYSTEMS = [
  {
    id: 'sol',
    number: 1,
    name: 'SOL',
    tagline: 'AEGIS HOMESTEAD',
    startOwner: 'aegis',
    accent: '#62e9ff',
    blurb: 'Human core worlds behind the Gaia Shield. Lose Sol and the frontier collapses.',
    strongholds: ['GAIA SHIELD', 'LUNAR FORGE', 'VENUS RELAY', 'MARS BASTION', 'CERES CITADEL', 'SOL TRANSIT GATE'],
    route: 'SOL TRANSIT GATE ↔ CENTAURI WEST GATE',
  },
  {
    id: 'alpha',
    number: 2,
    name: 'ALPHA CENTAURI',
    tagline: 'FRONTIER CROSSROADS',
    startOwner: 'neutral',
    accent: '#ffd88a',
    blurb: 'The contested triad: west gate, Concord hub and east gate. Hold it and either homeworld is in reach.',
    strongholds: ['CENTAURI WEST GATE', 'CENTAURI CONCORD', 'CENTAURI EAST GATE'],
    route: 'SOL TRANSIT GATE ↔ WEST GATE · EAST GATE ↔ OUTER NIDUS GATE',
  },
  {
    id: 'nidus',
    number: 3,
    name: 'NIDUS EXPANSE',
    tagline: 'CRIMSON STRONGHOLD',
    startOwner: 'crimson',
    accent: '#ffb079',
    blurb: 'Crimson’s industrial hive: chitin foundries, brood cradles and the Hive Spire itself.',
    strongholds: ['OUTER NIDUS GATE', 'CHITIN FOUNDRY', 'MAW RELAY', 'BROOD CRADLE', 'CINDER YARD', 'HIVE SPIRE', 'RIFT RELAY'],
    route: 'CENTAURI EAST GATE ↔ OUTER NIDUS GATE',
  },
];

export const LANES = [
  { from: 'sol', to: 'alpha', label: 'SOL ↔ ALPHA CENTAURI' },
  { from: 'alpha', to: 'nidus', label: 'ALPHA CENTAURI ↔ NIDUS' },
];

export const OWNERS = {
  aegis: { label: 'AEGIS CONTROL', short: 'AEGIS', color: '#62e9ff' },
  crimson: { label: 'CRIMSON WAR HOLD', short: 'CRIMSON', color: '#ffb079' },
  neutral: { label: 'CONTESTED', short: 'CONTESTED', color: '#d9d2ff' },
};

export const WAR_STORAGE_KEY = 'voidfront3d.war.v1';

export function createWarState() {
  const systems = {};
  for (const system of SYSTEMS) systems[system.id] = { owner: system.startOwner };
  return { systems, battles: 0, wins: 0, losses: 0, history: [], lastSystem: null };
}

export function normalizeWarState(raw) {
  const fresh = createWarState();
  if (!raw || typeof raw !== 'object') return fresh;
  if (raw.systems && typeof raw.systems === 'object') {
    for (const system of SYSTEMS) {
      const owner = raw.systems[system.id]?.owner;
      if (owner === 'aegis' || owner === 'crimson' || owner === 'neutral') fresh.systems[system.id] = { owner };
    }
  }
  fresh.battles = Number.isFinite(raw.battles) ? Math.max(0, Math.floor(raw.battles)) : 0;
  fresh.wins = Number.isFinite(raw.wins) ? Math.max(0, Math.floor(raw.wins)) : 0;
  fresh.losses = Number.isFinite(raw.losses) ? Math.max(0, Math.floor(raw.losses)) : 0;
  fresh.lastSystem = SYSTEMS.some((s) => s.id === raw.lastSystem) ? raw.lastSystem : null;
  if (Array.isArray(raw.history)) {
    fresh.history = raw.history
      .filter((entry) => entry && SYSTEMS.some((s) => s.id === entry.systemId) && typeof entry.result === 'string')
      .slice(-16)
      .map((entry) => ({
        systemId: entry.systemId,
        result: entry.result,
        before: entry.before,
        after: entry.after,
      }));
  }
  return fresh;
}

export function ownerOf(war, systemId) {
  return war.systems[systemId]?.owner || 'neutral';
}

export function ownerInfo(owner) {
  return OWNERS[owner] || OWNERS.neutral;
}

export function warSummary(war) {
  const counts = { aegis: 0, crimson: 0, neutral: 0 };
  for (const system of SYSTEMS) counts[ownerOf(war, system.id)]++;
  const status = counts.aegis === SYSTEMS.length ? 'victory' : counts.crimson === SYSTEMS.length ? 'defeat' : 'ongoing';
  return { ...counts, total: SYSTEMS.length, status };
}

// The next system worth fighting for: reclaim Sol first, then take Alpha, then Nidus.
export function frontLine(war) {
  for (const id of ['sol', 'alpha', 'nidus']) {
    if (ownerOf(war, id) !== 'aegis') return id;
  }
  return null;
}

export function applyBattleResult(war, systemId, result) {
  if (!war.systems[systemId]) throw new Error(`Unknown system: ${systemId}`);
  const before = ownerOf(war, systemId);
  let after = before;
  if (result === 'victory') after = 'aegis';
  else if (result === 'defeat') after = 'crimson';
  war.battles++;
  if (result === 'victory') war.wins++;
  else if (result === 'defeat') war.losses++;
  war.lastSystem = systemId;
  war.systems[systemId].owner = after;
  war.history.push({ systemId, result, before, after });
  if (war.history.length > 16) war.history.shift();
  return {
    systemId,
    result,
    before,
    after,
    changed: before !== after,
    summary: warSummary(war),
  };
}

export function resetWarState() {
  return createWarState();
}

export function serializeWarState(war) {
  return JSON.stringify({ version: 1, war: normalizeWarState(war) });
}

export function hydrateWarState(serialized) {
  try {
    const parsed = JSON.parse(serialized);
    return normalizeWarState(parsed?.war);
  } catch {
    return createWarState();
  }
}
