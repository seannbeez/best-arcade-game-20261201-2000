// Stage 1 v2.1-rebuild staging — BOOM BLOOM (best-arcade-game-20261201-2000).
// Runs the deterministic staging order end to end (CDP via the
// Playwright chromium binary, same harness as b3c-shots-v21.mjs):
//   0. Reset a clean profile (localStorage cleared: purse, runs, feats).
//   1. Real GAME OVER run (seed A bot, FESTIVAL): best-spot waves 1-4,
//      wave 5 on a 1-shot budget (the Moon may set), small-spot wave 6,
//      wave 7 capped one short of quota — the cap MUST sit on wave 7:
//      v21r2 attempt 1 capped wave 8 and the bot WON wave 7 (67,416,
//      grand-ambition doubled the clear bonus). Whatever lands is real;
//      the checker only warns on the wave / score targets.
//   2. Victory scene (?scene=victory&seed=7): must reproduce S, 52300,
//      best chain 18, houses 4, coins 23, feats 5/12, per-wave gains
//      4.2k+5.6k+6.6k+7.7k+9.1k+8.6k+10.5k.
//   3. Cover probe (?scene=cover&seed=N, N = 17..30): keep the first
//      seed landing chain 18 + heart + score <= 52300 + houses 4 +
//      coins 23; the cover is a frame of that deterministic replay.
//      Fallback: no seed lands 18 -> seed 7 chain 20 + heart (staged
//      in v21r1), written as the cover with coverFallback set.
// The report (real numbers, nothing faked) goes to
// stage2-v21-rebuild-report.json beside this script's campaign root.
// Usage: node repo/tools/stage-shots.js [jpegQuality]
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const REPO = '/home/hatch/workspace/makefun/best-arcade-game-20261201-2000/repo';
const OUT = REPO + '/screenshots';
const BASE = '/home/hatch/workspace/makefun/best-arcade-game-20261201-2000';
const CHROME = '/home/hatch/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell';
const PORT = 8905;
const CDP_PORT = 9227;
const MAX_BYTES = 262144;
const startQuality = Number(process.argv[2] || 70);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(url, timeoutMs) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { if ((await fetch(url)).ok) return true; } catch { /* not up */ }
    await sleep(200);
  }
  return false;
}
let server = null;
if (!(await waitFor(`http://127.0.0.1:${PORT}/index.html`, 2000))) {
  server = spawn('node', ['serve.ts', '--port', String(PORT)], { cwd: REPO, stdio: 'ignore' });
  await waitFor(`http://127.0.0.1:${PORT}/index.html`, 8000);
}
let chrome = null;
let list = null;
try { list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json(); } catch { /* none */ }
if (!list) {
  chrome = spawn(CHROME, [
    `--remote-debugging-port=${CDP_PORT}`, '--no-sandbox', '--disable-gpu',
    '--window-size=1280,720', '--hide-scrollbars',
    '--user-data-dir=/tmp/stage1-v21-profile', 'about:blank',
  ], { stdio: 'ignore' });
  await waitFor(`http://127.0.0.1:${CDP_PORT}/json/list`, 15000);
  list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
}
const page = list.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0;
const pend = new Map();
const consoleErrors = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') consoleErrors.push('exception: ' + (m.params?.exceptionDetails?.text || ''));
  if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') consoleErrors.push('console.error: ' + m.params.args.map((a) => a.value ?? '').join(' '));
};
const send = (method, params) => new Promise((r) => {
  const i = ++id; pend.set(i, r);
  ws.send(JSON.stringify({ id: i, method, params: params || {} }));
});
const ev = async (e) => {
  const r = await send('Runtime.evaluate', { expression: e, returnByValue: true });
  if (r.result?.exceptionDetails) return { __error: r.result.exceptionDetails.text };
  return r.result?.result?.value;
};
await send('Runtime.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

const SNAP = `(() => { const s = window.__boom.state(); return { mode: s.mode, wave: s.wave, waveState: s.waveState, score: s.score, houses: s.houses, rocketsLeft: s.rocketsLeft, waveIgnited: s.waveIgnited, bestChain: s.bestChain, chainActive: s.chain.active, chainLen: s.chain.entries.length, chainColors: s.chain.colors ? s.chain.colors.length : 0, chainChroma: !!s.chain.chromaUsed, explosions: s.explosions.length, cause: s.cause, coins: s.coins, mutator: s.mutator, waveSpec: s.waveSpec, recipes: s.recipes, waveScores: s.waveScores, runs: s.runs, purse: s.purse, feats: s.feats ? Object.keys(s.feats.unlocked || {}) : [], sootDefused: s.stats ? s.stats.sootDefused : 0, finale: s.finalePattern ? s.finalePattern.shape : null, liveSoot: s.lanterns ? s.lanterns.filter((l) => l.type === 'soot' && l.state !== 'dead').map((l) => Math.round(l.y)) : [], victory: s.victory ? s.victory.grade : null }; })()`;
const BEST_SPOT = `(() => {
  const s = window.__boom.state();
  const R = { standard: 18, big: 28, gold: 20 };
  let best = { x: 640, y: 300, count: 0 };
  for (let gx = 90; gx <= 1190; gx += 45) for (let gy = 110; gy <= 500; gy += 45) {
    let count = 0;
    for (const l of s.lanterns) {
      if (l.state !== 'idle' || l.type === 'soot' || l.type === 'boss' || l.type === 'shield') continue;
      if (Math.hypot(l.x - gx, l.y - gy) < 78 + (R[l.type] || 18)) count++;
    }
    if (count > best.count) best = { x: gx, y: gy, count };
  }
  return best;
})()`;
const SPOT_SMALL = `(() => {
  const s = window.__boom.state();
  const R = { standard: 18, big: 28, gold: 20 };
  let best = null;
  for (let gx = 90; gx <= 1190; gx += 45) for (let gy = 110; gy <= 500; gy += 45) {
    let count = 0;
    for (const l of s.lanterns) {
      if (l.state !== 'idle' || l.type === 'soot' || l.type === 'boss' || l.type === 'shield') continue;
      if (Math.hypot(l.x - gx, l.y - gy) < 78 + (R[l.type] || 18)) count++;
    }
    if (count >= 3 && (!best || count < best.count)) best = { x: gx, y: gy, count };
  }
  return best || { x: 640, y: 640, count: 0 };
})()`;

function quotaNeed(s) {
  if (!s.waveSpec) return 1;
  const need = Math.ceil(s.waveSpec.lanterns * s.waveSpec.quota);
  return Math.max(1, need - ((s.recipes || []).includes('paper-lanterns') ? 3 : 0));
}

// Play one real run. opts: bestUntil (waves <= this use BEST_SPOT),
// idleFromWave (never launch scoring rockets from this wave on),
// capWave (in this wave, stop scoring one short of quota so the wave
// can never clear), wave5Budget (max scoring launches on wave 5).
async function playRun(label, opts) {
  console.log(`--- run ${label}: bestUntil=${opts.bestUntil} idleFrom=${opts.idleFromWave} capWave=${opts.capWave || '-'} wave5Budget=${opts.wave5Budget}`);
  await ev(`window.__BOOM_BLOOM__.resetGame()`);
  const traj = [];
  let lastWave = 0;
  let wave5Shots = 0;
  let final = null;
  for (let i = 0; i < 3000 && !final; i++) {
    const s = await ev(SNAP);
    if (s.__error) { console.error('snap error', s.__error); break; }
    if (s.wave !== lastWave) {
      traj.push({ wave: s.wave, score: s.score, houses: s.houses, mode: s.mode });
      console.log(`  wave -> ${JSON.stringify(traj[traj.length - 1])}`);
      lastWave = s.wave;
      wave5Shots = 0;
    }
    if (s.mode === 'gameover' || s.mode === 'victory') { final = s; break; }
    if (s.mode === 'draft') {
      await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit1' }))`);
      await ev(`window.__boom.advance(10)`);
      continue;
    }
    if (s.mode === 'title') {
      await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }))`);
      await ev(`window.__boom.advance(10)`);
      continue;
    }
    if (s.mode === 'play' && s.waveState === 'active') {
      const idle = s.wave >= (opts.idleFromWave || 99);
      const capped = opts.capWave && s.wave === opts.capWave && s.waveIgnited >= quotaNeed(s) - 1;
      const budgetOut = opts.wave5Budget != null && s.wave === 5 && wave5Shots >= opts.wave5Budget;
      if (!s.chainActive && s.explosions === 0 && s.rocketsLeft > 0) {
        if (idle) {
          if (s.liveSoot.length === 0) await ev(`window.__BOOM_BLOOM__.launch(640, 640)`);
        } else if (capped || budgetOut) {
          await ev(`window.__BOOM_BLOOM__.launch(640, 640)`);
        } else {
          const spot = await ev(s.wave <= (opts.bestUntil || 4) ? BEST_SPOT : SPOT_SMALL);
          if (s.wave === 5) wave5Shots += 1;
          await ev(`window.__BOOM_BLOOM__.launch(${spot.x}, ${spot.y})`);
        }
      }
    }
    await ev(`window.__boom.advance(30)`);
  }
  console.log(`run ${label} FINAL:`, JSON.stringify(final));
  return { traj, final };
}

async function captureShot(file, dest) {
  let quality = startQuality;
  let bytes = 0;
  while (quality >= 40) {
    const cap = await send('Page.captureScreenshot', { format: 'jpeg', quality });
    const b64 = cap.result?.data;
    if (!b64) { console.error(`capture failed for ${file}`); break; }
    const buf = Buffer.from(b64, 'base64');
    bytes = buf.length;
    if (bytes <= MAX_BYTES) {
      writeFileSync(dest, buf);
      console.log(`wrote ${file}: ${bytes} bytes at quality ${quality}`);
      break;
    }
    console.log(`${file} at quality ${quality} is ${bytes} bytes — retrying lower`);
    quality -= 10;
  }
  if (bytes > MAX_BYTES) console.error(`STILL OVER CAP: ${file} ${bytes} bytes`);
  return bytes;
}

async function captureScene(file, scene, seed) {
  const url = `http://127.0.0.1:${PORT}/index.html?scene=${scene}&seed=${seed}`;
  await send('Page.navigate', { url });
  let ready = false;
  for (let i = 0; i < 150 && !ready; i++) {
    await sleep(200);
    const st = await ev(`window.__boom ? (window.__boom.state().paused === true || ['gameover', 'victory', 'draft'].includes(window.__boom.state().mode)) : false`);
    ready = st === true;
  }
  await sleep(600);
  const state = await ev(SNAP);
  console.log(`--- ${scene} seed=${seed}:`, JSON.stringify(state));
  return state;
}

const report = { consoleErrors, scenes: {}, runs: {}, coverProbe: [] };

// ---------- Phase 0: clean profile ----------
await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html` });
await sleep(1500);
await ev(`window.localStorage.clear()`);
await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html` });
await sleep(1500);
console.log('profile reset: localStorage cleared');

// ---------- Phase 1: the real game-over run ----------
report.runs.gameover = await playRun('gameover', { bestUntil: 4, idleFromWave: 9, capWave: 7, wave5Budget: 1 });
const go = report.runs.gameover.final;
if (go && go.mode === 'gameover') {
  await sleep(2500);
  const state = await ev(SNAP);
  report.scenes.gameover = state;
  console.log('--- gameover state:', JSON.stringify(state));
  await captureShot('04-gameover.jpg', `${OUT}/04-gameover.jpg`);
  const t0 = Date.now();
  await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR' }))`);
  await ev(`window.__boom.advance(3)`);
  report.restartMs = Date.now() - t0;
  report.restartMode = await ev(`window.__boom.state().mode`);
  console.log('restart R ->', report.restartMode, 'in', report.restartMs, 'ms (wall, incl. CDP)');
} else {
  console.error('gameover run did NOT end in gameover:', JSON.stringify(go));
}

// ---------- Phase 2: victory scene (seed 7, the 52300 run) ----------
report.scenes.victory = await captureScene('03-victory.jpg', 'victory', '7');
await captureShot('03-victory.jpg', `${OUT}/03-victory.jpg`);

// ---------- Phase 3: cover probe (seeds 17..30, keep chain 18 + heart) ----------
let coverSeed = null;
for (let seed = 17; seed <= 30; seed++) {
  const st = await captureScene('01-cover.jpg', 'cover', String(seed));
  const ok = st && st.mode === 'play' && st.finale === 'heart' && st.bestChain === 18 && st.chainLen === 18 && st.score <= 52300 && st.houses === 4 && st.coins === 23;
  report.coverProbe.push({ seed, ok: !!ok, score: st?.score, bestChain: st?.bestChain, chainLen: st?.chainLen, chainColors: st?.chainColors, finale: st?.finale, houses: st?.houses, coins: st?.coins, liveSoot: st?.liveSoot, waveScores: st?.waveScores });
  console.log(`cover seed ${seed}: ${ok ? 'KEEP' : 'reject'}`);
  if (ok) { coverSeed = seed; break; }
}
if (coverSeed !== null) {
  report.scenes.cover = await captureScene('01-cover.jpg', 'cover', String(coverSeed));
  await captureShot('01-cover.jpg', `${OUT}/01-cover.jpg`);
  report.coverSeed = coverSeed;
} else {
  // Fallback: seed 7, chain 20 + heart (v21r1 probe: 46,725, houses 4,
  // coins 23). A +2 deviation from the victory run's best chain 18,
  // reported honestly — never faked to 18.
  console.error('NO cover seed landed chain 18 + heart in 17..30 — fallback seed 7 chain 20');
  report.scenes.cover = await captureScene('01-cover.jpg', 'cover', '7');
  await captureShot('01-cover.jpg', `${OUT}/01-cover.jpg`);
  report.coverSeed = 7;
  report.coverFallback = 'seed7-chain20';
}

// ---------- Phase 4: draft scene ----------
report.scenes.draft = await captureScene('02-draft.jpg', 'draft', '7');
await captureShot('02-draft.jpg', `${OUT}/02-draft.jpg`);

console.log('console errors:', consoleErrors.length === 0 ? 'none' : JSON.stringify(consoleErrors, null, 2));
writeFileSync(`${BASE}/stage2-v21-rebuild-report.json`, JSON.stringify(report, null, 2));
ws.close();
if (chrome) chrome.kill();
if (server) server.kill();
process.exit(0);
