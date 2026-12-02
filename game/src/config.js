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
export const START_HOUSES = 3;
export const MAX_HOUSES = 5;
export const EXTRA_HOUSE_SCORES = [20000, 60000, 120000];
export const MAX_PARTICLES = 1500;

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
};
export const SOOT_HEX = '#15151c';
export const SOOT_RIM = '#ff3b3b';
export const SOOT_FALL_BASE = 28;     // px/s, multiplied by sootSpeed(wave)
export function sootSpeed(wave) {
  return SOOT_FALL_BASE * (1 + 0.08 * (wave - 1));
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
  { wave: 5, rockets: 6, lanterns: 18, soot: 2, quota: 0.55, pattern: 'ring' },
  { wave: 6, rockets: 7, lanterns: 20, soot: 3, quota: 0.55, pattern: 'pendulum' },
  { wave: 7, rockets: 7, lanterns: 22, soot: 3, quota: 0.60, pattern: 'ring' },
  { wave: 8, rockets: 8, lanterns: 24, soot: 4, quota: 0.60, pattern: 'pendulum' },
  { wave: 9, rockets: 8, lanterns: 26, soot: 4, quota: 0.65, pattern: 'mixed' },
  { wave: 10, rockets: 9, lanterns: 28, soot: 5, quota: 0.65, pattern: 'mixed' },
];

// W11+: gentle linear growth, capped so the board stays solvable.
export function waveSpec(wave) {
  if (wave <= 10) return { ...WAVE_TABLE[wave] };
  const extra = wave - 10;
  const patterns = ['scatter', 'rows', 'ring', 'pendulum', 'mixed'];
  return {
    wave,
    rockets: 9,
    lanterns: Math.min(40, 28 + 2 * extra),
    soot: Math.min(8, 5 + Math.floor(extra / 2)),
    quota: Math.min(0.70, 0.65 + 0.01 * extra),
    pattern: patterns[extra % patterns.length],
  };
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

// Mutator ids reserved for Builder 2 (mutators.js). W1–W4 use none.
export const MUTATORS = ['WIND', 'MAGNET', 'NIGHT'];
export function mutatorForWave(wave) {
  if (wave < 5) return null;
  return MUTATORS[(wave - 5) % MUTATORS.length];
}

// Boss hook for Builder 2 (bosses.js): THE MOON appears from W6 on.
export const BOSS_WAVE = 6;
