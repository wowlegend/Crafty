// grassBend.ts: who the grass bends round: the player first, then the monsters nearest them.

import type { Point } from '../types/place.ts';
import { bodySizeOf } from './mobSlide.ts';
import type { Pastime } from './wildLife.ts';

/** How many the grass's shader has room for, and where one stands that is none. */
export const BEND_SLOTS = 8;
export const INACTIVE = 9999;
/** What lies in it presses a bed, so many times as wide as its feet did. */
const LYING = 1.3;
/** And one no taller than LOW_M a wider one still, or nothing but its name is seen over the blades: a boy patted his own newt and could not see it (playtest, 1 Jan 2027). */
const LOW = 1.75, LOW_M = 0.62;

/** Always BEND_SLOTS of them. */
export function collectBendSources(player: Point | null | undefined, mobs: Iterable<{ readonly position: Point; readonly does?: Pastime | null; readonly type?: string }>) {
  const out: [x: number, y: number, z: number, weight: number][] = [];
  if (player) out.push([player.x, player.y, player.z, 1]);
  const off = (p: Point) => (player ? (p.x - player.x) ** 2 + (p.z - player.z) ** 2 : 0);
  for (const { position: p, does, type } of [...mobs].sort((a, b) => off(a.position) - off(b.position)).slice(0, BEND_SLOTS - out.length)) out.push([p.x, p.y, p.z, type && bodySizeOf({ type })[1] < LOW_M ? LOW : does === 'sleep' ? LYING : 1]);
  while (out.length < BEND_SLOTS) out.push([INACTIVE, INACTIVE, INACTIVE, 1]);
  return out;
}
