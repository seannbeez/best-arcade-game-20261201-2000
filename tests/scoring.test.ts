// BOOM BLOOM — tests/scoring.test.ts
// Formal unit tests for the pure scoring rules (scoring.js), the chain
// bookkeeping that banks them (chain.js) and the layout solvability
// guarantee (patterns.js). Run with: node --test tests/scoring.test.ts
// Everything here is pure: no DOM, no canvas, no AudioContext, no RNG
// outside the seeded makeRng used to build layouts.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ignitionPoints,
  chromaMultiplier,
  rainbowApplies,
  RAINBOW_MULTIPLIER,
  settlementBonus,
  frugalityMultiplier,
  settleChainTotal,
  waveClearBonus,
  SOOT_DEFUSE_POINTS,
  SOOT_CHAIN_PENALTY,
  SOOT_CHAIN_CUT,
  extraHousesEarned,
} from '../game/src/scoring.js';
import {
  newChain,
  startChain,
  addToChain,
  settleChain,
  applySootBreak,
  canFinale,
} from '../game/src/chain.js';
import {
  layoutScatter,
  layoutTwoRows,
  layoutRing,
  layoutPendulum,
  layoutMixed,
  assignTypes,
  findIgnitionSpot,
  ensureSolvable,
} from '../game/src/patterns.js';
import { makeRng, hashSeed } from '../game/src/rng.js';
import { EXTRA_HOUSE_SCORES, SHELLS } from '../game/src/config.js';
import {
  createShellState,
  refillShells,
  shellBlastPattern,
  shellFuse,
  selectShell,
  cycleShell,
  consumeShell,
  canFireShell,
  shellCountText,
  selectedShell,
} from '../game/src/shells.js';
import { createDraft, drawDraftOffer, rerollDraft } from '../game/src/draft.js';
import { isVictoryClear, gradeFor, scoreGains, buildVictory } from '../game/src/victory.js';
import { gameOverGains } from '../game/src/hud.js';
import { RECIPES, applyRecipe, hasRecipe } from '../game/src/recipes.js';
import { quotaNeeded } from '../game/src/waves.js';
import { createFeatState, recordWin } from '../game/src/feats.js';
import { makeExplosion, explosionIgnites } from '../game/src/explosions.js';
import { damageShieldSegment } from '../game/src/bosses.js';

// ---------- ignitionPoints: 10 x chain index k x type factor ----------
// Factors live in config.js: standard 1, big 2, gold 3.
test('ignitionPoints: 10 x k x factor for Standard / Big / Gold', () => {
  assert.equal(ignitionPoints(1, 'standard'), 10);
  assert.equal(ignitionPoints(3, 'standard'), 30);
  assert.equal(ignitionPoints(7, 'standard'), 70);
  assert.equal(ignitionPoints(2, 'big'), 40);
  assert.equal(ignitionPoints(5, 'big'), 100);
  assert.equal(ignitionPoints(4, 'gold'), 120);
  assert.equal(ignitionPoints(1, 'gold'), 30);
  assert.equal(ignitionPoints(10, 'gold'), 300);
});

// ---------- chromaMultiplier: 3-in-a-row of one colour, next one x2 ----------
test('chromaMultiplier: x2 only on the 4th of a colour, once per chain', () => {
  assert.equal(chromaMultiplier(['Coral', 'Coral', 'Coral'], 'Coral', false), 2);
  assert.equal(chromaMultiplier(['Coral', 'Coral', 'Coral'], 'Coral', true), 1);
  assert.equal(chromaMultiplier(['Coral', 'Coral'], 'Coral', false), 1);
  assert.equal(chromaMultiplier([], 'Coral', false), 1);
  assert.equal(chromaMultiplier(['Coral', 'Coral', 'Coral'], 'Amber', false), 1);
  // Last three are Amber, Coral, Coral — not a streak of Coral.
  assert.equal(chromaMultiplier(['Coral', 'Amber', 'Coral', 'Coral'], 'Coral', false), 1);
  // A longer streak still only looks at the last three.
  assert.equal(chromaMultiplier(['Jade', 'Coral', 'Coral', 'Coral', 'Coral'], 'Coral', false), 2);
});

// ---------- rainbowApplies: all 5 pentatonic colours in one chain ----------
test('rainbowApplies: needs all 5 colours, x1.5 at settlement', () => {
  assert.equal(RAINBOW_MULTIPLIER, 1.5);
  assert.equal(rainbowApplies(['Coral', 'Amber', 'Jade', 'Azure', 'Violet']), true);
  assert.equal(rainbowApplies(['Coral', 'Amber', 'Jade', 'Azure']), false);
  assert.equal(rainbowApplies(['Coral', 'Coral', 'Amber', 'Jade', 'Azure', 'Violet']), true);
  assert.equal(rainbowApplies([]), false);
});

// ---------- settlementBonus: n^2 x 5 ----------
test('settlementBonus: n squared times 5', () => {
  assert.equal(settlementBonus(0), 0);
  assert.equal(settlementBonus(1), 5);
  assert.equal(settlementBonus(5), 125);
  assert.equal(settlementBonus(12), 720);
  assert.equal(settlementBonus(17), 1445);
});

// ---------- frugalityMultiplier: 1 + 0.25 x rockets left ----------
test('frugalityMultiplier: 1 + 0.25 per rocket left, floored at 1', () => {
  assert.equal(frugalityMultiplier(0), 1);
  assert.equal(frugalityMultiplier(1), 1.25);
  assert.equal(frugalityMultiplier(4), 2);
  assert.equal(frugalityMultiplier(7), 2.75);
  assert.equal(frugalityMultiplier(-2), 1);
});

// ---------- settleChainTotal: rainbow, then frugality, then flat bonus ----------
test('settleChainTotal: (ignition x rainbow? x frugality) + n^2 x 5', () => {
  // 1000 ignition, 10-chain, all 5 colours, 2 rockets left:
  // 1000 x 1.5 = 1500, x 1.5 = 2250, + 500 = 2750.
  assert.equal(settleChainTotal(1000, 10, ['Coral', 'Amber', 'Jade', 'Azure', 'Violet'], 2), 2750);
  // No rainbow, no rockets left: 500 + 80 = 580.
  assert.equal(settleChainTotal(500, 4, ['Coral', 'Amber'], 0), 580);
  // Empty chain settles to 0 whatever the rockets.
  assert.equal(settleChainTotal(0, 0, [], 5), 0);
  // Rounding: 150 ignition, 5-chain, rainbow, 2 rockets left:
  // 150 x 1.5 = 225, x 1.5 = 337.5, + 125 = 462.5 -> 463.
  assert.equal(settleChainTotal(150, 5, ['Coral', 'Amber', 'Jade', 'Azure', 'Violet'], 2), 463);
});

// ---------- waveClearBonus: rocketsLeft x 1000 x (1 + wave/10), x3 one-shot ----------
test('waveClearBonus: rockets left pay, ONE-SHOT triples it', () => {
  assert.equal(waveClearBonus(3, 7, false), 5100);
  assert.equal(waveClearBonus(3, 7, true), 15300);
  assert.equal(waveClearBonus(0, 1, false), 0);
  assert.equal(waveClearBonus(5, 1, false), 5500);
  assert.equal(waveClearBonus(2, 10, true), 12000);
  assert.equal(waveClearBonus(1, 5, false), 1500);
});

// ---------- Soot constants ----------
test('Soot rules: defuse +100, in-chain -200 and chain -3', () => {
  assert.equal(SOOT_DEFUSE_POINTS, 100);
  assert.equal(SOOT_CHAIN_PENALTY, 200);
  assert.equal(SOOT_CHAIN_CUT, 3);
});

// ---------- extraHousesEarned: thresholds from config ----------
test('extraHousesEarned: one house per crossed threshold', () => {
  assert.deepEqual(EXTRA_HOUSE_SCORES, [20000, 60000, 120000]);
  assert.equal(extraHousesEarned(0, EXTRA_HOUSE_SCORES), 0);
  assert.equal(extraHousesEarned(19999, EXTRA_HOUSE_SCORES), 0);
  assert.equal(extraHousesEarned(20000, EXTRA_HOUSE_SCORES), 1);
  assert.equal(extraHousesEarned(59999, EXTRA_HOUSE_SCORES), 1);
  assert.equal(extraHousesEarned(60000, EXTRA_HOUSE_SCORES), 2);
  assert.equal(extraHousesEarned(120000, EXTRA_HOUSE_SCORES), 3);
  assert.equal(extraHousesEarned(999999, EXTRA_HOUSE_SCORES), 3);
});

// ---------- chain.js: ignition banking, chroma, settlement, soot cut ----------
// A minimal fake state: chain.js only touches state.chain, state.bestChain
// and (at settlement) state.rocketsLeft.
function fakeState(rocketsLeft = 2) {
  return { chain: newChain(), bestChain: 0, rocketsLeft, tick: 0 };
}
function lantern(id, type, color) {
  return { id, type, color };
}

test('chain: addToChain banks 10 x k x factor and fires CHROMA x2 once', () => {
  const state = fakeState();
  startChain(state);
  assert.equal(state.chain.active, true);
  const r1 = addToChain(state, lantern(1, 'standard', 'Coral'));
  assert.equal(r1.points, 10);
  assert.equal(r1.chroma, false);
  const r2 = addToChain(state, lantern(2, 'standard', 'Coral'));
  assert.equal(r2.points, 20);
  const r3 = addToChain(state, lantern(3, 'standard', 'Coral'));
  assert.equal(r3.points, 30);
  // Fourth Coral in a row: chroma x2 on the 40 base points.
  const r4 = addToChain(state, lantern(4, 'standard', 'Coral'));
  assert.equal(r4.points, 80);
  assert.equal(r4.chroma, true);
  // Chroma is spent: a fifth Coral scores plain 50.
  const r5 = addToChain(state, lantern(5, 'standard', 'Coral'));
  assert.equal(r5.points, 50);
  assert.equal(r5.chroma, false);
  assert.equal(state.chain.points, 10 + 20 + 30 + 80 + 50);
  assert.equal(state.bestChain, 5);
});

test('chain: a Big lantern mid-chain scores its x2 factor at its index', () => {
  const state = fakeState();
  startChain(state);
  addToChain(state, lantern(1, 'standard', 'Coral')); // 10
  const big = addToChain(state, lantern(2, 'big', 'Amber')); // 10 x 2 x 2 = 40
  assert.equal(big.points, 40);
  const gold = addToChain(state, lantern(3, 'gold', 'Jade')); // 10 x 3 x 3 = 90
  assert.equal(gold.points, 90);
  assert.equal(state.chain.points, 140);
});

test('chain: settleChain banks rainbow + frugality uplift + n^2 x 5', () => {
  const state = fakeState(2); // 2 rockets left -> frugality 1.5
  startChain(state);
  for (const [i, color] of ['Coral', 'Amber', 'Jade', 'Azure', 'Violet'].entries()) {
    addToChain(state, lantern(i + 1, 'standard', color));
  }
  // Ignition points banked live: 10+20+30+40+50 = 150.
  assert.equal(state.chain.points, 150);
  const summary = settleChain(state);
  assert.equal(summary.length, 5);
  assert.equal(summary.rainbow, true);
  assert.equal(summary.total, 463); // 150 x 1.5 x 1.5 + 125, rounded
  assert.equal(summary.add, 313); // settlement adds only the uplift + bonus
  assert.equal(state.chain.active, false);
  // Settling an empty chain returns null.
  assert.equal(settleChain(state), null);
});

test('chain: applySootBreak cuts the last 3 entries, floored at 0', () => {
  const state = fakeState();
  startChain(state);
  for (let i = 1; i <= 5; i++) addToChain(state, lantern(i, 'standard', 'Coral'));
  assert.equal(applySootBreak(state), 3);
  assert.equal(state.chain.entries.length, 2);
  // A short chain loses only what it has.
  assert.equal(applySootBreak(state), 2);
  assert.equal(state.chain.entries.length, 0);
  assert.equal(applySootBreak(state), 0);
  // An inactive chain is untouched.
  const idle = fakeState();
  assert.equal(applySootBreak(idle), 0);
});

test('chain: canFinale opens at 12 live ignitions, once per chain', () => {
  const state = fakeState();
  startChain(state);
  for (let i = 1; i <= 11; i++) addToChain(state, lantern(i, 'standard', 'Coral'));
  assert.equal(canFinale(state), false);
  addToChain(state, lantern(12, 'standard', 'Coral'));
  assert.equal(canFinale(state), true);
  state.chain.finaleFired = true;
  assert.equal(canFinale(state), false);
});

// ---------- patterns.js: every wave layout has an ignition spot ----------
// A layout is solvable when one rocket blast (radius 78 + lantern radius)
// ignites >= 3 lanterns at once. ensureSolvable must guarantee that for
// every generator, across many seeds — the game never deals an unplayable
// wave.
const LAYOUT_CASES = [
  ['scatter', layoutScatter, 9],
  ['rows', layoutTwoRows, 12],
  ['ring', layoutRing, 14],
  ['pendulum', layoutPendulum, 16],
  ['mixed', layoutMixed, 26],
];

for (const [name, layout, count] of LAYOUT_CASES) {
  test(`patterns: ${name} layout is solvable on 40 seeds`, () => {
    for (let seed = 1; seed <= 40; seed++) {
      const rng = makeRng(hashSeed('boom-bloom-test-' + seed));
      const spots = layout(rng, count);
      assert.equal(spots.length, count);
      const typed = assignTypes(rng, spots);
      const solved = ensureSolvable(typed, rng);
      assert.equal(solved.spots.length, count);
      assert.ok(
        solved.best.count >= 3,
        `${name} seed ${seed}: best ignition spot catches only ${solved.best.count}`,
      );
    }
  });
}

test('patterns: findIgnitionSpot finds a tight cluster', () => {
  const cluster = [
    { x: 640, y: 300, type: 'standard' },
    { x: 655, y: 290, type: 'standard' },
    { x: 625, y: 310, type: 'standard' },
    { x: 645, y: 315, type: 'big' },
    { x: 630, y: 285, type: 'gold' },
  ];
  const spot = findIgnitionSpot(cluster);
  assert.equal(spot.count, 5);
  // The grid scan keeps the FIRST point with the max count, so the spot
  // can sit up to a blast radius off-centre — the honest property is that
  // every cluster lantern is inside the rocket blast from the spot.
  for (const l of cluster) {
    const reach = 78 + (l.type === 'big' ? 28 : l.type === 'gold' ? 20 : 18);
    assert.ok(Math.hypot(l.x - spot.x, l.y - spot.y) < reach);
  }
  assert.ok(Math.abs(spot.x - 640) <= 100);
  assert.ok(Math.abs(spot.y - 300) <= 100);
});

test('patterns: ensureSolvable repairs a spread-out layout', () => {
  // Four lanterns in four far corners: no single blast catches 3.
  const far = [
    { x: 100, y: 120, baseX: 100, baseY: 120, phase: 0, pattern: 'scatter', type: 'standard' },
    { x: 1150, y: 120, baseX: 1150, baseY: 120, phase: 0, pattern: 'scatter', type: 'standard' },
    { x: 100, y: 500, baseX: 100, baseY: 500, phase: 0, pattern: 'scatter', type: 'standard' },
    { x: 1150, y: 500, baseX: 1150, baseY: 500, phase: 0, pattern: 'scatter', type: 'standard' },
  ];
  const before = findIgnitionSpot(far);
  assert.ok(before.count < 3, `expected unsolvable, got ${before.count}`);
  const rng = makeRng(7);
  const solved = ensureSolvable(far, rng);
  assert.equal(solved.fixed, true);
  assert.ok(solved.best.count >= 3, `repaired layout still only ${solved.best.count}`);
  assert.equal(solved.spots.length, 4);
});

// ---------- rng.js: determinism ----------
test('rng: same seed replays the same stream, hashSeed is stable', () => {
  const a = makeRng(42);
  const b = makeRng(42);
  for (let i = 0; i < 20; i++) assert.equal(a.next(), b.next());
  assert.equal(hashSeed('boom-bloom'), hashSeed('boom-bloom'));
  assert.notEqual(hashSeed('boom-bloom'), hashSeed('boom-blooom'));
});

// ---------- Stage 3: shells ----------
// SPARK is the v1 rocket (one blast 78, fuse 0.12, unlimited); CROSSETTE
// splits into 4 rings of 42 in a cross; LANCE is a 5-blast piercing
// column of 34s. Config is the single source of truth for the numbers.
test('shells: config table — spark 78/unlimited, crossette 3/wave, lance 2/wave', () => {
  assert.equal(SHELLS.spark.blast, 78);
  assert.equal(SHELLS.spark.fuse, 0.12);
  assert.equal(SHELLS.spark.perWave, Infinity);
  assert.equal(SHELLS.crossette.blast, 42);
  assert.equal(SHELLS.crossette.perWave, 3);
  assert.equal(SHELLS.lance.blast, 34);
  assert.equal(SHELLS.lance.perWave, 2);
  assert.equal(SHELLS.lance.pierce, true);
});

test('shells: blast patterns — spark 1x78, crossette 4x42 cross, lance 5x34 column', () => {
  assert.deepEqual(shellBlastPattern('spark'), [{ dx: 0, dy: 0, blast: 78, pierce: false }]);
  const cross = shellBlastPattern('crossette');
  assert.equal(cross.length, 4);
  assert.ok(cross.every((b) => b.blast === 42 && b.pierce === false));
  assert.deepEqual(
    cross.map((b) => [b.dx, b.dy]).sort(),
    [[-55, 0], [0, -55], [0, 55], [55, 0]].sort(),
  );
  const lance = shellBlastPattern('lance');
  assert.equal(lance.length, 5);
  assert.ok(lance.every((b) => b.blast === 34 && b.pierce === true && b.dx === 0));
  assert.deepEqual(lance.map((b) => b.dy), [-104, -52, 0, 52, 104]);
  // Each shell has its own fuse.
  assert.equal(shellFuse('spark'), 0.12);
  assert.equal(shellFuse('crossette'), 0.10);
  assert.equal(shellFuse('lance'), 0.16);
});

test('shells: stock — spark never runs out, limited shells spend and refill per wave', () => {
  const state = { shells: createShellState() };
  assert.equal(selectedShell(state), 'spark');
  assert.equal(shellCountText(state, 'spark'), '∞');
  assert.equal(shellCountText(state, 'crossette'), 'x3');
  assert.equal(shellCountText(state, 'lance'), 'x2');
  // SPARK consumes nothing.
  assert.equal(consumeShell(state, 'spark'), true);
  assert.equal(shellCountText(state, 'spark'), '∞');
  // CROSSETTE spends down to 0, then refuses.
  assert.equal(consumeShell(state, 'crossette'), true);
  assert.equal(consumeShell(state, 'crossette'), true);
  assert.equal(consumeShell(state, 'crossette'), true);
  assert.equal(canFireShell(state, 'crossette'), false);
  assert.equal(consumeShell(state, 'crossette'), false);
  // Refill restores the per-wave stock.
  refillShells(state);
  assert.equal(shellCountText(state, 'crossette'), 'x3');
  assert.equal(shellCountText(state, 'lance'), 'x2');
});

test('shells: selection — empty shells refuse, Q/E cycles and skips empties', () => {
  const state = { shells: createShellState() };
  assert.equal(selectShell(state, 'lance'), true);
  assert.equal(selectedShell(state), 'lance');
  // Empty LANCE out, then selecting it refuses and keeps SPARK.
  state.shells.counts.lance = 0;
  assert.equal(selectShell(state, 'spark'), true);
  assert.equal(selectShell(state, 'lance'), false);
  assert.equal(selectedShell(state), 'spark');
  // Cycle skips the empty LANCE: spark -> crossette -> spark.
  assert.equal(cycleShell(state, 1), 'crossette');
  assert.equal(cycleShell(state, 1), 'spark');
  assert.equal(cycleShell(state, -1), 'crossette');
});

// ---------- Stage 3: LANCE pierce ----------
test('shells: LANCE pierce — a piercing blast never lights Soot, a plain blast does', () => {
  const pierce = makeExplosion(640, 300, 34, 'rocket', 0);
  pierce.pierce = true;
  const soot = { state: 'idle', type: 'soot', x: 640, y: 300, radius: 20 };
  const std = { state: 'idle', type: 'standard', x: 640, y: 300, radius: 18 };
  assert.equal(explosionIgnites(pierce, soot), false);
  assert.equal(explosionIgnites(pierce, std), true);
  const plain = makeExplosion(640, 300, 78, 'rocket', 0);
  assert.equal(explosionIgnites(plain, soot), true);
});

// ---------- Stage 3: Moon Pick crack rule ----------
function fakeBossState(crackAt) {
  const segA = { ringIndex: 0, state: 'idle', x: 640, y: 120 };
  const segB = { ringIndex: 0, state: 'idle', x: 700, y: 120 };
  const ring = { index: 0, segments: [{ alive: true, lantern: segA }, { alive: true, lantern: segB }] };
  return {
    rng: makeRng(1),
    particles: [],
    popups: [],
    time: 100,
    recipeMods: crackAt ? { crackAt } : {},
    boss: { dead: false, x: 640, y: 250, rings: [ring], deadRings: [], crackHintAt: -10 },
    segA,
  };
}

test('shells: Moon Pick — chain 6 cracks with the recipe, needs 8 without it', () => {
  const plain = fakeBossState(0);
  assert.deepEqual(damageShieldSegment(plain, plain.segA, 6), { cracked: false, hint: true });
  const cracked = damageShieldSegment(plain, plain.segA, 8);
  assert.equal(cracked.cracked, true);
  assert.equal(cracked.ringBroken, false);
  assert.equal(cracked.segmentsLeft, 1);
  const picked = fakeBossState(6);
  const ev = damageShieldSegment(picked, picked.segA, 6);
  assert.equal(ev.cracked, true);
  assert.equal(ev.segmentsLeft, 1);
});

// ---------- Stage 3: draft determinism ----------
test('draft: same seed + wave offers the same 3 cards; different seeds vary', () => {
  const offer = (seed) => {
    const state = { seed, wave: 1, recipes: [] };
    return createDraft(state).offer;
  };
  assert.deepEqual(offer(1234), offer(1234));
  assert.deepEqual(offer(777), offer(777));
  // Different seeds do not all deal the same hand (fixed seeds, no flake:
  // 12 draws from a 12-recipe pool must vary).
  const seen = new Set();
  for (let s = 1; s <= 12; s++) seen.add(offer(s).join(','));
  assert.ok(seen.size > 1, '12 different seeds dealt identical offers');
  // Every offer is 3 distinct real recipes.
  for (let s = 1; s <= 12; s++) {
    const o = offer(s);
    assert.equal(o.length, 3);
    assert.equal(new Set(o).size, 3);
    assert.ok(o.every((id) => RECIPES.some((r) => r.id === id)));
  }
});

test('draft: reroll spends 5 coins and never repeats the replaced offer', () => {
  const state = { seed: 1234, wave: 2, recipes: [], coins: 20, draft: null };
  state.draft = createDraft(state);
  const first = state.draft.offer.slice();
  const res = rerollDraft(state);
  assert.equal(res.ok, true);
  assert.equal(res.cost, 5);
  assert.equal(state.coins, 15);
  assert.equal(state.draft.offer.length, 3);
  assert.ok(state.draft.offer.every((id) => !first.includes(id)), 'reroll repeated a replaced card');
  // Broke: reroll with 0 coins is refused and the offer stays.
  state.coins = 0;
  const beforeDenied = state.draft.offer.slice();
  const denied = rerollDraft(state);
  assert.equal(denied.ok, false);
  assert.deepEqual(state.draft.offer, beforeDenied);
});

// ---------- Stage 3: victory ----------
test('victory: Night 7 clear and Night 10 Moon kill win; nothing else does', () => {
  assert.equal(isVictoryClear(7, 'clear'), true);
  assert.equal(isVictoryClear(10, 'clear'), true);
  assert.equal(isVictoryClear(5, 'clear'), false);
  assert.equal(isVictoryClear(6, 'clear'), false);
  assert.equal(isVictoryClear(11, 'clear'), false);
  assert.equal(isVictoryClear(15, 'clear'), false);
  assert.equal(isVictoryClear(7, 'missed'), false);
  assert.equal(isVictoryClear(10, 'bossfail'), false);
});

test('victory: grades — S needs 40k + 3 houses + 4 feats, A needs 20k + 2 houses', () => {
  assert.equal(gradeFor({ score: 52300, houses: 4, feats: 5 }), 'S');
  assert.equal(gradeFor({ score: 40000, houses: 3, feats: 4 }), 'S');
  assert.equal(gradeFor({ score: 40000, houses: 3, feats: 3 }), 'A');
  assert.equal(gradeFor({ score: 39999, houses: 5, feats: 12 }), 'A');
  assert.equal(gradeFor({ score: 25000, houses: 2, feats: 0 }), 'A');
  assert.equal(gradeFor({ score: 25000, houses: 1, feats: 12 }), 'B');
  assert.equal(gradeFor({ score: 10000, houses: 5, feats: 12 }), 'B');
});

test('victory: scoreGains turns cumulative snapshots into per-wave gains', () => {
  const state = {
    waveScores: [
      { wave: 1, score: 4200 },
      { wave: 2, score: 9800 },
      { wave: 3, score: 16400 },
    ],
  };
  assert.deepEqual(scoreGains(state), [
    { wave: 1, gain: 4200 },
    { wave: 2, gain: 5600 },
    { wave: 3, gain: 6600 },
  ]);
  assert.deepEqual(scoreGains({ waveScores: [] }), []);
});

// ---------- Stage 3 v2.1: game-over chart ----------
test('gameover: gameOverGains sums to the final score, incl. the partial death wave', () => {
  // Task-4 target shape: 9 nights summing to 31,250 (8 clears + the
  // partial Wave 9 the run died in).
  const state = {
    score: 31250,
    wave: 9,
    waveScores: [
      { wave: 1, score: 2900 },
      { wave: 2, score: 6300 },
      { wave: 3, score: 10100 },
      { wave: 4, score: 14200 },
      { wave: 5, score: 18800 },
      { wave: 6, score: 22500 },
      { wave: 7, score: 26100 },
      { wave: 8, score: 29300 },
    ],
  };
  const gains = gameOverGains(state);
  assert.deepEqual(gains.map((g) => g.gain), [2900, 3400, 3800, 4100, 4600, 3700, 3600, 3200, 1950]);
  assert.equal(gains.reduce((a, g) => a + g.gain, 0), 31250);
  // A missed wave has no snapshot: its points accrue to the next clear.
  const missed = {
    score: 12000, wave: 4,
    waveScores: [{ wave: 1, score: 4000 }, { wave: 3, score: 10000 }],
  };
  assert.deepEqual(gameOverGains(missed), [
    { wave: 1, gain: 4000 },
    { wave: 3, gain: 6000 },
    { wave: 4, gain: 2000 },
  ]);
  // No snapshots at all: one bar, the whole score on the death wave.
  assert.deepEqual(gameOverGains({ score: 500, wave: 2, waveScores: [] }), [{ wave: 2, gain: 500 }]);
  assert.deepEqual(gameOverGains({ score: 0, wave: 1, waveScores: [] }), []);
});

test('victory: buildVictory — S grade, 8 stat cells, gains, feats, runs', () => {
  const state = {
    score: 52300,
    wave: 7,
    houses: 4,
    bestChain: 18,
    stats: { sootDefused: 6 },
    feats: { unlocked: { 'first-bloom': true, untouched: true, rainbow: true, 'grand-finale': true, 'one-shot': true }, goldLit: 4 },
    coins: 23,
    difficulty: 'festival',
    waveScores: [
      { wave: 1, score: 4200 },
      { wave: 2, score: 9800 },
      { wave: 3, score: 16400 },
      { wave: 4, score: 24100 },
      { wave: 5, score: 33200 },
      { wave: 6, score: 41800 },
      { wave: 7, score: 52300 },
    ],
    runs: [{ score: 31250, wave: 9, date: '1 Des', difficulty: 'FESTIVAL' }],
    purse: { coins: 41, runs: 2 },
  };
  const v = buildVictory(state, 'night7', true);
  assert.equal(v.grade, 'S');
  assert.equal(v.newBest, true);
  assert.equal(v.stats.length, 8);
  assert.equal(v.stats[0].label, 'FINAL SCORE');
  assert.equal(v.stats[0].value, '52300');
  assert.equal(v.stats[5].value, '23'); // coins
  assert.equal(v.stats[6].value, '5/12'); // feats
  assert.equal(v.gains.length, 7);
  assert.equal(v.gains[6].gain, 10500);
  assert.equal(v.featsCount, 5);
  assert.equal(v.runs.length, 1);
});

test('victory: recordWin unlocks TYPHOON on a typhoon win and banks exactly once', () => {
  const state = {
    feats: createFeatState(),
    coins: 7,
    score: 100,
    wave: 7,
    difficulty: 'typhoon',
    demoShot: false,
    runBanked: false,
  };
  const newly = recordWin(state);
  assert.equal(newly.length, 1);
  assert.equal(newly[0].id, 'typhoon');
  assert.equal(state.runBanked, true);
  // A second call unlocks nothing new and does not bank again.
  assert.deepEqual(recordWin(state), []);
  assert.equal(state.runBanked, true);
});

// ---------- Stage 3: recipe effects (at least 5, all real) ----------
test('recipes: applyRecipe writes real numeric mods — crossette, moon-pick, soot-ward, chain-mail', () => {
  const state = { recipes: [], recipeMods: {} };
  applyRecipe(state, 'crossette');
  assert.equal(state.recipeMods.blastMult, 1.5);
  applyRecipe(state, 'moon-pick');
  assert.equal(state.recipeMods.crackAt, 6);
  applyRecipe(state, 'soot-ward');
  assert.equal(state.recipeMods.sootMult, 0.75);
  applyRecipe(state, 'chain-mail');
  assert.equal(state.recipeMods.sootCut, 1);
  assert.equal(state.recipeMods.sootPenalty, 100);
  assert.equal(hasRecipe(state, 'crossette'), true);
  assert.equal(hasRecipe(state, 'grand-ambition'), false);
});

test('recipes: paper-lanterns cuts the quota need by 3 every wave', () => {
  const base = { waveSpec: { quota: 0.5 }, waveLanternTotal: 20, recipes: [] };
  assert.equal(quotaNeeded(base), 10);
  const withRecipe = { ...base, recipes: ['paper-lanterns'] };
  assert.equal(quotaNeeded(withRecipe), 7);
  // Never below 1, even on a tiny wave.
  const tiny = { waveSpec: { quota: 0.4 }, waveLanternTotal: 4, recipes: ['paper-lanterns'] };
  assert.equal(quotaNeeded(tiny), 1);
});
