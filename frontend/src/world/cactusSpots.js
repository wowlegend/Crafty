// The desert's saguaros. A cactus is a column of cactus cells in the chunk's blocks, which is what a player bumps into,
// digs and picks up; it is drawn as a model (render/coverModels.js), so its cells leave the blocks the mesher draws and
// go to the collider's own shape, as a standing tree's do (world/treeSpots.js). Dig one cell and the cactus is as tall as
// what still stands under the cut; anything left over it draws as cells.
import { voxelIndex } from './chunkLayout.js';

const CACTUS = 8;

/** A cactus as generation planted it: chunk-local x and z, the y of its lowest cell, and how many cells it was given. */
export const cactusRecord = (x, y, z, cells) => ({ x, y, z, cells });

/**
 * The cacti standing in `blocks`, with their heights now. Their cells move from `drawn` (a copy the caller may change)
 * into `shape`; both are made here when null and there is a cactus to move.
 */
export function standingCacti(blocks, records, drawn, shape) {
  const spots = [];
  for (const r of records ?? []) {
    let cells = 0;
    while (cells < r.cells && blocks[voxelIndex(r.x, r.y + cells, r.z)] === CACTUS) cells++;
    if (cells === 0) continue;
    if (drawn === blocks) drawn = blocks.slice();
    shape ??= new Uint8Array(blocks.length);
    for (let c = 0; c < cells; c++) {
      const i = voxelIndex(r.x, r.y + c, r.z);
      drawn[i] = 0;
      shape[i] = CACTUS;
    }
    spots.push({ x: r.x, z: r.z, cells });
  }
  return { spots, drawn, shape };
}
