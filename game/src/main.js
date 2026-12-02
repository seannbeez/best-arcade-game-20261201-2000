// BOOM BLOOM — main.js
// ============================================================
// CONTRACT FOR BUILDER 2 — read this before touching the game.
// ------------------------------------------------------------
// `state` shape (created by createState, reset by resetGame):
//   mode: 'title' | 'play' | 'gameover'; paused, muted (bool)
//   time: seconds since load (real, always advances); tick: fixed steps
//   seed, rng: makeRng(seed) — the ONLY randomness in the sim
//   score, bestScore, bestChain (this run), bestChainEver (all runs),
//   bestChainReplay: [hex colours of the biggest chain, in order]
//   houses (3..5), wave, waveSpec, mutator, waveState: 'intro'|'active'|
//     'clear'|'missed', waveTimer, waveLanternTotal, waveIgnited
//   rocketsLeft, rocketsFiredThisWave
//   launcher: {x, y, cooldown, rocket: null | {x,y,tx,ty,angle,speed}}
//   lanterns: [lantern records — see lanterns.js header]
//   explosions: [explosion records — see explosions.js header]
//   chain: {active, entries:[{id,type,color,index}], points, colors[],
//     recentColors[], chromaUsed, startTick, rocketsUsed}
//   particles: [{x,y,vx,vy,life,maxLife,color,size}] (cap 1500)
//   popups: [{x,y,text,color,t,life,big}]
//   hang: {meter 0..100, active, refundedAtChain}
//   shake (px), hitStop (s), flash (0..1 red edge flash), banner
//   stars, buildings: precomputed decor (seeded, never in the sim rng)
//   stats: {shotsFired, chainsSettled, sootDefused, sootPopped}
//   cause: game-over line; input: the input.js object
//   audio: {ctx: AudioContext|null, unlocked, muted}
//
// Module exports (what each file owns):
//   config.js    — constants, WAVE_TABLE, waveSpec(w), sootSpeed(w)
//   rng.js       — mulberry32, makeRng, hashSeed
//   input.js     — createInput(canvas), moveLeft/Right, hangHeld, drains
//   launcher.js  — createLauncher, updateLauncher, tryLaunch,
//                  updateRocket, detonateEarly, rocketInFlight
//   lanterns.js  — makeLantern, igniteLantern, updateLanterns,
//                  liveLanterns / liveNonSoot / liveSoot
//   chain.js     — newChain, startChain, addToChain, chainHasLiveParts,
//                  settleChain, applySootBreak, canFinale (hook, false)
//   explosions.js— makeExplosion, updateExplosions, explosionAlpha,
//                  explosionIgnites
//   scoring.js   — PURE: ignitionPoints, chromaMultiplier, rainbowApplies,
//                  settlementBonus, frugalityMultiplier, settleChainTotal,
//                  waveClearBonus, extraHousesEarned
//   patterns.js  — layoutScatter/Rows/Ring/Pendulum/Mixed, assignTypes,
//                  updateLanternMotion, findIgnitionSpot, ensureSolvable
//   waves.js     — startWave, updateWave, quotaProgress, INTRO_SECONDS
//   hangtime.js  — createHang, timeScale, updateHang, resetHangRefund
//   render.js    — drawWorld(ctx, state, t) (sky/town/lanterns/blasts)
//   hud.js       — drawHUD(ctx, state) (score/chain/wave/houses/title/end)
//   main.js      — THIS FILE: loop, state machine, soot rules, settlement
//
// How to add things WITHOUT touching core (Builder 2):
//   mutators.js  — read state.mutator in step(); apply wind/magnet/night
//                  by nudging lantern.x / rocket angle / star alpha only.
//   bosses.js    — on wave >= BOSS_WAVE spawn THE MOON as a lantern with
//                  type 'boss' (radius/blast in config); it is just a
//                  lantern record with extra hp — reuse igniteLantern.
//   finale.js    — replace canFinale() (chain.js) with the real rule and
//                  call triggerFinale(state) from step() when it is true.
//   audio.js / music.js — replace the tiny sfx object below (same method
//                  names: blip, chord, noise) and drive music from
//                  state.wave / state.chain.entries.length.
//   particles.js — replace spawnBurst()/updateParticles() with a pool;
//                  keep the same state.particles record shape.
//   debugScenes.js — use ?shot=start|play|end (see readShotParams) and
//                  window.__BOOM_BLOOM__.state to jump to any scene.
// ============================================================

import { W, H, GROUND_Y, START_HOUSES, MAX_HOUSES, EXTRA_HOUSE_SCORES, MAX_PARTICLES, ROCKET_BLAST, FUSE_SECONDS } from './config.js';
import { makeRng, hashSeed } from './rng.js';
import { createInput, moveLeft, moveRight, hangHeld, drainClicks, drainKeyPresses } from './input.js';
import { createLauncher, updateLauncher, tryLaunch, updateRocket, detonateEarly } from './launcher.js';
import { makeLantern, igniteLantern, updateLanterns, liveNonSoot } from './lanterns.js';
import { newChain, startChain, addToChain, chainHasLiveParts, settleChain, applySootBreak } from './chain.js';
import { makeExplosion, updateExplosions, explosionIgnites } from './explosions.js';
import { SOOT_DEFUSE_POINTS, SOOT_CHAIN_PENALTY, waveClearBonus, extraHousesEarned } from './scoring.js';
import { updateLanternMotion, findIgnitionSpot } from './patterns.js';
import { startWave, updateWave } from './waves.js';
import { createHang, timeScale, updateHang, resetHangRefund } from './hangtime.js';
import { drawWorld } from './render.js';
import { drawHUD } from './hud.js';
import { sootSpeed } from './config.js';

const STEP = 1 / 60;

// ---------- tiny WebAudio blips (Builder 2 replaces with audio.js/music.js;
// same method names: blip(freq, dur, type, gain), chord(freqs), noise(dur)) ----------
const sfx = {
  ctx: null,
  unlocked: false,
  muted: false,
  unlock() {
    if (this.unlocked) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.unlocked = true;
    } catch {
      this.ctx = null;
    }
  },
  blip(freq, dur, type, gain) {
    if (!this.ctx || this.muted) return;
    try {
      const t = this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(gain || 0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + (dur || 0.15));
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(t);
      o.stop(t + (dur || 0.15));
    } catch { /* audio is cosmetic; never break the game */ }
  },
  // Pentatonic pop: degree 0..4 -> C major pentatonic (C D E G A).
  pop(degree) {
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0];
    this.blip(scale[degree % 5], 0.18, 'triangle', 0.14);
  },
  boom() {
    this.blip(110, 0.3, 'sine', 0.2);
  },
  bad() {
    this.blip(160, 0.25, 'sawtooth', 0.08);
  },
};

// ---------- state ----------
function buildDecor(seed) {
  const rng = makeRng(hashSeed('sky-' + seed));
  const stars = [];
  for (let i = 0; i < 130; i++) {
    stars.push({ x: rng.range(0, W), y: rng.range(0, 420), r: rng.range(1, 2.4), phase: rng.range(0, Math.PI * 2), tw: rng.range(0.6, 2.2) });
  }
  const buildings = [];
  let x = 0;
  while (x < W) {
    const w = rng.range(36, 90);
    const h = rng.range(22, 70);
    const windows = [];
    const cols = Math.floor(w / 14);
    const rows = Math.floor(h / 16);
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        if (rng.next() < 0.45) windows.push([6 + c * 14, 8 + r * 16]);
      }
    }
    buildings.push({ x, w, h, hat: rng.next() < 0.4, windows });
    x += w + rng.range(2, 10);
  }
  return { stars, buildings };
}

export function createState(seed, canvas, input) {
  const decor = buildDecor(seed);
  const bestScore = loadBest();
  return {
    mode: 'title',
    paused: false,
    time: 0,
    tick: 0,
    seed,
    rng: makeRng(seed),
    score: 0,
    bestScore,
    bestChain: 0,
    bestChainEver: loadBestChain(),
    bestChainReplay: [],
    houses: START_HOUSES,
    housesEarned: 0,
    wave: 0,
    waveSpec: null,
    mutator: null,
    waveState: 'intro',
    waveTimer: 0,
    waveTime: 0,
    waveLanternTotal: 0,
    waveIgnited: 0,
    rocketsLeft: 0,
    rocketsFiredThisWave: 0,
    launcher: createLauncher(),
    lanterns: [],
    explosions: [],
    chain: newChain(),
    particles: [],
    popups: [],
    hang: createHang(),
    shake: 0,
    hitStop: 0,
    flash: 0,
    banner: null,
    chainPulse: 0,
    stars: decor.stars,
    buildings: decor.buildings,
    stats: { shotsFired: 0, chainsSettled: 0, sootDefused: 0, sootPopped: 0 },
    cause: '',
    input,
    canvas,
    restartCount: 0,
    demoShot: false, // true only for the ?shot=end demo screen (no saving)
    autoShot: 0, // ?shot=play helper: seconds until the scripted first launch
    shotMode: 'start',
  };
}

function loadBest() {
  try {
    return Number(window.localStorage.getItem('boom-bloom-best') || 0) || 0;
  } catch {
    return 0;
  }
}
function loadBestChain() {
  try {
    return Number(window.localStorage.getItem('boom-bloom-best-chain') || 0) || 0;
  } catch {
    return 0;
  }
}
function saveBest(state) {
  if (state.demoShot) return; // ?shot=end demo must never pollute bests
  try {
    if (state.score > state.bestScore) {
      window.localStorage.setItem('boom-bloom-best', String(state.score));
      state.bestScore = state.score;
    }
    if (state.bestChain > state.bestChainEver) {
      window.localStorage.setItem('boom-bloom-best-chain', String(state.bestChain));
      state.bestChainEver = state.bestChain;
    }
  } catch { /* storage unavailable: best score is session-only */ }
}

// ---------- helpers ----------
function addPopup(state, x, y, text, color, big) {
  state.popups.push({ x, y, text, color: color || '#ffffff', t: 0, life: big ? 1.6 : 1.1, big: !!big });
}

function spawnBurst(state, x, y, color, n, speed) {
  for (let i = 0; i < n; i++) {
    if (state.particles.length >= MAX_PARTICLES) return;
    const a = state.rng.next() * Math.PI * 2;
    const v = (speed || 160) * (0.3 + state.rng.next() * 0.9);
    state.particles.push({
      x, y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 40,
      life: 0.5 + state.rng.next() * 0.5,
      maxLife: 1,
      color,
      size: 2 + state.rng.next() * 3,
    });
  }
  for (const p of state.particles) p.maxLife = Math.max(p.maxLife, p.life);
}

function updateParticles(state, dt) {
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      state.particles.splice(i, 1);
      continue;
    }
    p.vy += 220 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
}

function updatePopups(state, dt) {
  for (let i = state.popups.length - 1; i >= 0; i--) {
    const p = state.popups[i];
    p.t += dt;
    if (p.t >= p.life) state.popups.splice(i, 1);
  }
}

function loseHouse(state, cause) {
  state.houses -= 1;
  state.flash = 1;
  if (state.houses <= 0) {
    state.houses = 0;
    gameOver(state, cause);
  }
}

function checkExtraHouse(state) {
  const earned = extraHousesEarned(state.score, EXTRA_HOUSE_SCORES);
  if (earned > state.housesEarned) {
    state.housesEarned = earned;
    if (state.houses < MAX_HOUSES) {
      state.houses += 1;
      addPopup(state, 640, 200, 'EXTRA HOUSE!', '#ffd76a', true);
      sfx.blip(880, 0.3, 'triangle', 0.15);
    }
  }
}

function gameOver(state, cause) {
  if (state.mode === 'gameover') return;
  state.mode = 'gameover';
  state.cause = cause;
  saveBest(state);
  sfx.bad();
}

// ---------- ignition / explosion core ----------
function detonateAt(state, x, y, blast, source, chainIndex) {
  const e = makeExplosion(x, y, blast, source, chainIndex);
  state.explosions.push(e);
  spawnBurst(state, x, y, '#ffd76a', 14, 200);
  if (blast >= 120) state.shake = Math.max(state.shake, 7);
  else if (blast >= 90) state.shake = Math.max(state.shake, 4);
  else state.shake = Math.max(state.shake, 2.5);
  sfx.boom();
  // Ignite everything the fresh ring already touches.
  igniteFromExplosion(state, e);
}

function igniteFromExplosion(state, e) {
  for (const l of state.lanterns) {
    if (l.state !== 'idle') continue;
    if (!explosionIgnites(e, l)) continue;
    if (l.type === 'soot') {
      if (e.source === 'rocket') {
        // (a) Rocket-lit soot: DEFUSED. +100, neutral puff, no penalty.
        l.state = 'dead';
        state.score += SOOT_DEFUSE_POINTS;
        state.stats.sootDefused += 1;
        addPopup(state, l.x, l.y - 10, '+100 DEFUSED', '#e8ecff', false);
        spawnBurst(state, l.x, l.y, '#9aa0b5', 10, 120);
        sfx.blip(660, 0.12, 'sine', 0.1);
        checkExtraHouse(state);
      } else {
        // (b) Chain-lit soot: POP. Breaks the chain: -3, -200, no spread.
        l.state = 'dead';
        state.score = Math.max(0, state.score - SOOT_CHAIN_PENALTY);
        state.stats.sootPopped += 1;
        const cut = applySootBreak(state);
        void cut;
        addPopup(state, l.x, l.y - 10, 'SOOT! -200', '#ff3b3b', true);
        spawnBurst(state, l.x, l.y, '#ff3b3b', 16, 180);
        state.hitStop = 0.04; // 40 ms hit-stop
        sfx.bad();
      }
      continue;
    }
    // Normal lantern: join (or start) the chain, then fuse.
    if (!state.chain.active) {
      startChain(state);
      resetHangRefund(state.hang);
    }
    const index = state.chain.entries.length + 1;
    if (igniteLantern(l, index, e.source)) {
      const res = addToChain(state, l);
      state.waveIgnited += 1;
      state.score += res.points;
      state.chainPulse = 1;
      addPopup(state, l.x, l.y - 24, '+' + res.points, l.hex || '#ffffff', false);
      if (res.chroma) addPopup(state, l.x, l.y - 52, 'CHROMA x2', '#2de2a6', true);
      if (res.rainbowSoFar && state.chain.colors.length === 5) {
        addPopup(state, 640, 170, 'RAINBOW CHAIN!', '#b06bff', true);
      }
      // Pentatonic pop by colour degree.
      const degree = { Coral: 0, Amber: 1, Jade: 2, Azure: 3, Violet: 4 }[l.color] || 0;
      sfx.pop(degree);
      checkExtraHouse(state);
    }
  }
}

// A fused lantern's fuse ran out: it detonates with its own blast radius.
function onLanternDetonate(state, lantern) {
  detonateAt(state, lantern.x, lantern.y, lantern.blast, 'lantern', lantern.chainIndex);
  spawnBurst(state, lantern.x, lantern.y, lantern.hex || '#ffffff', 18, 240);
}

// ---------- wave flow ----------
function onWaveEnd(state, result) {
  if (result === 'clear') {
    const oneShot = state.rocketsFiredThisWave === 1;
    const bonus = waveClearBonus(state.rocketsLeft, state.wave, oneShot);
    state.score += bonus;
    state.banner = {
      text: oneShot ? 'ONE SHOT!' : 'WAVE CLEAR',
      sub: '+' + bonus + (oneShot ? '  ·  CLEARED WITH ONE ROCKET (x3)' : ''),
      t: 1.4,
    };
    checkExtraHouse(state);
    sfx.blip(784, 0.25, 'triangle', 0.14);
  } else {
    loseHouse(state, 'The sky went dark at Wave ' + state.wave);
    if (state.mode === 'gameover') return;
    state.banner = { text: 'THE SKY WENT DARK', sub: 'QUOTA MISSED — A HOUSE GOES DARK', t: 1.4 };
    sfx.bad();
  }
}

// ---------- per-step update ----------
// dtReal: real seconds this step (1/60). The sim advances by
// dtScaled = dtReal * timeScale (0.3 in Hang Time, else 1).
function step(state, dtReal) {
  state.tick += 1;
  if (state.mode === 'title') {
    drainClicks(state.input);
    drainKeyPresses(state.input);
    state.time += dtReal;
    return;
  }
  if (state.mode === 'gameover') {
    handleGameOverInput(state);
    state.time += dtReal;
    updatePopups(state, dtReal);
    return;
  }
  if (state.paused) {
    handlePausedInput(state);
    return;
  }

  // Hit-stop freezes the sim briefly (40 ms on soot-in-chain).
  if (state.hitStop > 0) {
    state.hitStop -= dtReal;
    return;
  }

  handlePlayInput(state, dtReal);

  const holding = hangHeld(state.input);
  updateHang(state.hang, dtReal, holding, state.chain.entries.length);
  const scale = timeScale(state.hang);
  const dt = dtReal * scale;
  state.time += dtReal;

  // Wave director (intro banner, end detection).
  const waveEvent = updateWave(state, dt);
  if (waveEvent) onWaveEnd(state, waveEvent);

  // Clear / missed banner: 1.4 s, then the next wave drifts in.
  if ((state.waveState === 'clear' || state.waveState === 'missed') && state.mode === 'play') {
    state.waveTimer -= dt;
    if (state.banner) state.banner.t -= dtReal;
    if (state.waveTimer <= 0) {
      if (state.houses <= 0) {
        gameOver(state, state.cause || 'The town has no houses left.');
      } else {
        startWave(state, state.wave + 1);
      }
    }
  }
  if (state.banner && state.waveState !== 'clear' && state.waveState !== 'missed') {
    state.banner.t -= dtReal;
    if (state.banner.t <= 0) state.banner = null;
  }

  // Launcher + rocket (launcher moves in real time even in Hang Time).
  updateLauncher(state.launcher, state.input, dtReal);
  updateRocket(state.launcher, dt, (x, y, blast) => {
    detonateAt(state, x, y, blast, 'rocket', 0);
  });

  // Lantern motion + soot falling.
  state.waveTime += dt;
  for (const l of state.lanterns) {
    if (l.state === 'dead') continue;
    if (l.enter > 0) l.enter = Math.max(0, l.enter - dt * 1.4);
    if (l.type === 'soot') {
      l.y += sootSpeed(state.wave) * dt;
      if (l.y > GROUND_Y) {
        // (c) Soot reached the ground: -1 house, red flash, gone.
        l.state = 'dead';
        addPopup(state, l.x, GROUND_Y - 30, 'SOOT REACHED THE TOWN!', '#ff3b3b', true);
        loseHouse(state, 'Soot reached the town at Wave ' + state.wave);
      }
    } else {
      updateLanternMotion(l, state.waveTime, state.wave);
    }
  }

  // Fuse countdowns -> detonations (which ignite neighbours via the new
  // explosion's fresh-ring check + the per-step sweep below).
  updateLanterns(state.lanterns, dt, (l) => onLanternDetonate(state, l));

  // Explosions grow; while a ring is up it keeps igniting lanterns it
  // reaches (the current-radius rule, tested every step).
  updateExplosions(state.explosions, dt);
  for (const e of state.explosions) igniteFromExplosion(state, e);

  // Chain settlement: active chain with no live fuse / chain explosion.
  if (state.chain.active && !chainHasLiveParts(state)) {
    const summary = settleChain(state);
    if (summary) {
      state.score += summary.add;
      state.stats.chainsSettled += 1;
      if (summary.length >= 5) {
        addPopup(state, 640, 200, 'CHAIN ' + summary.length + '  +' + summary.add + (summary.rainbow ? '  RAINBOW x1.5' : ''), '#ffd76a', true);
        // Biggest-chain replay memory for the game-over screen.
        if (summary.length > state.bestChainReplay.length) {
          state.bestChainReplay = summary.entryColors.map((name) => {
            const map = { Coral: '#ff5a5f', Amber: '#ffb400', Jade: '#2de2a6', Azure: '#3da5ff', Violet: '#b06bff' };
            return map[name] || '#ffffff';
          });
        }
      } else {
        addPopup(state, 640, 200, '+' + summary.add, '#ffffff', false);
      }
      checkExtraHouse(state);
    }
  }

  // Decay + housekeeping.
  if (state.chainPulse > 0) state.chainPulse = Math.max(0, state.chainPulse - dtReal * 3);
  if (state.shake > 0) state.shake = Math.max(0, state.shake - dtReal * 26);
  if (state.flash > 0) state.flash = Math.max(0, state.flash - dtReal * 1.5);
  updateParticles(state, dt);
  updatePopups(state, dtReal);

  // Sweep dead lanterns once the board is quiet (keeps arrays small).
  if (state.explosions.length === 0 && !state.chain.active) {
    state.lanterns = state.lanterns.filter((l) => l.state !== 'dead');
  }

  // ?shot=play helper: one scripted launch at the best ignition spot so
  // screenshots show a real chain.
  if (state.autoShot > 0) {
    state.autoShot -= dtReal;
    if (state.autoShot <= 0) {
      const spot = findIgnitionSpot(state.lanterns);
      launchRocket(state, spot.x, spot.y);
    }
  }
}

function launchRocket(state, tx, ty) {
  if (state.mode !== 'play' || state.paused) return false;
  if (state.rocketsLeft <= 0) return false;
  const ok = tryLaunch(state.launcher, tx, ty, true);
  if (ok) {
    state.rocketsLeft -= 1;
    state.rocketsFiredThisWave += 1;
    state.stats.shotsFired += 1;
    sfx.blip(392, 0.12, 'square', 0.07);
  }
  return ok;
}

function handlePlayInput(state, dtReal) {
  void dtReal;
  const input = state.input;
  for (const code of drainKeyPresses(input)) {
    if (code === 'KeyR') {
      resetGame(state);
      return;
    }
    if (code === 'KeyP') {
      state.paused = true;
      return;
    }
    if (code === 'KeyM') {
      sfx.muted = !sfx.muted;
    }
    if (code === 'Space') {
      // Space with a rocket flying = early detonation; without one, launch
      // at the cursor (same as a click).
      if (state.launcher.rocket) detonateEarly(state.launcher, (x, y, blast) => detonateAt(state, x, y, blast, 'rocket', 0));
      else launchRocket(state, input.mouseX, input.mouseY);
    }
  }
  for (const click of drainClicks(input)) {
    void click;
    if (state.launcher.rocket) {
      detonateEarly(state.launcher, (x, y, blast) => detonateAt(state, x, y, blast, 'rocket', 0));
    } else {
      launchRocket(state, input.mouseX, input.mouseY);
    }
  }
}

function handlePausedInput(state) {
  for (const code of drainKeyPresses(state.input)) {
    if (code === 'KeyP') state.paused = false;
    if (code === 'KeyR') resetGame(state);
    if (code === 'KeyM') sfx.muted = !sfx.muted;
  }
  drainClicks(state.input);
}

function handleGameOverInput(state) {
  for (const code of drainKeyPresses(state.input)) {
    if (code === 'KeyR') resetGame(state);
  }
  drainClicks(state.input);
}

function handleTitleInput(state) {
  let start = false;
  if (drainClicks(state.input).length > 0) start = true;
  for (const code of drainKeyPresses(state.input)) {
    void code;
    start = true;
  }
  if (start) {
    sfx.unlock();
    state.mode = 'play';
    startWave(state, 1);
    if (state.shotMode === 'play') state.autoShot = 0.6;
  }
}

function resetGame(state) {
  const seed = hashSeed('boom-' + state.seed + '-' + state.restartCount);
  state.restartCount += 1;
  const keepBest = state.bestScore;
  const keepChainEver = state.bestChainEver;
  const fresh = createState(seed, state.canvas, state.input);
  // Keep the same canvas/input objects and the all-time bests.
  Object.assign(state, fresh, {
    input: state.input,
    canvas: state.canvas,
    bestScore: keepBest,
    bestChainEver: keepChainEver,
    restartCount: state.restartCount,
  });
  state.mode = 'play';
  startWave(state, 1);
}

// ---------- boot / loop ----------
function readShotParams(state) {
  try {
    const q = new URLSearchParams(window.location.search);
    const shot = q.get('shot');
    if (shot === 'play' || shot === 'end' || shot === 'start') state.shotMode = shot;
    const seed = q.get('seed');
    if (seed) {
      state.seed = hashSeed('shot-' + seed);
      state.rng = makeRng(state.seed);
    }
  } catch { /* no query params: title screen */ }
}

function boot() {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const input = createInput(canvas);
  const seed = hashSeed('boom-bloom-' + new Date().toISOString().slice(0, 10));
  const state = createState(seed, canvas, input);
  readShotParams(state);

  // Debug handle for Builder 2/3 (headless playtests, debugScenes.js).
  window.__BOOM_BLOOM__ = { state, sfx, STEP };

  if (state.shotMode === 'play') {
    state.mode = 'play';
    startWave(state, 1);
    state.autoShot = 0.6;
  } else if (state.shotMode === 'end') {
    state.demoShot = true; // demo screen: show a final score, save nothing
    state.mode = 'play';
    startWave(state, 1);
    state.wave = 9; // demo reached Wave 9 (matches the cause line below)
    state.score = 24800;
    state.bestChainEver = 14;
    state.bestChainReplay = ['#ff5a5f', '#ffb400', '#2de2a6', '#3da5ff', '#b06bff', '#ff5a5f', '#ffb400', '#2de2a6', '#3da5ff', '#b06bff', '#ff5a5f', '#ffb400', '#2de2a6', '#3da5ff'];
    gameOver(state, 'Soot reached the town at Wave 9');
  }

  let last = performance.now();
  let acc = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    let dtReal = (now - last) / 1000;
    last = now;
    if (dtReal > 0.1) dtReal = 0.1; // tab-switch guard
    if (state.mode === 'title') handleTitleInput(state);
    acc += dtReal;
    let guard = 0;
    while (acc >= STEP && guard < 5) {
      step(state, STEP);
      acc -= STEP;
      guard++;
    }
    if (guard >= 5) acc = 0;

    // Render (shake offset is visual only — it never touches the sim).
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    if (state.shake > 0) {
      const mag = state.shake;
      ctx.translate((Math.random() * 2 - 1) * mag, (Math.random() * 2 - 1) * mag);
    }
    drawWorld(ctx, state, state.time);
    ctx.restore();
    drawHUD(ctx, state);
    // Red edge flash when a house is lost.
    if (state.flash > 0) {
      ctx.save();
      ctx.strokeStyle = `rgba(255,59,59,${state.flash * 0.9})`;
      ctx.lineWidth = 14;
      ctx.strokeRect(7, 7, W - 14, H - 14);
      ctx.restore();
    }
  }
  requestAnimationFrame(frame);
}

boot();
