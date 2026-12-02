// BOOM BLOOM — waves.js
// Wave director: builds a wave from the table, tracks quota, and decides
// when a wave ends. Wave flow per wave:
//   intro (1.4 s, non-blocking banner, lanterns drift in from the sides)
//   -> active (play) -> clear (banner + bonus) or missed-quota (house lost)
//   -> next wave intro ...
// A wave ends when no non-soot lantern remains OR rockets are 0 and no
// chain is active. Quota missed -> lose 1 house, banner "THE SKY WENT DARK".
// Boss waves (5, 10, 15, ...) have no quota: they end when THE MOON dies
// (clear) or the rockets run out with the Moon alive (bossfail -> retry /
// Moon sets, see bosses.js).

import { waveSpec, mutatorForWave, COLORS, isBossWave, nightName, nightsToFinale } from './config.js';
import { LAYOUTS, assignTypes, ensureSolvable } from './patterns.js';
import { makeLantern } from './lanterns.js';
import { spawnBoss } from './bosses.js';
import { newChain } from './chain.js';
import { hasRecipe } from './recipes.js';
import { checkWaveStartFeats } from './feats.js';
import { refillShells } from './shells.js';

export const INTRO_SECONDS = 1.4;

// Quota lanterns needed to clear the wave. Stage 2 recipes:
// 'paper-lanterns': the first 3 lanterns of each wave are free from the
// quota, so the need drops by 3 (never below 1). 'tenth-volley': the
// next quota rises 10% — the price of the free rocket every 10-chain.
export function quotaNeeded(state) {
  if (!state.waveSpec) return 1;
  let need = Math.ceil(state.waveLanternTotal * state.waveSpec.quota);
  if (hasRecipe(state, 'tenth-volley')) need = Math.ceil(need * 1.1);
  return Math.max(1, need - (hasRecipe(state, 'paper-lanterns') ? 3 : 0));
}

export function startWave(state, waveNum) {
  const difficulty = state.difficulty || 'festival';
  const spec = waveSpec(waveNum, difficulty);
  // Next-night preview for the INCOMING panel (hud.js): same difficulty,
  // so the rockets / quota shown are the ones the player will actually get.
  state.nextWaveSpec = waveSpec(waveNum + 1, difficulty);
  const rng = state.rng;
  const layout = LAYOUTS[spec.pattern] || LAYOUTS.scatter;
  let spots = layout(rng, spec.lanterns);
  const typed = assignTypes(rng, spots);
  const solved = ensureSolvable(typed, rng);
  spots = solved.spots;

  const lanterns = [];
  // Colours cycle through the pentatonic set in shuffled order so every
  // wave has all 5 colours available for a RAINBOW chain.
  const palette = rng.shuffle(COLORS.map((c) => c.name));
  spots.forEach((s, i) => {
    const color = s.type === 'soot' ? null : palette[i % palette.length];
    const l = makeLantern(s.type, color, s.x, s.y, s.pattern, s.phase);
    // Drift-in: lanterns start offset horizontally and ease to baseX in
    // render/update via l.enter (1 -> 0 over the intro).
    l.enter = 1;
    l.enterFrom = i % 2 === 0 ? -420 : 420;
    lanterns.push(l);
  });
  // Soot lanterns: spawn at the top, they fall (main.js moves them).
  for (let i = 0; i < spec.soot; i++) {
    const x = rng.range(120, 1160);
    const s = makeLantern('soot', null, x, rng.range(60, 140), 'soot', 0);
    s.enter = 0;
    s.enterFrom = 0;
    lanterns.push(s);
  }

  state.wave = waveNum;
  state.waveSpec = spec;
  state.nightName = nightName(waveNum);
  state.nightsToFinale = nightsToFinale(waveNum);
  state.mutator = mutatorForWave(waveNum);
  state.lanterns = lanterns;
  state.boss = null;
  // A wave always starts from a clean slate: any chain or explosion
  // still live from the previous wave (e.g. a debug-handle startWave
  // mid-cascade) must not bleed into the new board and ignite it.
  state.chain = newChain();
  state.explosions = [];
  // Boss retries reset only when the wave number actually changes — a
  // boss-fail restart re-enters startWave() for the SAME wave and must
  // keep its retry count (bosses.js owns the counter).
  if (state.bossWaveNum !== waveNum) {
    state.bossRetries = 0;
    state.bossWaveNum = waveNum;
  }
  if (isBossWave(waveNum)) spawnBoss(state);
  // Stage 2 recipes: 'steady-hand' +1 rocket every wave, 'soot-ward'
  // -1 rocket every wave — the price of Soot falling 25% slower.
  state.rocketsLeft = spec.rockets + (hasRecipe(state, 'steady-hand') ? 1 : 0) - (hasRecipe(state, 'soot-ward') ? 1 : 0);
  // Stage 3 shells: limited shells refill every wave (SPARK is unlimited).
  refillShells(state);
  state.rocketsFiredThisWave = 0;
  state.waveLanternTotal = spec.lanterns;
  state.waveIgnited = 0;
  state.sootLandedThisWave = 0; // Stage 2 feat 'untouched' counter
  state.waveState = 'intro';
  state.waveTimer = INTRO_SECONDS;
  state.waveTime = 0;
  // Stage 2 feat 'unbroken': reaching Night 7 with no house lost.
  // The popup is written here (waves.js owns startWave) in the same
  // shape main.js popups use.
  for (const feat of checkWaveStartFeats(state)) {
    state.popups.push({ x: 640, y: 240, text: 'FEAT! ' + feat.icon + ' ' + feat.name.toUpperCase(), color: '#ffd76a', t: 0, life: 1.6, big: true });
  }
  // Night banner: the night's name up front, the Moon's own warning on
  // boss nights (its full PHASE / rain / feed rules live in the HUD's
  // boss lines — bosses.js moonBannerText — so the banner stays one line).
  state.banner = isBossWave(waveNum)
    ? { text: 'NIGHT ' + waveNum + ' — THE MOON', sub: 'PHASE 1/3 · RAINS SOOT EVERY 10s · FEEDS THE SKY EVERY 6s', t: INTRO_SECONDS }
    : { text: 'NIGHT ' + waveNum + ' — ' + nightName(waveNum).toUpperCase(), sub: spec.pattern.toUpperCase(), t: INTRO_SECONDS };
}

// Called every fixed step while mode === 'play'. Returns an event string
// ('clear' | 'missed' | null) when the wave just ended; main.js banks the
// bonus / removes the house and starts the next wave after the banner.
export function updateWave(state, dtScaled) {
  if (state.waveState === 'intro') {
    state.waveTimer -= dtScaled;
    if (state.waveTimer <= 0) {
      state.waveState = 'active';
      state.banner = null;
    }
    return null;
  }
  if (state.waveState !== 'active') return null;

  const nonSootLeft = state.lanterns.some((l) => l.type !== 'soot' && l.type !== 'boss' && l.type !== 'shield' && (l.state === 'idle' || l.state === 'fused'));
  const chainLive = state.chain.active && (state.lanterns.some((l) => l.state === 'fused') || state.explosions.some((e) => e.fromChain));
  const rocketFlying = !!state.launcher.rocket;

  // Boss waves have NO quota. They end when the Moon dies (clear, once
  // the chain settles) or when the rockets run out with the Moon alive
  // (bossfail — main.js runs the retry / Moon-sets flow). An empty board
  // never ends a boss wave: the Moon keeps spawning fuel clusters.
  if (state.boss && !state.boss.dead) {
    if (state.rocketsLeft <= 0 && !chainLive && !rocketFlying) {
      state.waveState = 'bossfail';
      state.waveTimer = INTRO_SECONDS;
      return 'bossfail';
    }
    return null;
  }
  if (state.boss && state.boss.dead) {
    if (chainLive || rocketFlying) return null;
    state.waveState = 'clear';
    state.waveTimer = INTRO_SECONDS;
    return 'clear';
  }

  if (!nonSootLeft) {
    // Board cleared: wait only for a live chain / flying rocket to settle.
    if (chainLive || rocketFlying) return null;
  } else {
    // Lanterns remain: the wave ends only when out of rockets and quiet.
    if (state.rocketsLeft > 0 || chainLive || rocketFlying) return null;
  }

  // Wave over: all non-soot lanterns gone (clear) or out of rockets with
  // lanterns still up. Quota decides clear vs missed (quotaNeeded applies
  // the 'paper-lanterns' recipe: first 3 lanterns free from quota).
  const quotaNeed = quotaNeeded(state);
  const cleared = state.waveIgnited >= quotaNeed;
  state.waveState = cleared ? 'clear' : 'missed';
  state.waveTimer = INTRO_SECONDS;
  return cleared ? 'clear' : 'missed';
}

// Quota progress for the HUD (0..1).
export function quotaProgress(state) {
  if (!state.waveSpec) return 0;
  const need = Math.ceil(state.waveLanternTotal * state.waveSpec.quota);
  return Math.min(1, state.waveIgnited / Math.max(1, need));
}
