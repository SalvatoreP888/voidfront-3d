// Three-system theater: Sol and Nidus are the home systems; Alpha Centauri is
// the constant battlefield both war fleets keep pouring into. Pure state + rules.

export const SYSTEMS = [
  {
    id: 'sol',
    number: 1,
    name: 'SOL',
    tagline: 'AEGIS HOMEWORLD',
    startOwner: 'aegis',
    accent: '#62e9ff',
    blurb: 'The Aegis core worlds. Every convoy that leaves the Gaia Shield warps straight down the corridor into Alpha Centauri.',
    strongholds: ['GAIA SHIELD', 'LUNAR FORGE', 'VENUS RELAY', 'MARS BASTION', 'CERES CITADEL', 'SOL TRANSIT GATE'],
    route: 'WAR CONVOYS → ALPHA CENTAURI',
  },
  {
    id: 'alpha',
    number: 2,
    name: 'ALPHA CENTAURI',
    tagline: 'THE CONSTANT BATTLEFIELD',
    startOwner: 'neutral',
    accent: '#d9d2ff',
    blurb: 'The middle system has never stopped burning. Armadas from Sol and Nidus warp in from both corridors and fight until a line breaks.',
    strongholds: ['CENTAURI WEST GATE', 'CENTAURI CONCORD', 'CENTAURI EAST GATE'],
    route: 'SOL → ALPHA CENTAURI ← NIDUS',
  },
  {
    id: 'nidus',
    number: 3,
    name: 'NIDUS EXPANSE',
    tagline: 'CRIMSON HOMEWORLD',
    startOwner: 'crimson',
    accent: '#ffb079',
    blurb: 'Crimson hive-fleets pour out of the Nidus gates, warping across the far corridor into Alpha Centauri.',
    strongholds: ['OUTER NIDUS GATE', 'CHITIN FOUNDRY', 'MAW RELAY', 'BROOD CRADLE', 'CINDER YARD', 'HIVE SPIRE', 'RIFT RELAY'],
    route: 'WAR CONVOYS → ALPHA CENTAURI',
  },
];

export const LANES = [
  { from: 'sol', to: 'alpha', label: 'SOL → ALPHA CENTAURI' },
  { from: 'nidus', to: 'alpha', label: 'NIDUS EXPANSE → ALPHA CENTAURI' },
];

export const OWNERS = {
  aegis: { label: 'AEGIS HOMEWORLD', short: 'AEGIS', color: '#62e9ff' },
  crimson: { label: 'CRIMSON HOMEWORLD', short: 'CRIMSON', color: '#ffb079' },
  neutral: { label: 'CONSTANT BATTLEFIELD', short: 'BATTLEFIELD', color: '#d9d2ff' },
};

export const WAR_STORAGE_KEY = 'voidfront3d.war.v2';
export const FRONT_STEP = 12;
export const FRONT_MAX = 100;

export function createWarState() {
  return { front: 0, battles: 0, wins: 0, losses: 0, history: [], lastSystem: 'alpha' };
}

export function normalizeWarState(raw) {
  const fresh = createWarState();
  if (!raw || typeof raw !== 'object') return fresh;
  if (Number.isFinite(raw.front)) fresh.front = Math.max(-FRONT_MAX, Math.min(FRONT_MAX, Math.round(raw.front)));
  fresh.battles = Number.isFinite(raw.battles) ? Math.max(0, Math.floor(raw.battles)) : 0;
  fresh.wins = Number.isFinite(raw.wins) ? Math.max(0, Math.floor(raw.wins)) : 0;
  fresh.losses = Number.isFinite(raw.losses) ? Math.max(0, Math.floor(raw.losses)) : 0;
  if (Array.isArray(raw.history)) {
    fresh.history = raw.history
      .filter((entry) => entry && typeof entry.result === 'string')
      .slice(-14)
      .map((entry) => ({
        systemId: 'alpha',
        result: entry.result,
        before: Number.isFinite(entry.before) ? entry.before : 0,
        after: Number.isFinite(entry.after) ? entry.after : 0,
        delta: Number.isFinite(entry.delta) ? entry.delta : 0,
      }));
  }
  return fresh;
}

export function warSummary(war) {
  const front = Math.max(-FRONT_MAX, Math.min(FRONT_MAX, war.front || 0));
  const leader = front > 0 ? 'aegis' : front < 0 ? 'crimson' : 'neutral';
  const aegisShare = Math.round(50 + front / 2);
  return {
    front,
    leader,
    aegisShare,
    crimsonShare: 100 - aegisShare,
    battles: war.battles || 0,
    wins: war.wins || 0,
    losses: war.losses || 0,
    status: 'ongoing',
    total: SYSTEMS.length,
  };
}

export function frontLine() {
  return 'alpha';
}

export function applyBattleResult(war, systemId, result) {
  if (systemId !== 'alpha') throw new Error('Only Alpha Centauri can be fought over');
  const before = war.front || 0;
  let delta = 0;
  if (result === 'victory') delta = FRONT_STEP;
  else if (result === 'defeat') delta = -FRONT_STEP;
  const after = Math.max(-FRONT_MAX, Math.min(FRONT_MAX, before + delta));
  war.battles++;
  if (result === 'victory') war.wins++;
  else if (result === 'defeat') war.losses++;
  war.front = after;
  war.history.push({ systemId, result, before, after, delta: after - before });
  if (war.history.length > 14) war.history.shift();
  return {
    systemId,
    result,
    before,
    after,
    delta: after - before,
    summary: warSummary(war),
  };
}

export function resetWarState() {
  return createWarState();
}

export function serializeWarState(war) {
  return JSON.stringify({ version: 2, war: normalizeWarState(war) });
}

export function hydrateWarState(serialized) {
  try {
    const parsed = JSON.parse(serialized);
    if (parsed?.version !== 2) return createWarState();
    return normalizeWarState(parsed.war);
  } catch {
    return createWarState();
  }
}

export function ownerInfo(owner) {
  return OWNERS[owner] || OWNERS.neutral;
}
