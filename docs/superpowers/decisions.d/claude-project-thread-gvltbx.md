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
