## 2026-12-18 (QUEUE:Q45: the AI worker's wander takes the run's seed) — [LOOP]

D+1. **The AI bridge posts the run's seed to the worker on every tick, and the wander re-roll draws from it**
   (`systems/AIWorkerSystem.jsx`, `workers/ai.worker.js`, `game/mobWander.js`). The worker is its own module realm, so
   `game/simRandom.js` inside it would hold a fresh seed: the seed has to arrive by message, as `sim:<seed>`. A
   `?seed=` replay now replays where an idle mob strolls as well as what spawned (mob ids are a spawn counter, so they
   replay too). The message field was `captureSeed`, posted only under capture, where the bridge never posts; it is
   now `wanderSeed`, and the unused capture constant is gone. A null seed, as some gates send, still wanders on
   `Math.random`. Gated in `tests/gates/wander-seed-gates.test.jsx` through the mounted bridge and the real worker
   (mutation-proven). Q45 keeps one part: the node replay that reaches one state hash twice.
D+2. **Reflection.** The wander's seed field was kept as scaffolding with a long comment, posted null on every live
   tick, and the comment itself said a reader had once taken it for working plumbing. A seam that is always null is
   not plumbing: wiring it to the run's seed took a dozen lines once a gate could see the post. Item 797's lesson
   again: put what a replay depends on under a node gate before relying on the replay.
