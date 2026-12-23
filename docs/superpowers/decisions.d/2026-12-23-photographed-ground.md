# The ground wears photographs (2026-12-23)

- WebGPU only: `world/groundLook.ts` lays 13 CC0 surfaces (two 512 px texture arrays, 3.4 MB, fetched with the first frame) over
  the smooth land and the plain blocks. The WebGL fallback keeps its painted tiles.
- What a column is made of is blended in the terrain worker (`coverTile.js` `mat`, `wild`) and read per vertex, so biome edges are
  metres wide and fray by noise; the block id decides only where the ground was dug.
- The near turf fades to the far map's own colour before the loaded chunks end. Change a ground colour in one place: `SURFACE` in
  `groundLook.ts` for sand, rock and earth, `farPalette.js` for what a biome's turf is from afar.
- A fragment stage has 16 textures and 16 varyings at most. The land is near both, which is why the shore, the hills' shadow and
  the cover map are read in the vertex stage.
- Trails (`world/trails.ts`) run from the Hearth to the nearest standing stones.
