// wayOut.ts: from where the daylight comes to somebody under the ground: the nearest place under the open sky, walked through the air. Whatever
// lies past it, seen from in there, stands in the day (eyeLight.ts). Pure; the terrain worker asks it with the light of the player's place.
import type { Triple } from '../../types/place.ts';

/** How many steps of a cell it looks: further in than any mouth is seen from. And how many cells of a great cavern before it is given up. */
const STEPS = 36, MOST = 9000;
const NEXT: readonly Triple[] = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]];
const SPAN = STEPS * 2 + 3;

/** `open` is whether a cell is air or water, and `topAt` a column's natural top cell, both of the world. Answers a cell, or null. */
export function wayOut(open: (x: number, y: number, z: number) => boolean, topAt: (x: number, z: number) => number, from: Triple): Triple | null {
  const met = new Set<number>(), queue: Triple[] = [], [x0, y0, z0] = from;
  const add = (x: number, y: number, z: number) => {
    const key = ((y - y0 + STEPS + 1) * SPAN + z - z0 + STEPS + 1) * SPAN + x - x0 + STEPS + 1;
    if (met.has(key) || !open(x, y, z)) return;
    met.add(key);
    queue.push([x, y, z]);
  };
  add(x0, y0, z0);
  // Whoever leans on a wall has their eye in a cell whose middle is rock.
  if (queue.length === 0) for (const [dx, dy, dz] of NEXT) add(x0 + dx, y0 + dy, z0 + dz);
  for (let i = 0; i < queue.length && queue.length < MOST; i++) {
    const [x, y, z] = queue[i], top = topAt(x, z);
    let up = y + 1;
    while (up <= top && open(x, up, z)) up++;
    if (up > top) return queue[i];
    if (Math.abs(x - x0) + Math.abs(y - y0) + Math.abs(z - z0) >= STEPS) continue;
    for (const [dx, dy, dz] of NEXT) add(x + dx, y + dy, z + dz);
  }
  return null;
}
