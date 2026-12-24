// carve.ts: a chunk's share of the caves (world/caves/where.ts): their air taken out of the rock and their ore put in the walls.
import { CHUNK_AREA, CHUNK_SIZE } from '../chunkLayout.ts';
import { insideOf } from './shape.ts';
import type { Cave } from './where.ts';
import { ORE_ID, oreHere } from './ore.ts';

/** How far into the rock round a cave no other hollow is left: a wall is whole, and the way in is by the mouth. */
export const SHELL = 3;
const STONE = 3, WATER = 9;

/** How far in a cave's air each cell of a chunk is (shape.ts insideOf), from layer y0 up to y1. The smooth ground is drawn by it. */
export interface Hollowed { y0: number; y1: number; inside: Float32Array; /** Its ore, as cells of the chunk. */ ore: number[] }

/** Carves `caves` out of a chunk; answers null where none of them reaches it. `topY` is each column's natural top cell. */
export function carveCaves(blocks: Uint8Array, cx: number, cz: number, caves: readonly Cave[], topY: ArrayLike<number>): Hollowed | null {
  const x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE;
  if (caves.length === 0) return null;
  const y0 = Math.max(1, Math.floor(Math.min(...caves.map((c) => c.y0)))), y1 = Math.ceil(Math.max(...caves.map((c) => c.y1)));
  const inside = new Float32Array((y1 - y0) * CHUNK_AREA).fill(-9);
  const ores: number[] = [];
  let any = false;
  for (const cave of caves) {
    const ax = Math.max(0, Math.floor(cave.x0 - x0)), bx = Math.min(CHUNK_SIZE, Math.ceil(cave.x1 - x0));
    const az = Math.max(0, Math.floor(cave.z0 - z0)), bz = Math.min(CHUNK_SIZE, Math.ceil(cave.z1 - z0));
    for (let z = az; z < bz; z++) for (let x = ax; x < bx; x++) {
      const c = z * CHUNK_SIZE + x, top = topY[c];
      for (let y = Math.max(y0, Math.floor(cave.y0)); y < Math.min(y1, cave.y1); y++) {
        const d = insideOf(cave, x0 + x + 0.5, y + 0.5, z0 + z + 0.5);
        if (d <= -9) continue;
        any = true;
        const at = (y - y0) * CHUNK_AREA + c, i = y * CHUNK_AREA + c;
        if (d > inside[at]) inside[at] = d;
        if (y > top) continue;
        if (d >= 0) blocks[i] = 0;
        else if (d > -SHELL) {
          if (blocks[i] === 0) blocks[i] = STONE;
          if (d > -1.4 && blocks[i] !== WATER) { const ore = oreHere(cave.veins, x0 + x + 0.5, y + 0.5, z0 + z + 0.5); if (ore) { blocks[i] = ORE_ID[ore]; ores.push(i); } }
        }
      }
    }
  }
  return any ? { y0, y1, inside, ore: ores } : null;
}
