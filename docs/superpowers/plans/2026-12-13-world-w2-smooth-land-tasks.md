# Tasks: World W2, smooth land

Brief: `2026-12-13-world-w2-smooth-land-brief.md`. Each unit: extend the gate first and see it red, then build.
ROOT is the repo root; APP is `frontend/` (run npm and tests there).

## U1. The smooth mesher, pure (`src/world/smoothMesher.js`)

Gate first: `tests/gates/smooth-mesher-gates.test.js`, red with the module absent.
1. On an unedited column field (synthetic heights), every vertical line through the chunk meets the surface once, at
   `H` within 0.05.
2. Every triangle winds CCW from outside: its geometric normal points from solid to air (sample s along it).
3. Watertight inside the chunk: every interior edge is shared by exactly two triangles.
4. A cell removed (dug) under the surface makes a hollow: the surface over that cell drops below the old `H`.
5. A cube cell is air to the ground: the ground under a trunk keeps its own height (the foot is U2's, in the cube mesher).
6. Two neighbouring chunks meshed with their aprons put identical vertices on the shared face (no crack).
7. Output arrays are exact-length copies (transferable), and `color.b` is 1 on every vertex.
Then: `scripts/bench/mesher-bench.mjs` gains a smooth case; record ms per chunk in the PR.

## U2. The worker meshes both (behind `?ground=smooth`)

Gate first: a worker test (the stand-in `self` harness of `world-seed-gates`) that a chunk posted with the switch on
carries smooth vertices and no cube face on natural ground, and with it off is byte-identical to today
(`mesher-output-pin-gates`).
1. Keep the terrain pass's bytes per chunk; derive the smooth mask; pass both meshers their cells. A cube standing on
   smooth ground has its side faces carried one cell down (its foot), with a gate that no cube stands on a gap.
2. Apron from the neighbour's blocks when built, else from `columnSurface`.
3. A natural edit at a chunk edge re-meshes the neighbour too.

## U3. The look: triplanar on smooth vertices (GLSL and node twin)

Gate first: a material test that a vertex with `color.b` 1 reads the top layer on a flat floor and the side layer on a
wall, in both materials. Leave the textures to the graphics lane; say so in its decisions.d.

## U4. Everything that read the cube surface

Grass blade heights, the far field's lift, mining and placing at a smooth hit (the cell is the one behind the hit
along its normal), mob floor probes. Each with a driven test.

## U5. Eye frames and the default

Real-GPU lookbook frames from the start, a range and a dug pit; the e2e suite green with the switch on; then the
switch flips to default and the row closes on a DECISIONS item.
