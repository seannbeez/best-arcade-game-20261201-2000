// BOOM BLOOM — bosses.js
// THE MOON — boss waves are 5, 10, 15, ... (config.isBossWave). The Moon
// hangs at (640, 250) with a face that follows the cursor. Its core
// (radius 70) is wrapped in concentric shield rings of small segment
// lanterns (3 rings at W5, 4 at W10, +1 per 5 waves, max 6), rotating in
// alternating directions.
//
// Rules (brief):
// - Ring segments can NOT be lit by a rocket directly. A blast only
//   cracks a segment while the live chain length is >= 8; below that the
//   segment sparks and the HUD says "CHAIN 8+ TO CRACK".
// - Clearing every segment of one ring removes that ring.
// - The core is vulnerable only when all rings are gone: one blast = one
//   core hit. HP = 3 + floor(wave/5). Each hit stuns the Moon 1.5 s and
//   rebuilds one destroyed ring at half strength.
// - Kill: +10,000 x wave/5, then the Grand Finale.
// - Every 6 s the Moon spawns a fresh cluster of 8 standard lanterns
//   (chain fuel); every 10 s it rains 2 Soot.
// - Boss waves have NO quota. Fail = out of rockets with the Moon alive:
//   -1 house, the Moon heals, the wave restarts with fresh rockets.
//   After 2 retries the Moon "sets" and the game moves on.

import { COLORS, MOON, bossRingsForWave, bossRingSegments, bossRingRadius, bossHpForWave, bossKillScore, moonPhaseFor } from './config.js';
import { makeLantern } from './lanterns.js';
import { spawnBurst } from './particles.js';

function pushPopup(state, x, y, text, color, big) {
  state.popups.push({ x, y, text, color: color || '#ffffff', t: 0, life: big ? 1.6 : 1.1, big: !!big });
}

// Build the Moon + its rings and attach them to the wave. Called from
// waves.js startWave() for boss waves only.
export function spawnBoss(state) {
  const wave = state.wave;
  const ringCount = bossRingsForWave(wave);
  const boss = {
    wave,
    x: MOON.X,
    y: MOON.Y,
    coreR: MOON.CORE_R,
    hp: bossHpForWave(wave),
    maxHp: bossHpForWave(wave),
    rings: [],
    deadRings: [], // destroyed rings, innermost-first stack for rebuilds
    stun: 0,
    spawnTimer: MOON.SPAWN_EVERY,
    sootTimer: MOON.SOOT_EVERY,
    // Stage 1, item 5 — readability, not balance: the phase (1/2/3) is
    // derived from hp/maxHp; the HUD reads boss.phase for its banner.
    // sootWarned fires the one-time "SOOT STORM INCOMING" popup when the
    // rain is 3 s out; the HUD pill shows for the whole 3 s window.
    phase: 1,
    sootWarned: false,
    dead: false,
    crackHintAt: -10,
  };
  const core = makeLantern('boss', null, MOON.X, MOON.Y, 'boss', 0);
  core.enter = 0;
  boss.core = core;
  state.lanterns.push(core);
  for (let i = 0; i < ringCount; i++) {
    const ring = buildRing(state, boss, i, bossRingSegments(i));
    boss.rings.push(ring);
  }
  state.boss = boss;
  return boss;
}

// One ring: segments evenly spaced, counter-rotating vs its neighbours.
function buildRing(state, boss, ringIndex, segmentCount) {
  const radius = bossRingRadius(ringIndex);
  const ring = {
    index: ringIndex,
    radius,
    dir: ringIndex % 2 === 0 ? 1 : -1,
    speed: 0.12 + ringIndex * 0.02,
    angle: 0,
    segments: [],
  };
  for (let k = 0; k < segmentCount; k++) {
    const a = (k / segmentCount) * Math.PI * 2;
    const seg = { angle: a, alive: true, lantern: null };
    const l = makeLantern('shield', null, boss.x + Math.cos(a) * radius, boss.y + Math.sin(a) * radius, 'shield', a);
    l.enter = 0;
    l.ringIndex = ringIndex;
    seg.lantern = l;
    ring.segments.push(seg);
    state.lanterns.push(l);
  }
  return ring;
}

// Per-step boss director: ring rotation, fuel clusters, soot rain.
// Returns nothing; popups / bursts are written straight onto state.
// Phase rule (readability only): rings turn a little faster as the
// phase deepens (x1.0 / x1.15 / x1.3) and the Phase-3 rain comes 10%
// sooner — the timers and HP themselves are untouched.
export function updateBoss(state, dt) {
  const boss = state.boss;
  if (!boss || boss.dead) return;
  boss.phase = moonPhaseFor(boss.hp, boss.maxHp);
  if (boss.stun > 0) boss.stun = Math.max(0, boss.stun - dt);
  const frozen = boss.stun > 0;
  const ringSpeedK = 1 + 0.15 * (boss.phase - 1);
  for (const ring of boss.rings) {
    if (!frozen) ring.angle += ring.dir * ring.speed * ringSpeedK * dt;
    for (const seg of ring.segments) {
      if (!seg.alive) continue;
      const a = ring.angle + seg.angle;
      const x = boss.x + Math.cos(a) * ring.radius;
      const y = boss.y + Math.sin(a) * ring.radius;
      seg.lantern.x = x;
      seg.lantern.y = y;
      seg.lantern.baseX = x;
      seg.lantern.baseY = y;
    }
  }
  boss.spawnTimer -= dt;
  if (boss.spawnTimer <= 0) {
    boss.spawnTimer = MOON.SPAWN_EVERY;
    spawnFuelCluster(state);
  }
  boss.sootTimer -= dt;
  // 3-second warning before every Soot rain: one popup at the warning
  // moment, and hud.js keeps a red pill up while sootTimer <= 3.
  if (boss.sootTimer <= 3 && !boss.sootWarned) {
    boss.sootWarned = true;
    pushPopup(state, 640, 200, 'SOOT STORM INCOMING', '#ff3b3b', true);
  }
  if (boss.sootTimer <= 0) {
    boss.sootTimer = MOON.SOOT_EVERY * (boss.phase === 3 ? 0.9 : 1);
    boss.sootWarned = false;
    spawnSootRain(state);
  }
}

// The boss banner line the HUD prints while the Moon lives. Phase is
// live (it follows hp), the rain/feed cadences are the MOON constants.
export function moonBannerText(boss) {
  const phase = boss ? moonPhaseFor(boss.hp, boss.maxHp) : 1;
  return 'THE MOON — PHASE ' + phase + '/3 — Rains Soot every ' + MOON.SOOT_EVERY + 's · Feeds the sky every ' + MOON.SPAWN_EVERY + 's · Core exposed only when rings break';
}
// Weak-point line: the core rule in one sentence.
export function moonWeakPointText() {
  return 'Core takes the hit only when rings are gone';
}

// Fresh chain fuel: a tight cluster of 8 standard lanterns somewhere in
// the open sky, coloured from the pentatonic palette.
export function spawnFuelCluster(state) {
  const rng = state.rng;
  const cx = rng.range(180, 1100);
  const cy = rng.range(130, 470);
  const palette = rng.shuffle(COLORS.map((c) => c.name));
  for (let i = 0; i < MOON.SPAWN_COUNT; i++) {
    const a = (i / MOON.SPAWN_COUNT) * Math.PI * 2;
    const r = 26 + rng.range(0, 26);
    const l = makeLantern('standard', palette[i % palette.length], cx + Math.cos(a) * r, cy + Math.sin(a) * r, 'scatter', rng.range(0, Math.PI * 2));
    l.enter = 0;
    state.lanterns.push(l);
  }
  state.waveLanternTotal += MOON.SPAWN_COUNT;
  pushPopup(state, cx, cy - 60, 'THE MOON FEEDS THE SKY', '#f4f1ff', false);
}

// Soot rain: 2 soot lanterns falling from the top of the sky.
export function spawnSootRain(state) {
  const rng = state.rng;
  for (let i = 0; i < MOON.SOOT_COUNT; i++) {
    const l = makeLantern('soot', null, rng.range(120, 1160), rng.range(40, 90), 'soot', 0);
    l.enter = 0;
    state.lanterns.push(l);
  }
  pushPopup(state, 640, 120, 'SOOT RAIN!', '#ff3b3b', true);
}

// A blast touched a shield segment. `chainLength` is the live chain
// length at that moment. Returns an event object for main.js, or null
// when the segment only sparked (chain too short). Stage 2 recipe
// 'moon-pick' lowers the crack threshold from 8 to 6.
export function damageShieldSegment(state, lantern, chainLength) {
  const boss = state.boss;
  if (!boss || boss.dead) return null;
  const crackAt = (state.recipeMods && state.recipeMods.crackAt) || MOON.CRACK_CHAIN;
  if (chainLength < crackAt) {
    // Below the crack threshold: spark + a clear, throttled hint.
    spawnBurst(state, lantern.x, lantern.y, '#c9cede', 4, 90);
    if (state.time - boss.crackHintAt > 2) {
      boss.crackHintAt = state.time;
      pushPopup(state, lantern.x, lantern.y - 26, 'CHAIN ' + crackAt + '+ TO CRACK', '#ffd76a', true);
    }
    return { cracked: false, hint: true };
  }
  const ring = boss.rings.find((r) => r.index === lantern.ringIndex);
  if (!ring) return null;
  const seg = ring.segments.find((s) => s.lantern === lantern);
  if (!seg || !seg.alive) return null;
  seg.alive = false;
  lantern.state = 'dead';
  spawnBurst(state, lantern.x, lantern.y, '#e8ecff', 12, 170);
  const left = ring.segments.filter((s) => s.alive).length;
  if (left === 0) {
    boss.deadRings.push(ring.index);
    boss.rings = boss.rings.filter((r) => r !== ring);
    spawnBurst(state, boss.x, boss.y, '#ffd76a', 26, 260);
    pushPopup(state, boss.x, boss.y - 120, 'RING SHATTERED!', '#ffd76a', true);
    return { cracked: true, ringBroken: true, ringsLeft: boss.rings.length };
  }
  return { cracked: true, ringBroken: false, segmentsLeft: left };
}

// A blast touched the Moon core. Returns 'shielded' (rings still up),
// 'stunned' (already stunned), 'hit' (hp lost, ring rebuilt) or 'killed'.
export function hitMoonCore(state) {
  const boss = state.boss;
  if (!boss || boss.dead) return null;
  // Stun blocks everything — even a freshly rebuilt ring cannot be
  // struck again until the 1.5 s stun burns off.
  if (boss.stun > 0) return 'stunned';
  if (boss.rings.length > 0) {
    if (state.time - boss.crackHintAt > 2) {
      boss.crackHintAt = state.time;
      pushPopup(state, boss.x, boss.y - 130, 'CRACK THE RINGS FIRST', '#ffd76a', true);
    }
    return 'shielded';
  }
  boss.hp -= 1;
  boss.phase = moonPhaseFor(boss.hp, boss.maxHp);
  boss.stun = MOON.STUN_SECONDS;
  spawnBurst(state, boss.x, boss.y, '#f2efff', 30, 300);
  spawnBurst(state, boss.x, boss.y, '#ff5a5f', 18, 220);
  if (boss.hp <= 0) {
    boss.dead = true;
    boss.core.state = 'dead';
    // Kill reward, scaled by the run's difficulty multiplier (same rule
    // main.js applies to every other banked point; FESTIVAL x1 = v1).
    const reward = Math.round(bossKillScore(boss.wave) * (state.scoreMult || 1));
    state.score += reward;
    pushPopup(state, boss.x, boss.y - 40, 'THE MOON FALLS  +' + reward, '#ffd76a', true);
    return 'killed';
  }
  pushPopup(state, boss.x, boss.y - 130, 'MOON HIT!  ' + boss.hp + '/' + boss.maxHp, '#ffd76a', true);
  // Rebuild the innermost destroyed ring at half strength (half its
  // segments) — the core re-arms from the inside out.
  if (boss.deadRings.length > 0) {
    const ringIndex = Math.min(...boss.deadRings);
    boss.deadRings = boss.deadRings.filter((i) => i !== ringIndex);
    const full = bossRingSegments(ringIndex);
    const half = Math.max(4, Math.ceil(full / 2));
    const ring = buildRing(state, boss, ringIndex, half);
    boss.rings.push(ring);
    boss.rings.sort((a, b) => a.index - b.index);
    pushPopup(state, boss.x, boss.y + 120, 'THE MOON REBUILDS A RING', '#b06bff', false);
  }
  return 'hit';
}

// Boss-fail flow (called from main.js when a boss wave runs out of
// rockets with the Moon alive). Returns 'retry' (wave restarts fresh)
// or 'sets' (retries exhausted — the Moon leaves and the game moves on).
export function bossFail(state) {
  const boss = state.boss;
  if (!boss) return 'sets';
  state.bossRetries = (state.bossRetries || 0) + 1;
  if (state.bossRetries > MOON.MAX_RETRIES) {
    removeBossLanterns(state);
    state.boss = null;
    return 'sets';
  }
  return 'retry';
}

// Remove the core + all shield segments from the lantern array (used
// when the Moon sets, and by debug scenes that rebuild a boss wave).
export function removeBossLanterns(state) {
  state.lanterns = state.lanterns.filter((l) => l.type !== 'boss' && l.type !== 'shield');
}

export function bossRingsLeft(state) {
  return state.boss ? state.boss.rings.length : 0;
}
export function bossSegmentsLeft(state) {
  if (!state.boss) return 0;
  let n = 0;
  for (const ring of state.boss.rings) for (const seg of ring.segments) if (seg.alive) n++;
  return n;
}
