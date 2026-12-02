// BOOM BLOOM — render.js
// Functional v1 renderer (Builder 2 polishes: particles.js, mutator VFX,
// boss art). Canvas 2D only, no images, no network. Draw order:
// sky gradient -> stars -> moon glow -> mountains -> town skyline ->
// soot landing arrows -> lanterns -> rocket -> explosions (additive) ->
// particles -> popups (hud.js) -> predicted blast circle (Hang Time).
// Screen shake is applied by main.js via ctx.translate before calling
// drawWorld(); this module only draws inside the shaken frame.

import { W, H, GROUND_Y, SOOT_HEX, SOOT_RIM, ROCKET_BLAST } from './config.js';
import { explosionAlpha } from './explosions.js';

let skyGrad = null;

export function drawWorld(ctx, state, t) {
  drawSky(ctx, state, t);
  drawMountains(ctx);
  drawTown(ctx, state);
  drawSootArrows(ctx, state);
  drawLanterns(ctx, state, t);
  drawLauncher(ctx, state);
  drawRocket(ctx, state);
  drawExplosions(ctx, state);
  drawParticles(ctx, state);
  if (state.hang.active && state.mode === 'play') drawPredictedBlast(ctx, state);
}

function drawSky(ctx, state, t) {
  if (!skyGrad) {
    skyGrad = ctx.createLinearGradient(0, 0, 0, H);
    skyGrad.addColorStop(0, '#070a1a');
    skyGrad.addColorStop(0.55, '#141033');
    skyGrad.addColorStop(1, '#1a0f33');
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, W, H);
  // Stars: twinkle by phase.
  ctx.save();
  for (const s of state.stars) {
    const a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.tw + s.phase));
    ctx.globalAlpha = a;
    ctx.fillStyle = '#e8ecff';
    ctx.fillRect(s.x, s.y, s.r, s.r);
  }
  ctx.restore();
  // Moon glow, upper right — a calm disc the boss (Builder 2) will inhabit.
  const mg = ctx.createRadialGradient(1120, 92, 8, 1120, 92, 120);
  mg.addColorStop(0, 'rgba(240,236,255,0.55)');
  mg.addColorStop(0.25, 'rgba(200,195,255,0.18)');
  mg.addColorStop(1, 'rgba(200,195,255,0)');
  ctx.fillStyle = mg;
  ctx.fillRect(980, 0, 280, 240);
  ctx.fillStyle = '#f2efff';
  ctx.beginPath();
  ctx.arc(1120, 92, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(180,175,220,0.5)';
  ctx.beginPath();
  ctx.arc(1108, 82, 7, 0, Math.PI * 2);
  ctx.arc(1132, 102, 5, 0, Math.PI * 2);
  ctx.fill();
}

function ridge(ctx, baseY, amp, color, seed) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 16) {
    const y = baseY + Math.sin(x * 0.006 + seed) * amp + Math.sin(x * 0.017 + seed * 2.7) * amp * 0.45;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();
}

function drawMountains(ctx) {
  ridge(ctx, 560, 42, '#0d1230', 1.3);
  ridge(ctx, 600, 30, '#0a0d24', 4.1);
}

// Town skyline along the ground line. Buildings are precomputed on state
// (seeded) so they never flicker; windows glow warm.
function drawTown(ctx, state) {
  ctx.fillStyle = '#05060f';
  ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);
  for (const b of state.buildings) {
    ctx.fillStyle = '#0b0e22';
    ctx.fillRect(b.x, GROUND_Y - b.h, b.w, b.h);
    // Roof line: tiny chimneys / water tanks for silhouette variety.
    if (b.hat) {
      ctx.fillRect(b.x + b.w * 0.3, GROUND_Y - b.h - 10, 8, 10);
    }
    ctx.fillStyle = 'rgba(255, 196, 110, 0.75)';
    for (const win of b.windows) {
      ctx.fillRect(b.x + win[0], GROUND_Y - b.h + win[1], 5, 7);
    }
  }
  // Ground edge glow: the line the town must be protected from.
  ctx.fillStyle = 'rgba(255, 90, 95, 0.25)';
  ctx.fillRect(0, GROUND_Y, W, 2);
}

// Red arrows under each falling soot lantern showing where it will land.
function drawSootArrows(ctx, state) {
  for (const l of state.lanterns) {
    if (l.type !== 'soot' || l.state === 'dead') continue;
    const pulse = 0.6 + 0.4 * Math.sin(state.time * 6);
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.fillStyle = SOOT_RIM;
    const x = l.x;
    const y = GROUND_Y + 22;
    ctx.beginPath();
    ctx.moveTo(x, y + 12);
    ctx.lineTo(x - 9, y - 4);
    ctx.lineTo(x - 3, y - 4);
    ctx.lineTo(x - 3, y - 12);
    ctx.lineTo(x + 3, y - 12);
    ctx.lineTo(x + 3, y - 4);
    ctx.lineTo(x + 9, y - 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawLanterns(ctx, state, t) {
  for (const l of state.lanterns) {
    if (l.state === 'dead') continue;
    // Drift-in offset while the wave introduces itself.
    const enterX = (l.enter || 0) * (l.enterFrom || 0);
    const x = l.x + enterX;
    const y = l.y;
    const sway = Math.sin(t * 1.1 + l.phase) * 3;
    if (l.type === 'soot') {
      drawSoot(ctx, x + sway, y, l, t);
    } else {
      drawPaperLantern(ctx, x + sway, y, l, t);
    }
  }
}

function drawPaperLantern(ctx, x, y, l, t) {
  const r = l.radius;
  const fused = l.state === 'fused';
  // Fuse blink: brightens as the fuse runs out.
  const fuseK = fused ? 1 - l.fuse / 0.12 : 0;
  const glowR = r * (2.1 + fuseK * 1.6);
  const glow = ctx.createRadialGradient(x, y, r * 0.2, x, y, glowR);
  glow.addColorStop(0, hexA(l.hex, 0.5 + fuseK * 0.4));
  glow.addColorStop(1, hexA(l.hex, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, glowR, 0, Math.PI * 2);
  ctx.fill();

  // Body: rounded paper lantern with ribs.
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = l.hex;
  ctx.beginPath();
  ctx.ellipse(0, 0, r, r * 0.86, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.3, -r * 0.3, r * 0.42, r * 0.34, -0.4, 0, Math.PI * 2);
  ctx.fill();
  // Ribs.
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 1.5;
  for (const k of [-0.55, 0, 0.55]) {
    ctx.beginPath();
    ctx.ellipse(k * r * 0.55, 0, r * 0.32, r * 0.86, 0, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
  }
  // Cap + tassel.
  ctx.fillStyle = '#2a1c10';
  ctx.fillRect(-r * 0.34, -r * 0.98, r * 0.68, 5);
  ctx.strokeStyle = '#ffd76a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, r * 0.86);
  const tasselSway = Math.sin(t * 2 + l.phase) * 3;
  ctx.lineTo(tasselSway, r * 0.86 + 12);
  ctx.stroke();
  ctx.fillStyle = '#ffd76a';
  ctx.beginPath();
  ctx.arc(tasselSway, r * 0.86 + 14, 2.5, 0, Math.PI * 2);
  ctx.fill();
  // Big lanterns get a double ring so the player reads them at a glance.
  if (l.type === 'big') {
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, r + 4, r * 0.86 + 4, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Gold shimmer: a rotating sparkle tick.
  if (l.type === 'gold') {
    const a = t * 3 + l.phase;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 1.5;
    const sx = Math.cos(a) * (r + 7);
    const sy = Math.sin(a) * (r + 7);
    ctx.beginPath();
    ctx.moveTo(sx - 5, sy);
    ctx.lineTo(sx + 5, sy);
    ctx.moveTo(sx, sy - 5);
    ctx.lineTo(sx, sy + 5);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSoot(ctx, x, y, l, t) {
  const r = l.radius;
  const glow = ctx.createRadialGradient(x, y, 2, x, y, r * 2);
  glow.addColorStop(0, 'rgba(255,59,59,0.35)');
  glow.addColorStop(1, 'rgba(255,59,59,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, r * 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = SOOT_HEX;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = SOOT_RIM;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(x, y, r - 1, 0, Math.PI * 2);
  ctx.stroke();
  // Angry eyes so the threat reads instantly at 300 px.
  ctx.fillStyle = '#ff3b3b';
  ctx.beginPath();
  ctx.arc(x - 6, y - 3, 2.5, 0, Math.PI * 2);
  ctx.arc(x + 6, y - 3, 2.5, 0, Math.PI * 2);
  ctx.fill();
  void t;
}

function drawLauncher(ctx, state) {
  if (state.mode === 'title') return;
  const lx = state.launcher.x;
  const ly = state.launcher.y;
  // Aim barrel at the cursor so the player reads where the rocket goes.
  const aim = Math.atan2(state.input.mouseY - ly, state.input.mouseX - lx);
  ctx.save();
  ctx.translate(lx, ly);
  // Base platform.
  ctx.fillStyle = '#232742';
  ctx.beginPath();
  ctx.ellipse(0, 12, 26, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2e3358';
  ctx.fillRect(-20, 2, 40, 12);
  // Barrel.
  ctx.rotate(aim + Math.PI / 2);
  ctx.fillStyle = '#c9cede';
  ctx.fillRect(-5, -26, 10, 26);
  ctx.fillStyle = '#ff5a5f';
  ctx.fillRect(-5, -26, 10, 6);
  ctx.restore();
  // Cooldown arc: a thin ring that refills while the launcher re-arms.
  if (state.launcher.cooldown > 0) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(lx, ly + 2, 30, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - state.launcher.cooldown / 0.2));
    ctx.stroke();
    ctx.restore();
  }
}

function drawRocket(ctx, state) {
  const r = state.launcher.rocket;
  if (!r) return;
  ctx.save();
  ctx.translate(r.x, r.y);
  ctx.rotate(r.angle + Math.PI / 2);
  // Flame.
  ctx.fillStyle = '#ffb400';
  ctx.beginPath();
  ctx.moveTo(-4, 10);
  ctx.lineTo(0, 22);
  ctx.lineTo(4, 10);
  ctx.closePath();
  ctx.fill();
  // Body.
  ctx.fillStyle = '#f2f2f7';
  ctx.beginPath();
  ctx.moveTo(0, -12);
  ctx.lineTo(5, 6);
  ctx.lineTo(-5, 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ff5a5f';
  ctx.beginPath();
  ctx.arc(0, -4, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  void state;
}

function drawExplosions(ctx, state) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const e of state.explosions) {
    const a = explosionAlpha(e);
    if (a <= 0) continue;
    const grad = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, Math.max(1, e.r));
    grad.addColorStop(0, `rgba(255,240,200,${0.9 * a})`);
    grad.addColorStop(0.45, `rgba(255,160,80,${0.55 * a})`);
    grad.addColorStop(1, 'rgba(255,80,80,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(e.x, e.y, Math.max(1, e.r), 0, Math.PI * 2);
    ctx.fill();
    // Ring edge.
    ctx.strokeStyle = `rgba(255,255,240,${0.85 * a})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(e.x, e.y, Math.max(1, e.r * 0.92), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawParticles(ctx, state) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const p of state.particles) {
    const k = p.life / p.maxLife;
    ctx.globalAlpha = Math.max(0, k);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.restore();
}

// Hang Time: dashed circle at the cursor showing the rocket blast radius.
function drawPredictedBlast(ctx, state) {
  const x = state.input.mouseX;
  const y = state.input.mouseY;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.setLineDash([8, 8]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, ROCKET_BLAST, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.arc(x, y, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// '#rrggbb' + alpha -> 'rgba(r,g,b,a)'.
export function hexA(hex, a) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${a})`;
}
