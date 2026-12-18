## 2026-12-18 (REVIEW:first-night:j1-engaged-spread: a pair of marchers arrives together) — [LOOP]

D+1. **A pair's two members stand on one radius from the Hearth** (`night/siegeRun.js`). Night 1 sends each wave as
   pairs, one member per flank, but each member drew its own radius on the 20 to 30 m band, so one could stand 7 m
   further out than its partner. Seed 2's J1 trace shows the bot meeting the near member while the far one is still
   walking, and killing both before either reaches the brazier: the flame never dipped. The first member of a pair
   now sets the radius its partner stands on; the draw still happens, so the night's later rolls are the same, and a
   partner the ring refuses there is placed anywhere on the band. Gated in `night/siegeRun.test.js` (mutation-proven:
   the shared radius, the fallback and the pair key). J1 seeds 1 and 2 judge whether the flame now dips on both.
D+2. **Reflection.** The flame check failed on seed 2 for a reason only the trace showed: the pair's members were
   spaced in time but not in distance. A siege lever is judged on the trace of a played night, not on the wave
   table; the trace helpers now sit under a node gate (item 801), so the next lever can be read the same way.
