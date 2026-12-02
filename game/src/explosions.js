// BOOM BLOOM — explosions.js
// Expanding blast rings. An explosion:
//   { x, y, r, maxR, t, source: 'rocket' | 'lantern', fromChain, chainIndex }
// Timeline: radius 0 -> maxR over 0.30 s, then hold 0.15 s while fading.
// Render uses additive blending ("lighter") — see render.js.
// Ignition check (brief): a lantern lights when dist(centre, lantern) <
// lantern.radius + explosion CURRENT radius, tested every step while the
// ring grows (and during hold, at full radius).

export const GROW_SECONDS = 0.3;
export const HOLD_SECONDS = 0.15;

export function makeExplosion(x, y, maxR, source, chainIndex) {
  return {
    x,
    y,
    r: 0,
    maxR,
    t: 0,
    source,                       // 'rocket' | 'lantern'
    fromChain: source === 'lantern',
    chainIndex: chainIndex || 0,  // chain index of the lantern that made it
  };
}

// Advance explosions by scaled dt. Returns the explosions that finished
// this step (main.js uses them to notice a chain may have settled).
export function updateExplosions(explosions, dtScaled) {
  const finished = [];
  for (let i = explosions.length - 1; i >= 0; i--) {
    const e = explosions[i];
    e.t += dtScaled;
    if (e.t < GROW_SECONDS) {
      const k = e.t / GROW_SECONDS;
      e.r = e.maxR * (1 - (1 - k) * (1 - k)); // ease-out: fast start
    } else {
      e.r = e.maxR;
    }
    if (e.t >= GROW_SECONDS + HOLD_SECONDS) {
      explosions.splice(i, 1);
      finished.push(e);
    }
  }
  return finished;
}

// Alpha for rendering: 1 while growing, fading through the hold.
export function explosionAlpha(e) {
  if (e.t < GROW_SECONDS) return 1;
  const k = (e.t - GROW_SECONDS) / HOLD_SECONDS;
  return Math.max(0, 1 - k);
}

// Does this explosion light this lantern right now? (current radius rule)
// Stage 3 LANCE pierce: a piercing blast passes straight through Soot —
// it never lights a Soot lantern, so it cannot break a chain.
export function explosionIgnites(e, lantern) {
  if (lantern.state !== 'idle') return false;
  if (e.pierce && lantern.type === 'soot') return false;
  const d = Math.hypot(lantern.x - e.x, lantern.y - e.y);
  return d < lantern.radius + e.r;
}
