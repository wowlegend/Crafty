# Landing in minutes

Kevin, 2026-12-23: "get crafty shipped 100x better and faster , across everything".

**A landing waits for about five minutes of checks, not the whole suite.** `ci.yml` holds a change on lint, the build, the
production bundle booting, the unit suite in three shards, and five groups of browser specs a player's first minutes
depend on. The first run took 4.5 minutes (run 51236919812). The whole suite had taken 8 to 25 minutes on twelve
software-rendered runners (9,166 s of test time, run 50587243522), and one slow shard held every other lane.

**The whole suite runs on main afterwards, on the macOS runners' real GPU.** Forty-nine specs took 10 minutes on one M1
runner with two workers (run 51235019479), so three runners do the suite in about that. A failure goes to the guard
(`scripts/ci/guard.mjs`): it reruns the failed specs on the last good commit, bisects the landings since, reverts the one
that made the game unplayable, and names the one that only moved an expectation.

**The train replaces the lock.** One PR at a time under a label lock meant every landing sent every other ready PR through
its checks again. The train (`scripts/ci/train.mjs`) merges all ready PRs, checks once, lands them together, and splits
the batch when it is red. It runs in Actions, so no session waits or can stop holding it.

**Decision numbers, folding, the cursor and STATUS upkeep are gone.** They were most of what conflicted between PRs.

Given up: a break that only a slower spec sees can be live for the 15 to 30 minutes the full suite and the guard take.
Cut with it: the gates on how the work was written down (doc-currency, gate-shape, mutation trailers, registry shape,
queue-ledger, artifact-currency), knip and the byte budget as verdicts, the WebGPU-on-software suite, the slow-CPU
rerun, runtime reach. The last commit that holds all of it is bfe3b295.
