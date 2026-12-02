// BOOM BLOOM — victory.js (Stage 3, item 4)
// The win condition + VICTORY screen ("THE SKY IS IN BLOOM").
//
// WIN = clear Night 7 (the Grand Finale) OR kill THE MOON II on Night 10
// (isVictoryClear). Clearing any other wave is not a win; missing quota
// is never a win. After a win, ENDLESS unlocks: the victory screen
// offers CONTINUE ENDLESS (key E) to keep playing past the win point
// (waves 8+ / 11+ as they already play), and the unlock persists in
// localStorage (main.js owns the flag; this module only reads it).
//
// GRADE (from the run's own numbers — thresholds are written here, not
// hidden in the drawing code, so a test can pin them):
//   S — score >= 40,000 AND >= 3 houses left AND >= 4 feats
//   A — score >= 20,000 AND >= 2 houses left
//   B — anything else that still won
// The 8 stat cells are: score, night reached, best chain, Soot defused,
// Gold lit, coins, feats x/12, difficulty. The bar chart shows the
// score gained per wave (state.waveScores, cumulative snapshots main.js
// records at every wave clear). Pure helpers (gradeFor, isVictoryClear,
// victoryStats, scoreGains, buildVictory) are unit-tested; only the
// drawing needs a canvas.

import { W, H, WIN_CONDITION } from './config.js';
import { FEATS, unlockedFeats, nextGoal } from './feats.js';

const FONT = (px, weight) => `${weight || 700} ${px}px "Trebuchet MS", "Segoe UI", Verdana, sans-serif`;

// Grade thresholds — a good 7-night run banks ~20–40k from chains plus
// wave-clear bonuses (up to ~8.5k on a frugal late wave), so S asks for
// a strong run, A for a solid one, B for a win that scraped through.
export const VICTORY_GRADES = {
  S: { minScore: 40000, minHouses: 3, minFeats: 4 },
  A: { minScore: 20000, minHouses: 2, minFeats: 0 },
};

export function gradeFor(summary) {
  const score = summary.score || 0;
  const houses = summary.houses || 0;
  const feats = summary.feats || 0;
  if (score >= VICTORY_GRADES.S.minScore && houses >= VICTORY_GRADES.S.minHouses && feats >= VICTORY_GRADES.S.minFeats) return 'S';
  if (score >= VICTORY_GRADES.A.minScore && houses >= VICTORY_GRADES.A.minHouses) return 'A';
  return 'B';
}

export function gradeLine(grade) {
  if (grade === 'S') return 'S — A FLAWLESS FESTIVAL SKY';
  if (grade === 'A') return 'A — A SKY TO REMEMBER';
  return 'B — THE SKY BLOOMED — BARELY';
}

// True when a cleared wave ends the run in victory. Boss-wave clears
// only count at Night 10 (updateWave only returns 'clear' for a boss
// wave once the Moon is dead); Night 5's Moon is a milestone, not a win.
export function isVictoryClear(wave, result) {
  if (result !== 'clear') return false;
  return wave === WIN_CONDITION.finalWave || wave === WIN_CONDITION.bossWave;
}

// The 8 stat cells for the victory screen, in display order.
export function victoryStats(state) {
  const feats = unlockedFeats(state).length;
  return [
    { label: 'FINAL SCORE', value: String(state.score || 0) },
    { label: 'NIGHT', value: String(state.wave || 0) },
    { label: 'BEST CHAIN', value: String(state.bestChain || 0) },
    { label: 'SOOT DEFUSED', value: String((state.stats && state.stats.sootDefused) || 0) },
    { label: 'GOLD LIT', value: String((state.feats && state.feats.goldLit) || 0) },
    { label: 'COINS', value: String(state.coins || 0) },
    { label: 'FEATS', value: feats + '/' + FEATS.length },
    { label: 'DIFFICULTY', value: String(state.difficulty || 'festival').toUpperCase() },
  ];
}

// Per-wave score gains from the cumulative snapshots main.js records
// at every wave clear: [{ wave, gain }]. Empty when the run recorded
// no clears (a debug-built victory state draws an empty chart).
export function scoreGains(state) {
  const snaps = state.waveScores || [];
  const out = [];
  let prev = 0;
  for (const s of snaps) {
    out.push({ wave: s.wave, gain: Math.max(0, (s.score || 0) - prev) });
    prev = s.score || 0;
  }
  return out;
}

// Assemble everything the victory screen draws, from the live state.
// `newBest` is computed by main.js BEFORE saveBest() overwrites the
// stored best, so the screen can honestly print NEW BEST!.
export function buildVictory(state, reason, newBest) {
  const feats = unlockedFeats(state);
  const grade = gradeFor({ score: state.score, houses: state.houses, feats: feats.length });
  return {
    reason, // 'night7' | 'moon2'
    grade,
    gradeText: gradeLine(grade),
    newBest: !!newBest,
    stats: victoryStats(state),
    gains: scoreGains(state),
    feats,
    featsCount: feats.length,
    featsTotal: FEATS.length,
    runs: (state.runs || []).slice(0, 3),
    nextGoalText: nextGoal(state),
    purseCoins: state.purse ? state.purse.coins : 0,
  };
}

export function victoryReasonText(reason) {
  if (reason === 'moon2') return 'THE MOON II FALLS — NIGHT 10 CLEAR';
  return 'GRAND FINALE LIT — NIGHT 7 CLEAR';
}

// Victory buttons (hit-test source of truth for main.js clicks).
// CONTINUE ENDLESS only works when state.endlessUnlocked is true — the
// button still draws (dimmed) when locked, so the unlock is visible.
export const VICTORY_BUTTONS = {
  again: { x: 150, y: 662, w: 240, h: 42, label: 'RUN AGAIN  [R]' },
  same: { x: 410, y: 662, w: 240, h: 42, label: 'SAME SEED  [S]' },
  endless: { x: 670, y: 662, w: 240, h: 42, label: 'ENDLESS  [E]' },
  menu: { x: 930, y: 662, w: 200, h: 42, label: 'MENU  [M]' },
};
export function victoryAtPoint(x, y) {
  for (const key of ['again', 'same', 'endless', 'menu']) {
    const b = VICTORY_BUTTONS[key];
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return key;
  }
  return null;
}

function wrapText(ctx, text, maxWidth) {
  const words = String(text).split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = trial;
    }
  }
  if (line) lines.push(line);
  return lines;
}

// The victory screen: grade badge + final score, 8 stat cells, a
// score-by-wave bar chart, feats, last 3 runs, next goal, buttons.
// Same canvas conventions as drawGameOver (hud.js): big type first,
// gold on deep navy, nothing overlapping at 300 px downscale.
export function drawVictoryScreen(ctx, state) {
  const v = state.victory || buildVictory(state, 'night7', false);
  ctx.save();
  ctx.fillStyle = 'rgba(4,6,20,0.82)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  // Title.
  ctx.font = FONT(50, 800);
  const grad = ctx.createLinearGradient(0, 20, 0, 90);
  grad.addColorStop(0, '#ffd76a');
  grad.addColorStop(0.5, '#ff5a5f');
  grad.addColorStop(1, '#b06bff');
  ctx.fillStyle = grad;
  ctx.fillText('THE SKY IS IN BLOOM', W / 2, 26);
  ctx.font = FONT(16, 800);
  ctx.fillStyle = '#2de2a6';
  ctx.fillText(victoryReasonText(v.reason), W / 2, 88);

  // Grade badge (left) + final score (centre-right).
  const gradeColors = { S: '#ffd76a', A: '#2de2a6', B: '#e8ecff' };
  ctx.fillStyle = 'rgba(255,215,106,0.12)';
  ctx.strokeStyle = gradeColors[v.grade] || '#ffffff';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(200, 190, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.font = FONT(72, 800);
  ctx.fillStyle = gradeColors[v.grade] || '#ffffff';
  ctx.fillText(v.grade, 200, 152);
  ctx.font = FONT(16, 800);
  ctx.fillStyle = '#ffd76a';
  ctx.fillText('GRADE', 200, 258);
  ctx.font = FONT(16, 700);
  ctx.fillStyle = 'rgba(232,236,255,0.85)';
  ctx.fillText(v.gradeText, 200, 278);

  ctx.font = FONT(16, 800);
  ctx.fillStyle = 'rgba(232,236,255,0.75)';
  ctx.fillText('FINAL SCORE', 700, 128);
  ctx.font = FONT(64, 800);
  ctx.fillStyle = '#ffd76a';
  ctx.fillText(String(state.score || 0), 700, 148);
  if (v.newBest) {
    ctx.font = FONT(18, 800);
    ctx.fillStyle = '#2de2a6';
    ctx.fillText('★ NEW BEST! ★', 700, 224);
  }
  ctx.font = FONT(16, 700);
  ctx.fillStyle = 'rgba(232,236,255,0.85)';
  ctx.fillText('Wave ' + (state.wave || 0) + '  ·  ' + String(state.difficulty || 'festival').toUpperCase() + '  ·  Houses left: ' + (state.houses || 0), 700, 258);

  // 8 stat cells, 4 per row.
  const cellW = 268;
  const cellH = 52;
  const gapX = 16;
  const x0 = 90;
  const y0 = 308;
  v.stats.forEach((cell, i) => {
    const cx = x0 + (i % 4) * (cellW + gapX);
    const cy = y0 + Math.floor(i / 4) * (cellH + 10);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.strokeStyle = 'rgba(232,236,255,0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(cx, cy, cellW, cellH, 8);
    ctx.fill();
    ctx.stroke();
    ctx.font = FONT(16, 800);
    ctx.fillStyle = 'rgba(232,236,255,0.65)';
    ctx.fillText(cell.label, cx + cellW / 2, cy + 6);
    ctx.font = FONT(22, 800);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(cell.value, cx + cellW / 2, cy + 24);
  });

  // Score-by-wave bar chart.
  const chartY = 436;
  const chartH = 68;
  const chartX0 = 120;
  const chartX1 = 1160;
  ctx.font = FONT(16, 800);
  ctx.fillStyle = '#ffd76a';
  ctx.fillText('SCORE BY NIGHT', W / 2, chartY);
  const gains = v.gains || [];
  if (gains.length) {
    const maxGain = Math.max(...gains.map((g) => g.gain), 1);
    const slot = (chartX1 - chartX0) / gains.length;
    const barW = Math.min(72, slot * 0.6);
    gains.forEach((g, i) => {
      const bx = chartX0 + slot * i + (slot - barW) / 2;
      const bh = Math.max(4, (g.gain / maxGain) * chartH);
      const by = chartY + 24 + (chartH - bh);
      ctx.fillStyle = g.wave === 7 || g.wave === 10 ? '#ffd76a' : '#3da5ff';
      ctx.fillRect(bx, by, barW, bh);
      ctx.font = FONT(16, 800);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(g.gain >= 1000 ? Math.round(g.gain / 100) / 10 + 'k' : String(g.gain), bx + barW / 2, by - 19);
      ctx.font = FONT(16, 700);
      ctx.fillStyle = 'rgba(232,236,255,0.75)';
      ctx.fillText('N' + g.wave, bx + barW / 2, chartY + 24 + chartH + 4);
    });
  } else {
    ctx.font = FONT(16, 700);
    ctx.fillStyle = 'rgba(232,236,255,0.6)';
    ctx.fillText('No wave scores recorded', W / 2, chartY + 40);
  }

  // Bottom two columns: feats + next goal (left), last 3 runs (right).
  // Kept below the chart's N-labels (chart bottom ~544) with a clear gap.
  const colY = 562;
  ctx.textAlign = 'left';
  ctx.font = FONT(16, 800);
  ctx.fillStyle = '#ffd76a';
  ctx.fillText('FEATS  ' + v.featsCount + '/' + v.featsTotal, 90, colY);
  ctx.font = FONT(16, 700);
  ctx.fillStyle = '#ffffff';
  const featText = v.feats.length
    ? v.feats.map((f) => f.icon + ' ' + f.name).join('   ·   ')
    : 'No feats yet';
  const featLines = wrapText(ctx, featText, 560).slice(0, 2);
  featLines.forEach((line, i) => ctx.fillText(line, 90, colY + 22 + i * 18));
  // Stage 1 v2.1 — NEXT GOAL as a gold-framed pill, 16 px, so the next
  // step reads at 300 px. One line: the longest goal string (~50 chars)
  // fits the 560-px left column at 16 px.
  const goalText = v.nextGoalText;
  ctx.font = FONT(16, 800);
  const goalW = Math.min(560, Math.ceil(ctx.measureText(goalText).width) + 36);
  const goalY = colY + 58;
  ctx.fillStyle = 'rgba(255,215,106,0.12)';
  ctx.strokeStyle = '#ffd76a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(90, goalY, goalW, 32, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffd76a';
  ctx.textAlign = 'center';
  ctx.fillText(goalText, 90 + goalW / 2, goalY + 8);
  ctx.textAlign = 'left';

  ctx.font = FONT(16, 800);
  ctx.fillStyle = '#ffd76a';
  ctx.fillText('LAST 3 RUNS  ·  PURSE ' + v.purseCoins + ' COINS', 700, colY);
  ctx.font = FONT(16, 700);
  ctx.fillStyle = '#ffffff';
  if (v.runs.length) {
    v.runs.forEach((run, i) => {
      ctx.fillText(
        (i + 1) + '.  ' + Number(run.score || 0).toLocaleString('en-US') +
        '  ·  NIGHT ' + (run.wave || 0) + '  ·  ' + (run.date || '') + '  ·  ' + (run.difficulty || ''),
        700, colY + 22 + i * 18,
      );
    });
  } else {
    ctx.fillText('No earlier runs yet — this is your first festival.', 700, colY + 22);
  }

  // Buttons.
  ctx.textAlign = 'center';
  for (const key of ['again', 'same', 'endless', 'menu']) {
    const b = VICTORY_BUTTONS[key];
    const locked = key === 'endless' && !state.endlessUnlocked;
    ctx.fillStyle = locked ? 'rgba(255,255,255,0.04)' : key === 'again' ? 'rgba(255,215,106,0.20)' : 'rgba(255,255,255,0.06)';
    ctx.strokeStyle = locked ? 'rgba(232,236,255,0.25)' : key === 'again' ? '#ffd76a' : 'rgba(232,236,255,0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.w, b.h, 8);
    ctx.fill();
    ctx.stroke();
    ctx.font = FONT(16, 800);
    ctx.fillStyle = locked ? 'rgba(232,236,255,0.45)' : key === 'again' ? '#ffd76a' : '#ffffff';
    ctx.fillText(locked ? 'ENDLESS LOCKED' : b.label, b.x + b.w / 2, b.y + 13);
  }
  ctx.restore();
}
