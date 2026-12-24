// lanternIndex.ts: where the placed lanterns stand. Every lantern is one the player placed, so the store's worldBlocks holds them all; the store
// rebuilds this list wherever worldBlocks is replaced, so the lights (game/lights.ts) need not scan the edits.

import type { Point } from '../types/place.ts';

export type Cells = readonly Readonly<Point>[];
const NONE: Cells = Object.freeze([]);

/**
 * The cells of `blocks` holding block `id`, as frozen [{ x, y, z }] in the Map's order; `prev` itself when it lists the
 * same cells, so an edit that moves no lantern hands its readers the list they already hold. No cells while `id` is
 * undefined (a build with no lantern block). O(edited cells), beside the copy of the whole Map every edit already makes.
 */
export function lanternsIn(blocks: ReadonlyMap<string, number> | null | undefined, id?: number, prev: Cells = NONE): Cells {
  if (id === undefined || !blocks) return NONE;
  const cells: Readonly<Point>[] = [];
  for (const [key, block] of blocks) {
    if (block !== id) continue;
    const [x, y, z] = key.split('_').map(Number);
    cells.push(Object.freeze({ x, y, z }));
  }
  if (cells.length === 0) return NONE;
  const same = prev.length === cells.length && cells.every((c, i) => c.x === prev[i].x && c.y === prev[i].y && c.z === prev[i].z);
  return same ? prev : Object.freeze(cells);
}
