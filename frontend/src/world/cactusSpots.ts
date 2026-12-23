// The desert's saguaros. A cactus is a column of cactus cells in the chunk's blocks, which is what a player bumps into,
// digs and picks up; it is drawn as a model (render/coverModels.ts), so its cells leave the blocks the mesher draws and
// go to the collider's own shape, as a standing tree's do (world/treeSpots.ts). Dig one cell and the cactus is as tall as
// what still stands under the cut; anything left over it draws as cells.
import { voxelIndex } from './chunkLayout.ts';

const CACTUS = 8;

/** A cactus as generation planted it: chunk-local x and z, the y of its lowest cell, and how many cells it was given. */
export type CactusRecord = ReturnType<typeof cactusRecord>;
export const cactusRecord = (x: number, y: number, z: number, cells: number) => ({ x, y, z, cells });

/** A cactus as it stands now: its column, and how many cells of it are left. */
export type CactusSpot = Omit<CactusRecord, 'y'>;

/**
 * The cacti standing in `blocks`, with their heights now. Their cells move from `drawn` (a copy the caller may change)
 * into `shape`; both are made here when null and there is a cactus to move.
 */
export function standingCacti(blocks: Uint8Array, records: readonly CactusRecord[] | null | undefined, drawn: Uint8Array, shape: Uint8Array | null) {
  const spots: CactusSpot[] = [];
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

/** A cactus cut anywhere ends there: the cells over the first that is gone leave `blocks`, but for what a player has put there. Answers their heights. */
export function settleCactus(blocks: Uint8Array, rec: CactusRecord, edits: ReadonlyMap<number, number> | null | undefined) {
  const out: number[] = [];
  let cut = !!edits && edits.get(voxelIndex(rec.x, rec.y - 1, rec.z)) === 0;
  for (let c = 0; c < rec.cells; c++) {
    const i = voxelIndex(rec.x, rec.y + c, rec.z);
    if (blocks[i] !== CACTUS || edits?.has(i)) cut = true;
    else if (cut) { blocks[i] = 0; out.push(rec.y + c); }
  }
  return out;
}
