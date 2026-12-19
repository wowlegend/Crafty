## 2026-12-19 (REVIEW:first-night:j1-engaged-spread: the flame dips on every night) — [LOOP]

D+1. **The Hearth's flame loses a quarter after 9 marcher-seconds at the brazier, not 11.25**
   (`night/hearthFlame.js` `FLAME_DRAIN`, 1/36 a marcher-second, was 1/45). The flame dipped a quarter or two on
   most played takes but held whole on three of nineteen (J1 on b4192504 to 8413bfa6, seed 2 the latest), and the
   verdict needs it to dip and hold. No take seen lost half the flame or more (at most 33.75 marcher-seconds), which at
   1/36 still leaves a sixteenth lit at dawn, so no night seen would have been doused. J1 now records the drain's own
   input, the marcher-seconds within FLAME_REACH_M of the lit brazier, in all and by wave (`pressure.brazierSec`):
   the quarters alone hid how near a whole night came to its dip.
   **Reflection:** the flame was tuned twice from a readout rounded to quarters; record the quantity a rule consumes,
   not only the one it shows, before tuning it again.

## 2026-12-19 (REVIEW:ci:shard-headroom: the CPU readout names a dep the same in every build) — [LOOP]

D+2. **The retried-test CPU profile names a shared Vite dep chunk without its content hash**
   (`tests/e2e/_cpuProfile.js` `fileOf`): `three.module-DoyyD9VX` reads as `three.module`, so a line from one build
   compares with the next. Its first readout, talents on a drawn page, put 47 % of the main thread in native code
   ("(program)") and 40 % idle, with about 6 % in three's own code.

## 2026-12-19 (REVIEW:ci:shard-headroom: the 9V45 rerun reads a cancelled run) — [LOOP]

D+3. **The slow-CPU rerun reads a CI run that ended `cancelled`, and never reruns one a newer push superseded**
   (`.github/workflows/slow-cpu-rerun.yml`, `scripts/ci/slow-cpu-rerun.mjs` `verdict`). #152's 13687fc9 lost one
   shard, 7/12 on an AMD EPYC 9V45, at its 35 min cap with light-pool and light-script over budget; a capped shard
   leaves the whole run `cancelled`, the workflow's `if` read only `failure`, and the rerun never started (its run was
   skipped), so the landing failed on the one case the rerun exists for. Read without `--apply` against that run, the
   script answered RERUN. A run a newer push cancels is also `cancelled`, so the script now reruns only when the run's
   commit is still its branch's head.
   **Reflection:** a safety net built on one failure's shape missed the shape the same failure takes at the cap; when
   writing a guard on a run's outcome, list every outcome the event can end in (failure, cancelled, timed_out) and
   say which each one means.

D+4. **The slow-CPU rerun reads a shard's log with `--allow-escape-sequences`** (`scripts/ci/slow-cpu-rerun.mjs`
   `jobLog`). Its first real call, on #152's 13ad9c2b (shard 4/12 failed on a 9V45, the run `failure`), stopped at
   COULD NOT CHECK: the runner's gh refuses to print a log holding Playwright's colour codes without that flag. A gh
   too old to know the flag reads the log without it. Run without `--apply` against that run (50471407579), the
   script now answers RERUN.
   **Reflection:** D+3's dry run used this environment's older gh, which prints the log, so it proved the rule and
   not the read the runner makes; a script that shells out to a tool is proved on the tool the runner has.
