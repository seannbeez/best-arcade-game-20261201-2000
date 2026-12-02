// BOOM BLOOM — particles.js
// Ember, spark and ring particles. Replaces the plain burst in main.js
// with the SAME record shape, so main.js / render.js need no changes to
// the arrays they already own:
//   { x, y, vx, vy, life, maxLife, color, size }
// Extra fields are optional and additive:
//   kind: 'ember' | 'spark' | 'ring' (default 'ember')
//   ring: { r, maxR } — expanding ring particles drawn as strokes
//   trail: true — render draws a short motion trail behind the ember
//   grav: gravity multiplier for this particle (embers fall, sparks float)
// Cap is MAX_PARTICLES (1500): spawners stop silently when full, so the
// game holds 60 fps even during a Grand Finale.

import { MAX_PARTICLES } from './config.js';

function pushParticle(state, p) {
  if (state.particles.length >= MAX_PARTICLES) return false;
  p.maxLife = Math.max(p.maxLife, p.life);
  state.particles.push(p);
  return true;
}

// The workhorse burst: radial sparks + falling embers with trails.
// `speed` scales the initial velocity; `up` biases the burst upward.
export function spawnBurst(state, x, y, color, n, speed) {
  const rng = state.rng;
  for (let i = 0; i < n; i++) {
    const a = rng.next() * Math.PI * 2;
    const v = (speed || 160) * (0.3 + rng.next() * 0.9);
    const ember = rng.next() < 0.6;
    pushParticle(state, {
      x, y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - (ember ? 60 : 20),
      life: 0.5 + rng.next() * 0.5,
      maxLife: 1,
      color,
      size: ember ? 2 + rng.next() * 3 : 1 + rng.next() * 1.5,
      kind: ember ? 'ember' : 'spark',
      trail: ember,
      grav: ember ? 1 : 0.35,
    });
  }
  // One expanding ring per burst gives every explosion a crisp edge.
  spawnRing(state, x, y, color, (speed || 160) * 0.55);
}

// Expanding ring particle: r grows to maxR over its life, then fades.
export function spawnRing(state, x, y, color, maxR) {
  pushParticle(state, {
    x, y, vx: 0, vy: 0,
    life: 0.45,
    maxLife: 0.45,
    color,
    size: 3,
    kind: 'ring',
    ring: { r: 6, maxR: Math.max(12, maxR || 90) },
    grav: 0,
  });
}

// A long-lived ember that drifts up and flickers (finale sky painting).
export function spawnEmber(state, x, y, color, life) {
  const rng = state.rng;
  pushParticle(state, {
    x, y,
    vx: (rng.next() - 0.5) * 24,
    vy: -30 - rng.next() * 40,
    life: life || 1.6,
    maxLife: life || 1.6,
    color,
    size: 2.5 + rng.next() * 2.5,
    kind: 'ember',
    trail: true,
    grav: -0.12, // embers rise slightly instead of falling
  });
}

// Firework pattern: scatter embers along a list of [x, y] points so the
// sky itself is painted (finale.js builds the point list per shape).
export function spawnPattern(state, points, colors) {
  const rng = state.rng;
  points.forEach((pt, i) => {
    const color = colors[i % colors.length];
    for (let k = 0; k < 2; k++) {
      spawnEmber(state, pt[0] + (rng.next() - 0.5) * 14, pt[1] + (rng.next() - 0.5) * 14, color, 1.8 + rng.next() * 0.8);
    }
  });
}

// Advance all particles by scaled dt. Embers fall with gravity, sparks
// drag to a stop, rings expand. Dead particles are spliced out.
export function updateParticles(state, dt) {
  const parts = state.particles;
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life -= dt;
    if (p.life <= 0) {
      parts.splice(i, 1);
      continue;
    }
    if (p.kind === 'ring') {
      const k = 1 - p.life / p.maxLife;
      p.ring.r = 6 + (p.ring.maxR - 6) * (1 - (1 - k) * (1 - k));
      continue;
    }
    const grav = (p.grav === undefined ? 1 : p.grav) * 220;
    p.vy += grav * dt;
    if (p.kind === 'spark') {
      const drag = Math.max(0, 1 - 2.2 * dt);
      p.vx *= drag;
      p.vy *= drag;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    // Embers die on the ground line instead of sinking through the town.
    if (p.y > 648 && p.vy > 0) {
      p.y = 648;
      p.vy = -p.vy * 0.25;
      p.vx *= 0.6;
    }
  }
}
