// The standing trees of every drawn chunk, as the terrain worker sent them: Terrain.tsx sets a chunk's while its mesh is drawn, and the tree field,
// loaded later, places them. Kept apart so that the boot holds a Map and a counter, not the forest.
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
