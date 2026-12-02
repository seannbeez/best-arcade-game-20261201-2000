// BOOM BLOOM — finale.js
// Grand Finale: when a chain reaches its 12th ignition (once per chain),
// a giant firework paints a shape across the sky, every remaining
// non-Soot lantern ignites at once (50 x chain length each), all Soot is
// defused with no penalty, a rising arpeggio plays, time slows for half
// a second at the peak and the screen flashes.
//
// The shape is picked by chain length mod 4: heart, star, spiral, crown.
// main.js checks canFinale() (chain.js) once per step and calls
// triggerFinale(state) — the sound itself is fired by main.js via
// sfx.finale(), because this module owns no audio context.

import { COLORS } from './config.js';
import { igniteLantern } from './lanterns.js';
import { spawnBurst, spawnPattern } from './particles.js';

export const FINALE_SHAPES = ['heart', 'star', 'spiral', 'crown'];
export const FINALE_AT = 12;          // chain length that triggers it
export const FINALE_PER_LANTERN = 50; // points per lantern, x chain length
export const FINALE_SLOW_SECONDS = 0.5;

export function finaleShapeFor(chainLength) {
  return FINALE_SHAPES[chainLength % FINALE_SHAPES.length];
}

// Parametric outline points for one shape, centred on (640, 300) in sky
// coordinates. ~46 points, dense enough that the ember painting reads as
// a continuous figure at 300 px.
export function shapePoints(shape, rng) {
  const cx = 640;
  const cy = 300;
  const pts = [];
  const n = 46;
  if (shape === 'heart') {
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      const x = 16 * Math.pow(Math.sin(t), 3);
      const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      pts.push([cx + x * 11, cy - y * 11]);
    }
  } else if (shape === 'star') {
    const verts = [];
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + (k / 10) * Math.PI * 2;
      const r = k % 2 === 0 ? 190 : 82;
      verts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.9]);
    }
    for (let k = 0; k < 10; k++) {
      const [x0, y0] = verts[k];
      const [x1, y1] = verts[(k + 1) % 10];
      for (let s = 0; s < 5; s++) {
        const f = s / 5;
        pts.push([x0 + (x1 - x0) * f, y0 + (y1 - y0) * f]);
      }
    }
  } else if (shape === 'spiral') {
    for (let i = 0; i < n; i++) {
      const th = (i / n) * Math.PI * 4.5;
      const r = 14 + th * 13;
      pts.push([cx + Math.cos(th) * r, cy + Math.sin(th) * r * 0.85]);
    }
  } else {
    // crown: zig-zag top, straight base, closed loop
    const outline = [
      [-170, 70], [-170, -30], [-105, 30], [-55, -80], [0, 10],
      [55, -80], [105, 30], [170, -30], [170, 70], [0, 70],
    ];
    for (let k = 0; k < outline.length; k++) {
      const [x0, y0] = outline[k];
      const [x1, y1] = outline[(k + 1) % outline.length];
      for (let s = 0; s < 5; s++) {
        const f = s / 5;
        pts.push([cx + x0 + (x1 - x0) * f, cy + y0 + (y1 - y0) * f]);
      }
    }
  }
  // A whisper of jitter so the painted figure feels hand-lit, not plotted.
  return pts.map(([x, y]) => [x + (rng.next() - 0.5) * 6, y + (rng.next() - 0.5) * 6]);
}

// Paint one shape across the sky: ember figure + slow motion + flash.
// Used by triggerFinale() and by the Moon-kill path in main.js (where no
// chain may be live to trigger a full finale).
export function paintFinaleSky(state, shape) {
  const points = shapePoints(shape, state.rng);
  const palette = COLORS.map((c) => c.hex);
  state.finalePattern = { shape, points, t: 0, life: 2.4 };
  spawnPattern(state, points, palette);
  points.slice(0, 12).forEach(([x, y], i) => spawnBurst(state, x, y, palette[i % palette.length], 4, 120));
  state.finaleSlow = FINALE_SLOW_SECONDS;
  state.flash = 1;
  return points;
}

export function triggerFinale(state) {
  const chain = state.chain;
  if (!chain.active) return null;
  const chainLen = chain.entries.length;
  const shape = finaleShapeFor(chainLen);
  chain.finaleFired = true;

  // 1. Paint the shape across the sky (render reads finalePattern).
  paintFinaleSky(state, shape);

  // 2. Ignite EVERY remaining non-Soot lantern: 50 x chain length each.
  // They fuse (0.12 s) and detonate through the normal path, so the
  // chain keeps cascading after the finale fires.
  let lit = 0;
  for (const l of state.lanterns) {
    if (l.type === 'soot' || l.type === 'boss' || l.type === 'shield') continue;
    if (l.state !== 'idle') continue;
    const index = chain.entries.length + 1;
    if (!igniteLantern(l, index, 'chain')) continue;
    chain.entries.push({ id: l.id, type: l.type, color: l.color, index });
    if (l.color) {
      chain.recentColors.push(l.color);
      if (!chain.colors.includes(l.color)) chain.colors.push(l.color);
    }
    state.score += FINALE_PER_LANTERN * chainLen;
    state.waveIgnited += 1;
    lit++;
  }
  if (chain.entries.length > state.bestChain) state.bestChain = chain.entries.length;

  // 3. Defuse all Soot — no penalty, no chain break.
  let defused = 0;
  for (const l of state.lanterns) {
    if (l.type !== 'soot' || l.state === 'dead') continue;
    l.state = 'dead';
    spawnBurst(state, l.x, l.y, '#9aa0b5', 8, 110);
    defused++;
    state.stats.sootDefused += 1;
  }
  if (defused > 0) {
    state.popups.push({ x: 640, y: 150, text: 'ALL SOOT DEFUSED', color: '#e8ecff', t: 0, life: 1.6, big: true });
  }

  // 4. Banner (slow-mo + flash were set by paintFinaleSky above).
  state.banner = { text: 'GRAND FINALE!', sub: shape.toUpperCase() + '  ·  +' + FINALE_PER_LANTERN * chainLen + ' x ' + lit + ' LANTERNS', t: 1.6 };
  state.popups.push({ x: 640, y: 210, text: 'CHAIN ' + chainLen + ' — ' + shape.toUpperCase() + '!', color: '#ffd76a', t: 0, life: 1.6, big: true });

  return { shape, lit, defused, chainLen };
}
