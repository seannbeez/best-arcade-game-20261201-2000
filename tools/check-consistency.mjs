// Stage 1 v2.1-rebuild consistency check — BOOM BLOOM.
// Reads stage1-v21-rebuild-report.json (written by repo/tools/stage-shots.js)
// and verifies the numbers agree across shots. Hard failures exit 1;
// staging-target misses (game-over wave / score range) are warnings:
// the real run is what it is — never faked to fit the target.
// Usage: node repo/tools/check-consistency.mjs [reportPath]
import { readFileSync } from 'node:fs';

const path = process.argv[2] || '/home/hatch/workspace/makefun/best-arcade-game-20261201-2000/stage2-v21-rebuild-report.json';
const report = JSON.parse(readFileSync(path, 'utf8'));
const cover = report.scenes.cover;
const victory = report.scenes.victory;
const gameover = report.scenes.gameover;
const fails = [];
const warns = [];
const check = (name, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) fails.push(name); };
const warn = (name, ok) => { console.log(`${ok ? 'ok  ' : 'WARN'}  ${name}`); if (!ok) warns.push(name); };

// --- Victory: the reference numbers (v2.1, reproduced by seed 7) ---
check('victory score is 52300', victory?.score === 52300);
check('victory grade is S', victory?.victory === 'S');
check('victory best chain is 18', victory?.bestChain === 18);
check('victory houses is 4', victory?.houses === 4);
check('victory coins is 23', victory?.coins === 23);
check('victory feats is 5/12', (victory?.feats || []).length === 5);
const gains = (victory?.waveScores || []).map((s, i, a) => s.score - (i ? a[i - 1].score : 0));
check('victory per-wave gains are 4.2k+5.6k+6.6k+7.7k+9.1k+8.6k+10.5k',
  JSON.stringify(gains) === JSON.stringify([4200, 5600, 6600, 7700, 9100, 8600, 10500]));

// --- Cover: never above the victory it advertises ---
// Chain 18 is the target; the documented fallback is seed 7 chain 20 +
// heart (coverFallback set, +2 over the victory run's best chain 18).
const fallback = report.coverFallback === 'seed7-chain20';
check('cover was captured (a seed landed, or the seed-7 fallback)', report.coverSeed !== null);
check('cover score <= victory score', (cover?.score ?? 1e9) <= 52300);
check('cover live chain is 18, or 20 on the documented fallback',
  cover?.chainLen === 18 || (fallback && cover?.chainLen === 20));
check('cover best chain <= victory best chain, or 20 on the fallback',
  (cover?.bestChain ?? 99) <= 18 || (fallback && cover?.bestChain === 20));
check('cover houses is 4', cover?.houses === 4);
check('cover coins is 23', cover?.coins === 23);
check('cover finale is the heart', cover?.finale === 'heart');
check('cover chain has all 5 colours (RAINBOW tag)', (cover?.chainColors ?? 0) >= 5);

// --- Game over: real run, shared history ---
check('gameover run ended in gameover', gameover?.mode === 'gameover');
warn('gameover died wave 8-9 (target)', gameover?.wave >= 8 && gameover?.wave <= 9);
warn('gameover score 25k-40k (target)', gameover?.score >= 25000 && gameover?.score <= 40000);
check('victory last runs open with the 52300 win', victory?.runs?.[0]?.score === 52300);
check('victory last runs include the gameover run', (victory?.runs || []).some((r) => r.score === gameover?.score));
check('gameover last runs open with its own score', gameover?.runs?.[0]?.score === gameover?.score);
check('victory purse = gameover purse + 23 coins, +1 run',
  victory?.purse?.coins === (gameover?.purse?.coins ?? 0) + 23 &&
  victory?.purse?.runs === (gameover?.purse?.runs ?? 0) + 1);
check('no console errors during staging', (report.consoleErrors || []).length === 0);

console.log(`\n${fails.length} hard failures, ${warns.length} warnings`);
if (fails.length) process.exit(1);
process.exit(0);
