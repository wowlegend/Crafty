// lanternIndex.ts — where the placed lanterns stand, derived from the player's block edits.
//
// A lantern's state is its block (the W3-A task script's calls: no saved set of lit lights), and every lantern is one
// the player placed, so the store's worldBlocks ("x_y_z" -> block id, every place and mine recorded) holds them all.
// The store rebuilds this index wherever worldBlocks is replaced (setWorldBlocks: a place, a mine, a boss smash) and on
// a load, so the lights (game/lights.ts) read a list instead of scanning the edits.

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

/** The lanterns others set or took whose light has not changed yet (net/worldSync.ts), by cell: whether it shines meanwhile. */
export type LightsWaiting = ReadonlyMap<string, boolean>;
export const NO_WAIT: LightsWaiting = new Map();
/** Where a lantern's light is seen: the list itself where none waits. */
export function shining(lanterns: Cells, waits: LightsWaiting): Cells {
  if (!waits.size) return lanterns;
  const stand = new Set(lanterns.map((c) => `${c.x}_${c.y}_${c.z}`));
  const gone = lanternsIn(new Map([...waits].filter(([k, lit]) => lit && !stand.has(k)).map(([k]) => [k, 1])), 1);
  return [...lanterns.filter((c) => waits.get(`${c.x}_${c.y}_${c.z}`) !== false), ...gone];
}
