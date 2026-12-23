# Nothing to show costs nothing

Kevin, 2026-12-23: "go all out ... get crafty shipped 100x better and faster, across everything". On a real GPU the main
thread is what a frame waits for, and most of it was three walking the scene and preparing draws.

**A pool with nothing alive is not in the frame.** The weather, sparks, element zones, hurled blocks, thinned-out
meadow chunks and tree kinds out of sight are hidden: no walk, no matrices, no upload, no draw. Hiding a pool from the
start would build its shader at its first burst, in a fight, so each stays in the frame with zero instances for its first
8 drawn frames in a built world, and again after a tier step (`src/render/warmUp.js`).

**A broken block's cubes are Rapier bodies only while they live** (`src/world/debrisPool.js`). The 200 standing bodies
were 403 scene objects and a pose copied per body before every physics step. A pool of disabled bodies was the
alternative: @react-three/rapier copies those too.

**What never moves is placed once** (`src/render/Static.jsx`). three r187 visits every child whatever
`matrixWorldAutoUpdate` says, so the helper replaces `updateMatrixWorld` on the subtree's root. Anything that mounts under
it later by its own state needs its own `<Static>`.

**A uniform every draw shares goes in `renderGroup`.** three's default group is sent once per draw. The meadow's three
were; the terrain's constant tables still are.

Given up: an occluded sound's muffling is read ten times a second, not every frame. Its 80 ms glide hides the step.

Counted on software WebGPU, high tier, about 90 chunks: by day 1,260 visible objects became 817 and 1,374 matrices built a
walk became 715. The meadow's per-draw array uploads went from 27 a frame to 1 and its object blocks fell by about one a
chunk drawn, so commit ac4be302's "300 object blocks" is too high. Mobs are now the most objects at night (about 670 of
1,345).
