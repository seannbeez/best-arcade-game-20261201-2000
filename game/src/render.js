// BOOM BLOOM — render.js
// Functional v1 renderer (Builder 2 polishes: particles.js, mutator VFX,
// boss art). Canvas 2D only, no images, no network. Draw order:
// sky gradient -> stars -> moon glow -> mountains -> town skyline ->
// soot landing arrows -> lanterns -> rocket -> explosions (additive) ->
// particles -> popups (hud.js) -> predicted blast circle (Hang Time).
// Screen shake is applied by main.js via ctx.translate before calling
// drawWorld(); this module only draws inside the shaken frame.

import { W, H, GROUND_Y, SOOT_HEX, SOOT_RIM } from './config.js';
import { explosionAlpha } from './explosions.js';
import { shellBlastPattern, selectedShell } from './shells.js';

let skyGrad = null;

export function drawWorld(ctx, state, t) {
  drawSky(ctx, state, t);
  drawMountains(ctx);
  drawTown(ctx, state);
  drawMoon(ctx, state, t);
  drawSootArrows(ctx, state);
  drawLanterns(ctx, state, t);
  drawLauncher(ctx, state);
  drawRocket(ctx, state);
  drawExplosions(ctx, state);
  drawParticles(ctx, state);
  drawFinalePattern(ctx, state);
  if (state.mutator === 'WIND') drawWindArrows(ctx, state);
  if (state.mutator === 'NIGHT') drawNightOverlay(ctx, state);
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
  // Hidden while THE MOON is on the board: two moons would confuse the eye.
  if (!state.boss || state.boss.dead) {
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
  // Festival lantern string across the town band: one lit lantern per
  // house still standing, the rest dark — the town's health, in lights.
  const festY = GROUND_Y + 46;
  ctx.strokeStyle = 'rgba(255,215,106,0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(20, festY - 14);
  ctx.lineTo(W - 20, festY - 14);
  ctx.stroke();
  for (let i = 0; i < 5; i++) {
    const fx = 120 + i * 260;
    const lit = i < state.houses;
    ctx.fillStyle = lit ? '#ffd76a' : 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.ellipse(fx, festY, 9, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    if (lit) {
      const fg = ctx.createRadialGradient(fx, festY, 1, fx, festY, 26);
      fg.addColorStop(0, 'rgba(255,215,106,0.5)');
      fg.addColorStop(1, 'rgba(255,215,106,0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(fx, festY, 26, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// THE MOON (bosses.js): pale disc at (640, 250) with a face that follows
// the cursor, wrapped in counter-rotating shield rings. Cracked segments
// are simply missing — the gaps are the progress bar.
function drawMoon(ctx, state, t) {
  const boss = state.boss;
  if (!boss || boss.dead) return;
  const { x, y } = boss;
  const stunned = boss.stun > 0;
  // Halo.
  const glow = ctx.createRadialGradient(x, y, 40, x, y, 190);
  glow.addColorStop(0, 'rgba(242,239,255,0.30)');
  glow.addColorStop(1, 'rgba(242,239,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, 190, 0, Math.PI * 2);
  ctx.fill();
  // Shield rings: faint guide circle + live segments as pale shards.
  for (const ring of boss.rings) {
    ctx.save();
    ctx.strokeStyle = 'rgba(201,206,222,0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, ring.radius, 0, Math.PI * 2);
    ctx.stroke();
    for (const seg of ring.segments) {
      if (!seg.alive) continue;
      const sx = seg.lantern.x;
      const sy = seg.lantern.y;
      ctx.fillStyle = '#c9cede';
      ctx.beginPath();
      ctx.arc(sx, sy, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(242,239,255,0.85)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(sx, sy, 11, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
  // Core disc.
  const body = ctx.createRadialGradient(x - 18, y - 22, 8, x, y, boss.coreR);
  body.addColorStop(0, '#ffffff');
  body.addColorStop(0.7, '#f2efff');
  body.addColorStop(1, '#cfc8ee');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(x, y, boss.coreR, 0, Math.PI * 2);
  ctx.fill();
  // Craters.
  ctx.fillStyle = 'rgba(180,175,220,0.45)';
  ctx.beginPath();
  ctx.arc(x - 30, y + 22, 10, 0, Math.PI * 2);
  ctx.arc(x + 28, y + 34, 7, 0, Math.PI * 2);
  ctx.arc(x + 36, y - 26, 5, 0, Math.PI * 2);
  ctx.fill();
  // Cracks show each core hit already taken.
  const hitsTaken = boss.maxHp - boss.hp;
  if (hitsTaken > 0) {
    ctx.strokeStyle = 'rgba(90,80,140,0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 40, y - 10);
    ctx.lineTo(x - 12, y + 8);
    ctx.lineTo(x + 6, y - 6);
    if (hitsTaken > 1) {
      ctx.moveTo(x + 10, y + 30);
      ctx.lineTo(x + 30, y + 12);
    }
    ctx.stroke();
  }
  // Face: pupils track the cursor (the reticle), so the Moon watches the
  // player aim. Stunned = dizzy spiral eyes + wavy mouth.
  const lookX = Math.max(-1, Math.min(1, (state.input.mouseX - x) / 640));
  const lookY = Math.max(-1, Math.min(1, (state.input.mouseY - y) / 360));
  const ex = 24;
  const ey = -10;
  ctx.fillStyle = '#2a2440';
  for (const s of [-1, 1]) {
    const px = x + s * ex + lookX * 6;
    const py = y + ey + lookY * 4;
    if (stunned) {
      ctx.strokeStyle = '#2a2440';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, 7, 0, Math.PI * 1.5);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(px, py, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(px + 2, py - 2, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2a2440';
    }
  }
  ctx.strokeStyle = '#2a2440';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  if (stunned) {
    ctx.moveTo(x - 14, y + 26);
    ctx.quadraticCurveTo(x - 7, y + 20, x, y + 26);
    ctx.quadraticCurveTo(x + 7, y + 32, x + 14, y + 26);
  } else {
    ctx.arc(x, y + 18, 14, 0.15 * Math.PI, 0.85 * Math.PI);
  }
  ctx.stroke();
  // Stun stars circling the head.
  if (stunned) {
    ctx.fillStyle = '#ffd76a';
    for (let k = 0; k < 3; k++) {
      const a = t * 3 + (k / 3) * Math.PI * 2;
      const sx = x + Math.cos(a) * (boss.coreR + 16);
      const sy = y - 18 + Math.sin(a) * 14;
      ctx.beginPath();
      ctx.arc(sx, sy, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// WIND: three chevrons at the top of the sky showing the current drift.
function drawWindArrows(ctx, state) {
  const w = state.wind || { dir: 0, speed: 0 };
  if (!w.speed) return;
  const a = 0.3 + 0.5 * Math.abs(w.speed) / 30;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = '#e8ecff';
  for (let i = 0; i < 3; i++) {
    const cx = 600 + i * 40;
    const cy = 96;
    ctx.beginPath();
    if (w.dir >= 0) {
      ctx.moveTo(cx + 10, cy);
      ctx.lineTo(cx - 6, cy - 8);
      ctx.lineTo(cx - 6, cy + 8);
    } else {
      ctx.moveTo(cx - 10, cy);
      ctx.lineTo(cx + 6, cy - 8);
      ctx.lineTo(cx + 6, cy + 8);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.font = '700 12px "Trebuchet MS", Verdana, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(w.dir >= 0 ? 'WIND →' : '← WIND', 640, 122);
  ctx.restore();
}

// NIGHT: a darkness layer with soft holes punched around every light
// source — lit lanterns, explosions, the reticle halo, the Moon — drawn
// on an offscreen canvas so the holes have feathered edges. Unlit
// lanterns get only a faint peephole; Soot gets a small red-rim hole so
// the threat never hides completely.
let nightCanvas = null;
function drawNightOverlay(ctx, state) {
  if (!nightCanvas) {
    nightCanvas = document.createElement('canvas');
    nightCanvas.width = W;
    nightCanvas.height = H;
  }
  const nctx = nightCanvas.getContext('2d');
  nctx.clearRect(0, 0, W, H);
  nctx.globalCompositeOperation = 'source-over';
  nctx.fillStyle = 'rgba(2,3,10,0.62)';
  nctx.fillRect(0, 0, W, H);
  nctx.globalCompositeOperation = 'destination-out';
  const hole = (x, y, r, strength) => {
    const g = nctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${strength})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    nctx.fillStyle = g;
    nctx.beginPath();
    nctx.arc(x, y, r, 0, Math.PI * 2);
    nctx.fill();
  };
  for (const l of state.lanterns) {
    if (l.state === 'dead') continue;
    if (l.type === 'boss' || l.type === 'shield') continue;
    if (l.type === 'soot') hole(l.x, l.y, 52, 0.5);
    else if (l.state === 'fused') hole(l.x, l.y, 105, 1);
    else hole(l.x, l.y, 42, 0.35);
  }
  for (const e of state.explosions) hole(e.x, e.y, e.r + 60, 1);
  hole(state.input.mouseX, state.input.mouseY, 130, 1);
  if (state.boss && !state.boss.dead) hole(state.boss.x, state.boss.y, 210, 0.9);
  hole(state.launcher.x, state.launcher.y, 70, 0.8);
  ctx.drawImage(nightCanvas, 0, 0);
}

// Grand Finale: the painted shape glows over the sky while it lasts.
function drawFinalePattern(ctx, state) {
  const fp = state.finalePattern;
  if (!fp) return;
  const k = 1 - fp.t / fp.life;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = Math.max(0, k);
  ctx.strokeStyle = '#ffe27a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  fp.points.forEach(([x, y], i) => {
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  for (const [x, y] of fp.points) {
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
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
    // Boss records are drawn by drawMoon (core + shield rings).
    if (l.type === 'boss' || l.type === 'shield') continue;
    // Drift-in offset while the wave introduces itself.
    const enterX = (l.enter || 0) * (l.enterFrom || 0);
    const x = l.x + enterX;
    const y = l.y;
    const sway = Math.sin(t * 1.1 + l.phase) * 3;
    if (l.type === 'soot') {
      drawSoot(ctx, x + sway, y, l, t);
    } else {
      drawPaperLantern(ctx, x + sway, y, l, t, state.mutator === 'NIGHT');
    }
  }
}

function drawPaperLantern(ctx, x, y, l, t, night) {
  const r = l.radius;
  const fused = l.state === 'fused';
  // NIGHT: unlit lanterns are faint outlines only — the night overlay
  // darkens them further, so they read as silhouettes until lit.
  const dim = night && !fused ? 0.55 : 1;
  ctx.save();
  ctx.globalAlpha = dim;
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
  ctx.restore(); // closes the outer dim save above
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
    if (p.kind === 'ring') {
      ctx.globalAlpha = Math.max(0, k) * 0.8;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1, p.ring.r), 0, Math.PI * 2);
      ctx.stroke();
      continue;
    }
    ctx.globalAlpha = Math.max(0, k);
    if (p.trail) {
      // Short motion trail behind falling embers.
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.size * 0.7;
      ctx.beginPath();
      ctx.moveTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.restore();
}

// Hang Time: dashed preview at the cursor showing the SELECTED shell's
// blast pattern (Stage 3): one circle for SPARK, four small circles for
// CROSSETTE, a vertical column for LANCE.
function drawPredictedBlast(ctx, state) {
  const x = state.input.mouseX;
  const y = state.input.mouseY;
  const pattern = shellBlastPattern(selectedShell(state));
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.setLineDash([8, 8]);
  ctx.lineWidth = 2;
  for (const b of pattern) {
    ctx.beginPath();
    ctx.arc(x + b.dx, y + b.dy, b.blast, 0, Math.PI * 2);
    ctx.stroke();
  }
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
