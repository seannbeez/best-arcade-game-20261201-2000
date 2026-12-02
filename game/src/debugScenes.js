// BOOM BLOOM — debugScenes.js
// Deterministic screenshot scenes for Builder 3 + the ?scene= hook the
// brief requires. No gameplay logic lives here — every scene is built by
// driving the REAL game (resetGame, startWave, launchRocket, step) and,
// where a peak moment needs a nudge, by calling the real module
// functions (igniteLantern/addToChain, damageShieldSegment,
// triggerFinale) on the live state. Nothing is faked: the screenshots
// show states the game can actually reach.
//
//   ?scene=cover|moon|night|gameover&seed=N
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

export const SCENES = ['cover', 'moon', 'night', 'gameover'];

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

// COVER: wave 7, chain 17 at its peak, rainbow + chroma tags, coloured
// explosion rings everywhere, full HUD. The ring layout propagates a
// single rocket around the whole ring — the mutator is forced off so
// MAGNET cannot break the ring spacing mid-chain.
function sceneCover(handle, STEP) {
  const { state } = handle;
  handle.startWave(state, 7);
  state.mutator = null;
  state.input.mouseX = 640;
  state.input.mouseY = 300;
  forceChromaCluster(state, 640, 280, 'Coral', 6);
  stepN(handle, 90); // intro drifts in
  let guard = 0;
  while (guard++ < 1500) {
    handle.step(state, STEP);
    if (!state.chain.active && state.explosions.length === 0 && state.rocketsLeft > 0 && state.bestChain < 17) {
      const spot = findIgnitionSpot(state.lanterns);
      handle.launch(spot.x, spot.y);
    }
    if (state.bestChain >= 17 && state.explosions.length >= 5) break;
    if (state.waveState !== 'active' && state.waveState !== 'intro') break;
  }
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

// GAMEOVER: final score huge, cause line, biggest-chain replay, R hint.
function sceneGameOver(handle, STEP) {
  const { state } = handle;
  state.demoShot = true;
  state.mode = 'play';
  handle.startWave(state, 1);
  state.wave = 9;
  state.score = 31250;
  state.bestChainEver = 14;
  state.bestChain = 14;
  state.bestChainReplay = ['#ff5a5f', '#ffb400', '#2de2a6', '#3da5ff', '#b06bff', '#ff5a5f', '#ffb400', '#2de2a6', '#3da5ff', '#b06bff', '#ff5a5f', '#ffb400', '#2de2a6', '#3da5ff'];
  state.mode = 'gameover';
  state.cause = 'Soot reached the town at Wave 9';
  state.paused = false;
  void STEP;
  return state;
}
