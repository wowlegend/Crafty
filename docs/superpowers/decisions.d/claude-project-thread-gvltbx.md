## 2026-12-18 (landing: the registry after a merge resolved by hand) — [KEVIN] "Maximal agentic autonomy and minimal manual burdens"

D+1. **prepare collapses the registry rows a hand-resolved merge doubled, and asks for a hand merge where both sides
     edited a row** (`scripts/dev/land.mjs` registryAfterMerge, collapseAfterMerge). #147's merge of main conflicted in
     `bundle-budget.mjs`; I resolved it, committed the merge and ran prepare again. That second merge of main was a
     no-op, so prepare's collapse, which read only a merge it had just made, never ran, and the union left
     REVIEW:first-night:j1-engaged-spread and REVIEW:first-night:marchers-stall-se twice (plus two exact copies). CI's
     unit run refused them, at the cost of one more full CI run while #147 held the lock. Now prepare reads the
     newest merge the lane holds that main does not (`git rev-list --merges -1 origin/main..HEAD`) when its own merge
     made none. The second gap was worse: had the collapse run, the marchers row, edited on both sides, would have
     kept main's copy and dropped this branch's note on item 825 without a word. A row both sides changed since the
     merge base, at the same state, is now left doubled for registry-dedupe to name as a clash, and prepare asks for
     the hand merge. Both rules are mutation-proven in `tests/scripts/land.test.js`.

     **Reflection.** I read the conflict advice as the whole of the merge's work and did not ask what else prepare
     does after a clean merge that a hand merge skips. A step guarded by "did this run just make X" has a twin for
     "X was made by hand a moment ago"; the guard now names the thing to read, not who made it.

D+2. **Each e2e shard logs its runner's CPU, cores, memory and load, before and after** (`.github/workflows/ci.yml`).
     After #147 landed, the (j) lantern beat in shard 6 ran out its 120 s on #148's and #149's heads, and the slowdown
     was read as #147's eased ground starving the page. It is not that: the terrain worker's output round the Hearth is
     the same size and builds in the same time before and after #147 (16 chunks at the origin, 5 to 8 ms each, triangle
     counts within 5%; 81 chunks, 1.23 s against 1.30 s), and the same beat on post-#147 code ran its wheel in 5 to 10 s
     in the First Night job and on #145's retry (a fresh page, 43 s end to end), while before #147 that job saw 50 to
     64 s and one timeout. Shard 6's other specs swing 30 s to 1.3 min between runs of one commit. The CI log named no
     machine, so a slow runner could not be told from slow code; now it does.

     **Reflection.** A timing claim about a landing needs the machine in the same log line as the timing; without it,
     every slow runner is a suspect commit. My first version wrote the step as a plain YAML scalar, and `cut -d: -f2`
     reads as a nested mapping there, so GitHub could not load ci.yml at all. ci-required-check and runtime-reach-merge
     parse ci.yml and failed on it locally; I saw "2 failed" files, re-ran two other files, and read their pass as
     mine. The step is a block scalar now. A failed-files count gets its file names read before anything is re-run.
