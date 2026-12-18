## 2026-12-18 (temporal upscaling on the WebGPU chain) — [LOOP]

D+1. **Where WebGPU itself draws, three r187's TAAU replaces TRAA, and the canvas draws up to 1.5 times sharper than
the world is shaded** (frontend/src/render/nodePostFx.jsx applyRenderScale, frontend/src/render/pixelBudget.js
upscaledDpr and renderScaleFor, frontend/src/GameScene.jsx). The pixel budget (item a of the steady-cool plan) set the
canvas's ratio to what a tier can shade, so a Retina laptop at high drew 1.47 where its screen shows 2. Now the world,
its ambient-lit frame and the ambient pass are drawn at the budget's pixels and TAAU, one pass that anti-aliases and
upscales from jittered history, rebuilds them at a canvas up to UPSCALE (1.5, FSR's "Quality" ratio) times the budget
dpr, never past the screen's own ratio or 2. The shaded pixels are what the budget dpr drew on every reference screen
and tier (pixel-budget-gates); only the passes after the resolve (bloom, grade, tone mapping, the sun's shafts at half
size) run at the canvas's size. The WebGL renderer and three's WebGL 2 backend keep the budget dpr and no upscaler: a
chain without TAAU stays whole. Frame cost on a real GPU is open as `REVIEW:webgpu:taau-frame-cost`. Reflection: the
upscaler was already in the pinned three, two releases old; before building a render feature, list what the pinned
engine's examples ship (`ls node_modules/three/examples/jsm/tsl/display`), as this one began.

## 2026-12-18 (the meadow: GPU grass) — [LOOP]

D+2. **The grass is a meadow of GPU clumps on every grass column, and OptimizedGrassSystem is gone**
(frontend/src/world/meadow.js, frontend/src/render/Meadow.jsx, meadowMaterial.js and meadowNodeMaterial.js,
meadowShape.js; plan docs/superpowers/plans/2026-12-18-meadow-tasks.md). The old grass drew at most 50 tufts a chunk on
column corners, left whole rows bare and floated blades over steps (OI-70, MASTERPIECE:one-material-grammar/b). Now the
terrain worker gives each grass column 12 three-blade clumps, stored layer by layer and spread by an R2 sequence, each
standing on the chunk's own smooth mesh (or its cube top); a clump beside an edit, whose ground the worker cannot know,
keeps its slot but never grows. Each chunk draws one instanced mesh, and a driver draws fewer layers with distance by
tier (low 2 layers to 12 m, med 4 to 20, high 12 to 64, each inside the tier's view distance), so the near ground
reads as a thick meadow and far ground thins to nothing, with no pop: a clump shrinks away as its layer leaves the
drawn share. The vertex stage turns, sways in rolling gusts and bends the clumps around the player and mobs, under both
renderers (a Lambert patch and its TSL twin). Clumps receive shadows and cast none: thousands of small casters cost
more than they show. Reflection: the first cut of the clump's ground lookup put a smooth chunk's build at 2.36 times
a cube chunk's, and the existing smooth-mesh-cost gate caught it before any review did; solving each triangle once in
half-metre buckets brought it back to 1.66 to 1.76. A per-chunk lookup inside the worker gets measured in the same
call as the build it joins, so the next lane runs that gate first, not last.
A second miss: the first rows (low 5 layers to 32 m, med 8 to 48) drew up to 800k vertices a frame where the old grass
drew about 15k, and med is the boot tier of nearly every desktop (Chrome reports at most 8 GB of memory), so low now
draws 2 layers to 12 m and med 4 to 20, a GPU that keeps up climbs to high's 12 layers to 64 m, and meadow-gates holds
low's and med's worst frames under 60k and 160k vertices. Sub-chunk draws would take about a quarter off any row
(REVIEW:meadow:chunk-far-corners). The cut was made for a wrong reason first: the lantern beat (j) ran 1.7 min here
against 51 s on main, and I blamed the grass. It was the runner. The beat's laps now count frames, and a DEV hook,
showMeadow, hides the grass in place: at the lantern stand CI drew 3 frames a second with the grass, 3 without it, and
the same beat took 1.0 to 1.7 min on five runs of branches without the meadow (REVIEW:ci:shard-headroom). Reflection:
compare a timing against main's spread over several runs, never its fastest one, and weigh a suspect by switching it off
on the same page before cutting it; the cut rows stand on their vertex counts, not on that beat.
Merged with main's eased Hearth ground, hearth-ground-gates' blade case moved to the clumps and found one 47 m under
the ground: within half a cell of a chunk's edge the chunk's own surface stops short and the highest smooth triangle
left is a cave's. A mesh height over a metre under the blended column centres now yields to the blend
(terrain.worker.js CAVE_UNDER). Reflection: a merge that deletes a gate's subject re-points the gate at the new one in
the same commit, and the re-pointed gate is run before the merge is called done; this one caught a bug the meadow's own
gates read past, because they sampled clumps away from chunk edges.

## 2026-12-18 (KTX2 textures dropped from the graphics path) — [LOOP]

D+3. **KTX2 texture compression leaves the graphics path: Crafty ships no image textures to compress.** The
2026-12-17 research order (WebGPU, upscaling, shadows and light, GPU grass, KTX2) assumed textured assets. A count on
HEAD finds none in the game: the 23 Blender models (frontend/src/render/models/*.glb) hold geometry and vertex colour
with zero embedded images, the ground's layers are painted at startup (world/proceduralTextures.js), and the only
image files are the title showcase and the site's icons. So the next visual step is the sun's shadows and light, not a
texture codec. Reflection: a research order written from the engine's feature list missed what the game's own assets
are; before scheduling an asset-pipeline step, list the shipped assets by kind (one script over `src/**/*.glb` for
`images`, `find` for image files) and schedule only what that list asks for.
