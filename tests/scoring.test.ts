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
import { EXTRA_HOUSE_SCORES } from '../game/src/config.js';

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
