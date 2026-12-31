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
- **A cliff is drawn as `relief.ts` cuts it** out of the chunk's steep triangles, which stay as they are in the mesh and in the collider. It is cut inward only:
  stone that stood out of the surface would swallow hands, falling water and the eye. Against a block and under a trunk it is not cut (`reliefRests.ts`).
  How far a corner is cut may hang only on what both chunks of a seam know, or a slit opens between them; and the cliffs are part of a chunk's shape
  (`sentChunks.ts`), so what cuts them anew sends the chunk whole (`cliffs.test.ts`).
- **A height or a hit on smooth ground is not a cell.** The surface runs up to half a cell either side of a block's top.
  Ask `smoothHitCell` or `groundCellUnder` (`smoothHit.ts`), never `floor(y)` (`smooth-ground-physics-gates`).
- **The look** is `terrainNodeMaterial.ts` and what it lays over the ground, `groundLook.ts`. It has no room for another picture: we ask the
  card for no more than WebGPU's least, 16 pictures and 16 varyings a stage. So a new surface is a layer of the arrays in `groundLook.ts`, and what
  is not needed at every point is read in the vertex stage.
- **Raising, lowering or hollowing the land moves the ground under every saved world.** A save holds only the player's edits, as absolute cells,
  and all else is made again, so what people built is buried or left in the air. What needs new ground asks the save's edits first, and the save
  remembers the answer (`savedLand` in `settleLand.ts`); then play `tests/saves`.
- **A stamp of a block the rock is made of must clear its cells in `terrainPass`,** as `stampStructures` does, or its walls
  count as ground and are rounded off (`smooth-ground-worker-gates`, the dungeon case).
- **A tree stands whole or is down** (`treeCut.ts`). What grew is settled from the edits after every one (`fell`, `settleGrown` in the
  worker): one cell gone from a trunk fells all of it and leaves a stump, whoever took it, so no edit can leave part of a tree
  in the air and one edit is all a save holds. Never draw a tree's cells as cubes.
- **Of what grows, only a trunk stops a hero**, as thick as it is drawn (`trunkRadius`, `withTrunks` in `treeSpots.ts`): no leaf, no sapling, no bush. Whatever
  you plant that is solid, run into it and past it: nothing may hold a hero who presses on for a second.
- **A chunk's surface reads two cells into its neighbours** (`APRON`). An edit that near a border re-meshes the neighbour
  too (`seamNeighbours`), and a wider reach needs a wider `APRON`, or the seam cracks (`smooth-ground-worker-gates`).
- **Cube faces:** +Y and -Y wind in different orders, and on side faces `v` climbs with world Y, so X faces need their own
  UV branch. Test with a footprint that is not square: on a square quad a swapped UV looks right (`tests/world/mesher.test.js`).
- **No mesher emits water** (`render/WaterSurface.tsx` draws it), and the land shaders have no guard for it.
- **For a speed-up,** `scripts/bench/mesher-bench.mjs` times the mesher against another version of it and says whether they make the same.
- **The cube mesher's mask clears itself:** each slice's faces come from occupancy bits and the greedy pass zeroes every cell
  it consumes, so there is no `fill`. Meshing chunk B after A and C must equal meshing B alone (`tests/world/mesher.test.js`).
- **Cave triangles come last in the index** (`surfaceIndexCount`, `caveCull.ts`), so the drawing can leave out caves nobody can see.
