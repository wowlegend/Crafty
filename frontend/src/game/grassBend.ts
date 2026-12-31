// grassBend.ts: who the grass bends round: the player first, then the monsters nearest them.

import type { Point } from '../types/place.ts';

/** How many the grass's shader has room for, and where one stands that is none. */
export const BEND_SLOTS = 8;
export const INACTIVE = 9999;

/** Always BEND_SLOTS of them. */
export function collectBendSources(player: Point | null | undefined, mobs: Iterable<{ readonly position: Point }>) {
  const out: [x: number, y: number, z: number][] = [];
  if (player) out.push([player.x, player.y, player.z]);
  const off = (p: Point) => (player ? (p.x - player.x) ** 2 + (p.z - player.z) ** 2 : 0);
  for (const { position: p } of [...mobs].sort((a, b) => off(a.position) - off(b.position)).slice(0, BEND_SLOTS - out.length)) out.push([p.x, p.y, p.z]);
  while (out.length < BEND_SLOTS) out.push([INACTIVE, INACTIVE, INACTIVE]);
  return out;
}
