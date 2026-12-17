# Brief: World W2, smooth land (2026-12-13)

**Rows:** `LANE:world-w2`, led by `REVIEW:world-w1:smooth-land` (DECISIONS 2026-12-13 item 632 of World W1).
**Kevin's words:** asked to pick blocky land with mountains or smooth land, he chose "Smooth land": smooth, Zelda-like
ground he can still dig and shape, with blocks only for what players build. **Tasks:** `2026-12-13-world-w2-smooth-land-tasks.md`.

## What a player sees

Hills, ranges and valleys are continuous slopes, not stairs. A pick still takes out a cell, which leaves a rounded
hollow; a placed block is a crisp cube that sits flush on the ground. Trees, the Hearth, the hub, dungeons and every
player build stay blocks. Walking is on the smooth surface (its trimesh is the collider), so no step-up is needed on a
natural slope.

## How

- **Data stays voxels.** The worker keeps `blocks` (one byte a cell) as the truth for mining, placing, saves, drops and
  ores. Nothing about a save changes.
- **Which cells are smooth.** A cell is smooth when it holds natural ground (the terrain pass's own block, untouched by
  foliage, stamps, dungeons or edits). The worker keeps the terrain pass's bytes per chunk to tell.
- **The field.** Every cell has a value s, solid > 0. Smooth solid is +0.5, anything else -0.5, except at a column's
  natural top, where the top cell and the one above take `H - (y + 0.5)` with `H = baseHeight + 0.5`: the surface
  passes through H exactly, so the ground follows the continuous height, not its floor. (As built in U1: every cell of
  an unedited column takes `H - (y + 0.5)`, clamped to ±1, so crossings across a slope land on the ground too.) Cubes
  are air to the ground; the cube mesher sinks a cube's sides one cell into the ground where it stands on smooth
  ground, so a trunk or a placed block never stands on a gap. (U1 first pinned H under a cube; a pin moves only the
  one column, and the four cells around the cube's foot average it away, so it lifted the ground 0.1 of 0.4.)
- **The mesh.** Naive surface nets over s (one vertex per cell corner group with a sign change, at the mean of its edge
  crossings), with an apron of one cell read from the neighbour chunk or, if it is not built, from the height
  function. Cubes are greedy-meshed as now, minus every smooth cell. One geometry per chunk; `color.b` = 1 marks a
  smooth vertex.
- **The look.** Smooth vertices sample the texture array triplanar (top layer from Y, side layer from X and Z), in the
  GLSL material and its node twin. The texture work itself is the graphics lane's; this lane only routes the layers.
- **Behind a switch first.** `?ground=smooth` until real-GPU eye frames and the e2e suite agree, then default.

## What it must not break

The mesher's winding and UV invariants for cubes (`voxel-mesher.md`), the water invariant (no water faces), the
collider handshake for placed cells, mining and placing on any surface, the far field's heights (it must lift by the
same half cell), the grass blades' height, and frame cost: the smooth pass must mesh a chunk in the same budget as
greedy (`scripts/bench/mesher-bench.mjs`).
