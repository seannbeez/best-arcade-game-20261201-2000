// BOOM BLOOM — chain.js
// Chain tracking, propagation bookkeeping and settlement. The chain lives
// on `state.chain`:
//   { active, entries: [{id, type, color, index}], points, colors: [names],
//     recentColors: [last colour names, in ignition order],
//     chromaUsed, startTick, rocketsUsed }
// Depth 0 is the player's rocket. The first lantern lit gets index 1, the
// next 2, and so on — ignition points scale with the index (scoring.js).
// A chain is "active" while any fuse or explosion from it is still alive;
// when it ends, settleChain() banks the total (rainbow / frugality /
// settlement bonus) and main.js shows the settlement popup.
// Finale hook: canFinale() is the gate finale.js implements — a live
// chain of length >= 12, once per chain. main.js calls triggerFinale()
// when the gate opens.

import { ignitionPoints, chromaMultiplier, settleChainTotal, rainbowApplies, SOOT_CHAIN_CUT } from './scoring.js';

export function newChain() {
  return {
    active: false,
    entries: [],
    points: 0,          // ignition points banked so far (chroma applied)
    colors: [],         // distinct colour names used, in order
    recentColors: [],   // colour names in ignition order (for chroma)
    chromaUsed: false,
    startTick: 0,
    rocketsUsed: 0,
    finaleFired: false, // Grand Finale fires once per chain, at length 12
  };
}

export function startChain(state) {
  state.chain = newChain();
  state.chain.active = true;
  state.chain.startTick = state.tick;
  state.chain.rocketsUsed = 1;
}

// Record one lantern ignition into the running chain. Returns the points
// scored by this ignition (0 when the lantern is not part of a chain —
// soot defuse is scored separately in main.js). Also fires the CHROMA x2
// popup flag via `state.popups` through the returned event object.
export function addToChain(state, lantern) {
  const chain = state.chain;
  const index = chain.entries.length + 1;
  let pts = ignitionPoints(index, lantern.type);
  let chroma = false;
  if (lantern.color) {
    const mult = chromaMultiplier(chain.recentColors, lantern.color, chain.chromaUsed);
    if (mult === 2) {
      pts *= 2;
      chroma = true;
      chain.chromaUsed = true;
    }
    chain.recentColors.push(lantern.color);
    if (!chain.colors.includes(lantern.color)) chain.colors.push(lantern.color);
  }
  chain.entries.push({ id: lantern.id, type: lantern.type, color: lantern.color, index });
  chain.points += pts;
  if (chain.entries.length > state.bestChain) state.bestChain = chain.entries.length;
  return { points: pts, index, chroma, rainbowSoFar: rainbowApplies(chain.colors) };
}

// Is any fuse or explosion from this chain still alive? main.js answers
// with live counts; this is the predicate waves.js + main.js share.
export function chainHasLiveParts(state) {
  if (!state.chain.active) return false;
  const fused = state.lanterns.some((l) => l.state === 'fused');
  const exploding = state.explosions.some((e) => e.fromChain);
  return fused || exploding;
}

// Settle the chain: bank rainbow / frugality / settlement bonus and close
// it. Returns a summary main.js turns into popups + HUD pulse, or null
// when there is nothing to settle (empty chain).
export function settleChain(state) {
  const chain = state.chain;
  if (!chain.active || chain.entries.length === 0) {
    state.chain = newChain();
    return null;
  }
  const rainbow = rainbowApplies(chain.colors);
  const total = settleChainTotal(chain.points, chain.entries.length, chain.colors, state.rocketsLeft);
  // `total` is the chain's full value; the ignition points were already
  // banked live at ignition time, so settlement only ADDS the uplift
  // (rainbow / frugality multipliers) plus the flat settlement bonus.
  // total - ignitionPoints == uplift + settlementBonus(n).
  const summary = {
    length: chain.entries.length,
    ignitionPoints: chain.points,
    rainbow,
    total,
    add: total - chain.points,
    colors: chain.colors.slice(),
    entryColors: chain.entries.map((e) => e.color),
  };
  state.chain = newChain();
  return summary;
}

// Soot popped INSIDE a chain: chain counter -3 (min 0), -200 points, no
// propagation. The entries already banked stay banked; the cut applies to
// the running length used for the settlement bonus (we model it by
// dropping the last SOOT_CHAIN_CUT entries from the points tally is NOT
// done — instead the length for the bonus shrinks). Implemented by
// trimming entries: the settlement bonus uses the trimmed length.
// Stage 2 recipe 'chain-mail': the cut is only -1.
export function applySootBreak(state) {
  const chain = state.chain;
  if (!chain.active) return 0;
  const cutSize = (state.recipeMods && state.recipeMods.sootCut) || SOOT_CHAIN_CUT;
  const cut = Math.min(cutSize, chain.entries.length);
  chain.entries.splice(chain.entries.length - cut, cut);
  return cut;
}

// Finale gate (finale.js): true only while a live chain has reached 12
// ignitions and has not fired its finale yet. main.js calls
// triggerFinale(state) when this returns true.
export function canFinale(state) {
  const chain = state.chain;
  return !!chain.active && chain.entries.length >= 12 && !chain.finaleFired;
}
