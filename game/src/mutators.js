// BOOM BLOOM — mutators.js
// One mutator per non-boss wave from W6 (config.mutatorForWave). The
// director stores it on state.mutator; main.js calls applyMutator()
// once per fixed step, AFTER lantern motion, so mutators nudge positions
// without fighting the pattern code. NIGHT has no sim effect — it is a
// render rule (render.js reads state.mutator) — but it lives here so the
// HUD icon / description stay in one place.
//
// WIND:   every lantern drifts sideways on a slow sine; the on-screen
//         arrows show the current direction so the player aims ahead.
// MAGNET: idle lanterns within 160 px pull gently toward each other and
//         clump. A big clump near a falling Soot is dangerous — by design.
// NIGHT:  only the neighbourhood of lit lanterns / explosions is bright,
//         plus a 130 px halo around the reticle. Unlit lanterns are faint
//         outlines (still fair); Soot always keeps its red rim.

import { WIND, MAGNET, NIGHT } from './config.js';

export const MUTATOR_INFO = {
  WIND: { name: 'WIND', icon: 'wind', desc: 'Lanterns drift sideways — aim ahead!' },
  MAGNET: { name: 'MAGNET', icon: 'magnet', desc: 'Lanterns pull together — mind the clumps' },
  NIGHT: { name: 'NIGHT', icon: 'moon', desc: 'Dark sky — only lit lanterns shine' },
};

export function mutatorInfo(id) {
  return MUTATOR_INFO[id] || null;
}

// Current wind speed in px/s: a slow sine over WIND.PERIOD seconds.
// Positive = blowing right, negative = blowing left.
export function windSpeed(state) {
  return Math.sin((state.waveTime * Math.PI * 2) / WIND.PERIOD) * WIND.MAX_SPEED;
}

export function applyMutator(state, dt) {
  const m = state.mutator;
  if (!m) {
    state.wind = { dir: 0, speed: 0 };
    return;
  }
  if (m === 'WIND') applyWind(state, dt);
  else if (m === 'MAGNET') applyMagnet(state, dt);
  else if (m === 'NIGHT') state.wind = { dir: 0, speed: 0 };
}

// WIND: drift every live lantern sideways; ring lanterns rotate a touch
// instead (their x/y are rebuilt from phase each tick by patterns.js).
function applyWind(state, dt) {
  const speed = windSpeed(state);
  state.wind = { dir: speed >= 0 ? 1 : -1, speed };
  const dx = speed * dt;
  for (const l of state.lanterns) {
    if (l.state !== 'idle') continue;
    if (l.pattern === 'ring') {
      l.phase += (dx / 185) * 0.12;
    } else {
      l.baseX += dx;
      l.x += dx;
      if (l.baseX < 70) { l.baseX = 70; l.x = 70; }
      if (l.baseX > 1210) { l.baseX = 1210; l.x = 1210; }
    }
    if (l.type === 'soot') {
      l.x += dx * 0.5;
      if (l.x < 60) l.x = 60;
      if (l.x > 1220) l.x = 1220;
    }
  }
}

// MAGNET: pairwise attraction inside MAGNET.RANGE. O(n^2) over ~40
// lanterns is ~1600 pair checks per step — cheap at 60 Hz. Only idle
// non-soot lanterns clump; fused lanterns are already committed.
function applyMagnet(state, dt) {
  state.wind = { dir: 0, speed: 0 };
  const live = state.lanterns.filter((l) => l.state === 'idle' && l.type !== 'soot' && l.type !== 'boss' && l.type !== 'shield');
  for (let i = 0; i < live.length; i++) {
    const a = live[i];
    for (let j = i + 1; j < live.length; j++) {
      const b = live[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d >= MAGNET.RANGE || d < 1) continue;
      const pull = MAGNET.PULL * (1 - d / MAGNET.RANGE) * dt * 0.5;
      const ux = dx / d;
      const uy = dy / d;
      if (a.pattern === 'ring' && b.pattern === 'ring') {
        // Ring lanterns clump by rotating toward each other.
        const aa = Math.atan2(a.y - 280, a.x - 640);
        const ab = Math.atan2(b.y - 280, b.x - 640);
        let diff = ab - aa;
        if (diff > Math.PI) diff -= Math.PI * 2;
        if (diff < -Math.PI) diff += Math.PI * 2;
        a.phase += diff * pull * 0.02;
        b.phase -= diff * pull * 0.02;
      } else {
        a.baseX += ux * pull;
        a.baseY += uy * pull;
        a.x += ux * pull;
        a.y += uy * pull;
        b.baseX -= ux * pull;
        b.baseY -= uy * pull;
        b.x -= ux * pull;
        b.y -= uy * pull;
      }
    }
  }
}

// NIGHT helpers for render.js.
export function isNight(state) {
  return state.mutator === 'NIGHT';
}
export function nightHaloRadius() {
  return NIGHT.HALO_R;
}
