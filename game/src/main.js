// BOOM BLOOM — main.js
// ============================================================
// CONTRACT FOR BUILDER 2 — read this before touching the game.
// ------------------------------------------------------------
// `state` shape (created by createState, reset by resetGame):
//   mode: 'title' | 'play' | 'draft' | 'gameover'; paused, muted (bool)
//   time: seconds since load (real, always advances); tick: fixed steps
//   seed, rng: makeRng(seed) — the ONLY randomness in the sim
//   score, bestScore, bestChain (this run), bestChainEver (all runs),
//   bestChainReplay: [hex colours of the biggest chain, in order]
//   houses (3..5), wave, waveSpec, mutator, waveState: 'intro'|'active'|
//     'clear'|'missed', waveTimer, waveLanternTotal, waveIgnited
//   Stage 1 (v2) additions: difficulty ('gentle'|'festival'|'typhoon',
//     title keys 1/2/3 or box click), difficultyBests {id: best},
//     scoreMult (0.75/1/1.5, applied at every banking point in main.js
//     + the Moon kill reward in bosses.js), nextWaveSpec (INCOMING
//     panel), nightName, nightsToFinale
//   Stage 2 (v2) additions: coins (run counter, reroll currency),
//     recipes [picked ids] + recipeMods (blastMult/crackAt/sootMult/
//     sootCut/sootPenalty), feats {unlocked, goldLit} (feats.js),
//     draft (the open draft offer or null), purse + runs (persisted,
//     feats.js), sootLandedThisWave, housesLostRun, secondWindWave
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
// Builder 2 delivered (2026-12-02): mutators.js (WIND/MAGNET/NIGHT from
// W6, one per non-boss wave), bosses.js (THE MOON on waves 5/10/15...),
// finale.js (Grand Finale at chain 12+), audio.js + music.js (WebAudio
// pentatonic bells, pad drone, BPM 90->140), particles.js (embers /
// sparks / rings, cap 1500), debugScenes.js (?scene= + window.__boom).
// Boss waves have NO quota; mutators read state.mutator in step();
// finale fires via canFinale() in chain.js + triggerFinale(state).
// Debug: window.__BOOM_BLOOM__ = {state, sfx, STEP, step, launch,
// startWave, resetGame, gameOver}; window.__boom = {advance(ticks),
// setScene(name, seed), pause(), state()}.
// ============================================================

import { W, H, GROUND_Y, START_HOUSES, MAX_HOUSES, EXTRA_HOUSE_SCORES, ROCKET_BLAST, FUSE_SECONDS, DIFFICULTY_IDS, difficultyFor, WIN_CONDITION, isBossWave } from './config.js';
import { makeRng, hashSeed } from './rng.js';
import { createInput, moveLeft, moveRight, hangHeld, drainClicks, drainKeyPresses } from './input.js';
import { createLauncher, updateLauncher, tryLaunch, updateRocket, detonateEarly } from './launcher.js';
import { makeLantern, igniteLantern, updateLanterns } from './lanterns.js';
import { newChain, startChain, addToChain, chainHasLiveParts, settleChain, applySootBreak, canFinale } from './chain.js';
import { makeExplosion, updateExplosions, explosionIgnites } from './explosions.js';
import { SOOT_DEFUSE_POINTS, SOOT_CHAIN_PENALTY, waveClearBonus, extraHousesEarned, coinsForChain, COIN_WAVE_CLEAR, GOLD_COIN, BIG_COIN } from './scoring.js';
import { updateLanternMotion, findIgnitionSpot } from './patterns.js';
import { startWave, updateWave } from './waves.js';
import { createHang, timeScale, updateHang, resetHangRefund } from './hangtime.js';
import { drawWorld } from './render.js';
import { drawHUD, difficultyAtPoint } from './hud.js';
import { sootSpeed } from './config.js';
import { applyMutator } from './mutators.js';
import { updateBoss, damageShieldSegment, hitMoonCore, bossFail } from './bosses.js';
import { triggerFinale, paintFinaleSky } from './finale.js';
import { createAudio } from './audio.js';
import { spawnBurst, updateParticles } from './particles.js';
import { setupDebugScenes } from './debugScenes.js';
import { hasRecipe } from './recipes.js';
import { createDraft, rerollDraft, pickDraftCard, draftAtPoint } from './draft.js';
import { createFeatState, updateFeats, bankRun, loadPurse, loadRuns, runSummary, recordWin } from './feats.js';

const STEP = 1 / 60;

// ---------- audio: WebAudio synthesis (audio.js / music.js) ----------
// Same method names the core already used (blip, chord, noise, pop,
// boom, bad) plus launch / defuse / finale / waveClear / houseLost /
// crack / moonHit. Master gain 0.35, M mutes. No audio files, no network.
const sfx = createAudio();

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
  const difficulty = loadDifficulty();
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
    // Stage 1, item 8 — difficulty picker (title, keys 1/2/3 or click).
    // scoreMult scales every banked point (see scaledScore below);
    // difficultyBests keeps one BEST per difficulty in localStorage.
    difficulty,
    difficultyBests: loadDifficultyBests(),
    scoreMult: difficultyFor(difficulty).mult,
    houses: START_HOUSES,
    housesEarned: 0,
    wave: 0,
    waveSpec: null,
    nextWaveSpec: null,
    nightName: null,
    nightsToFinale: null,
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
    // Builder 2 state: boss, mutator wind, finale.
    boss: null,          // THE MOON record (bosses.js) or null
    bossRetries: 0,      // boss-fail restarts used this boss wave
    bossWaveNum: 0,      // wave the retry counter belongs to
    bossOutcome: null,   // 'retry' | 'sets' after a bossfail
    wind: { dir: 0, speed: 0 }, // current wind, written by mutators.js
    finaleSlow: 0,       // seconds of 0.25x slow-mo left (Grand Finale)
    finalePattern: null, // {shape, points, t, life} — painted sky figure
    audioWave: 0,        // last wave the pad/bpm were tuned to
    // Stage 2 (v2) additions: draft + coins + feats + road.
    // coins: the run's spendable counter (rerolls); banked to the
    // workshop purse at game over / victory (feats.js bankRun).
    // recipes: picked recipe ids (last the run); recipeMods: numeric
    // tweaks applyRecipe() wrote (blastMult, crackAt, sootMult, ...).
    // feats: per-run feat state (feats.js); draft: the open draft or
    // null; purse/runs: persisted records for the game-over screen.
    coins: 0,
    recipes: [],
    recipeMods: {},
    feats: createFeatState(),
    draft: null,
    purse: loadPurse(),
    runs: loadRuns(),
    runBanked: false,
    sootLandedThisWave: 0,
    housesLostRun: 0,
    secondWindWave: 0, // wave the once-per-wave Second Wind was used on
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
function loadDifficulty() {
  try {
    const id = window.localStorage.getItem('boom-bloom-difficulty') || 'festival';
    return difficultyFor(id).id;
  } catch {
    return 'festival';
  }
}
function loadDifficultyBests() {
  const out = {};
  for (const id of DIFFICULTY_IDS) {
    try {
      out[id] = Number(window.localStorage.getItem('boom-bloom-best-' + id) || 0) || 0;
    } catch {
      out[id] = 0;
    }
  }
  return out;
}
// Title-screen difficulty switch (keys 1/2/3 or a box click). Persists
// the choice; the score multiplier follows from config.DIFFICULTIES.
function setDifficulty(state, id) {
  const d = difficultyFor(id);
  state.difficulty = d.id;
  state.scoreMult = d.mult;
  try {
    window.localStorage.setItem('boom-bloom-difficulty', d.id);
  } catch { /* storage unavailable: choice is session-only */ }
}
// Difficulty score multiplier, applied at every banking point so a
// chain's full value (live ignition + settlement uplift) scales exactly
// once: total x mult. FESTIVAL x1 = the v1 numbers, untouched.
function scaledScore(state, pts) {
  return Math.round(pts * (state.scoreMult || 1));
}
function saveBest(state) {
  if (state.demoShot) return; // ?shot=end demo must never pollute bests
  try {
    if (state.score > state.bestScore) {
      window.localStorage.setItem('boom-bloom-best', String(state.score));
      state.bestScore = state.score;
    }
    const id = state.difficulty || 'festival';
    if (state.score > (state.difficultyBests[id] || 0)) {
      window.localStorage.setItem('boom-bloom-best-' + id, String(state.score));
      state.difficultyBests[id] = state.score;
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

function updatePopups(state, dt) {
  for (let i = state.popups.length - 1; i >= 0; i--) {
    const p = state.popups[i];
    p.t += dt;
    if (p.t >= p.life) state.popups.splice(i, 1);
  }
}

function loseHouse(state, cause) {
  state.houses -= 1;
  state.housesLostRun = (state.housesLostRun || 0) + 1;
  state.flash = 1;
  if (state.houses <= 0) {
    state.houses = 0;
    gameOver(state, cause);
  }
}

// Newly unlocked feats get a gold popup each (feats.js returns them).
function announceFeats(state, newly) {
  if (!newly || !newly.length) return;
  for (const feat of newly) {
    addPopup(state, 640, 240, 'FEAT! ' + feat.icon + ' ' + feat.name.toUpperCase(), '#ffd76a', true);
  }
  sfx.blip(880, 0.3, 'triangle', 0.15);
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
  // Stage 2: bank unspent coins into the workshop purse and record the
  // run in the last-3 list (feats.js; skipped for demo shots, guarded
  // against double-banking by state.runBanked).
  bankRun(state);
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
    // Boss records never join a chain — the Moon owns its own rules.
    if (l.type === 'shield') {
      const chainLen = state.chain.active ? state.chain.entries.length : 0;
      const ev = damageShieldSegment(state, l, chainLen);
      if (ev && ev.cracked) sfx.crack();
      // Stage 2 feat 'moonbreaker': a whole ring shattered.
      if (ev && ev.ringBroken) announceFeats(state, updateFeats(state, { type: 'ring-broken' }));
      continue;
    }
    if (l.type === 'boss') {
      const res = hitMoonCore(state);
      if (res === 'hit' || res === 'killed') {
        sfx.moonHit();
        if (res === 'killed') {
          // The Moon falls — the sky itself celebrates.
          if (state.chain.active) {
            const fin = triggerFinale(state);
            if (fin) sfx.finale(fin.chainLen);
          } else {
            paintFinaleSky(state, 'crown');
            sfx.finale(12);
          }
        }
      }
      continue;
    }
    if (l.type === 'soot') {
      if (e.source === 'rocket') {
        // (a) Rocket-lit soot: DEFUSED. +100, neutral puff, no penalty.
        l.state = 'dead';
        state.score += scaledScore(state, SOOT_DEFUSE_POINTS);
        state.stats.sootDefused += 1;
        addPopup(state, l.x, l.y - 10, '+100 DEFUSED', '#e8ecff', false);
        spawnBurst(state, l.x, l.y, '#9aa0b5', 10, 120);
        sfx.defuse();
        checkExtraHouse(state);
      } else {
        // (b) Chain-lit soot: POP. Breaks the chain: -3, -200, no spread.
        // Stage 2 recipe 'chain-mail': cut -1 and penalty -100.
        const penalty = (state.recipeMods && state.recipeMods.sootPenalty) || SOOT_CHAIN_PENALTY;
        l.state = 'dead';
        state.score = Math.max(0, state.score - penalty);
        state.stats.sootPopped += 1;
        const cut = applySootBreak(state);
        void cut;
        addPopup(state, l.x, l.y - 10, 'SOOT! -' + penalty, '#ff3b3b', true);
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
      state.score += scaledScore(state, res.points);
      state.chainPulse = 1;
      addPopup(state, l.x, l.y - 24, '+' + res.points, l.hex || '#ffffff', false);
      if (res.chroma) addPopup(state, l.x, l.y - 52, 'CHROMA x2', '#2de2a6', true);
      if (res.rainbowSoFar && state.chain.colors.length === 5) {
        addPopup(state, 640, 170, 'RAINBOW CHAIN!', '#b06bff', true);
      }
      // Pentatonic pop by colour degree; the note climbs one step per
      // 5 chain entries (music.js), so long chains keep rising.
      const degree = { Coral: 0, Amber: 1, Jade: 2, Azure: 3, Violet: 4 }[l.color] || 0;
      sfx.pop(degree, state.chain.entries.length);
      checkExtraHouse(state);
      // Stage 2 coins + recipes, all from this ignition:
      // - Gold drops a coin (2 with 'gold-rush'); Big drops one with
      //   'big-bloom'. Gold also feeds the 'gold-rush' feat (3 per run).
      // - 'tenth-volley': every 10th kill in a chain fires a free rocket.
      if (l.type === 'gold') {
        const coins = hasRecipe(state, 'gold-rush') ? GOLD_COIN * 2 : GOLD_COIN;
        state.coins = (state.coins || 0) + coins;
        addPopup(state, l.x, l.y - 44, '+' + coins + ' COIN', '#ffd76a', false);
        announceFeats(state, updateFeats(state, { type: 'gold-lit' }));
      } else if (l.type === 'big' && hasRecipe(state, 'big-bloom')) {
        state.coins = (state.coins || 0) + BIG_COIN;
        addPopup(state, l.x, l.y - 44, '+' + BIG_COIN + ' COIN', '#ffd76a', false);
      }
      if (hasRecipe(state, 'tenth-volley') && state.chain.entries.length > 0 && state.chain.entries.length % 10 === 0) {
        state.rocketsLeft += 1;
        addPopup(state, l.x, l.y - 66, 'TENTH VOLLEY +1 ROCKET', '#2de2a6', true);
      }
    }
  }
}

// A fused lantern's fuse ran out: it detonates with its own blast radius.
// Stage 2 recipe 'crossette': lantern blasts split wide (+50% radius).
function onLanternDetonate(state, lantern) {
  const blastMult = (state.recipeMods && state.recipeMods.blastMult) || 1;
  detonateAt(state, lantern.x, lantern.y, lantern.blast * blastMult, 'lantern', lantern.chainIndex);
  spawnBurst(state, lantern.x, lantern.y, lantern.hex || '#ffffff', 18, 240);
}

// ---------- wave flow ----------
function onWaveEnd(state, result) {
  if (result === 'bossfail') {
    // Out of rockets with the Moon alive: -1 house, then the Moon heals
    // and the wave restarts (max 2 retries) or the Moon sets and the
    // game moves on (bosses.js decides; step() reads bossOutcome).
    loseHouse(state, 'The Moon outlasted your rockets at Wave ' + state.wave);
    if (state.mode === 'gameover') return;
    sfx.houseLost();
    const outcome = bossFail(state);
    state.bossOutcome = outcome;
    if (outcome === 'retry') {
      state.banner = { text: 'THE MOON ENDURES', sub: 'A HOUSE GOES DARK — THE WAVE RESTARTS', t: 1.4 };
    } else {
      state.banner = { text: 'THE MOON SETS', sub: 'IT SLIPS BELOW THE HORIZON — ONWARD', t: 1.4 };
    }
    return;
  }
  if (result === 'clear') {
    const oneShot = state.rocketsFiredThisWave === 1;
    // Stage 2 recipe 'grand-ambition': the wave-clear bonus doubles.
    let bonus = scaledScore(state, waveClearBonus(state.rocketsLeft, state.wave, oneShot));
    if (hasRecipe(state, 'grand-ambition')) bonus *= 2;
    state.score += bonus;
    // Stage 2 coins: +5 per wave clear.
    state.coins = (state.coins || 0) + COIN_WAVE_CLEAR;
    // Stage 2 feats: night-owl (Night 5), one-shot, untouched.
    announceFeats(state, updateFeats(state, {
      type: 'wave-clear',
      wave: state.wave,
      oneShot,
      sootLanded: state.sootLandedThisWave || 0,
    }));
    state.banner = {
      text: oneShot ? 'ONE SHOT!' : 'WAVE CLEAR',
      sub: '+' + bonus + (oneShot ? '  ·  CLEARED WITH ONE ROCKET (x3)' : '') + '  ·  +' + COIN_WAVE_CLEAR + ' COINS',
      t: 1.4,
    };
    checkExtraHouse(state);
    sfx.waveClear();
  } else {
    loseHouse(state, 'The sky went dark at Wave ' + state.wave);
    if (state.mode === 'gameover') return;
    state.banner = { text: 'THE SKY WENT DARK', sub: 'QUOTA MISSED — A HOUSE GOES DARK', t: 1.4 };
    sfx.houseLost();
  }
}

// Stage 2 draft gate: only after a cleared non-boss wave, waves 1–6.
// Wave 7 (Grand Finale) hands over to Builder 3's victory flow.
function shouldDraft(state) {
  return state.wave >= 1 && state.wave < WIN_CONDITION.finalWave && !isBossWave(state.wave);
}

function enterDraft(state) {
  state.draft = createDraft(state);
  state.mode = 'draft';
  state.banner = null;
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
  // Stage 2: the between-wave draft freezes the sim — no lanterns move,
  // no timers run — until a card is picked (or rerolled).
  if (state.mode === 'draft') {
    handleDraftInput(state);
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
  const scale = timeScale(state.hang) * (state.finaleSlow > 0 ? 0.25 : 1);
  const dt = dtReal * scale;
  state.time += dtReal;
  // Grand Finale slow-mo burns down in real seconds.
  if (state.finaleSlow > 0) state.finaleSlow = Math.max(0, state.finaleSlow - dtReal);
  if (state.finalePattern) {
    state.finalePattern.t += dtReal;
    if (state.finalePattern.t >= state.finalePattern.life) state.finalePattern = null;
  }
  // Retune the pad drone + pulse tempo when the wave changes.
  if (state.audioWave !== state.wave) {
    state.audioWave = state.wave;
    sfx.setWave(state.wave);
  }

  // Wave director (intro banner, end detection).
  const waveEvent = updateWave(state, dt);
  if (waveEvent) onWaveEnd(state, waveEvent);

  // Clear / missed / bossfail banner: 1.4 s, then the next wave drifts in
  // (or the same boss wave restarts on a retry). A cleared non-boss wave
  // opens the Stage 2 draft instead (never after a boss wave, never
  // after a missed wave, never after Night 7 — Builder 3 owns that).
  if ((state.waveState === 'clear' || state.waveState === 'missed' || state.waveState === 'bossfail') && state.mode === 'play') {
    state.waveTimer -= dt;
    if (state.banner) state.banner.t -= dtReal;
    if (state.waveTimer <= 0) {
      if (state.houses <= 0) {
        gameOver(state, state.cause || 'The town has no houses left.');
      } else if (state.waveState === 'bossfail' && state.bossOutcome === 'retry') {
        startWave(state, state.wave);
      } else if (state.waveState === 'clear' && shouldDraft(state)) {
        enterDraft(state);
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

  // Lantern motion + soot falling. Boss records are positioned by
  // bosses.js (updateBoss), never by the pattern motion below.
  state.waveTime += dt;
  for (const l of state.lanterns) {
    if (l.state === 'dead') continue;
    if (l.enter > 0) l.enter = Math.max(0, l.enter - dt * 1.4);
    if (l.type === 'soot') {
      // Stage 2 recipe 'soot-ward': Soot falls 25% slower.
      const sootMult = (state.recipeMods && state.recipeMods.sootMult) || 1;
      l.y += sootSpeed(state.wave, state.difficulty) * sootMult * dt;
      if (l.y > GROUND_Y) {
        // (c) Soot reached the ground: -1 house, red flash, gone.
        l.state = 'dead';
        state.sootLandedThisWave = (state.sootLandedThisWave || 0) + 1;
        addPopup(state, l.x, GROUND_Y - 30, 'SOOT REACHED THE TOWN!', '#ff3b3b', true);
        loseHouse(state, 'Soot reached the town at Wave ' + state.wave);
      }
    } else if (l.type !== 'boss' && l.type !== 'shield') {
      updateLanternMotion(l, state.waveTime, state.wave);
    }
  }

  // Mutator drift / clumping, then the Moon's rings, fuel and soot rain.
  applyMutator(state, dt);
  updateBoss(state, dt);

  // Fuse countdowns -> detonations (which ignite neighbours via the new
  // explosion's fresh-ring check + the per-step sweep below).
  updateLanterns(state.lanterns, dt, (l) => onLanternDetonate(state, l));

  // Explosions grow; while a ring is up it keeps igniting lanterns it
  // reaches (the current-radius rule, tested every step).
  updateExplosions(state.explosions, dt);
  for (const e of state.explosions) igniteFromExplosion(state, e);

  // Grand Finale: a live chain that just reached 12 ignitions paints the
  // sky once (finale.js owns the rule via canFinale()).
  if (canFinale(state)) {
    const fin = triggerFinale(state);
    if (fin) {
      sfx.finale(fin.chainLen);
      // Stage 2 feat 'grand-finale'.
      announceFeats(state, updateFeats(state, { type: 'finale' }));
    }
  }

  // Chain settlement: active chain with no live fuse / chain explosion.
  if (state.chain.active && !chainHasLiveParts(state)) {
    const summary = settleChain(state);
    if (summary) {
      // Stage 2 recipe 'frugal-flame': settlement bonus +50%.
      let add = summary.add;
      if (hasRecipe(state, 'frugal-flame')) add = Math.round(add * 1.5);
      state.score += scaledScore(state, add);
      state.stats.chainsSettled += 1;
      // Stage 2 coins: +1 per 5 chain length. Stage 2 feats: first-bloom,
      // chain-20, rainbow, frugal (4+ rockets left at settlement).
      state.coins = (state.coins || 0) + coinsForChain(summary.length);
      announceFeats(state, updateFeats(state, {
        type: 'chain-settled',
        length: summary.length,
        rainbow: summary.rainbow,
        rocketsLeft: state.rocketsLeft,
      }));
      if (summary.length >= 5) {
        addPopup(state, 640, 200, 'CHAIN ' + summary.length + '  +' + add + (summary.rainbow ? '  RAINBOW x1.5' : ''), '#ffd76a', true);
        // Biggest-chain replay memory for the game-over screen.
        if (summary.length > state.bestChainReplay.length) {
          state.bestChainReplay = summary.entryColors.map((name) => {
            const map = { Coral: '#ff5a5f', Amber: '#ffb400', Jade: '#2de2a6', Azure: '#3da5ff', Violet: '#b06bff' };
            return map[name] || '#ffffff';
          });
        }
      } else {
        addPopup(state, 640, 200, '+' + add, '#ffffff', false);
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
    // Stage 2 recipe 'second-wind': once per wave, running dry grants
    // +1 last rocket instead of ending the wave on an empty quiver.
    if (state.rocketsLeft <= 0 && hasRecipe(state, 'second-wind') && state.secondWindWave !== state.wave) {
      state.secondWindWave = state.wave;
      state.rocketsLeft = 1;
      addPopup(state, 640, 200, 'SECOND WIND +1 ROCKET', '#2de2a6', true);
    }
    sfx.unlock();
    sfx.launch();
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

// Stage 2 draft input: keys 1/2/3 (or a card click) pick a recipe and
// start the next wave; R (or the REROLL button) redraws the offer.
function handleDraftInput(state) {
  for (const code of drainKeyPresses(state.input)) {
    if (code === 'Digit1' || code === 'Numpad1') pickDraft(state, 0);
    else if (code === 'Digit2' || code === 'Numpad2') pickDraft(state, 1);
    else if (code === 'Digit3' || code === 'Numpad3') pickDraft(state, 2);
    else if (code === 'KeyR') rerollDraft(state);
  }
  for (const click of drainClicks(state.input)) {
    const hit = draftAtPoint(state, click.x, click.y);
    if (!hit) continue;
    if (hit.kind === 'card') pickDraft(state, hit.index);
    else if (hit.kind === 'reroll') rerollDraft(state);
  }
}

// Pick a draft card, then start the next wave. The recipe lasts the rest
// of the run; picking an owned recipe banks +5 coins instead (draft.js).
function pickDraft(state, index) {
  const id = pickDraftCard(state, index);
  if (!id) return;
  state.draft = null;
  state.mode = 'play';
  startWave(state, state.wave + 1);
}

function handleTitleInput(state) {
  // Difficulty first: keys 1/2/3 (or a click on a difficulty box) only
  // switch the difficulty — they never start the game. Any other key or
  // a click elsewhere starts the run on the chosen difficulty.
  for (const click of drainClicks(state.input)) {
    const picked = difficultyAtPoint(click.x, click.y);
    if (picked) {
      setDifficulty(state, picked);
      continue;
    }
    sfx.unlock();
    state.mode = 'play';
    startWave(state, 1);
    if (state.shotMode === 'play') state.autoShot = 0.6;
    return;
  }
  let start = false;
  for (const code of drainKeyPresses(state.input)) {
    if (code === 'Digit1' || code === 'Numpad1') setDifficulty(state, 'gentle');
    else if (code === 'Digit2' || code === 'Numpad2') setDifficulty(state, 'festival');
    else if (code === 'Digit3' || code === 'Numpad3') setDifficulty(state, 'typhoon');
    else start = true;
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
  const keepDifficulty = state.difficulty;
  const keepDifficultyBests = state.difficultyBests;
  const fresh = createState(seed, state.canvas, state.input);
  // Keep the same canvas/input objects and the all-time bests.
  Object.assign(state, fresh, {
    input: state.input,
    canvas: state.canvas,
    bestScore: keepBest,
    bestChainEver: keepChainEver,
    difficulty: keepDifficulty,
    difficultyBests: keepDifficultyBests,
    scoreMult: difficultyFor(keepDifficulty).mult,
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

  // Debug handles for Builder 2/3 (headless playtests, debugScenes.js).
  // __BOOM_BLOOM__ is the low-level handle; __boom (debugScenes.js) is
  // the spec hook: { advance(ticks), setScene(name, seed), pause(), state() }.
  const debugHandle = {
    state,
    sfx,
    STEP,
    step,
    launch: (tx, ty) => launchRocket(state, tx, ty),
    startWave,
    resetGame: () => resetGame(state),
    gameOver: (cause) => gameOver(state, cause),
    // Stage 2 hooks for Builder 3 (victory.js): runSummary() for the
    // victory screen, recordWin() to unlock the TYPHOON feat + bank.
    runSummary: () => runSummary(state),
    recordWin: () => recordWin(state),
  };
  window.__BOOM_BLOOM__ = debugHandle;
  setupDebugScenes(debugHandle);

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
