// blueprint.ts — a mission's rooms as a list of box writes, rasterized once into one block array, and the questions the
// worker and the main thread ask of it. Pure. A cell is named by the lowest corner of its local (x, h, z): h = 0 is the
// cell whose bottom is the rooms' floor, so cell -1 is the floor itself and a ledge "at 5" is the top of cell 4.
import { BLOCK_ID } from '../world/blockIds.js';
import type { Local, Ward } from './types.ts';

/** From and to, both in it. */
export type Span = readonly [from: number, to: number];
type Inside = (x: number, h: number, z: number) => boolean;
export interface BoxWrite { block: number; x: Span; h: Span; z: Span; inside: Inside | null }
/** Rooms, one block a cell, from (x0, h0, z0). */
export interface Blueprint { x0: number; h0: number; z0: number; nx: number; nh: number; nz: number; data: Uint8Array }

/** A cell the blueprint leaves as the land made it. */
export const UNTOUCHED = 255;
export const AIR = 0;

/** One write: fill the spans with `block`; `inside` limits it to a shape. */
export const box = (block: number, x: Span, h: Span, z: Span, inside: Inside | null = null): BoxWrite => ({ block, x, h, z, inside });
/** A room: walls, floor and ceiling of `block` `t` thick round an inside of air x, h, z. */
export const room = (block: number, x: Span, h: Span, z: Span, t = 2) => [
  box(block, [x[0] - t, x[1] + t], [h[0] - t, h[1] + t], [z[0] - t, z[1] + t]),
  box(AIR, x, h, z),
];

/** Run the writes in order, later over earlier, into one array over `bounds`. */
export function rasterize(ops: readonly BoxWrite[], bounds: { x: Span; h: Span; z: Span }): Blueprint {
  const [x0, x1] = bounds.x, [h0, h1] = bounds.h, [z0, z1] = bounds.z;
  const nx = x1 - x0 + 1, nh = h1 - h0 + 1, nz = z1 - z0 + 1;
  const data = new Uint8Array(nx * nh * nz).fill(UNTOUCHED);
  const plan = { x0, h0, z0, nx, nh, nz, data };
  for (const op of ops) {
    for (let h = op.h[0]; h <= op.h[1]; h++) {
      for (let z = op.z[0]; z <= op.z[1]; z++) {
        for (let x = op.x[0]; x <= op.x[1]; x++) {
          const i = cellSlot(plan, x, h, z);
          if (i < 0) throw new RangeError(`blueprint: (${x}, ${h}, ${z}) is outside the bounds`);
          if (op.inside && !op.inside(x, h, z)) continue;
          data[i] = op.block;
        }
      }
    }
  }
  return plan;
}

function cellSlot(plan: Blueprint, x: number, h: number, z: number) {
  const i = x - plan.x0, j = h - plan.h0, k = z - plan.z0;
  if (i < 0 || j < 0 || k < 0 || i >= plan.nx || j >= plan.nh || k >= plan.nz) return -1;
  return i + plan.nx * (k + plan.nz * j);
}

/** The block the blueprint puts at a cell, or UNTOUCHED. */
export function planCell(plan: Blueprint, x: number, h: number, z: number): number {
  const i = cellSlot(plan, x, h, z);
  return i < 0 ? UNTOUCHED : plan.data[i];
}

/** The block the blueprint puts where a local point ({ x, h, z }, an eye or a foot) is, or UNTOUCHED. */
export const cellAt = (plan: Blueprint, p: Local) => planCell(plan, Math.floor(p.x), Math.floor(p.h), Math.floor(p.z));

/** What a pick does to a cell a mission built: 'soft' gives way (sand), 'crack' breaks only to the bell's toll, 'stone'
 *  never breaks; null where the land is the land's own. */
export function wardOf(block: number): Ward | null {
  if (block === UNTOUCHED || block === AIR) return null;
  if (block === BLOCK_ID.sand) return 'soft';
  return block === BLOCK_ID.crackstone ? 'crack' : 'stone';
}
