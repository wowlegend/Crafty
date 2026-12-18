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
D+3. **QUEUE:Q45 closes: a seeded night replays in node to one state hash** (`tests/gates/_headlessNight.js`,
   `tests/gates/sim-replay-gates.test.js`). The headless night composes the real spawn door, ambient refill, group
   placer, siege director, wander re-roll and melee roll on the streams the game gives them, over a flat world with a
   guard at the Hearth, and hashes mobs, siege, flame and kills at dawn. Seed 1 twice reaches one hash and seed 2
   another; a second case reads that a night was played. Math.random slipped into the wander, the crit, the group
   spread or the siege radius, or a seed that does not restart the streams, turns it red. The row's second clause
   (no Math.random in sim paths) is met where it matters: what is left there is looks or the rng default of a pure
   module whose game caller passes a stream, and a draw that reaches a replayed module splits the hash.
