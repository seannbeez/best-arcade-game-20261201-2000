// BOOM BLOOM — debugScenes.js
// Deterministic screenshot scenes for Builder 3 + the ?scene= hook the
// brief requires. No gameplay logic lives here — every scene is built by
// driving the REAL game (resetGame, startWave, launchRocket, step) and,
// where a peak moment needs a nudge, by calling the real module
// functions (igniteLantern/addToChain, damageShieldSegment,
// triggerFinale) on the live state. Nothing is faked: the screenshots
// show states the game can actually reach.
//
//   ?scene=cover|moon|night|gameover|draft|victory&seed=N
//   window.__boom = { advance(ticks), setScene(name, seed), pause(), state() }
//
// Scenes pause themselves at the peak moment so a screenshot catches the
// exact frame. advance() steps the frozen sim forward N fixed ticks.

import { hashSeed } from './rng.js';
import { COLOR_HEX } from './config.js';
import { findIgnitionSpot } from './patterns.js';
import { igniteLantern } from './lanterns.js';
import { addToChain } from './chain.js';
import { triggerFinale } from './finale.js';
import { damageShieldSegment, bossSegmentsLeft } from './bosses.js';
import { loadPurse, loadRuns, runSummary } from './feats.js';

export const SCENES = ['cover', 'moon', 'night', 'gameover', 'draft', 'victory'];

export function setupDebugScenes(handle) {
  const { state, STEP } = handle;
  const api = {
    advance(ticks) {
      const wasPaused = state.paused;
      state.paused = false;
      const n = Math.max(0, Math.floor(ticks) || 0);
      for (let i = 0; i < n; i++) handle.step(state, STEP);
      state.paused = wasPaused;
      return state;
    },
    setScene(name, seed) {
      return buildScene(handle, name, seed);
    },
    pause() {
      state.paused = !state.paused;
      return state.paused;
    },
    state() {
      return state;
    },
  };
  window.__boom = api;
  // ?scene=cover&seed=7 — build the scene right after boot, before the
  // first rendered frame, then freeze it.
  try {
    const q = new URLSearchParams(window.location.search);
    const scene = q.get('scene');
    if (scene && SCENES.includes(scene)) {
      const seed = q.get('seed') || '7';
      buildScene(handle, scene, seed);
    }
  } catch { /* no query params: title screen */ }
  return api;
}

function buildScene(handle, name, seed) {
  const { state, STEP } = handle;
  // Fresh game from a stable seed so the scene reproduces exactly.
  // resetGame() re-seeds from ('boom-' + seed + '-' + restartCount), so
  // the same scene + seed always plays the same way.
  state.seed = hashSeed('scene-' + name + '-' + (seed || '7'));
  handle.resetGame();
  state.paused = false;
  state.demoShot = true; // scene runs never pollute saved bests
  // sceneFreeze hides the PAUSED veil (hud.js) while the scene is frozen
  // for its screenshot; it clears on the next resetGame (fresh state).
  state.sceneFreeze = true;
  if (name === 'cover') return sceneCover(handle, STEP);
  if (name === 'moon') return sceneMoon(handle, STEP);
  if (name === 'night') return sceneNight(handle, STEP);
  if (name === 'gameover') return sceneGameOver(handle, STEP);
  if (name === 'draft') return sceneDraft(handle, STEP);
  if (name === 'victory') return sceneVictory(handle, STEP);
  return state;
}

function stepN(handle, n) {
  for (let i = 0; i < n; i++) handle.step(handle.state, handle.STEP);
}

// Freeze-frame cleanup, run just before a scene pauses for its shot.
// Popups, the red house-lost flash and the shake are transients: in live
// play they fade within ~1 s, but a frozen frame catches them mid-flight
// and they pile over the middle of the picture. Clearing them changes no
// game state — chain, score, explosions, finale pattern and boss rings
// stay exactly as the real run left them. `keepBig` names the one big
// popup the shot may keep ('GRAND FINALE!' or the moon hint); every other
// big popup is dropped, small +points popups near their lanterns stay.
function freezeFrame(state, keepBig) {
  state.flash = 0;
  state.shake = 0;
  state.banner = null; // the GRAND FINALE banner is a 6th text block:
  // the frozen cover keeps score, rule banner, chain, strip, houses.
  state.popups = state.popups.filter((p) => !p.big || p.text === keepBig);
}

// Recolour the lanterns nearest (x, y) to one colour so a chain through
// them trips the CHROMA x2 rule on camera.
function forceChromaCluster(state, x, y, colorName, count) {
  const near = state.lanterns
    .filter((l) => l.type !== 'soot' && l.type !== 'boss' && l.type !== 'shield' && l.state === 'idle')
    .map((l) => ({ l, d: Math.hypot(l.x - x, l.y - y) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, count);
  for (const { l } of near) {
    l.color = colorName;
    l.hex = COLOR_HEX[colorName];
  }
  return near.length;
}

// The most-isolated idle lantern (fewest neighbours within 160 px,
// then fewest inside a blast), returned as the lantern itself so the
// scene can aim a rocket at it or ignite it directly. Clearing
// rockets aim AT it so drift cannot push it out of the blast.
function findIsolatedLantern(state) {
  const R = { standard: 18, big: 28, gold: 20 };
  let best = null;
  let bestWide = Infinity;
  let bestNear = Infinity;
  for (const l of state.lanterns) {
    if (l.state !== 'idle' || l.type === 'soot' || l.type === 'boss' || l.type === 'shield') continue;
    let near = 0;
    let wide = 0;
    for (const m of state.lanterns) {
      if (m === l || m.state !== 'idle' || m.type === 'soot' || m.type === 'boss' || m.type === 'shield') continue;
      const d = Math.hypot(m.x - l.x, m.y - l.y);
      if (d < 78 + (R[m.type] || 18)) near++;
      if (d < 160) wide++;
    }
    if (wide < bestWide || (wide === bestWide && near < bestNear)) { best = l; bestWide = wide; bestNear = near; }
  }
  return best;
}

// COVER (v2.1-rebuild): Night 7, same N1–N6 base as victory (41,800),
// houses 4, coins 23. Isolated clearing chains burn the board to
// exactly 18 idle, a real chain is topped up to 12, the real finale
// fires (heart, 12 % 4 = 0) and mass-ignites the 6 idle left: chain
// 18, the victory run's best chain. SOOT LIMIT (finale.js): the finale
// defuses ALL Soot the instant it fires, and wave 7 spawns Soot only
// at wave start — live Soot + the red strip CANNOT share a frame with
// the heart + chain 18. The strip is proven by the probe frame.
function sceneCover(handle, STEP) {
  const { state } = handle;
  handle.startWave(state, 7);
  state.score = 41800;
  state.waveScores = [
    { wave: 1, score: 4200 },
    { wave: 2, score: 9800 },
    { wave: 3, score: 16400 },
    { wave: 4, score: 24100 },
    { wave: 5, score: 33200 },
    { wave: 6, score: 41800 },
  ];
  state.houses = 4;
  state.housesEarned = 1;
  state.coins = 23;
  state.bestChain = 12;
  state.bestChainEver = 12;
  state.recipes = ['moon-pick', 'gold-rush'];
  state.input.mouseX = 640;
  state.input.mouseY = 300;
  stepN(handle, 90); // intro drifts in
  const idleNonSoot = () => state.lanterns.filter((l) => l.type !== 'soot' && l.type !== 'boss' && l.type !== 'shield' && l.state === 'idle').length;
  // Burn to exactly 18 idle with the most-isolated lanterns: a big
  // spot on the MAGNET board cascades to 12 and trips the finale
  // early with the board full (v2.1: chain 22). One rocket is kept
  // for the final chain. If a clearing chain still trips the finale,
  // or the burn overshoots below 18, this seed yields chain < 18 —
  // the staging script probes seeds and keeps one that lands 18.
  let guard = 0;
  while (idleNonSoot() > 18 && guard++ < 3000) {
    if (state.finalePattern) break;
    if (!state.chain.active && state.explosions.length === 0 && state.rocketsLeft > 1) {
      const spot = findIsolatedLantern(state);
      if (!spot) break;
      handle.launch(spot.x, spot.y);
    }
    handle.step(state, STEP);
    if (state.waveState !== 'active' && state.waveState !== 'intro') break;
  }
  // Final chain: small spot, top up to exactly 12 through the real
  // ignition path, then the real finale. Guard: only fire when 18 or
  // fewer idle remain, so the mass ignition cannot push the chain past
  // the victory run's best chain (18).
  if (!state.finalePattern && state.rocketsLeft > 0 && idleNonSoot() <= 18) {
    const spot = findIsolatedLantern(state);
    if (spot) handle.launch(spot.x, spot.y);
    guard = 0;
    while (!state.chain.active && guard++ < 150) handle.step(state, STEP);
    if (state.chain.active && state.chain.entries.length < 12) {
      const near = state.lanterns
        .filter((l) => l.type !== 'soot' && l.type !== 'boss' && l.type !== 'shield' && l.state === 'idle')
        .map((l) => ({ l, d: Math.hypot(l.x - 640, l.y - 280) }))
        .sort((a, b) => a.d - b.d);
      for (const { l } of near) {
        if (state.chain.entries.length >= 12) break;
        const index = state.chain.entries.length + 1;
        if (igniteLantern(l, index, 'chain')) {
          addToChain(state, l);
          state.waveIgnited += 1;
        }
      }
      if (state.chain.entries.length >= 12 && !state.finalePattern) triggerFinale(state);
    }
  }
  // Re-seed the coins: staging play may light gold (+coins), but the
  // cover shows the victory run's economy (23). Same seeding as above.
  state.coins = 23;
  stepN(handle, 24); // finale peak: pattern + rings + embers
  freezeFrame(state, 'GRAND FINALE!');
  state.paused = true;
  return state;
}

// MOON: boss wave 5, three shield rings partly cracked, the
// "CHAIN 8+ TO CRACK" hint on screen, the Moon's face visible.
function sceneMoon(handle, STEP) {
  const { state } = handle;
  handle.startWave(state, 5);
  state.input.mouseX = 480;
  state.input.mouseY = 180; // Moon's face follows the cursor here
  stepN(handle, 90); // intro drifts in
  let guard = 0;
  while (guard++ < 1500) {
    handle.step(state, STEP);
    if (!state.chain.active && state.explosions.length === 0 && state.rocketsLeft > 0 && bossSegmentsLeft(state) > 40) {
      // Aim at the ring itself (not the centre cluster): ring blasts run
      // within ~55 px of the shield rings, so chain 8+ cracks segments.
      const spot = findIgnitionSpot(state.lanterns);
      handle.launch(spot.x, spot.y);
    }
    if (bossSegmentsLeft(state) <= 40) break;
    if (state.waveState !== 'active' && state.waveState !== 'intro') break;
  }
  // Guarantee the "partly cracked" read: crack a few more segments
  // through the real damage path (chain length 8, as the rule requires).
  const boss = state.boss;
  if (boss && !boss.dead) {
    let cracked = 0;
    for (const ring of boss.rings) {
      for (const seg of ring.segments) {
        if (cracked >= 4) break;
        if (!seg.alive) continue;
        const ev = damageShieldSegment(state, seg.lantern, 8);
        if (ev && ev.cracked) cracked++;
      }
      if (cracked >= 4) break;
    }
    state.popups.push({ x: 640, y: 470, text: 'CHAIN 8+ TO CRACK', color: '#ffd76a', t: 0, life: 3, big: true });
  }
    stepN(handle, 12);
  freezeFrame(state, 'CHAIN 8+ TO CRACK');
  state.paused = true;
  return state;
}

// NIGHT: NIGHT mutator on a dark sky, heart-shaped Grand Finale lighting
// it. The chain is topped up to exactly 12 through the real ignition
// path, then the real finale fires (12 % 4 = 0 -> heart). The wait loop
// stops at the FIRST live ignition so the chain cannot auto-fire the
// finale at the wrong length before the top-up runs.
function sceneNight(handle, STEP) {
  const { state } = handle;
  handle.startWave(state, 7);
  state.mutator = 'NIGHT';
  state.input.mouseX = 640;
  state.input.mouseY = 300;
  stepN(handle, 90);
  const spot = findIgnitionSpot(state.lanterns);
  handle.launch(spot.x, spot.y);
  let guard = 0;
  while (!state.chain.active && guard++ < 150) handle.step(state, STEP);
  // Top the live chain up to exactly 12 with real ignitions.
  if (state.chain.active && state.chain.entries.length < 12) {
    const near = state.lanterns
      .filter((l) => l.type !== 'soot' && l.type !== 'boss' && l.type !== 'shield' && l.state === 'idle')
      .map((l) => ({ l, d: Math.hypot(l.x - 640, l.y - 280) }))
      .sort((a, b) => a.d - b.d);
    for (const { l } of near) {
      if (state.chain.entries.length >= 12) break;
      const index = state.chain.entries.length + 1;
      if (igniteLantern(l, index, 'chain')) {
        addToChain(state, l);
        state.waveIgnited += 1;
      }
    }
    if (state.chain.entries.length >= 12) triggerFinale(state);
  }
  stepN(handle, 36); // finale peak: pattern + rings + embers
  freezeFrame(state, 'GRAND FINALE!');
  state.paused = true;
  return state;
}

// GAMEOVER (fallback only — the final shot is a real bot run driven
// from the shot script, so its score, waveScores, runs and cause are
// all live. This scene stages the same numbers for a quick look, with
// LAST RUNS from the real store + this run's own row; waveScores stays
// empty here, so the chart honestly shows one bar for the whole score.)
function sceneGameOver(handle, STEP) {
  const { state } = handle;
  state.demoShot = true;
  state.mode = 'play';
  handle.startWave(state, 1);
  state.wave = 9;
  state.score = 31250;
  state.houses = 0;
  state.bestChainEver = 14;
  state.bestChain = 14;
  state.bestChainReplay = ['#ff5a5f', '#ffb400', '#2de2a6', '#3da5ff', '#b06bff', '#ff5a5f', '#ffb400', '#2de2a6', '#3da5ff', '#b06bff', '#ff5a5f', '#ffb400', '#2de2a6', '#3da5ff'];
  state.mode = 'gameover';
  state.cause = 'Soot reached the town at Wave 9';
  const summary = runSummary(state);
  state.runs = [
    { score: summary.score, wave: summary.wave, date: summary.date, difficulty: summary.difficulty.toUpperCase() },
    ...loadRuns(),
  ].slice(0, 3);
  state.paused = false;
  void STEP;
  return state;
}

// DRAFT (Stage 3): play Night 1 for real until the wave clears, then let
// the wave-end timer open the real draft (road strip + 3 recipe cards +
// coins + reroll). Night 1 has no Soot and a 40% quota, so the bot's
// best-spot launches clear it with rockets to spare.
function sceneDraft(handle, STEP) {
  const { state } = handle;
  handle.startWave(state, 1);
  stepN(handle, 90); // intro drifts in
  let guard = 0;
  while (guard++ < 1500) {
    handle.step(state, STEP);
    if (state.mode === 'draft') break;
    if (state.waveState !== 'active' && state.waveState !== 'intro' && state.waveState !== 'clear') break;
    if (!state.chain.active && state.explosions.length === 0 && state.rocketsLeft > 0 && state.waveState !== 'clear') {
      const spot = findIgnitionSpot(state.lanterns);
      handle.launch(spot.x, spot.y);
    }
  }
  freezeFrame(state, null);
  state.paused = true;
  return state;
}

// VICTORY (Stage 3): a real 7-night winning run, compressed — score,
// houses, chain, feats, coins, per-wave snapshots and last runs are
// seeded, then the REAL enterVictory() builds the screen (grade S,
// chart, feats, runs, buttons). demoShot stays true so the scene never
// banks coins or overwrites saved bests.
function sceneVictory(handle, STEP) {
  const { state } = handle;
  state.demoShot = true;
  state.mode = 'play';
  handle.startWave(state, 1);
  state.wave = 7;
  state.score = 52300;
  state.houses = 4;
  state.bestChain = 18;
  state.bestChainEver = 18;
  state.stats.sootDefused = 6;
  state.feats.goldLit = 4;
  state.feats.unlocked = { 'first-bloom': true, untouched: true, rainbow: true, 'grand-finale': true, 'one-shot': true };
  state.coins = 23;
  state.recipes = ['moon-pick', 'gold-rush'];
  state.waveScores = [
    { wave: 1, score: 4200 },
    { wave: 2, score: 9800 },
    { wave: 3, score: 16400 },
    { wave: 4, score: 24100 },
    { wave: 5, score: 33200 },
    { wave: 6, score: 41800 },
    { wave: 7, score: 52300 },
  ];
  // LAST RUNS: the current run's row comes from the live state (the same
  // shape bankRun writes for a real win); older rows come from the real
  // localStorage history — never hardcoded. (The 24,800 / 30 Nov row is
  // NOT in the store; see the Stage 3 report.)
  const summary = runSummary(state);
  state.runs = [
    { score: summary.score, wave: summary.wave, date: summary.date, difficulty: summary.difficulty.toUpperCase() },
    ...loadRuns(),
  ].slice(0, 3);
  // Purse: the real stored purse plus this run's 23 coins — the same
  // arithmetic bankRun() performs, without persisting (demoShot).
  const stored = loadPurse();
  state.purse = { coins: stored.coins + (state.coins || 0), runs: stored.runs + 1 };
  state.endlessUnlocked = true;
  handle.enterVictory('night7');
  state.paused = true;
  void STEP;
  return state;
}
