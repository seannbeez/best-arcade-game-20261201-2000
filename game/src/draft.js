// BOOM BLOOM — draft.js (Stage 2, item 1)
// The between-wave draft: PICK 1 OF 3 RECIPES + COINS + REROLL.
// Opens after every cleared non-boss wave (waves 1–4, 6; never after a
// boss wave, never after a missed wave, never before Night 1, never
// after Night 7 — main.js owns that gate in the wave-end timer branch).
//
// Determinism: the offer is drawn from a dedicated mulberry32 stream
// seeded 'draft-<seed>-<wave>' (rng.js), NEVER Math.random — the same
// seed + wave always offers the same first three cards. Rerolls keep
// drawing from the same stream. A reroll never repeats a card from the
// offer it replaces unless the pool is exhausted.
// Coins: one counter, state.coins, spent on rerolls (5 / 10 / 15 ...)
// and earned from chains (+1 per 5 chain), wave clears (+5) and Gold /
// Big ignitions (scoring.js). Picking a recipe the run already owns
// banks +5 coins instead of stacking the effect.

import { W, H } from './config.js';
import { makeRng, hashSeed } from './rng.js';
import { RECIPES, recipeById, applyRecipe, hasRecipe, RARITY } from './recipes.js';
import { rerollCost } from './scoring.js';
import { drawRoadStrip, nextNightText } from './road.js';

const FONT = (px, weight) => `${weight || 700} ${px}px "Trebuchet MS", "Segoe UI", Verdana, sans-serif`;

// Card geometry — 3 big cards, readable at a 300 px downscale: the name
// is 24 px, the effect wraps at 15 px, the RISK/REWARD line is 13 px.
export const DRAFT_CARDS = [
  { x: 150, y: 190, w: 300, h: 340 },
  { x: 490, y: 190, w: 300, h: 340 },
  { x: 830, y: 190, w: 300, h: 340 },
];
export const DRAFT_REROLL_BOX = { x: 510, y: 600, w: 260, h: 48 };
export const DUPLICATE_COINS = 5; // picking an owned recipe banks this

// Build a fresh draft for the wave just cleared (state.wave).
export function createDraft(state) {
  const rng = makeRng(hashSeed('draft-' + state.seed + '-' + state.wave));
  const draft = { offer: [], rerolls: 0, rng, picked: null, deniedCost: 0 };
  draft.offer = drawDraftOffer(state, rng, []);
  return draft;
}

// Draw 3 distinct recipe ids from the pool of unowned recipes. When
// fewer than 3 unowned remain, owned recipes top the offer up (picking
// one banks DUPLICATE_COINS). `exclude` ids are never drawn when the
// pool allows it — that is what keeps a reroll from repeating the
// offer it replaces.
export function drawDraftOffer(state, rng, exclude) {
  const owned = state.recipes || [];
  let pool = RECIPES.map((r) => r.id).filter((id) => !owned.includes(id));
  const excluded = new Set(exclude || []);
  const fresh = pool.filter((id) => !excluded.has(id));
  if (fresh.length >= 3) pool = fresh;
  else if (pool.length < 3) {
    // Pool exhausted: top up with owned recipes (not the excluded ones
    // when avoidable) so the offer is still 3 cards.
    const topUp = RECIPES.map((r) => r.id)
      .filter((id) => owned.includes(id) && !excluded.has(id) && !pool.includes(id));
    pool = pool.concat(topUp);
    if (pool.length < 3) pool = pool.concat(RECIPES.map((r) => r.id).filter((id) => !pool.includes(id)));
  }
  return rng.shuffle(pool).slice(0, 3);
}

// Reroll the offer. Returns { ok, cost } — ok is false when the run
// cannot afford the reroll (state.draft.deniedCost is set so the screen
// can say how many coins are missing).
export function rerollDraft(state) {
  const draft = state.draft;
  if (!draft) return { ok: false, cost: 0 };
  const cost = rerollCost(draft.rerolls);
  if ((state.coins || 0) < cost) {
    draft.deniedCost = cost;
    return { ok: false, cost };
  }
  state.coins -= cost;
  draft.rerolls += 1;
  draft.deniedCost = 0;
  draft.offer = drawDraftOffer(state, draft.rng, draft.offer);
  return { ok: true, cost };
}

// Pick card `index` (0–2). Applies the recipe (or banks duplicate
// coins) and returns the picked id, or null for a bad index.
export function pickDraftCard(state, index) {
  const draft = state.draft;
  if (!draft || !draft.offer || index < 0 || index >= draft.offer.length) return null;
  const id = draft.offer[index];
  draft.picked = id;
  if (hasRecipe(state, id)) {
    state.coins = (state.coins || 0) + DUPLICATE_COINS;
  } else {
    applyRecipe(state, id);
  }
  return id;
}

// Hit-test for clicks on the draft screen.
export function draftAtPoint(state, x, y) {
  const draft = state.draft;
  if (!draft) return null;
  for (let i = 0; i < DRAFT_CARDS.length; i++) {
    const b = DRAFT_CARDS[i];
    if (i < draft.offer.length && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      return { kind: 'card', index: i };
    }
  }
  const r = DRAFT_REROLL_BOX;
  if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return { kind: 'reroll' };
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

// The draft screen: road strip on top, 3 cards in the middle, next-night
// preview + coins + reroll at the bottom. Drawn over the dimmed board.
export function drawDraftScreen(ctx, state) {
  const draft = state.draft;
  ctx.save();
  ctx.fillStyle = 'rgba(4,6,20,0.78)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  drawRoadStrip(ctx, state, state.wave + 1, state.time);

  ctx.font = FONT(34, 800);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('CHOOSE YOUR BLOOM', W / 2, 128);
  ctx.font = FONT(15, 700);
  ctx.fillStyle = '#ffd76a';
  ctx.fillText('NIGHT ' + state.wave + ' CLEAR  ·  PICK 1 OF 3  ·  KEYS 1 / 2 / 3 OR CLICK', W / 2, 168);

  if (draft) {
    draft.offer.forEach((id, i) => {
      const recipe = recipeById(id);
      const b = DRAFT_CARDS[i];
      if (!recipe) return;
      const rarity = RARITY[recipe.rarity];
      const owned = hasRecipe(state, id);
      ctx.fillStyle = 'rgba(10,14,36,0.92)';
      ctx.strokeStyle = rarity.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, 12);
      ctx.fill();
      ctx.stroke();
      // Rarity trim: a solid bar across the card top.
      ctx.fillStyle = rarity.color;
      ctx.fillRect(b.x + 3, b.y + 3, b.w - 6, 8);
      ctx.font = FONT(13, 800);
      ctx.fillStyle = rarity.color;
      ctx.fillText(rarity.label, b.x + b.w / 2, b.y + 22);
      // Key hint.
      ctx.font = FONT(15, 800);
      ctx.fillStyle = 'rgba(232,236,255,0.85)';
      ctx.fillText('[' + (i + 1) + ']', b.x + 26, b.y + 20);
      // Icon.
      ctx.font = FONT(52, 800);
      ctx.fillStyle = rarity.color;
      ctx.fillText(recipe.icon, b.x + b.w / 2, b.y + 52);
      // Name.
      ctx.font = FONT(24, 800);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(recipe.name.toUpperCase(), b.x + b.w / 2, b.y + 118);
      // Effect, wrapped to at most 2 lines.
      ctx.font = FONT(15, 700);
      ctx.fillStyle = 'rgba(232,236,255,0.92)';
      const lines = wrapText(ctx, recipe.effect, b.w - 36).slice(0, 2);
      lines.forEach((line, li) => ctx.fillText(line, b.x + b.w / 2, b.y + 158 + li * 22));
      // RISK / REWARD line.
      ctx.font = FONT(13, 700);
      ctx.fillStyle = '#ffd76a';
      const riskLines = wrapText(ctx, recipe.risk, b.w - 36).slice(0, 2);
      riskLines.forEach((line, li) => ctx.fillText(line, b.x + b.w / 2, b.y + 216 + li * 20));
      if (owned) {
        ctx.font = FONT(14, 800);
        ctx.fillStyle = '#2de2a6';
        ctx.fillText('OWNED — PICK FOR +' + DUPLICATE_COINS + ' COINS', b.x + b.w / 2, b.y + 272);
      }
      ctx.font = FONT(12, 700);
      ctx.fillStyle = 'rgba(232,236,255,0.55)';
      ctx.fillText('LASTS THE REST OF THE RUN', b.x + b.w / 2, b.y + 308);
    });

    // Next-night preview + coins + reroll.
    ctx.font = FONT(15, 800);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(nextNightText(state), W / 2, 552);
    ctx.font = FONT(22, 800);
    ctx.fillStyle = '#ffd76a';
    ctx.fillText('◆  COINS  ' + (state.coins || 0), W / 2, 572);
    const cost = rerollCost(draft.rerolls);
    const afford = (state.coins || 0) >= cost;
    const r = DRAFT_REROLL_BOX;
    ctx.fillStyle = afford ? 'rgba(255,215,106,0.18)' : 'rgba(255,255,255,0.06)';
    ctx.strokeStyle = afford ? '#ffd76a' : 'rgba(232,236,255,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(r.x, r.y, r.w, r.h, 8);
    ctx.fill();
    ctx.stroke();
    ctx.font = FONT(18, 800);
    ctx.fillStyle = afford ? '#ffd76a' : 'rgba(232,236,255,0.6)';
    ctx.fillText('REROLL — ' + cost + ' COINS  [R]', r.x + r.w / 2, r.y + 14);
    if (draft.deniedCost > 0) {
      ctx.font = FONT(13, 700);
      ctx.fillStyle = '#ff5a5f';
      ctx.fillText('NEED ' + (draft.deniedCost - (state.coins || 0)) + ' MORE COINS TO REROLL', W / 2, r.y + r.h + 8);
    }
  }
  ctx.restore();
}
