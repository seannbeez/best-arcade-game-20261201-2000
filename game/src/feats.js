// BOOM BLOOM — feats.js (Stage 2, item 7)
// Feats, the workshop purse, last runs and the next goal. Feats are
// tracked ONLY from events the run already produces — chain settlement,
// wave clear, ring shatter, finale trigger, gold ignition, wave start —
// so this module hooks into existing points in main.js / waves.js and
// never rewrites an event system.
//
// Persistence (localStorage, same pattern as the BEST keys in main.js):
//   'boom-bloom-purse' — { coins, runs } banked across runs
//   'boom-bloom-runs'  — last 3 runs [{ score, wave, date, difficulty }]
// Coins left unspent at game over / victory are banked by bankRun().
// Builder 3 (victory.js) reuses: recordWin(state) for the TYPHOON feat
// + banking, runSummary(state) for the victory screen.

export const PURSE_KEY = 'boom-bloom-purse';
export const RUNS_KEY = 'boom-bloom-runs';

export const FEATS = [
  { id: 'first-bloom', name: 'First Bloom', icon: '✦', desc: 'First chain of 5+', goal: 'Next: light a chain of 5' },
  { id: 'untouched', name: 'Untouched', icon: '◆', desc: 'Clear a wave with no Soot landing', goal: 'Next: clear a wave with no Soot landing' },
  { id: 'chain-20', name: 'Chain 20', icon: '●', desc: 'Light a chain of 20+', goal: 'Next: light a chain of 20' },
  { id: 'moonbreaker', name: 'Moonbreaker', icon: '☾', desc: 'Shatter one Moon ring', goal: 'Next: shatter a Moon ring (Night 5)' },
  { id: 'one-shot', name: 'One Shot', icon: '▲', desc: 'Clear a wave with 1 rocket', goal: 'Next: clear a wave with 1 rocket' },
  { id: 'rainbow', name: 'Rainbow', icon: '★', desc: 'Light a chain of all 5 colours', goal: 'Next: light a 5-colour Rainbow chain' },
  { id: 'gold-rush', name: 'Gold Rush', icon: '◆', desc: 'Light 3 Gold in one run', goal: 'Next: light 3 Gold lanterns in one run' },
  { id: 'frugal', name: 'Frugal', icon: '●', desc: 'Settle a chain with frugality x2+', goal: 'Next: settle a chain with 4+ rockets left' },
  { id: 'night-owl', name: 'Night Owl', icon: '☾', desc: 'Clear Night 5 — The Moon', goal: 'Next: clear Night 5 — The Moon' },
  { id: 'grand-finale', name: 'Grand Finale', icon: '✦', desc: 'Trigger the Grand Finale (chain 12+)', goal: 'Next: trigger the Grand Finale with a chain of 12' },
  { id: 'unbroken', name: 'Unbroken', icon: '★', desc: 'Reach Night 7 without losing a house', goal: 'Next: reach Night 7 without losing a house' },
  { id: 'typhoon', name: 'Typhoon', icon: '▲', desc: 'Win a run on TYPHOON', goal: 'Next: win a run on TYPHOON difficulty' },
];

export function featById(id) {
  return FEATS.find((f) => f.id === id) || null;
}

// Per-run feat state, created in main.js createState() and reset every
// run. unlocked maps feat id -> true; goldLit counts Gold ignitions.
export function createFeatState() {
  return { unlocked: {}, goldLit: 0 };
}

export function hasFeat(state, id) {
  return !!(state.feats && state.feats.unlocked && state.feats.unlocked[id]);
}

function unlock(state, id, newly) {
  if (!state.feats) state.feats = createFeatState();
  if (state.feats.unlocked[id]) return;
  state.feats.unlocked[id] = true;
  const feat = featById(id);
  if (feat) newly.push(feat);
}

// Feed a run event in; returns the feats newly unlocked by it (empty
// array when nothing new). Event shapes:
//   { type: 'chain-settled', length, rainbow, rocketsLeft }
//   { type: 'wave-clear', wave, oneShot, sootLanded }
//   { type: 'ring-broken' } | { type: 'finale' }
//   { type: 'gold-lit' } | { type: 'win', difficulty }
export function updateFeats(state, event) {
  const newly = [];
  if (!state.feats) state.feats = createFeatState();
  switch (event.type) {
    case 'chain-settled': {
      if (event.length >= 5) unlock(state, 'first-bloom', newly);
      if (event.length >= 20) unlock(state, 'chain-20', newly);
      if (event.rainbow) unlock(state, 'rainbow', newly);
      // Frugality x2+ means 1 + 0.25 * rocketsLeft >= 2, i.e. 4+ left.
      if (event.rocketsLeft >= 4) unlock(state, 'frugal', newly);
      break;
    }
    case 'wave-clear': {
      if (event.wave === 5) unlock(state, 'night-owl', newly);
      if (event.oneShot) unlock(state, 'one-shot', newly);
      if (event.sootLanded === 0) unlock(state, 'untouched', newly);
      break;
    }
    case 'ring-broken':
      unlock(state, 'moonbreaker', newly);
      break;
    case 'finale':
      unlock(state, 'grand-finale', newly);
      break;
    case 'gold-lit': {
      state.feats.goldLit += 1;
      if (state.feats.goldLit >= 3) unlock(state, 'gold-rush', newly);
      break;
    }
    case 'win': {
      if (event.difficulty === 'typhoon') unlock(state, 'typhoon', newly);
      break;
    }
    default:
      break;
  }
  return newly;
}

// Wave-start check: reaching Night 7 with no house lost all run.
export function checkWaveStartFeats(state) {
  const newly = [];
  if (!state.feats) state.feats = createFeatState();
  if (state.wave === 7 && (state.housesLostRun || 0) === 0) {
    unlock(state, 'unbroken', newly);
  }
  return newly;
}

// First unachieved feat, in FEATS order, as the one-line next goal.
export function nextGoal(state) {
  for (const feat of FEATS) {
    if (!hasFeat(state, feat.id)) return feat.goal;
  }
  return 'Next: beat your BEST score';
}

export function unlockedFeats(state) {
  return FEATS.filter((f) => hasFeat(state, f.id));
}

// ---------- persistence: purse + last runs ----------
export function loadPurse() {
  try {
    const raw = window.localStorage.getItem(PURSE_KEY);
    if (!raw) return { coins: 0, runs: 0 };
    const p = JSON.parse(raw);
    return { coins: Number(p.coins) || 0, runs: Number(p.runs) || 0 };
  } catch {
    return { coins: 0, runs: 0 };
  }
}

export function savePurse(purse) {
  try {
    window.localStorage.setItem(PURSE_KEY, JSON.stringify(purse));
  } catch { /* storage unavailable: purse is session-only */ }
}

export function loadRuns() {
  try {
    const raw = window.localStorage.getItem(RUNS_KEY);
    if (!raw) return [];
    const runs = JSON.parse(raw);
    return Array.isArray(runs) ? runs.slice(0, 3) : [];
  } catch {
    return [];
  }
}

export function saveRuns(runs) {
  try {
    window.localStorage.setItem(RUNS_KEY, JSON.stringify(runs.slice(0, 3)));
  } catch { /* storage unavailable: runs are session-only */ }
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

export function shortDate(d) {
  const date = d || new Date();
  return date.getDate() + ' ' + MONTHS_SHORT[date.getMonth()];
}

// Bank this run's unspent coins into the workshop purse and record the
// run in the last-3 list. Guarded by state.runBanked so game over and
// victory (Builder 3) can both call it safely. Skipped for demo shots.
export function bankRun(state) {
  if (state.demoShot || state.runBanked) return null;
  state.runBanked = true;
  const purse = loadPurse();
  purse.coins += state.coins || 0;
  purse.runs += 1;
  savePurse(purse);
  const runs = loadRuns();
  runs.unshift({
    score: state.score,
    wave: state.wave,
    date: shortDate(),
    difficulty: (state.difficulty || 'festival').toUpperCase(),
  });
  saveRuns(runs.slice(0, 3));
  state.purse = purse;
  state.runs = runs.slice(0, 3);
  return { purse, runs: state.runs };
}

// Victory hook for Builder 3: unlock the win feats (TYPHOON), then bank
// the run exactly once. Call from the victory flow, not from game over.
export function recordWin(state) {
  const newly = updateFeats(state, { type: 'win', difficulty: state.difficulty || 'festival' });
  bankRun(state);
  return newly;
}

// Run summary for the victory screen (Builder 3, victory.js).
export function runSummary(state) {
  return {
    score: state.score,
    wave: state.wave,
    difficulty: state.difficulty || 'festival',
    coins: state.coins || 0,
    coinsBanked: state.purse ? state.purse.coins : 0,
    feats: unlockedFeats(state).map((f) => f.id),
    recipes: (state.recipes || []).slice(),
    date: shortDate(),
  };
}
