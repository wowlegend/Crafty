// chunkLayout.ts: a chunk's size and how its blocks lie in their array. Whatever turns a chunk's coordinate into a world one, or a voxel into
// an array slot, reads this file.

/** Blocks per chunk side. */
export const CHUNK_SIZE = 16;
/** Blocks per chunk column, y = 0 .. CHUNK_HEIGHT - 1. */
export const CHUNK_HEIGHT = 256;
/** Voxels in one horizontal layer of a chunk. */
export const CHUNK_AREA = CHUNK_SIZE * CHUNK_SIZE;
/** Voxels in a chunk — the length of its block array. */
export const CHUNK_VOLUME = CHUNK_AREA * CHUNK_HEIGHT;

/** The slot of chunk-local voxel (lx, y, lz) in a chunk's block array: x fastest, then z, then y. */
export function voxelIndex(lx: number, y: number, lz: number) {
  return lx + lz * CHUNK_SIZE + y * CHUNK_AREA;
}

/** The slot of chunk-local column (lx, lz) in a per-column array (the biome ids): x fastest, then z. */
export function columnIndex(lx: number, lz: number) {
  return lx + lz * CHUNK_SIZE;
}

/** The chunk a world coordinate falls in. */
export function chunkOf(v: number) {
  return Math.floor(v / CHUNK_SIZE);
}

/** Whether an edit would open the world's last layer: there is only a fall under it, so nothing takes it, whoever asks. */
export const opensFloor = (index: number, blockType: number) => blockType === 0 && index < CHUNK_AREA;
