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
