## 2026-12-18 (world: the Hearth's ground) — [KEVIN] "immersive, expansive and never-ending, like a real world like Zelda"

D+1. **The land round the Hearth eases to the pad's height, and nothing grows on it** (`world/heightAt.js` hearthGrade,
     `world/homeAnchor.js` outpostDistance, `terrain.worker.js` foliage). On smooth ground the pad's apron of cube steps
     stood 1.26 to 1.6 m over the land beside it at x -13, past a mob's STEP_UP 1.25, and the siege's marchers wedged
     there (registry REVIEW:first-night:marchers-stall-se); two trees grew inside the band. The watchtower's terrace was
     worse: cut to the pad's height into land at 46, its west side stood as a wall 6 m high. Now the ground under the pad
     and the four buildings' terraces is half a cell over HEARTH_Y, so the smooth surface meets their stone tops, and
     out from them it eases to the land's own height over 12 m (smoothstep, steepest about 0.75 m a metre), raising a
     dip and lowering a rise alike; the apron stays as a guard and stamps nothing on seed 12345. No tree grows within
     6 m of the pad. The surface takes cubes for air and bends down to meet them, so a grass blade with a column
     beside its four whose top is no longer ground (the stone, a dug cell) is left out, across a chunk's edge too
     (smoothChunk.js liftBlades, topKept). `hearth-ground-gates` builds the home chunks in the worker and walks out
     14 m from every column of the pad's four sides: steepest step under STEP_UP, the pad's edge a kerb under half a
     metre, no tree within 6 m, every blade on the ground within 0.2 m. Mutation-proven: no grade, a pad-only grade,
     no tree exclusion and no neighbour check each go red there, and a 2x2 blade check goes red in
     `smooth-ground-worker-gates`. Pins re-taken with the reason in each file: the origin's height (51.5, still
     seed-blind), (17, -9) eased toward the forge's terrace, chunk (0, 0)'s cube digest; the highland swell's probe moved
     to (40, 0), outside the grade. Left to First Night: a J1 seed 2 take, and marchStep's count of progress.

D+2. **The boot ceiling takes the grade's 517 B** (`scripts/ci/bundle-budget.mjs`). The main thread's climate sampler
     reads columns through computeHeight, so it carries hearthGrade and the outpost's squares (homeAnchor.js,
     hubLayout.js) as the worker does, or the ground the player walks and the ground the far field and footsteps read
     would disagree near the Hearth. Measured: main 670,113 B, this branch 670,630 B; the ceiling becomes 670,668,
     keeping main's 38 B.

D+3. **stuck-in-rock-gates stands its wall cases on a wall a player built** (`tests/gates/stuck-in-rock-gates.test.jsx`).
     Its scan for open ground beside a wall 3 m high round the spawn found only the watchtower terrace's cut and the
     apron's steps, the defects item D+1 removes; the wall is now stone two blocks thick and four high at x 24 and 25,
     z -12 to -4, loaded as modifications, and the landing case inside chunk 1_1 picks the first column whose eight
     neighbours stand level (its fixed (20.5, 20.5) now stands on eased ground with a lower neighbour). All 25 pass.
     Reflection: the gate's setup had pinned two terrain defects for months, and only removing them showed it; the
     process fix is gates-and-probes.md 0c (a setup that hunts the world for a hazard builds it when the world has
     none) and game-code.md's rule that ground round a placed thing is shaped in the height field, not raised as cells.
     CI's knip then caught HEARTH_CLEAR as a second name for HEARTH_APRON; it is its own 6 now. I had run lint and the units but not knip, which prepare's
     build check skips; that fix is row REVIEW:world-hearth:prepare-knip, since #146 is changing land.mjs now.

D+4. **The pad and the terraces are stone five cells deep, whatever the land held** (`world/homeAnchor.js`
     PLINTH_DEPTH). With the land eased to the pad's top, its smooth surface lay inside the pad's two cells of stone,
     and a column walked down from the sky met the stone's top, then its bottom face (the cube mesher draws one where a
     cube meets natural ground), and no ground under it: the pad read as a slab over the next cave, and every
     spawnMob on a ring round a player on the pad was refused (CI e2e world-hitstop on b40c0910, both tests, three
     tries each). Five cells is past a spawn's four-cell solid probe (game/mobFloor.js SPAWN_SOLID_DEPTH), written as a
     literal because importing the floor module put a ninth chunk into the boot set. hearth-ground-gates reads every
     column of the pad and the terraces with the floor walk the game runs and every inner column as a spawn would;
     chunk (0, 0)'s cube digest is retaken. Reflection: my offline gate read the drawn surface from above and never
     walked a column down, the way the game's probes do; the step that was missing is "read new ground with the
     game's own probes", now in the gate.
