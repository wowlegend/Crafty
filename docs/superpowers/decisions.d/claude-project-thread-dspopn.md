## 2026-12-23 (landing in minutes) — [KEVIN] "get crafty shipped 100x better and faster , across everything"

D+1. **A landing waits for about five minutes of checks, not the whole suite.** `ci.yml` now holds a change on lint, the
build, the production bundle booting, the unit suite in three shards, and five groups of browser specs a player's first
minutes depend on (boot, save and load, input, the gameplay flow, the First Night, melee, panels, the Forge, gear,
building, death). The other browser specs run in `full.yml` after the change is on main. The full suite took 8 to 25
minutes on twelve software-rendered runners (9,166 s of test time, run 50587243522), and one slow shard held every other
lane. Given up: a break only a slower spec sees can be live until the full run on main reports it.

D+2. **Cut from the path to main:** the `change-scope` and `certified` skips, `ci-ok.mjs`, the slow-CPU rerun, the
WebGPU-on-software suite (its WebGL 2 backend is no player's default, and it was red on every recent main), and the
gates that checked how the work was written down rather than the game: doc-currency, gate-shape and its ledger,
gate-table, mutation-proof trailers, queue-ledger, artifact-currency, registry-append-only, registry-harvest, knip and the
byte budget as verdicts (the budget still prints). The First Night's played takes and the look judge run without holding
a landing. The last commit that holds all of it is bfe3b295.
