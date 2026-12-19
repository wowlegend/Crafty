## 2026-12-18 (the required check's own fetch) — [KEVIN] "Maximal agentic autonomy and minimal manual burdens"

D+3. **`ci ok` reads its two files through the contents API with retries, not a git fetch** (`.github/workflows/ci.yml`).
     On #149's 1202d058 every job passed, and `ci ok` came back cancelled: actions/checkout's sparse fetch of ci.yml and
     ci-ok.mjs hung past the job's 5-minute limit, so the lane ran 50 minutes of e2e again to get a verdict. The step now
     fetches each file by curl at the run's sha, 30 s a try and up to five tries. ci-required-check still holds: no step
     of the job is skippable or softened by continue-on-error, which a second checkout behind `if:` would have needed.

     **Reflection.** The aggregate check was built to be impossible to pass by accident and was still easy to lose by
     accident; a required check's own plumbing needs the same retry thought as the jobs it judges.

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

D+4. **A CI run whose only failed play-test shards ran on the AMD EPYC 9V45 is rerun once** (`.github/workflows/slow-cpu-rerun.yml`,
     `scripts/ci/slow-cpu-rerun.mjs`). With the runner now named in each shard's log (D+2), the failures of four runs of
     #149, which carries no game code, sorted by CPU: shards on a 9V45 failed or were lost 7 times in 8, shards on every
     other CPU once in 36. Each 50-minute run drew a 9V45 for some shard, so every landing waited on the draw. The
     coordinator decided for a rerun under the Dec 13 autonomy ask, in the shape of the retry-only WebGPU tests: after
     CI's first attempt fails, a workflow_run job reads each failed shard's CPU and failed tests, prints them, and asks
     GitHub to rerun the failed jobs only when every failed shard names the 9V45 and nothing but the shards and their
     judges failed. A second attempt's result stands; a failure on any other CPU, or a shard with no runner line, is never
     rerun. GitHub chooses the rerun's machines, so it can draw a 9V45 again. The rerun is a net, not the fix: the
     First Night work is cutting those specs' cost. Mutation-proven in `tests/scripts/slow-cpu-rerun.test.js` (V1 the
     attempt guard, V2 a shard on another CPU, V3 a non-shard failure).

     **Reflection.** A flake count that does not name the machine cannot tell a slow test from a slow machine; once the
     machine was named, one CPU class held nearly all of the night's failures, and the rule could be narrow.
