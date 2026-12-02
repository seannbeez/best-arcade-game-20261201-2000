// BOOM BLOOM — scoring.js
// PURE functions only: no state, no DOM, no RNG. Builder 3 unit-tests these
// directly. Every rule below mirrors the bounty brief; keep the numbers in
// sync with config.js (LANTERN_TYPES value/factor, HANG, EXTRA_HOUSE_SCORES).

import { LANTERN_TYPES } from './config.js';

export function typeFactor(type) {
  return (LANTERN_TYPES[type] && LANTERN_TYPES[type].factor) || 1;
}

// Ignition at chain index k (k = 1 for the first lantern lit, 2, 3, ...).
// points = 10 x k x typeFactor. Depth 0 is the player's rocket, not a lantern.
export function ignitionPoints(chainIndex, type) {
  return 10 * chainIndex * typeFactor(type);
}

// Chromatic streak: when the last 3 ignitions were all the same colour,
// the next ignition of that same colour scores x2. The x2 stacks only once
// per chain — `alreadyUsed` is the chain's chromaUsed flag.
// Returns the multiplier (1 or 2) for the upcoming ignition.
export function chromaMultiplier(recentColors, nextColor, alreadyUsed) {
  if (alreadyUsed) return 1;
  if (!recentColors || recentColors.length < 3) return 1;
  const last3 = recentColors.slice(-3);
  if (last3.every((c) => c === nextColor)) return 2;
  return 1;
}

// Rainbow: a chain that used all 5 pentatonic colours scores x1.5 on its
// whole chain total at settlement. `colorsUsed` is a Set/array of colour names.
export function rainbowApplies(colorsUsed) {
  return new Set(colorsUsed).size >= 5;
}
export const RAINBOW_MULTIPLIER = 1.5;

// Settlement bonus when a chain finishes: n^2 x 5, n = chain length.
export function settlementBonus(chainLength) {
  return chainLength * chainLength * 5;
}

// Frugality: settlement multiplier from rockets left AFTER this shot.
export function frugalityMultiplier(rocketsLeft) {
  return 1 + 0.25 * Math.max(0, rocketsLeft);
}

// Full settlement-time value of one chain (before the score is banked):
//   (sum of ignition points, chroma already applied per ignition)
//   x rainbow? x frugality, plus the flat settlement bonus.
// NOTE: ignition points are banked live when each lantern lights, so at
// settlement main.js only adds (total - ignitionSum) — the multiplier
// uplift plus the flat bonus. See chain.js settleChain().
export function settleChainTotal(ignitionSum, chainLength, colorsUsed, rocketsLeft) {
  let total = ignitionSum;
  if (rainbowApplies(colorsUsed)) total *= RAINBOW_MULTIPLIER;
  total *= frugalityMultiplier(rocketsLeft);
  total += settlementBonus(chainLength);
  return Math.round(total);
}

// Wave clear bonus. oneShot = the wave was cleared with a single rocket.
export function waveClearBonus(rocketsLeft, wave, oneShot) {
  const base = rocketsLeft * 1000 * (1 + wave / 10);
  return Math.round(oneShot ? base * 3 : base);
}

export const SOOT_DEFUSE_POINTS = 100;   // soot lit directly by the rocket
export const SOOT_CHAIN_PENALTY = 200;   // soot popped inside a chain
export const SOOT_CHAIN_CUT = 3;         // chain counter -3 (min 0)

// Coins (Stage 2, item 1 — pure helpers; the difficulty multiplier in
// main.js never touches coins, only score points).
export const COIN_WAVE_CLEAR = 5;        // coins banked on a wave clear
export const GOLD_COIN = 1;              // coins dropped by a Gold ignition
export const BIG_COIN = 1;               // coins dropped by a Big ignition
// Coins from a settled chain: +1 per 5 chain length.
export function coinsForChain(chainLength) {
  return Math.floor(Math.max(0, chainLength) / 5);
}
// Reroll price inside one draft: 5, then 10, then 15, ... — the price
// climbs per reroll, so rerolling the same draft gets expensive fast.
export function rerollCost(rerollsUsed) {
  return 5 * (Math.max(0, rerollsUsed) + 1);
}

// Extra-house thresholds (config.EXTRA_HOUSE_SCORES). Returns how many
// extra houses the score has earned so far (0..3).
export function extraHousesEarned(score, thresholds) {
  let n = 0;
  for (const t of thresholds) if (score >= t) n++;
  return n;
}
