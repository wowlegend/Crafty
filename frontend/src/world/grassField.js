// Each column's top block, for the meadow (world/meadow.js): the terrain worker scans a chunk's columns into flat
// `topCodes`/`topYs` arrays, and a column whose top is GRASS_CODE grows clumps. Pure; the worker owns the chunk indexing.
export const GRASS_CODE = 1;

/**
 * Scan every column's TOP block (highest non-air) out of a chunk's flat block array.
 *
 * EXTRACTED 2026-09-22. This loop was written out twice in `terrain.worker.js` — once on the build path
 * and once on the update_block path — and the second copy carried a comment saying "a shared
 * computeGrassTops helper is the upgrade path". Two copies is how the update path once lost `grassTops`
 * entirely, so editing ANY block killed that chunk's wind-grass. The worker keeps the chunk indexing;
 * this takes it as a function so the helper stays pure and node-testable.
 *
 * @param {Uint8Array} blocks flat chunk block array
 * @param {(x:number,y:number,z:number)=>number} index the chunk's own flat-index function
 * @param {number} size chunk width/depth
 * @param {number} height chunk height
 */
export function columnTops(blocks, index, size, height) {
  const topCodes = new Uint8Array(size * size);
  const topYs = new Int16Array(size * size);
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      for (let y = height - 1; y >= 0; y--) {
        const b = blocks[index(x, y, z)];
        if (b !== 0) { topCodes[x + z * size] = b; topYs[x + z * size] = y; break; }
      }
    }
  }
  return { topCodes, topYs };
}
