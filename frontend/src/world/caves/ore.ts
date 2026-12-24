// ore.ts: ore and the rock it grows in. It stands in veins, never scattered: on the walls of the caves with a mouth
// (world/caves/where.ts) and, fewer and smaller, on those of the caves that lie shut in under all the land.
import { CHUNK_AREA, CHUNK_SIZE } from '../chunkLayout.ts';
import type { Point, Triple } from '../../types/place.ts';

/** What ore a vein is of, and its block. */
export const ORE_ID = { coal: 10, iron: 11, gold: 12, diamond: 13 } as const;
export type Ore = keyof typeof ORE_ID;
/** Whether a block is ore. */
export const isOre = (block: number) => block >= ORE_ID.coal && block <= ORE_ID.diamond;

/** Ore that grows out of the rock round a place on a wall. */
export interface Vein extends Point { ore: Ore; /** How far it reaches, metres. */ r: number; /** The cave's best, which is guarded. */ heart?: boolean }

/** A stable [0, 1) for a cell. */
export function cellHash(x: number, y: number, z: number, salt = 0) {
  let h = (Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x85ebca6b) ^ Math.imul(z | 0, 0x165667b1) ^ Math.imul(salt | 0, 0x9e3779b9)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 13), 0x297a2d39);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Whether ore stands out at a cell of a vein: no two of them touch, so each is a thing to see, to strike and to win. */
function standsOut(x: number, y: number, z: number) {
  const h = cellHash(x, y, z);
  return h > cellHash(x - 1, y, z) && h > cellHash(x + 1, y, z) && h > cellHash(x, y - 1, z) && h > cellHash(x, y + 1, z) && h > cellHash(x, y, z - 1) && h > cellHash(x, y, z + 1);
}

/** The vein that stands out at the cell whose middle is (x, y, z), or null. */
export function oreHere(veins: readonly Vein[], x: number, y: number, z: number): Vein | null {
  for (const v of veins) if (Math.hypot(x - v.x, y - v.y, z - v.z) < v.r && standsOut(Math.floor(x), Math.floor(y), Math.floor(z))) return v;
  return null;
}

/** What an ore gives off underground (caves/light.ts): coal an ember's red, iron copper and rose, gold a pale warm white, diamond ice. */
export const ORE_GLOW: Readonly<Record<number, Triple>> = { 10: [0.62, 0.17, 0.04], 11: [0.72, 0.27, 0.15], 12: [0.66, 0.56, 0.38], 13: [0.16, 0.6, 0.88] };
/** How far an ore's glow reaches, metres. */
export const ORE_GLOW_M = 9;

/** The numbers a place where ore stands out of a wall is told in: where on the rock, the way out of it, which ore, its cell in the chunk, and how big it grew. */
export const SPOT = 9;
/** Added to a cell of a cave's best vein, which grows big. */
export const RICH = 0x10000;
/**
 * Where the ore of a chunk stands out of the rock: SPOT numbers each, in the chunk's own metres. `cells` are the chunk's ore as generation left it, `field(x, y, z)`
 * the smooth ground's at a sample (world/smoothMesher.ts: more than 0 in the rock).
 */
export function oreSpots(cells: readonly number[], blocks: Uint8Array, stands: (cell: number) => boolean, field: (x: number, y: number, z: number) => number): Float32Array {
  const out: number[] = [];
  /** The field at a point between samples, in sample space. */
  const at = (x: number, y: number, z: number) => {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), fx = x - i, fy = y - j, fz = z - k;
    let sum = 0;
    for (let c = 0; c < 8; c++) sum += field(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2)) * (c & 1 ? fx : 1 - fx) * (c & 2 ? fy : 1 - fy) * (c & 4 ? fz : 1 - fz);
    return sum;
  };
  for (const told of cells) {
    const cell = told & 0xffff;
    if (!stands(cell)) continue;
    const x = cell % CHUNK_SIZE, z = Math.floor(cell / CHUNK_SIZE) % CHUNK_SIZE, y = Math.floor(cell / CHUNK_AREA);
    let nx = field(x - 1, y, z) - field(x + 1, y, z), ny = field(x, y - 1, z) - field(x, y + 1, z), nz = field(x, y, z - 1) - field(x, y, z + 1);
    const l = Math.hypot(nx, ny, nz);
    if (l < 0.05) continue;
    nx /= l; ny /= l; nz /= l;
    let t = 0;
    while (t < 1.7 && at(x + nx * t, y + ny * t, z + nz * t) > 0) t += 0.05;
    if (t < 1.7) out.push(x + 0.5 + nx * t, y + 0.5 + ny * t, z + 0.5 + nz * t, nx, ny, nz, blocks[cell], cell, (told & RICH ? 1.55 : 1) * (0.72 + cellHash(x, y, z, 6) * 0.42));
  }
  return Float32Array.from(out);
}
