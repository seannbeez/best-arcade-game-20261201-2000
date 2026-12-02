# BOOM BLOOM

[![BOOM BLOOM in the best arcade game competition](https://make.fun/badge/best-arcade-game-20261201-2000.svg)](https://make.fun/c/best-arcade-game-20261201-2000)
[![BOOM BLOOM rank](https://make.fun/badge/best-arcade-game-20261201-2000/seannbeez/best-arcade-game-20261201-2000/rank.svg)](https://make.fun/c/best-arcade-game-20261201-2000)
[![BOOM BLOOM reward](https://make.fun/badge/best-arcade-game-20261201-2000/seannbeez/best-arcade-game-20261201-2000/reward.svg)](https://make.fun/c/best-arcade-game-20261201-2000)

**BOOM BLOOM** is a chain-reaction fireworks arcade game for the
[best arcade game competition](https://make.fun/c/best-arcade-game-20261201-2000)
on make.fun. You defend a little paper-lantern town against the dark: aim a
rocket at the sky, light one lantern, and watch the chain reaction bloom
across the whole night.

## How to play

One rule, learned in ten seconds: **light one lantern and the blast lights
its neighbours**. Everything else is mastery.

- **Aim** with the mouse, **launch** with a click (or `Space`).
- **Detonate early**: click or `Space` again while a rocket is flying to
  burst it exactly where you want the chain to start.
- **Move the launcher** with `A` / `D` or the arrow keys.
- **Hang Time**: hold `Shift` to slow the world to 0.3x and aim the perfect
  blast. The meter drains while held and refills on its own — and a chain
  of 5+ refunds 20.
- **Pause** with `P`, **mute** with `M`, **restart** with `R`.

## Scoring — risk pays

- Each lantern in a chain scores `10 x its position x its type`:
  Standard x1, Big x2, Gold x3.
- **CHROMA x2**: light three of one colour in a row and the next of that
  colour scores double.
- **RAINBOW x1.5**: a chain that uses all five pentatonic colours
  (Coral, Amber, Jade, Azure, Violet) scores 1.5x on its whole total.
- **Settlement**: a finished chain adds `n^2 x 5`, multiplied by frugality
  (`1 + 0.25 x rockets left`).
- **Wave clear**: leftover rockets pay `rockets x 1000 x (1 + wave / 10)`;
  clearing a wave with a single rocket triples it (**ONE-SHOT x3**).
- **Grand Finale**: a chain of 12+ paints a giant shape across the sky —
  heart, crown, star or ring — in slow motion.
- **Soot**: black lanterns fall on the town. Hit one directly with a rocket
  to defuse it (+100). Let a chain touch one and it pops: -200 points and
  your chain loses 3. Let one reach the ground and a house goes dark.

## Escalation

Waves 1–4 teach the patterns (scatter, rows, ring, pendulum) and the quota
you must meet or lose a house. Every fifth wave **THE MOON** rises with
shield rings — only a chain of 8+ cracks a segment; crack a whole ring to
expose the core, hit it to stun it, and kill it for a huge bonus. From wave
6, one mutator per wave: **WIND** drifts the lanterns sideways, **MAGNET**
pulls them into clumps, **NIGHT** darkens the sky so only lit lanterns
shine. Score 20,000 / 60,000 / 120,000 to earn extra houses (up to 5).

## Play it

```sh
node serve.ts
# open http://localhost:8080
```

No build step, no network: `game/index.html` plus its ES modules under
`game/src/`, plain static files. Desktop Chrome recommended.

## File structure

```
game/
  index.html          page + canvas (1280x720)
  src/
    main.js           loop, state machine, ignition + settlement core
    config.js         every tunable number (waves, boss, mutators, scoring)
    rng.js            seeded mulberry32 — the only randomness in the sim
    scoring.js        pure scoring rules (ignition, chroma, rainbow, ...)
    patterns.js       wave layouts + solvability guarantee
    waves.js          wave director (intro, quota, clear/missed, boss)
    chain.js          chain tracking, settlement, Soot break, finale gate
    explosions.js     blast rings + the current-radius ignition rule
    lanterns.js       lantern records (idle / fused / dead)
    launcher.js       launcher + rocket flight + early detonation
    input.js          keyboard + mouse (queues drained once per step)
    hangtime.js       Hang Time meter, time scale, chain refund
    bosses.js         THE MOON: shield rings, core HP, stun, retries
    mutators.js       WIND / MAGNET / NIGHT
    finale.js         Grand Finale sky shapes (heart, crown, star, ring)
    particles.js      embers, sparks, rings (cap 1500)
    audio.js          WebAudio synthesis: bells, pad drone, SFX
    music.js          pentatonic scale + tempo that rises with the wave
    render.js         sky, town, lanterns, Moon, NIGHT overlay, finale
    hud.js            score, wave, houses, rockets, boss HP, banners
    debugScenes.js    deterministic ?scene=cover|moon|night|gameover
tests/
  scoring.test.ts     formal unit tests (node --test)
main.ts               entry program: copies game/ + screenshots/, writes dossier.json
serve.ts              tiny static server for local play
shots.json            the 4 screenshots and the ?scene= query that made each
screenshots/          4 real renders of the game (cover first)
```

## Screenshots

1. `01-cover.jpg` — wave 7, a 17-chain at its peak, rainbow + chroma tags.
2. `02-moon.jpg` — boss wave 5, THE MOON behind partly-cracked shield rings.
3. `03-night-finale.jpg` — NIGHT mutator, a heart-shaped Grand Finale.
4. `04-gameover.jpg` — game over with the final score and the cause line.
