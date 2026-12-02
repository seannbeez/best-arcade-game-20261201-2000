// BOOM BLOOM — recipes.js (Stage 2, item 1)
// The 12 draft recipes. Every recipe has a REAL code effect — none is
// display-only. Effects are applied in two places:
//   - applyRecipe(state, id): writes state.recipeMods (numeric tweaks)
//     and records the id in state.recipes (flags the rest of the game
//     reads with hasRecipe()).
//   - the game itself reads the flags at the hook points that already
//     exist: ignition (main.js), settlement (main.js), wave clear
//     (main.js), startWave / quota (waves.js), ring crack (bosses.js),
//     soot cut (chain.js).
// Rarity is a draft-economy label only; it never changes a score.

export const RARITY = {
  COMMON: { label: 'COMMON', color: '#e8ecff' },
  RARE: { label: 'RARE', color: '#3da5ff' },
  LEGENDARY: { label: 'LEGENDARY', color: '#ffd76a' },
};

export const RECIPES = [
  {
    id: 'tenth-volley', name: 'Tenth Volley', rarity: 'RARE', icon: '✚',
    effect: 'Every 10th kill in a chain fires a free rocket.',
    risk: 'REWARD: +1 rocket per 10-chain · RISK: next quota +10%',
  },
  {
    id: 'crossette', name: 'Crossette', rarity: 'LEGENDARY', icon: '✦',
    effect: 'Lantern blasts split wide: +50% blast radius.',
    risk: 'REWARD: bigger chains · RISK: soot pops easier',
  },
  {
    id: 'paper-lanterns', name: 'Paper Lanterns', rarity: 'COMMON', icon: '○',
    effect: 'First 3 lanterns of each wave are free from quota.',
    risk: 'REWARD: quota −3 every wave · RISK: none',
  },
  {
    id: 'steady-hand', name: 'Steady Hand', rarity: 'COMMON', icon: '▲',
    effect: '+1 rocket every wave, for the rest of the run.',
    risk: 'REWARD: more shots · RISK: none',
  },
  {
    id: 'moon-pick', name: 'Moon Pick', rarity: 'RARE', icon: '☾',
    effect: 'Crack Moon rings with chains of 6+ instead of 8+.',
    risk: 'REWARD: faster ring breaks · RISK: none',
  },
  {
    id: 'gold-rush', name: 'Gold Rush', rarity: 'RARE', icon: '◆',
    effect: 'Gold lanterns drop 2 coins instead of 1.',
    risk: 'REWARD: richer drafts · RISK: chase gold, miss quota',
  },
  {
    id: 'frugal-flame', name: 'Frugal Flame', rarity: 'COMMON', icon: '●',
    effect: 'Chain settlement bonus +50%.',
    risk: 'REWARD: bigger settlements · RISK: rewards saving rockets',
  },
  {
    id: 'soot-ward', name: 'Soot Ward', rarity: 'COMMON', icon: '■',
    effect: 'Soot falls 25% slower.',
    risk: 'REWARD: more time to defuse · RISK: -1 rocket per night',
  },
  {
    id: 'big-bloom', name: 'Big Bloom', rarity: 'RARE', icon: '◇',
    effect: 'Big lanterns drop a coin when lit.',
    risk: 'REWARD: +1 coin per Big · RISK: none',
  },
  {
    id: 'second-wind', name: 'Second Wind', rarity: 'RARE', icon: '»',
    effect: 'Once per wave, running dry grants +1 last rocket.',
    risk: 'REWARD: a second chance · RISK: once per wave only',
  },
  {
    id: 'chain-mail', name: 'Chain Mail', rarity: 'COMMON', icon: '✜',
    effect: 'Soot in a chain cuts only −1 and −100.',
    risk: 'REWARD: chains survive soot · RISK: none',
  },
  {
    id: 'grand-ambition', name: 'Grand Ambition', rarity: 'LEGENDARY', icon: '★',
    effect: 'Wave-clear bonus doubled.',
    risk: 'REWARD: +100% clear bonus · COST: none yet',
  },
];

export const RECIPE_IDS = RECIPES.map((r) => r.id);

export function recipeById(id) {
  return RECIPES.find((r) => r.id === id) || null;
}

export function hasRecipe(state, id) {
  return !!state.recipes && state.recipes.includes(id);
}

// Apply a picked recipe to the run. Numeric tweaks land in
// state.recipeMods; flag-style recipes need no mod entry because the
// hook points read hasRecipe() directly. Returns the recipe record.
export function applyRecipe(state, id) {
  const recipe = recipeById(id);
  if (!recipe) return null;
  if (!state.recipes) state.recipes = [];
  if (!state.recipeMods) state.recipeMods = {};
  if (!state.recipes.includes(id)) state.recipes.push(id);
  switch (id) {
    case 'crossette':
      state.recipeMods.blastMult = 1.5;
      break;
    case 'moon-pick':
      state.recipeMods.crackAt = 6;
      break;
    case 'soot-ward':
      state.recipeMods.sootMult = 0.75;
      break;
    case 'chain-mail':
      state.recipeMods.sootCut = 1;
      state.recipeMods.sootPenalty = 100;
      break;
    default:
      break; // flag recipes: tenth-volley, paper-lanterns, steady-hand,
      // gold-rush, frugal-flame, big-bloom, second-wind, grand-ambition
  }
  return recipe;
}
