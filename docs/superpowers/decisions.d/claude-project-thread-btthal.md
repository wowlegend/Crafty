## 2026-12-18 (landing tool: unfold) — [LOOP] a fold that never landed goes back to its fragment in one command

D+1. **`land.mjs unfold` returns a fold that never landed to the branch's fragment** (`scripts/dev/land.mjs`
     `unfoldRecord`, `unnumberOwnLines`). #138 folded its sixteen items as 761 to 776, released the lock for #141,
     and #141 landed as 761 to 767; prepare refused the stranded fold, as it should, and the record and its
     citations were renumbered by hand. One replacement ran over a row twice and gave it the wrong item, caught by
     reading the closures back. The command takes every record section that opens a stranded item out as the
     fragment, renumbered as D+ items from the lowest, and writes each cited number back to its D+ item in its own lines
     (lines main does not hold, so main's citation of the number it gave elsewhere stays). A section mixing kept and
     stranded items, a merge in progress, or a fragment already present is refused; a stranded number outside a
     citation, as in "(770)" or "763's", is listed for the writer, never guessed. Mutation-proven (UF1 to UF4), and
     run against #138's own record and registry before its merge: all sixteen items came back, one bare cite listed.
     Reflection: a recovery the tool's own message described in a sentence was done by hand under the lock, where a
     slip costs a landing; the fix is the command, and prepare's refusal now names it.

D+2. **A row on a swinging instrument closes on every run read since the change** (`.claude/rules/registry.md`,
     Writing a row, 6). REVIEW:first-night:j1-engaged closed on its acceptance's letter, both J1 takes of one head
     at 60 s or more, read on a1b75517 and 2a3b0d56; the landed head af6eb2ad then read 54 and 50 s. Over the eight
     takes since the horn sweep the spread is 50 to 76 s, five at 60 or more. REVIEW:first-night:j1-engaged-spread
     reopens it with an acceptance of three heads in a row. W3B:dragon-flight-e2e closes on item 779 with its flight
     and staggered landing green on af6eb2ad. Reflection: the closure counted the runs that passed and left out the
     runs still to come in the same hour; the rule now asks for a run count, and the closing note lists every run.

D+3. **The game's rolls come from one seed per run** (`src/game/simRandom.js`, QUEUE:Q45 first half). Spawn picks
     and placement, the day's groups, the dungeon guardians, the siege, crits, loot, chest places, drop scatter, the
     dragon's smash and the freeze roll each draw from a named stream keyed by the seed, so one system's extra draw
     never moves another's. The seed is `?seed=<n>`, else a fresh one per page, so players still meet different
     nights. The keyed generator moved out of the capture layer into `game/seededRandom.js`, which both now share.
     First Night J1 plays take 1 on seed 1 and take 2 on seed 2 and records the seed the page ran
     (`first-night.mjs --seed`), so the next spread reading compares heads, not draws. Looks (particles, weather,
     voices) keep Math.random. The four e2e specs that pin a no-crit roll pin it through the new `pinSimRolls` hook
     as well as Math.random; ten unit files route the streams back to Math.random, as their cases pin rolls there.
     Left for the row: the AI worker's wander (its own thread, which needs the seed by message) and the node replay
     that reaches one state hash twice. Mutation-proven (SR1 to SR7). Reflection: the unit tests found that setting
     the same seed again did not restart a stream (the restart keyed on the seed's value, not on the call), the bug
     a replay instrument cannot have; the restart now keys on a generation count, and a test sets one seed twice.
     A second: the full suite passed once with five of the ten pinning files still unrouted, because a crit lands
     on one swing in twenty; the commit hook's related run caught the sixth. A pinned roll that silently stops
     pinning fails by chance, so every file that pins Math.random was listed and read, not only the ones that failed.

D+4. **A mob reads a step from its feet, and a wedged marcher gives up** (REVIEW:first-night:marchers-stall-se). On
     J1 seed 2 the south-west marchers held at the outer cube step of the Hearth's raised band, about 13 m west of
     the Hearth, all night, and the flame never dipped. The trace's marcher pairs are distances, not x and z; solved
     against the bot's path they meet at (-13, 3). On smooth ground the dip beside that step lies 1.3 to 1.6 m under
     it, over STEP_UP, so the snap refused every move; `heightGridAt` read each column at its corner, 0.7 m under the
     step, so A* kept aiming at it. The grid now reads each column at its `cellCentre`, where a mob walks in it, and
     the mob's own cell as its feet, the height the snap judges from. `marchStep` clears its sidestep count only on a
     new nearest approach to the objective, so walking back to the same wall no longer resets it. A node replay of
     the worker terrain (seed 12345) through the real path, clamp, snap and march code wedged every south-west start
     before and brings every start to the brazier after, in 46 to 53 s from the west. Left for the world lane: the
     band's outer cube step on smooth ground and two trees standing inside the raised band. Mutation-proven (LP1 to
     LP3, SD1 to SD3). Reflection: the row was first filed as a south-east stall, read off the trace as if its pairs
     were positions; the field names in the trace now say what they hold.

D+5. **The boot ceiling takes the seeded rolls' 459 B, after cutting what could be cut.** #142 landed first and left
     38 B; this branch's boot set grew 667 B (simRandom.js 552 B, seededRandom.js 411 B less the 422 B the capture
     layer gave up when it was split out, the Player's one attack timer 99 B, the spawner's streams 24 B, the rest
     the callers' imports and chunk wrapping). The
     seed read became a regex and a fresh seed `Math.random` (crypto bought nothing: a fresh seed only has to differ
     between runs), 208 B. The rest is core to replaying a night, so it is added to the ceiling as the authored-model
     wiring was (items 564, 654), keeping main's 38 B: 670,151 B, measured at 670,113.

D+6. **Reflection: a push that changes `frontend/src/` is built and its boot bytes counted before it goes.** Twice in
     this PR the byte budget failed in CI on a change no one built locally (24 B on 461e43bc, then 629 B after
     merging #142), one CI round each. CLAUDE.md already asks for `npm run build` after a module change; prose kept
     being skipped, so the pre-push gate should run the budget when the pushed range touches `src/` (next PR).

D+7. **Reflection: a script only a real GPU runs is exercised in node before it is pushed.** first-night.mjs read
     `m.position.x` from an array, so J1 and E1 threw on 992cbbd1 before any verdict. Its trace helpers are pure; a
     unit test over a fake store catches that in seconds.

D+8. **Reflection: a branch that waits in the queue unfolds its decisions at once when it gives up the lock.** #143
     folded as 784 to 787, lost the lock at two hours, #142 took those numbers, and the next prepare refused; `unfold`
     (item D+1) did the repair in one command, twice. `release` already warns; the warning is enough.

D+9. **`land.mjs prepare` builds the merged branch and runs the byte budget before it pushes, when what ships
     changed** (`buildsBeforePush`, `budgetCheck`; `bundle-budget.mjs` reads `BUNDLE_BUDGET_DIR`). It refines item
     D+6, which named the pre-push hook: item 24 took builds out of that hook for the SSD, and the costly case is the
     merge with main, which only prepare makes. #143's merge of #142 was 629 B over its budget and CI said so 40
     minutes later; the build here says it in about two minutes and pushes nothing. A failure leaves the merge and the
     fold committed; `--no-build` skips the check. Mutation-proven (BB1 to BB3).
