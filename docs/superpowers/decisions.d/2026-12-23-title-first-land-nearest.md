# The title first, then the land under your feet

Kevin, 2026-12-23: "go all out ... get crafty shipped 100x better and faster, across everything".

**The title waits for its own code only.** The page's entry imported the whole game, so about 1.4 MB (brotli) had to
arrive, parse and run before the first word drew. The scene is now a lazy chunk (`src/ui/lazyScene.js`): the title needs
about 240 KB, and index.html asks for three, Rapier and the scene beside it at low priority, so the world starts no later.
The renderer choice (up to 1.5 s waiting for a graphics adapter) holds the scene alone. `bundle-budget.mjs` reads both
sets and says when a static import puts the libraries back in front of the title.

**The worker paces the land, not a clock** (`src/world/chunkStreamer.js`). Two chunks were asked for every 150 ms, row by
row from the far corner, so the high tier's square took 6 s for a worker that builds it in about 1, and the chunk under
the player came on the 21st tick. Now three are always asked for, nearest first with a lean toward the heading, a load
streams round the save at once instead of round the origin first, and the world counts as built when all the ground a
body will stand on is in, not when chunk 0,0 is.

**In play a new chunk lands one a frame**, more when the page draws slower than the worker builds. An edit's re-mesh is
never held.

**`perf.yml` measures it on a real GPU** (`scripts/perf/play-perf.mjs`): this commit and the 23 December build on one
machine, load, walk, night and new land.

Given up: the whole game no longer sits in one preload, so a page whose scene fails to download shows a title whose
world never comes until a reload; the error boundary says so.
