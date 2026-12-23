// The standing trees of every drawn chunk, as the terrain worker sent them (world/treeSpots.js): world/Terrain.jsx sets a
// chunk's while its mesh is drawn, and the tree field (render/trees/forest.js, loaded later) places them. Kept apart from
// the field so the boot code holds a Map and a counter, not the forest.
export function createLoadedTrees() {
  const chunks = new Map<string, Float32Array>();
  return {
    chunks,
    version: 0,
    set(key: string, trees: Float32Array) {
      chunks.set(key, trees);
      this.version += 1;
    },
    delete(key: string) {
      if (chunks.delete(key)) this.version += 1;
    },
  };
}

export const loadedTrees = createLoadedTrees();
