---
paths:
  - "frontend/src/world/mesher.ts"
  - "frontend/src/world/smooth*"
  - "frontend/src/world/terrain*.[jt]s"
  - "frontend/src/world/Terrain.tsx"
  - "frontend/src/world/vertexAO.ts"
---
# The land's mesh: smooth ground, and the cubes in it

Natural ground is one smooth surface (`smoothMesher.ts`), about 98% of the land's triangles. `mesher.ts` draws what is
still a cube (placed blocks, the Hearth, dungeon walls, cactus) and the trees' colliders. `smoothChunk.ts` joins the two
into one geometry. `?ground=cubes` draws every cell as a cube.

- **The mesh is also the collider** (`Terrain.tsx`). Moving a vertex moves what players and mobs stand on: run the
  `smooth-ground-*`, `cell-solid-smooth` and `hearth-ground` gates.
- **A height or a hit on smooth ground is not a cell.** The surface runs up to half a cell either side of a block's top.
  Ask `smoothHitCell` or `groundCellUnder` (`smoothHit.ts`), never `floor(y)` (`smooth-ground-physics-gates`).
- **Change the look in both materials:** `terrainNodeMaterial.ts` for WebGPU, `terrainMaterial.ts` for the rest. Shared
  constants carry over; a term changed in one file alone passes every test.
- **A stamp of a block the rock is made of must clear its cells in `terrainPass`,** as `stampStructures` does, or its walls
  count as ground and are rounded off (`smooth-ground-worker-gates`, the dungeon case).
- **A tree stands whole or is down** (`treeCut.ts`). What grew is settled from the edits after every one (`fell`, `settleGrown` in the
  worker): one cell gone from a trunk fells all of it and leaves a stump, whoever took it, so no edit can leave part of a tree
  in the air and one edit is all a save holds. Never draw a tree's cells as cubes.
- **A chunk's surface reads two cells into its neighbours** (`APRON`). An edit that near a border re-meshes the neighbour
  too (`seamNeighbours`), and a wider reach needs a wider `APRON`, or the seam cracks (`smooth-ground-worker-gates`).
- **Cube faces:** +Y and -Y wind in different orders, and on side faces `v` climbs with world Y, so X faces need their own
  UV branch. Test with a footprint that is not square: on a square quad a swapped UV looks right (`mesher-geometry-gates`).
- **No mesher emits water** (`Ocean.tsx` draws it), and the land shaders have no guard for it.
- **An output change made on purpose re-pins the digests** in `smooth-ground-worker-gates`, in the same commit. For a speed-up
  the ones `scripts/bench/mesher-bench.mjs` prints must not move; it times it too.
- **The cube mesher's mask clears itself:** each slice's faces come from occupancy bits and the greedy pass zeroes every cell
  it consumes, so there is no `fill`. Meshing chunk B after A and C must equal meshing B alone (`mesher-geometry-gates`).
- **Cave triangles come last in the index** (`surfaceIndexCount`), and `sections` says which 16 m sections join through air
  (`caveCull.ts`), so the drawing can leave out caves nobody can see.
