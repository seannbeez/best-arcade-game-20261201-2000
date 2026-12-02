// BOOM BLOOM — launcher.js
// The launcher at the bottom of the screen and its single rocket.
// Rules: at most ONE rocket in the air; a rocket that explodes is spent;
// launch cooldown 0.2 s; rocket flies straight to its target at 900 px/s
// and detonates on arrival, or early when the player clicks / presses Space
// while it flies. Detonation is reported through callbacks so main.js owns
// the explosion + chain bookkeeping (no circular imports).

import { LAUNCHER_MIN_X, LAUNCHER_MAX_X, LAUNCHER_Y, LAUNCHER_SPEED, ROCKET_SPEED, LAUNCH_COOLDOWN, shellFor } from './config.js';
import { moveLeft, moveRight } from './input.js';

export function createLauncher() {
  return {
    x: 640,
    y: LAUNCHER_Y,
    cooldown: 0,
    // rocket: null | {x, y, tx, ty, angle, travelled}
    rocket: null,
  };
}

// Move + cooldown. `dt` is real (unscaled) time — the launcher always
// answers at full speed even while Hang Time slows the sky.
export function updateLauncher(launcher, input, dt) {
  if (moveLeft(input)) launcher.x -= LAUNCHER_SPEED * dt;
  if (moveRight(input)) launcher.x += LAUNCHER_SPEED * dt;
  if (launcher.x < LAUNCHER_MIN_X) launcher.x = LAUNCHER_MIN_X;
  if (launcher.x > LAUNCHER_MAX_X) launcher.x = LAUNCHER_MAX_X;
  if (launcher.cooldown > 0) launcher.cooldown -= dt;
}

// Try to launch a rocket at (tx, ty). Returns true when a rocket left the
// launcher. `canLaunch` is main.js's gate (mode === 'play', rockets left).
// `shellId` (Stage 3) is stamped on the rocket so the blast it makes is
// the shell picked at launch time, even if the player switches mid-flight.
export function tryLaunch(launcher, tx, ty, canLaunch, shellId) {
  if (launcher.rocket) return false;
  if (launcher.cooldown > 0) return false;
  if (!canLaunch) return false;
  const dx = tx - launcher.x;
  const dy = ty - launcher.y;
  const angle = Math.atan2(dy, dx);
  launcher.rocket = { x: launcher.x, y: launcher.y - 14, tx, ty, angle, speed: ROCKET_SPEED, shell: shellFor(shellId).id };
  launcher.cooldown = LAUNCH_COOLDOWN;
  return true;
}

// Advance the rocket. Returns 'arrived' | 'flying' | 'none'.
// `onDetonate(x, y, blast, shell)` is called by main.js when it arrives;
// early detonation is requested via detonateEarly() below. The blast
// passed is the shell's own radius (main.js reads the full pattern from
// shells.js); SPARK keeps the v1 ROCKET_BLAST exactly.
export function updateRocket(launcher, dt, onDetonate) {
  const r = launcher.rocket;
  if (!r) return 'none';
  const dx = r.tx - r.x;
  const dy = r.ty - r.y;
  const dist = Math.hypot(dx, dy);
  const step = r.speed * dt;
  if (dist <= step) {
    const x = r.tx;
    const y = r.ty;
    const shell = r.shell;
    launcher.rocket = null;
    onDetonate(x, y, shellFor(shell).blast, shell);
    return 'arrived';
  }
  r.x += (dx / dist) * step;
  r.y += (dy / dist) * step;
  r.angle = Math.atan2(dy, dx);
  return 'flying';
}

// Early detonation (click / Space while the rocket flies). Returns true
// when a rocket was in the air and is now detonated.
export function detonateEarly(launcher, onDetonate) {
  const r = launcher.rocket;
  if (!r) return false;
  launcher.rocket = null;
  onDetonate(r.x, r.y, shellFor(r.shell).blast, r.shell);
  return true;
}

export function rocketInFlight(launcher) {
  return launcher.rocket !== null;
}
