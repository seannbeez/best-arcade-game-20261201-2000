// BOOM BLOOM — config.js
// Single source of truth for every tunable number. Builder 2: add new
// mutators / boss numbers here, never as magic literals in other modules.
// All colours are the pentatonic palette; degree 0..4 maps to scale steps
// used by audio (Builder 2, music.js) and by the CHROMA streak rule.

export const W = 1280;
export const H = 720;
export const GROUND_Y = 650;          // soot landing line / top of town
export const LAUNCHER_Y = 636;        // launcher sits just above skyline
export const LAUNCHER_MIN_X = 40;
export const LAUNCHER_MAX_X = 1240;
export const LAUNCHER_SPEED = 420;    // px/s, A/D or arrow keys
export const ROCKET_SPEED = 900;      // px/s, straight to target point
export const ROCKET_BLAST = 78;       // rocket detonation blast radius
export const LAUNCH_COOLDOWN = 0.2;   // s between launches
export const FUSE_SECONDS = 0.12;     // ~7 ticks at 60 Hz; longer in Hang Time (time scale)

// SHELL DOCK (Stage 3, item 2 — Builder 3). Three rocket shells, picked
// with keys 1/2/3 or Q/E (or a dock click) during play. Each shell has
// its own blast pattern, fuse and per-wave stock — the numbers below are
// the single source of truth; shells.js turns them into blast lists.
//   SPARK     — the v1 rocket: one blast, radius 78, unlimited stock.
//   CROSSETTE — the blast splits into 4 small rings (blast 42 each) in
//               a cross around the target: wider reach (55 + 42 = 97 px
//               across), smaller rings, so sparse clusters chain worse.
//   LANCE     — a long narrow column: 5 small blasts (blast 34) stacked
//               vertically through the target, 208 px tall. It PIERCES
//               Soot: a Lance blast never lights a Soot lantern at all,
//               so it cannot break a chain — it shoots straight through.
// Fuse is the fuse of lanterns a shell's rocket blast lights directly
// (lanterns.js igniteLantern takes it as an optional 4th argument;
// chain-propagated ignitions keep the default FUSE_SECONDS).
export const SHELLS = {
  spark: {
    id: 'spark', name: 'SPARK', key: '1', color: '#ffd76a',
    blast: 78, fuse: 0.12, perWave: Infinity,
    blurb: 'ONE BLAST 78 · UNLIMITED',
  },
  crossette: {
    id: 'crossette', name: 'CROSSETTE', key: '2', color: '#3da5ff',
    blast: 42, fuse: 0.10, perWave: 3, subRings: 4, spread: 55,
    blurb: '4 RINGS 42 · 3 / WAVE',
  },
  lance: {
    id: 'lance', name: 'LANCE', key: '3', color: '#2de2a6',
    blast: 34, fuse: 0.16, perWave: 2, column: 5, step: 52, pierce: true,
    blurb: 'COLUMN 5x34 · PIERCES SOOT · 2 / WAVE',
  },
};
export const SHELL_IDS = ['spark', 'crossette', 'lance'];
export function shellFor(id) {
  return SHELLS[id] || SHELLS.spark;
}
export const START_HOUSES = 3;
export const MAX_HOUSES = 5;
export const EXTRA_HOUSE_SCORES = [20000, 60000, 120000];
export const MAX_PARTICLES = 1500;

// WIN / LOSE (Stage 1, item 3 — the full win logic lands with Builder 3,
// but the condition is defined here so every module agrees on it):
// WIN = light the Grand Finale on Night 7, or beat THE MOON II on
// Night 10. LOSE = every house goes dark.
export const WIN_CONDITION = {
  finalWave: 7,
  bossWave: 10,
  winText: 'Nyalakan Grand Finale di Night 7',
  winTextLong: 'Clear Night 7 — or beat THE MOON II at Night 10',
  loseText: 'Semua house padam',
  loseTextLong: 'If the last house goes dark, the festival ends',
};

// The 7-night festival journey (Stage 1, item 8). Waves are nights now:
// Night 1 "First Light" ... Night 5 "The Moon" ... Night 7
// "Grand Finale at the River". Names 2, 3, 4, 6 keep the river-festival
// theme (embers drifting, paper lanterns, rising tide, moonlit river).
export const NIGHT_NAMES = [
  null, // 1-based
  'First Light',
  'Ember Drift',
  'Paper Lanterns',
  'Rising Tide',
  'The Moon',
  'Moonlit River',
  'Grand Finale at the River',
];
export function nightName(wave) {
  if (wave >= 1 && wave <= 7) return NIGHT_NAMES[wave];
  return 'Beyond the Finale';
}
// Nights left until the Grand Finale (0 on Night 7, negative after).
export function nightsToFinale(wave) {
  return WIN_CONDITION.finalWave - wave;
}
// HUD countdown line, text only — no real-time clock behind it.
export function nightLabel(wave) {
  const left = nightsToFinale(wave);
  if (left > 0) return 'NIGHT ' + wave + '/7 · GRAND FINALE IN ' + left + (left === 1 ? ' NIGHT' : ' NIGHTS');
  if (left === 0) return 'NIGHT 7/7 · GRAND FINALE TONIGHT';
  return 'NIGHT ' + wave + ' · BEYOND THE FINALE';
}

// Difficulty picker (Stage 1, item 8). Picked on the title screen with
// keys 1/2/3 (or by clicking the boxes); FESTIVAL is the default.
// mult scales every banked score point; rockets/quota/soot shift the
// wave itself — see applyDifficultyToSpec() below.
export const DIFFICULTIES = {
  gentle:   { id: 'gentle',   label: 'GENTLE',   key: '1', mult: 0.75, rocketBonus: 1,  quotaDelta: -0.05, sootMult: 0.85, blurb: 'SCORE x0.75 · +1 ROCKET' },
  festival: { id: 'festival', label: 'FESTIVAL', key: '2', mult: 1,    rocketBonus: 0,  quotaDelta: 0,     sootMult: 1,    blurb: 'SCORE x1 · CLASSIC' },
  typhoon:  { id: 'typhoon',  label: 'TYPHOON',  key: '3', mult: 1.5,  rocketBonus: -1, quotaDelta: 0.05,  sootMult: 1.15, blurb: 'SCORE x1.5 · −1 ROCKET' },
};
export const DIFFICULTY_IDS = ['gentle', 'festival', 'typhoon'];
export function difficultyFor(id) {
  return DIFFICULTIES[id] || DIFFICULTIES.festival;
}

// THE MOON phases (Stage 1, item 5): PHASE 1 while hp > 2/3 of max,
// PHASE 2 between 1/3 and 2/3, PHASE 3 below 1/3.
export function moonPhaseFor(hp, maxHp) {
  if (maxHp <= 0) return 1;
  if (hp > (maxHp * 2) / 3) return 1;
  if (hp > maxHp / 3) return 2;
  return 3;
}

// Pentatonic lantern colours. degree is the scale step (0..4).
export const COLORS = [
  { name: 'Coral',  hex: '#ff5a5f', degree: 0 },
  { name: 'Amber',  hex: '#ffb400', degree: 1 },
  { name: 'Jade',   hex: '#2de2a6', degree: 2 },
  { name: 'Azure', hex: '#3da5ff', degree: 3 },
  { name: 'Violet', hex: '#b06bff', degree: 4 },
];
export const COLOR_HEX = Object.fromEntries(COLORS.map((c) => [c.name, c.hex]));
export const COLOR_DEGREE = Object.fromEntries(COLORS.map((c) => [c.name, c.degree]));

// Lantern types. value is the base points per ignition (scoring.js multiplies).
export const LANTERN_TYPES = {
  standard: { radius: 18, blast: 78,  value: 10, factor: 1, weight: 78 },
  big:      { radius: 28, blast: 120, value: 10, factor: 2, weight: 15 },
  gold:     { radius: 20, blast: 90,  value: 10, factor: 3, weight: 7, rare: true },
  soot:     { radius: 20, blast: 0,   value: 0,  factor: 0, weight: 0 },
  // Boss records (bosses.js): the Moon core and its shield-ring segments.
  // They are lantern records so the explosion sweep can find them, but
  // they never join a chain — main.js intercepts them first.
  boss:     { radius: 70, blast: 0,   value: 0,  factor: 0, weight: 0 },
  shield:   { radius: 14, blast: 0,   value: 0,  factor: 0, weight: 0 },
};
export const SOOT_HEX = '#15151c';
export const SOOT_RIM = '#ff3b3b';
export const SOOT_FALL_BASE = 28;     // px/s, multiplied by sootSpeed(wave)
export function sootSpeed(wave, difficultyId) {
  return SOOT_FALL_BASE * (1 + 0.08 * (wave - 1)) * difficultyFor(difficultyId).sootMult;
}
// Difficulty speed multiplier for lantern drift / motion (Builder 2 mutators
// multiply on top of this; W1–W4 stay gentle so the game is learnable).
export function difficultySpeed(wave) {
  return 1 + 0.05 * (wave - 1);
}

// Wave table. rockets = rockets granted for the wave; lanterns = non-soot
// lanterns; soot = soot lanterns; quota = % of non-soot lanterns that must
// be ignited or a house is lost ("THE SKY WENT DARK"); pattern = motion
// pattern id (see patterns.js).
export const WAVE_TABLE = [
  null, // 1-based
  { wave: 1, rockets: 5, lanterns: 9,  soot: 0, quota: 0.40, pattern: 'scatter' },
  { wave: 2, rockets: 5, lanterns: 12, soot: 0, quota: 0.45, pattern: 'rows' },
  { wave: 3, rockets: 6, lanterns: 14, soot: 1, quota: 0.50, pattern: 'ring' },
  { wave: 4, rockets: 6, lanterns: 16, soot: 2, quota: 0.50, pattern: 'pendulum' },
  { wave: 5, rockets: 10, lanterns: 18, soot: 2, quota: 0.55, pattern: 'ring' }, // BOSS: THE MOON
  { wave: 6, rockets: 7, lanterns: 20, soot: 3, quota: 0.55, pattern: 'pendulum' },
  { wave: 7, rockets: 7, lanterns: 22, soot: 3, quota: 0.60, pattern: 'ring' },
  { wave: 8, rockets: 8, lanterns: 24, soot: 4, quota: 0.60, pattern: 'pendulum' },
  { wave: 9, rockets: 8, lanterns: 26, soot: 4, quota: 0.65, pattern: 'mixed' },
  { wave: 10, rockets: 12, lanterns: 28, soot: 5, quota: 0.65, pattern: 'mixed' }, // BOSS: THE MOON II
];

// W11+: gentle linear growth, capped so the board stays solvable.
// difficultyId is optional — FESTIVAL (the v1 numbers) when omitted, so
// old callers (tests, debug scenes) see exactly the v1 table.
export function waveSpec(wave, difficultyId) {
  const base = waveSpecBase(wave);
  return applyDifficultyToSpec(base, difficultyId);
}
function waveSpecBase(wave) {
  if (wave <= 10) return { ...WAVE_TABLE[wave] };
  const extra = wave - 10;
  const patterns = ['scatter', 'rows', 'ring', 'pendulum', 'mixed'];
  return {
    wave,
    rockets: isBossWave(wave) ? 14 : 9,
    lanterns: Math.min(40, 28 + 2 * extra),
    soot: Math.min(8, 5 + Math.floor(extra / 2)),
    quota: Math.min(0.70, 0.65 + 0.01 * extra),
    pattern: patterns[extra % patterns.length],
  };
}
// Difficulty shifts a base spec: GENTLE +1 rocket / −5% quota, TYPHOON
// −1 rocket / +5% quota. Rockets never drop below 3, quota stays in
// [0.30, 0.75]. Pure — safe for Builder 3 tests.
export function applyDifficultyToSpec(spec, difficultyId) {
  const d = difficultyFor(difficultyId);
  if (d.id === 'festival') return { ...spec };
  return {
    ...spec,
    rockets: Math.max(3, spec.rockets + d.rocketBonus),
    quota: Math.round(Math.min(0.75, Math.max(0.30, spec.quota + d.quotaDelta)) * 100) / 100,
  };
}
// Expected per-type split of a wave's lanterns, from the assignTypes
// weights (standard 78 / big 15 / gold 7). The real split is drawn by the
// seeded rng when the wave spawns, so these are estimates — the HUD
// prints them with a "~" and never as exact counts.
export function expectedTypeCounts(lanterns) {
  const totalW = LANTERN_TYPES.standard.weight + LANTERN_TYPES.big.weight + LANTERN_TYPES.gold.weight;
  const big = Math.round((lanterns * LANTERN_TYPES.big.weight) / totalW);
  const gold = Math.round((lanterns * LANTERN_TYPES.gold.weight) / totalW);
  return { standard: Math.max(0, lanterns - big - gold), big, gold };
}

// Hang Time (Shift held): slows the sim so the player can aim the blast.
export const HANG = {
  MAX: 100,
  DRAIN: 40,        // per second while held
  REFILL: 10,       // per second while idle
  CHAIN_BONUS: 20,  // meter refunded when a chain reaches length >= 5
  TIME_SCALE: 0.3,
  CHAIN_REFUND_AT: 5,
};

// Mutator ids (mutators.js). One mutator per non-boss wave from W6; boss
// waves and W1–W5 use none. Cycle is WIND -> MAGNET -> NIGHT.
export const MUTATORS = ['WIND', 'MAGNET', 'NIGHT'];
export function mutatorForWave(wave) {
  if (wave < 6) return null;
  if (isBossWave(wave)) return null;
  return MUTATORS[(wave - 6) % MUTATORS.length];
}

// THE MOON (bosses.js): boss waves are every multiple of 5 — W5, W10,
// W15, ... — never W6 (Builder 1's BOSS_WAVE = 6 was a spec deviation).
export function isBossWave(wave) {
  return wave >= 5 && wave % 5 === 0;
}
// Shield rings: 3 at W5, 4 at W10, +1 every 5 waves, max 6.
export function bossRingsForWave(wave) {
  return Math.min(6, 2 + Math.floor(wave / 5));
}
// Segments per ring i (0 = innermost): 12, 18, 24, 30, 36, 42.
export function bossRingSegments(ringIndex) {
  return 12 + ringIndex * 6;
}
// Ring radii: 130, 190, 250, 310, 370, 430.
export function bossRingRadius(ringIndex) {
  return 130 + ringIndex * 60;
}
// Moon core HP: 3 + floor(wave / 5) — 4 at W5, 5 at W10, ...
export function bossHpForWave(wave) {
  return 3 + Math.floor(wave / 5);
}
// Kill reward: +10,000 x wave/5.
export function bossKillScore(wave) {
  return 10000 * Math.floor(wave / 5);
}

export const MOON = {
  X: 640,
  Y: 250,
  CORE_R: 70,
  CRACK_CHAIN: 8,        // chain length needed for a blast to crack a segment
  SPAWN_EVERY: 6,        // seconds between fresh fuel clusters
  SPAWN_COUNT: 8,        // lanterns per fuel cluster
  SOOT_EVERY: 10,        // seconds between soot rains
  SOOT_COUNT: 2,         // soot per rain
  STUN_SECONDS: 1.5,     // core-hit stun; then one ring rebuilds
  MAX_RETRIES: 2,        // boss-fail restarts before the Moon "sets"
};

// Mutator tuning (mutators.js).
export const WIND = {
  MAX_SPEED: 30,         // px/s peak horizontal drift
  PERIOD: 8,             // seconds for a full sine cycle
};
export const MAGNET = {
  RANGE: 160,            // px: lanterns closer than this attract
  PULL: 16,              // px/s peak pull at zero distance (was 26: Builder 2
                         // measured nearest-neighbour 36 -> 4.8 px in 6 s, a
                         // near-total collapse that let one rocket sweep the
                         // board; 16 still clumps meaningfully without it)
};
export const NIGHT = {
  HALO_R: 130,           // px: lit halo radius around the reticle
};
