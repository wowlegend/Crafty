// carve.ts: a chunk's share of the caves (world/caves/where.ts): their air taken out of the rock and their ore put in the walls.
import { CHUNK_AREA, CHUNK_SIZE } from '../chunkLayout.ts';
import { insideOf } from './shape.ts';
import type { Cave } from './where.ts';
import { ORE_ID, RICH, cellHash, oreHere, type Ore, type Vein } from './ore.ts';

/** The caves shut in under the land have a vein on a wall here and there: one place looked at in each block of the world this big, and the share of them that bear. */
const POCKET_M = 18, POCKET_HIGH = 9, BEARS = 0.75;
/** What a pocket is of by how deep it lies under the ground, metres: the first whose depth it reaches, by a roll. */
function pocketOre(depth: number, roll: number): Ore {
  if (depth > 34 && roll < 0.1) return 'diamond';
  if (depth > 24 && roll < 0.3) return 'gold';
  return depth > 14 && roll < 0.72 ? 'iron' : 'coal';
}
/**
 * Puts the pockets' ore in a chunk, and its cells in `ores`. `rock(x, y, z)` is the noise the shut caves are cut by less what it is cut at: a little under 0 is rock beside one.
 */
export function pocketVeins(blocks: Uint8Array, cx: number, cz: number, topY: ArrayLike<number>, salt: number, rock: (x: number, y: number, z: number) => number, ores: number[]) {
  const x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE, r = 2.1;
  for (let gz = Math.floor((z0 - r) / POCKET_M); gz <= Math.floor((z0 + CHUNK_SIZE + r) / POCKET_M); gz++) for (let gx = Math.floor((x0 - r) / POCKET_M); gx <= Math.floor((x0 + CHUNK_SIZE + r) / POCKET_M); gx++) for (let gy = 0; gy < 6; gy++) {
    if (cellHash(gx, gy, gz, salt) > BEARS) continue;
    const x = (gx + cellHash(gx, gy, gz, salt + 1)) * POCKET_M, y = 4 + (gy + cellHash(gx, gy, gz, salt + 2)) * POCKET_HIGH, z = (gz + cellHash(gx, gy, gz, salt + 3)) * POCKET_M;
    const by = rock(x, y, z);
    if (by >= 0 || by < -0.13) continue;
    for (let wz = Math.max(z0, Math.floor(z - r)); wz <= Math.min(z0 + CHUNK_SIZE - 1, z + r); wz++) for (let wx = Math.max(x0, Math.floor(x - r)); wx <= Math.min(x0 + CHUNK_SIZE - 1, x + r); wx++) {
      const c = (wz - z0) * CHUNK_SIZE + wx - x0, depth = topY[c] - y;
      if (depth < 8) continue;
      const vein: Vein[] = [{ x, y, z, r, ore: pocketOre(depth, cellHash(gx, gy, gz, salt + 4)) }];
      for (let wy = Math.max(2, Math.floor(y - r)); wy <= y + r; wy++) {
        const i = wy * CHUNK_AREA + c;
        if (blocks[i] !== STONE || !oreHere(vein, wx + 0.5, wy + 0.5, wz + 0.5)) continue;
        blocks[i] = ORE_ID[vein[0].ore];
        ores.push(i);
      }
    }
  }
}

/** How far into the rock round a cave no other hollow is left: a wall is whole, and the way in is by the mouth. */
export /** How far under a cell its roof's air may begin, metres. */
const ROOF = [1, 2];
const SHELL = 3;
const STONE = 3, WATER = 9;

/** How far in a cave's air each cell of a chunk is (shape.ts insideOf), from layer y0 up to y1. The smooth ground is drawn by it. */
export interface Hollowed { y0: number; y1: number; inside: Float32Array; /** Its ore, as cells of the chunk, RICH in its best vein. */ ore: number[] }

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
          // Rock all round, but for the soil the hill wears; and that is rock too where it is the roof over somebody.
          if (blocks[i] !== WATER && (blocks[i] === 0 || y < top - 3 || (y < top && ROOF.some((under) => insideOf(cave, x0 + x + 0.5, y + 0.5 - under, z0 + z + 0.5) >= 0)))) blocks[i] = STONE;
          if (d > -1.4 && blocks[i] !== WATER) { const vein = oreHere(cave.veins, x0 + x + 0.5, y + 0.5, z0 + z + 0.5); if (vein) { blocks[i] = ORE_ID[vein.ore]; ores.push(vein.heart ? i + RICH : i); } }
        }
      }
    }
  }
  return any ? { y0, y1, inside, ore: ores } : null;
}
