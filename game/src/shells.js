// BOOM BLOOM — shells.js (Stage 3, item 2)
// The SHELL DOCK: three rocket shells with different blast shapes.
// Pure logic only — no DOM, no RNG, no Math.random — so Builder 3's
// unit tests import this directly. Rendering lives in hud.js (the dock)
// and render.js (the predicted-blast preview); detonation lives in
// main.js detonateRocket(), which asks shellBlastPattern() for the list
// of blasts one rocket makes and fires each through detonateAt().
//
//   SPARK     — one blast, radius 78 (the v1 rocket), unlimited stock.
//   CROSSETTE — 4 small rings (blast 42) in a cross around the target:
//               reaches 97 px across, but each ring is small, so a
//               sparse cluster chains worse than a Spark blast would.
//   LANCE     — 5 small blasts (blast 34) stacked vertically through the
//               target, 208 px tall. PIERCE: a Lance blast never lights
//               a Soot lantern at all (explosions.js skips Soot when
//               e.pierce), so it shoots through Soot without breaking
//               the chain — at the cost of the smallest rings.
// Stock refills every wave (waves.js startWave calls refillShells).
// SPARK is unlimited; CROSSETTE 3/wave, LANCE 2/wave (config.SHELLS).

import { SHELLS, SHELL_IDS, shellFor } from './config.js';

export { SHELLS, SHELL_IDS, shellFor };

// Fresh shell state for a run. counts holds the shells left THIS wave;
// selected is the shell the next rocket fires.
export function createShellState() {
  const counts = {};
  for (const id of SHELL_IDS) counts[id] = shellFor(id).perWave;
  return { selected: 'spark', counts };
}

// Refill the limited shells at the start of a wave. SPARK stays
// Infinity; CROSSETTE back to 3, LANCE back to 2. The selection is
// kept when it still has stock, otherwise it falls back to SPARK.
export function refillShells(state) {
  if (!state.shells) state.shells = createShellState();
  for (const id of SHELL_IDS) state.shells.counts[id] = shellFor(id).perWave;
  if (shellCount(state, state.shells.selected) <= 0) state.shells.selected = 'spark';
  return state.shells;
}

export function shellCount(state, id) {
  if (!state.shells) return shellFor(id).perWave;
  const n = state.shells.counts[id];
  return n === undefined ? shellFor(id).perWave : n;
}

export function selectedShell(state) {
  if (!state.shells) return 'spark';
  return shellFor(state.shells.selected).id;
}

// The blast list one rocket of this shell makes, as offsets from the
// detonation point. Each entry: { dx, dy, blast, pierce }.
//   spark:     [{0,0,78}]
//   crossette: 4 rings at (±55,0) / (0,±55), blast 42 each
//   lance:     5 blasts stacked vertically, dy -104..+104 step 52,
//              blast 34, pierce true
export function shellBlastPattern(id) {
  const shell = shellFor(id);
  if (shell.id === 'crossette') {
    const s = shell.spread;
    const b = shell.blast;
    return [
      { dx: -s, dy: 0, blast: b, pierce: false },
      { dx: s, dy: 0, blast: b, pierce: false },
      { dx: 0, dy: -s, blast: b, pierce: false },
      { dx: 0, dy: s, blast: b, pierce: false },
    ];
  }
  if (shell.id === 'lance') {
    const out = [];
    const n = shell.column;
    const mid = (n - 1) / 2;
    for (let i = 0; i < n; i++) {
      out.push({ dx: 0, dy: (i - mid) * shell.step, blast: shell.blast, pierce: true });
    }
    return out;
  }
  return [{ dx: 0, dy: 0, blast: shell.blast, pierce: false }];
}

// The fuse (seconds) of lanterns this shell's rocket blast lights
// directly. Chain-propagated ignitions keep the default FUSE_SECONDS.
export function shellFuse(id) {
  return shellFor(id).fuse;
}

// Can this shell fire right now? SPARK always; the others need stock.
export function canFireShell(state, id) {
  return shellCount(state, id) > 0;
}

// Pick a shell for the next rocket. Returns false (selection unchanged)
// when the shell is out of stock this wave, true on a successful pick.
export function selectShell(state, id) {
  if (!state.shells) state.shells = createShellState();
  const shell = shellFor(id);
  if (shellCount(state, shell.id) <= 0) return false;
  state.shells.selected = shell.id;
  return true;
}

// Step the selection one shell forward/back (Q/E keys). Skips shells
// that are out of stock; SPARK is always available so the cycle can
// never get stuck. Returns the newly selected shell id.
export function cycleShell(state, dir) {
  if (!state.shells) state.shells = createShellState();
  const cur = SHELL_IDS.indexOf(selectedShell(state));
  for (let step = 1; step <= SHELL_IDS.length; step++) {
    const next = SHELL_IDS[(cur + dir * step + SHELL_IDS.length * 2) % SHELL_IDS.length];
    if (shellCount(state, next) > 0) {
      state.shells.selected = next;
      return next;
    }
  }
  state.shells.selected = 'spark';
  return 'spark';
}

// Spend one shell of the given id (called when the rocket LAUNCHES).
// SPARK is unlimited and never decrements. Returns false when there
// was nothing to spend (caller falls back to SPARK).
export function consumeShell(state, id) {
  if (!state.shells) state.shells = createShellState();
  const shell = shellFor(id);
  if (shell.perWave === Infinity) return true;
  if ((state.shells.counts[shell.id] || 0) <= 0) return false;
  state.shells.counts[shell.id] -= 1;
  return true;
}

// Dock label for one shell's stock: '∞' for SPARK, 'x3' / 'x2' / 'x0'.
export function shellCountText(state, id) {
  const n = shellCount(state, id);
  return n === Infinity ? '∞' : 'x' + n;
}
