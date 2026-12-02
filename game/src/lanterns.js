// BOOM BLOOM — lanterns.js
// Lantern records and their fuse lifecycle. A lantern is:
//   { id, type, color, x, y, baseX, baseY, phase, pattern,
//     radius, blast, state: 'idle' | 'fused' | 'dead',
//     fuse: seconds left, chainIndex, litBy: 'rocket' | 'chain' }
// Ignition rule (brief): a lantern lights when its distance to an explosion
// centre is < lanternRadius + the explosion's CURRENT radius. Fuse is
// 0.12 s of scaled time, then the lantern detonates with its own blast.
// Soot never propagates: see chain.js / main.js for its two special cases.

import { LANTERN_TYPES, FUSE_SECONDS, COLOR_HEX } from './config.js';

let nextId = 1;

export function makeLantern(type, colorName, x, y, pattern, phase) {
  const spec = LANTERN_TYPES[type];
  return {
    id: nextId++,
    type,
    color: colorName,            // 'Coral' | ... | null for soot
    hex: colorName ? COLOR_HEX[colorName] : null,
    x,
    y,
    baseX: x,
    baseY: y,
    phase: phase || 0,
    pattern: pattern || 'scatter',
    radius: spec.radius,
    blast: spec.blast,
    state: 'idle',
    fuse: 0,
    chainIndex: 0,
    litBy: null,
  };
}

// Light a lantern. `chainIndex` is its position in the chain (1, 2, 3...);
// `litBy` is 'rocket' (direct rocket blast, depth 0) or 'chain'.
// `fuseSeconds` overrides the default fuse — Stage 3 shells pass their
// own fuse here (CROSSETTE 0.10, LANCE 0.16); chain-propagated
// ignitions omit it and keep FUSE_SECONDS.
// Returns false when the lantern cannot be lit (already fused/dead).
export function igniteLantern(lantern, chainIndex, litBy, fuseSeconds) {
  if (lantern.state !== 'idle') return false;
  lantern.state = 'fused';
  lantern.fuse = typeof fuseSeconds === 'number' ? fuseSeconds : FUSE_SECONDS;
  lantern.chainIndex = chainIndex;
  lantern.litBy = litBy;
  return true;
}

// Advance fuses by scaled dt. `onDetonate(lantern)` fires for each lantern
// whose fuse runs out; the caller (main.js) creates the explosion and the
// chain bookkeeping. Dead lanterns stay in the array with state 'dead'
// until waves.js sweeps them — render skips them.
export function updateLanterns(lanterns, dtScaled, onDetonate) {
  for (const l of lanterns) {
    if (l.state !== 'fused') continue;
    l.fuse -= dtScaled;
    if (l.fuse <= 0) {
      l.state = 'dead';
      onDetonate(l);
    }
  }
}

// Lanterns still on the board (idle or fused) of a given kind.
export function liveLanterns(lanterns) {
  return lanterns.filter((l) => l.state === 'idle' || l.state === 'fused');
}
export function liveNonSoot(lanterns) {
  return liveLanterns(lanterns).filter((l) => l.type !== 'soot');
}
export function liveSoot(lanterns) {
  return liveLanterns(lanterns).filter((l) => l.type === 'soot');
}
