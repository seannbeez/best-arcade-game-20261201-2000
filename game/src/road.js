// BOOM BLOOM — road.js (Stage 2, item 7)
// The Festival Road: 7 nodes, Night 1–7, ending at the Grand Finale.
// Pure status math (roadStatus) + the canvas strip (drawRoadStrip) that
// sits at the top of the draft screen (draft.js). The strip is also the
// "next night" preview: the active node's name, rockets, quota and
// pattern come from state.nextWaveSpec, which startWave() already keeps
// one wave ahead.

import { W, NIGHT_NAMES, waveSpec, isBossWave } from './config.js';

export const ROAD_NODE_Y = 46;
export const ROAD_FIRST_X = 110;
export const ROAD_LAST_X = 1170;

// Short night names for the strip: the full Night 7 name
// ("Grand Finale at the River") would collide with its neighbours at
// 11 px, so the road uses the short form.
export const ROAD_NAMES = [
  null,
  'First Light',
  'Ember Drift',
  'Paper Lanterns',
  'Rising Tide',
  'The Moon',
  'Moonlit River',
  'Grand Finale',
];

// Status of each of the 7 nights for a given current night:
// done (cleared), active (the night being entered), locked (ahead).
// currentNight is the night the player is ABOUT to play — during the
// draft after clearing wave N that is N + 1.
export function roadStatus(currentNight) {
  const out = [];
  for (let n = 1; n <= 7; n++) {
    out.push({
      night: n,
      name: ROAD_NAMES[n],
      status: n < currentNight ? 'done' : n === currentNight ? 'active' : 'locked',
    });
  }
  return out;
}

export function roadNodeX(night) {
  const step = (ROAD_LAST_X - ROAD_FIRST_X) / 6;
  return ROAD_FIRST_X + (night - 1) * step;
}

// One-line preview of the night after the cleared one, from
// state.nextWaveSpec (exact rockets / quota / pattern for that night).
export function nextNightText(state) {
  const next = state.nextWaveSpec || (state.wave ? waveSpec(state.wave + 1, state.difficulty || 'festival') : null);
  if (!next) return '';
  const name = next.wave <= 7 ? NIGHT_NAMES[next.wave] : 'Beyond the Finale';
  return (
    'NEXT: NIGHT ' + next.wave + ' · ' + String(name).toUpperCase() +
    ' · ' + next.rockets + ' ROCKETS · QUOTA ' + Math.round(next.quota * 100) + '%' +
    ' · ' + next.pattern.toUpperCase() + (next.soot ? ' · ' + next.soot + ' SOOT' : '')
  );
}

// The road strip: a gold thread with 7 nodes. Done nodes are filled
// gold with a check, the active node is a white disc with a pulsing gold
// ring, locked nodes are dim outlines. Names print under each node.
export function drawRoadStrip(ctx, state, currentNight, t) {
  const nodes = roadStatus(currentNight);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  // Thread.
  ctx.strokeStyle = 'rgba(255,215,106,0.4)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(ROAD_FIRST_X, ROAD_NODE_Y);
  ctx.lineTo(ROAD_LAST_X, ROAD_NODE_Y);
  ctx.stroke();
  ctx.font = '800 12px "Trebuchet MS", "Segoe UI", Verdana, sans-serif';
  ctx.fillStyle = '#ffd76a';
  ctx.fillText('F E S T I V A L   R O A D', W / 2, 8);
  for (const node of nodes) {
    const x = roadNodeX(node.night);
    const y = ROAD_NODE_Y;
    if (node.status === 'done') {
      ctx.fillStyle = '#ffd76a';
      ctx.beginPath();
      ctx.arc(x, y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1a0f33';
      ctx.font = '800 14px "Trebuchet MS", "Segoe UI", Verdana, sans-serif';
      ctx.fillText('✓', x, y - 9);
    } else if (node.status === 'active') {
      const pulse = 3 + 2 * Math.sin((t || 0) * 4);
      ctx.strokeStyle = '#ffd76a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, 16 + pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x, y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1a0f33';
      ctx.font = '800 13px "Trebuchet MS", "Segoe UI", Verdana, sans-serif';
      ctx.fillText(String(node.night), x, y - 8);
    } else {
      ctx.strokeStyle = 'rgba(232,236,255,0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 13, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(232,236,255,0.6)';
      ctx.font = '800 13px "Trebuchet MS", "Segoe UI", Verdana, sans-serif';
      ctx.fillText(String(node.night), x, y - 8);
    }
    ctx.font = '700 12px "Trebuchet MS", "Segoe UI", Verdana, sans-serif';
    ctx.fillStyle = node.status === 'done' ? '#ffd76a' : node.status === 'active' ? '#ffffff' : 'rgba(232,236,255,0.55)';
    ctx.fillText(node.name.toUpperCase(), x, y + 22);
  }
  ctx.restore();
}

// Stage 1 v2.1 — the compact Festival Road for the play HUD: the same
// 7 nodes, shrunk to the top-left under the wave block (label y106,
// nodes cy 142), so the journey framing reads on the cover without a
// full-width strip. Boss waves hide it — the Moon's own HUD lines own
// that corner there. Beyond Night 7 every node is done and the label
// says so.
export function drawRoadMiniStrip(ctx, state, t) {
  if (isBossWave(state.wave)) return;
  const wave = state.wave || 1;
  const nodes = roadStatus(Math.min(wave, 8));
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = '800 14px "Trebuchet MS", "Segoe UI", Verdana, sans-serif';
  ctx.fillStyle = '#ffd76a';
  ctx.fillText(wave > 7 ? 'BEYOND THE FINALE' : 'NIGHT ' + wave + ' OF 7', 24, 106);
  const cy = 142;
  const x0 = 30;
  const step = 32;
  ctx.strokeStyle = 'rgba(255,215,106,0.4)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x0, cy);
  ctx.lineTo(x0 + step * 6, cy);
  ctx.stroke();
  for (const node of nodes) {
    const x = x0 + (node.night - 1) * step;
    if (node.status === 'done') {
      ctx.fillStyle = '#ffd76a';
      ctx.beginPath();
      ctx.arc(x, cy, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1a0f33';
      ctx.font = '800 12px "Trebuchet MS", "Segoe UI", Verdana, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('✓', x, cy - 8);
      ctx.textAlign = 'left';
    } else if (node.status === 'active') {
      const pulse = 2 + 1.5 * Math.sin((t || 0) * 4);
      ctx.strokeStyle = '#ffd76a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, cy, 12 + pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x, cy, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1a0f33';
      ctx.font = '800 12px "Trebuchet MS", "Segoe UI", Verdana, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(node.night), x, cy - 8);
      ctx.textAlign = 'left';
    } else {
      ctx.strokeStyle = 'rgba(232,236,255,0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, cy, 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(232,236,255,0.6)';
      ctx.font = '800 12px "Trebuchet MS", "Segoe UI", Verdana, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(node.night), x, cy - 8);
      ctx.textAlign = 'left';
    }
  }
  ctx.restore();
}
