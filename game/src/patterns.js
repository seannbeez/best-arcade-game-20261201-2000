// BOOM BLOOM — patterns.js
// Lantern placement + motion patterns, and the pure solvability helper.
// Every generator takes the seeded rng — never Math.random — so a wave
// layout is fully reproducible from (seed, wave).
// Motion is applied per-frame by updateLanternMotion(); placement returns
// plain {x, y, baseX, baseY, phase, pattern} spots that waves.js turns
// into lanterns (types assigned by assignTypes).

import { W, LANTERN_TYPES, ROCKET_BLAST, difficultySpeed } from './config.js';

const PLAY = { x0: 70, x1: W - 70, y0: 90, y1: 520 };

// --- placement generators (each returns an array of spots) ---

// W1: still scatter — random points with a minimum spacing so blasts can
// bridge between neighbours without everything clumping in one corner.
export function layoutScatter(rng, count) {
  const spots = [];
  let guard = 0;
  while (spots.length < count && guard < 4000) {
    guard++;
    const x = rng.range(PLAY.x0, PLAY.x1);
    const y = rng.range(PLAY.y0, PLAY.y1);
    if (spots.every((s) => Math.hypot(s.x - x, s.y - y) > 52)) {
      spots.push({ x, y, baseX: x, baseY: y, phase: rng.range(0, Math.PI * 2), pattern: 'scatter' });
    }
  }
  // Fallback: fill any shortfall on a loose grid so the count is exact.
  let gx = PLAY.x0 + 40;
  let gy = PLAY.y0 + 40;
  while (spots.length < count) {
    spots.push({ x: gx, y: gy, baseX: gx, baseY: gy, phase: 0, pattern: 'scatter' });
    gx += 110;
    if (gx > PLAY.x1) { gx = PLAY.x0 + 40; gy += 90; }
  }
  return spots;
}

// W2: two loose rows — an upper and a lower row with jitter, so a rocket
// between the rows can catch both.
export function layoutTwoRows(rng, count) {
  const spots = [];
  const perRow = Math.ceil(count / 2);
  const rows = [170, 310];
  for (let r = 0; r < 2 && spots.length < count; r++) {
    for (let i = 0; i < perRow && spots.length < count; i++) {
      const x = PLAY.x0 + ((i + 0.5) / perRow) * (PLAY.x1 - PLAY.x0) + rng.range(-34, 34);
      const y = rows[r] + rng.range(-26, 26);
      spots.push({ x, y, baseX: x, baseY: y, phase: rng.range(0, Math.PI * 2), pattern: 'rows' });
    }
  }
  return spots;
}

// W3: slow rotating ring + a centre cluster. The ring turns so the player
// must time the shot; the cluster is the reliable ignition core.
export function layoutRing(rng, count) {
  const spots = [];
  const cx = 640;
  const cy = 280;
  const ringR = 185;
  const ringN = Math.max(6, count - 4);
  for (let i = 0; i < ringN; i++) {
    const a = (i / ringN) * Math.PI * 2 + rng.range(-0.08, 0.08);
    const x = cx + Math.cos(a) * ringR;
    const y = cy + Math.sin(a) * ringR * 0.78;
    spots.push({ x, y, baseX: x, baseY: y, phase: a, pattern: 'ring' });
  }
  // Centre cluster: 4 lanterns tight enough that one blast lights them all.
  const cluster = [[-34, -18], [30, -24], [-28, 26], [34, 20]];
  for (let i = 0; i < count - ringN && i < cluster.length; i++) {
    const [dx, dy] = cluster[i];
    spots.push({ x: cx + dx, y: cy + dy, baseX: cx + dx, baseY: cy + dy, phase: 0, pattern: 'ring' });
  }
  // Any remainder joins the ring.
  let i = ringN;
  while (spots.length < count) {
    const a = (i / Math.max(1, count)) * Math.PI * 2;
    spots.push({ x: cx + Math.cos(a) * ringR, y: cy + Math.sin(a) * ringR * 0.78, baseX: cx + Math.cos(a) * ringR, baseY: cy + Math.sin(a) * ringR * 0.78, phase: a, pattern: 'ring' });
    i++;
  }
  return spots;
}

// W4: pendulum curtains — three vertical columns whose x sways like a
// sine pendulum. The sway is slow at W4; difficultySpeed() quickens it.
export function layoutPendulum(rng, count) {
  const spots = [];
  const cols = [330, 640, 950];
  const perCol = Math.ceil(count / cols.length);
  for (let c = 0; c < cols.length && spots.length < count; c++) {
    for (let i = 0; i < perCol && spots.length < count; i++) {
      const y = 130 + i * ((PLAY.y1 - 130) / Math.max(1, perCol - 1 || 1)) + rng.range(-14, 14);
      const x = cols[c] + rng.range(-16, 16);
      spots.push({ x, y, baseX: x, baseY: y, phase: c * 2.1 + i * 0.35, pattern: 'pendulum' });
    }
  }
  return spots;
}

// Mixed (W9+): half ring, half pendulum columns.
export function layoutMixed(rng, count) {
  const half = Math.ceil(count / 2);
  return [...layoutRing(rng, half), ...layoutPendulum(rng, count - half)];
}

export const LAYOUTS = {
  scatter: layoutScatter,
  rows: layoutTwoRows,
  ring: layoutRing,
  pendulum: layoutPendulum,
  mixed: layoutMixed,
};

// Per-frame motion. `t` is wave time in seconds (scaled time), wave scales
// the speed. Still patterns only sway gently (visual life, no gameplay
// change); ring rotates; pendulum swings its x.
export function updateLanternMotion(lantern, t, wave) {
  const speed = difficultySpeed(wave);
  if (lantern.pattern === 'ring') {
    const a = lantern.phase + t * 0.22 * speed;
    lantern.x = 640 + Math.cos(a) * 185;
    lantern.y = 280 + Math.sin(a) * 185 * 0.78;
  } else if (lantern.pattern === 'pendulum') {
    lantern.x = lantern.baseX + Math.sin(t * 0.9 * speed + lantern.phase) * 62;
  } else {
    // Gentle sway for scatter / rows: ±5 px, purely cosmetic.
    lantern.x = lantern.baseX + Math.sin(t * 0.8 + lantern.phase) * 5;
    lantern.y = lantern.baseY + Math.cos(t * 0.6 + lantern.phase) * 4;
  }
}

// Assign types to spots: mostly standard, some big, rare gold (weights in
// config). Soot lanterns are placed separately by waves.js (they fall).
// Returns lantern-ready records (without id / fuse state — waves.js adds those).
export function assignTypes(rng, spots) {
  const totalW = LANTERN_TYPES.standard.weight + LANTERN_TYPES.big.weight + LANTERN_TYPES.gold.weight;
  return spots.map((s) => {
    const roll = rng.next() * totalW;
    let type = 'standard';
    if (roll > LANTERN_TYPES.standard.weight + LANTERN_TYPES.big.weight) type = 'gold';
    else if (roll > LANTERN_TYPES.standard.weight) type = 'big';
    return { ...s, type };
  });
}

// --- solvability helper (PURE: plain arrays in, plain result out) ---
// A layout is solvable when some rocket blast position ignites >= 3
// lanterns at once. findIgnitionSpot samples a coarse grid of candidate
// blast centres and returns the best {x, y, count}. ensureSolvable nudges
// the layout (moves the three nearest lanterns into a tight cluster at the
// best spot) when the best count is < 3. Builder 3 tests these directly.

export function findIgnitionSpot(lanterns, blastR = ROCKET_BLAST) {
  let best = { x: 640, y: 300, count: 0 };
  for (let gx = 90; gx <= W - 90; gx += 45) {
    for (let gy = 110; gy <= 500; gy += 45) {
      let count = 0;
      for (const l of lanterns) {
        if (l.type === 'soot') continue;
        const reach = blastR + (LANTERN_TYPES[l.type]?.radius ?? 18);
        if (Math.hypot(l.x - gx, l.y - gy) < reach) count++;
      }
      if (count > best.count) best = { x: gx, y: gy, count };
    }
  }
  return best;
}

export function ensureSolvable(spots, rng, blastR = ROCKET_BLAST) {
  const typed = spots.map((s) => ({ ...s, type: s.type || 'standard' }));
  const best = findIgnitionSpot(typed, blastR);
  if (best.count >= 3) return { spots, best, fixed: false };
  // Cluster the three lanterns nearest the best spot around it: one at the
  // centre, two offset by 55 px so a single blast (78 + radius) catches all.
  const sorted = typed
    .map((s, i) => ({ s, i, d: Math.hypot(s.x - best.x, s.y - best.y) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 3);
  const offsets = [[0, 0], [-55, 28], [55, 28]];
  const out = typed.map((s) => ({ ...s }));
  sorted.forEach((entry, k) => {
    const [dx, dy] = offsets[k];
    out[entry.i] = { ...out[entry.i], x: best.x + dx, y: best.y + dy, baseX: best.x + dx, baseY: best.y + dy };
  });
  void rng;
  return { spots: out, best: findIgnitionSpot(out, blastR), fixed: true };
}
