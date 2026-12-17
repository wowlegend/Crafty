// The standing trees of every drawn chunk, as the terrain worker sent them (world/treeSpots.js): world/Terrain.jsx sets a
// chunk's while its mesh is drawn, and the tree field (render/TreeField.jsx, loaded later) places them. Kept apart from
// the field so the boot code holds a Map and a counter, not the field's matrices.
export function createLoadedTrees() {
  const chunks = new Map();
  return {
    chunks,
    version: 0,
    set(key, trees) {
      chunks.set(key, trees);
      this.version += 1;
    },
    delete(key) {
      if (chunks.delete(key)) this.version += 1;
    },
  };
}

export const loadedTrees = createLoadedTrees();
