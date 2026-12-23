// The ground cover of every drawn chunk, as the terrain worker sent it (world/coverTile.js, world/coverProps.js):
// world/Terrain.jsx sets a chunk's while its mesh is drawn, and render/GroundCover.jsx, loaded later, draws it. Kept
// apart from the drawing so the boot code holds a Map and a counter.
export const loadedCover = {
  chunks: new Map(),
  version: 0,
  set(key, cover) {
    this.chunks.set(key, cover);
    this.version += 1;
  },
  delete(key) {
    if (this.chunks.delete(key)) this.version += 1;
  },
};
