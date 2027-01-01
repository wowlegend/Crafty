---
paths:
  - "frontend/src/world/*mesh*"
  - "frontend/src/world/*Mesh*"
  - "frontend/src/world/smooth*"
  - "frontend/src/world/terrain*"
  - "frontend/src/world/Terrain.tsx"
  - "frontend/src/world/relief*"
  - "frontend/src/world/ground*"
  - "frontend/src/world/tree*"
  - "frontend/src/world/heightAt.ts"
  - "frontend/src/world/settleLand.ts"
  - "frontend/src/world/sentChunks.ts"
---
# The land's mesh: smooth ground, and the cubes in it

Natural ground is one smooth surface (`smoothMesher.ts`), nearly all of the land's triangles. `mesher.ts` draws what is still a cube (placed
blocks, the Hearth, dungeon walls). `smoothChunk.ts` joins the two into one geometry. `?ground=cubes` draws every cell as a cube. The header of each
file says how it works, and `tests/world/` holds its shape; these are what reaches past one file.

- **The mesh is also the collider** (`Terrain.tsx`). Moving a vertex moves what players and mobs stand on. The exception is a cliff: `relief.ts` cuts
  what is drawn, inward only, and the steep triangles under it stay as they are.
- **What both chunks of a seam do not know opens a slit between them.** A surface reads two cells into its neighbours (`APRON`): a wider reach needs a
  wider `APRON`, and an edit that near re-meshes the neighbour too (`seamNeighbours`).
- **A height or a hit on smooth ground is not a cell.** The surface runs up to half a cell either side of a block's top.
  Ask `smoothHitCell` or `groundCellUnder` (`smoothHit.ts`), never `floor(y)`.
- **The look** (`terrainNodeMaterial.ts`, `groundLook.ts`) has no room for another picture: we ask the card for WebGPU's least, 16 pictures and 16
  varyings a stage, and no test counts the near land's. A new surface is a layer of the arrays in `groundLook.ts`; what is not needed at every point is
  read in the vertex stage.
- **Raising, lowering or hollowing the land moves the ground under every saved world.** A save holds only the player's edits, as absolute cells,
  and all else is made again, so what people built is buried or left in the air. What needs new ground asks the save's edits first, and the save
  remembers the answer (`savedLand` in `settleLand.ts`); then play `tests/saves`.
- **A stamp of a block the rock is made of must clear its cells in `terrainPass`,** as `stampStructures` does, or its walls are rounded off as ground.
- **A tree stands whole or is down** (`treeCut.ts`): a cut trunk fells all of it and leaves a stump, whoever took it, so one edit is all a save
  holds. Never draw a tree's cells as cubes.
- **Of what grows, only a trunk stops a hero**, as thick as it is drawn: no leaf, no sapling, no bush. Whatever you place that is solid, run into it
  and past it: nothing may hold a hero who presses on for a second.
- **The order of the index means something:** surface, caves, solids that are not drawn, glass (`landMesh.ts`), so that the drawing can leave parts out.
- **No mesher emits water** (`render/WaterSurface.tsx` draws it), and the land shaders have no guard for it.
