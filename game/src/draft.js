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

import { W, H, COLORS, LANTERN_TYPES, SHELLS, DIFFICULTIES } from './config.js';
import { makeRng, hashSeed } from './rng.js';
import { RECIPES, recipeById, applyRecipe, hasRecipe, RARITY } from './recipes.js';
import { rerollCost, SOOT_CHAIN_CUT, SOOT_CHAIN_PENALTY } from './scoring.js';
import { drawRoadStrip, nextNightText } from './road.js';
import { FEATS } from './feats.js';
import { selectedShell } from './shells.js';

const FONT = (px, weight) => `${weight || 700} ${px}px "Trebuchet MS", "Segoe UI", Verdana, sans-serif`;

// Card geometry — 3 big cards, readable at a 300 px downscale: the name
// is 24 px, the effect wraps at 16 px, the REWARD / RISK lines are
// 14 px each (RISK in red-orange, COST in muted white). Cards are 315 px
// tall so the bottom strip has room for YOUR BUILD + THE ALMANAC.
export const DRAFT_CARDS = [
  { x: 150, y: 190, w: 300, h: 315 },
  { x: 490, y: 190, w: 300, h: 315 },
  { x: 830, y: 190, w: 300, h: 315 },
];
export const DRAFT_REROLL_BOX = { x: 510, y: 566, w: 260, h: 40 };
export const DUPLICATE_COINS = 5; // picking an owned recipe banks this

// ---------- draft card text: REWARD / RISK split ----------
// Every recipe's `risk` field is one string, 'REWARD: ... · RISK: ...'
// (or '· COST: none yet' on the three fallback cards whose RISK would
// need a code path the game does not have). Splitting it lets the card
// draw REWARD in gold and a real RISK in red-orange on separate lines.
export function splitRisk(risk) {
  const parts = String(risk || '').split(' · ');
  if (parts.length < 2) return { reward: parts[0] || '', second: '' };
  return { reward: parts[0], second: parts.slice(1).join(' · ') };
}

// ---------- THE ALMANAC (merged into the draft screen) ----------
// The 4 screenshot slots are all taken, so the Almanac lives at the
// bottom of the draft screen. Every number below is built from the live
// config / scoring / feats data — never a hand-typed literal — so the
// panel cannot drift from the real rules.
export const ALMANAC_PANEL = { x: 20, y: 612, w: 1240, h: 100 };

export function almanacLanternLine() {
  return (
    'LANTERNS — ' + COLORS.length + ' COLOURS ×' + LANTERN_TYPES.standard.factor +
    ' · ' + LANTERN_TYPES.standard.value + ' PTS · BIG BLAST ' + LANTERN_TYPES.big.blast +
    ' · ×' + LANTERN_TYPES.big.factor + ' · GOLD ×' + LANTERN_TYPES.gold.factor +
    ' · +1 COIN · SOOT −' + SOOT_CHAIN_CUT + ' CHAIN · −' + SOOT_CHAIN_PENALTY + ' · −1 HOUSE'
  );
}

export function almanacShellLine() {
  const spark = SHELLS.spark;
  const cross = SHELLS.crossette;
  const lance = SHELLS.lance;
  return (
    'SHELLS — SPARK 1 BLAST ' + spark.blast + ' · ∞ · CROSSETTE ' + cross.subRings +
    ' RINGS ' + cross.blast + ' · ' + cross.perWave + '/WAVE · LANCE ' + lance.column +
    '×' + lance.blast + ' COLUMN' + (lance.pierce ? ' · PIERCES SOOT' : '') +
    ' · ' + lance.perWave + '/WAVE'
  );
}

export function almanacRecipeRows() {
  const names = RECIPES.map((r) => r.name.toUpperCase());
  const half = Math.ceil(names.length / 2);
  return [
    'RECIPES — ' + names.slice(0, half).join(' · '),
    names.slice(half).join(' · '),
  ];
}

export function almanacDifficultyLine() {
  const d = DIFFICULTIES;
  return (
    'DIFFICULTY — ' + d.gentle.label + ' ×' + d.gentle.mult + ' · ' +
    d.festival.label + ' ×' + d.festival.mult + ' · ' +
    d.typhoon.label + ' ×' + d.typhoon.mult + ' · ' + FEATS.length + ' FEATS'
  );
}

// YOUR BUILD: the run's owned recipes + the selected shell + coins.
export function yourBuildLine(state) {
  const owned = (state.recipes || []).map((id) => {
    const r = recipeById(id);
    return r ? r.name.toUpperCase() : String(id).toUpperCase();
  });
  const shell = SHELLS[selectedShell(state)];
  return (
    'YOUR BUILD: ' + (owned.length ? owned.join(' · ') : 'NONE YET') +
    ' · SHELL: ' + (shell ? shell.name : 'SPARK') + ' · ◆ ' + (state.coins || 0) + ' COINS'
  );
}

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
      // Effect, wrapped to at most 2 lines, 16 px.
      ctx.font = FONT(16, 700);
      ctx.fillStyle = 'rgba(232,236,255,0.92)';
      const lines = wrapText(ctx, recipe.effect, b.w - 36).slice(0, 2);
      lines.forEach((line, li) => ctx.fillText(line, b.x + b.w / 2, b.y + 156 + li * 22));
      // REWARD in gold, RISK in red-orange, on separate 14 px lines.
      // A fallback card's second line is 'COST: none yet' — muted, not
      // red: it is the absence of a cost, not a risk.
      const split = splitRisk(recipe.risk);
      ctx.font = FONT(14, 700);
      ctx.fillStyle = '#ffd76a';
      const rewardLines = wrapText(ctx, split.reward, b.w - 36).slice(0, 1);
      rewardLines.forEach((line, li) => ctx.fillText(line, b.x + b.w / 2, b.y + 202 + li * 19));
      if (split.second) {
        const isRisk = split.second.indexOf('RISK:') === 0;
        ctx.font = FONT(14, 800);
        ctx.fillStyle = isRisk ? '#ff6a4d' : 'rgba(232,236,255,0.65)';
        const secondLines = wrapText(ctx, split.second, b.w - 36).slice(0, 1);
        secondLines.forEach((line, li) => ctx.fillText(line, b.x + b.w / 2, b.y + 223 + li * 19));
      }
      if (owned) {
        ctx.font = FONT(14, 800);
        ctx.fillStyle = '#2de2a6';
        ctx.fillText('OWNED — PICK FOR +' + DUPLICATE_COINS + ' COINS', b.x + b.w / 2, b.y + 262);
      }
      ctx.font = FONT(12, 700);
      ctx.fillStyle = 'rgba(232,236,255,0.55)';
      ctx.fillText('LASTS THE REST OF THE RUN', b.x + b.w / 2, b.y + 292);
    });

    // Next-night preview.
    ctx.font = FONT(14, 800);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(nextNightText(state), W / 2, 510);
    // YOUR BUILD: owned recipes + selected shell + coins.
    ctx.font = FONT(14, 700);
    ctx.fillStyle = '#e8ecff';
    ctx.fillText(yourBuildLine(state), W / 2, 528);
    // The one-line chain rule.
    ctx.font = FONT(13, 700);
    ctx.fillStyle = 'rgba(232,236,255,0.7)';
    ctx.fillText('CHAIN = lights +1 per lantern · SOOT breaks it', W / 2, 546);
    // Reroll button.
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
    ctx.font = FONT(16, 800);
    ctx.fillStyle = afford ? '#ffd76a' : 'rgba(232,236,255,0.6)';
    ctx.fillText('REROLL — ' + cost + ' COINS  [R]', r.x + r.w / 2, r.y + 11);
    if (draft.deniedCost > 0) {
      // To the right of the button: below it is the Almanac panel.
      ctx.font = FONT(13, 700);
      ctx.fillStyle = '#ff5a5f';
      ctx.textAlign = 'left';
      ctx.fillText('NEED ' + (draft.deniedCost - (state.coins || 0)) + ' MORE COINS TO REROLL', r.x + r.w + 16, r.y + 13);
      ctx.textAlign = 'center';
    }
    // THE ALMANAC panel: lanterns, shells, all 12 recipes, difficulty,
    // 12 feats — merged into the draft screen (no spare shot slot).
    // Every row is 12 px or larger; nothing is shrunk to fit.
    const p = ALMANAC_PANEL;
    ctx.fillStyle = 'rgba(10,14,36,0.92)';
    ctx.strokeStyle = 'rgba(255,215,106,0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(p.x, p.y, p.w, p.h, 10);
    ctx.fill();
    ctx.stroke();
    ctx.font = FONT(13, 800);
    ctx.fillStyle = '#ffd76a';
    ctx.fillText('T H E   A L M A N A C', W / 2, p.y + 6);
    ctx.font = FONT(12, 700);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(almanacLanternLine(), W / 2, p.y + 22);
    ctx.fillText(almanacShellLine(), W / 2, p.y + 37);
    const recipeRows = almanacRecipeRows();
    ctx.fillText(recipeRows[0], W / 2, p.y + 52);
    ctx.fillText(recipeRows[1], W / 2, p.y + 67);
    ctx.font = FONT(12, 800);
    ctx.fillStyle = '#ffd76a';
    ctx.fillText(almanacDifficultyLine(), W / 2, p.y + 82);
  }
  ctx.restore();
}
