// litAgain.ts: which chunks beside one are to be lit again when a cell of it changes: those whose walls something that shines there, or shone, reaches
// (chunkLight.ts). The chunk itself is meshed again after any change. Pure.
import { CHUNK_SIZE } from '../chunkLayout.ts';
import { BLOCK_ID } from '../blockIds.ts';
import { isOpen, LANTERN_M } from './chunkLight.ts';
import { FUNGUS_GLOW_M } from './growth.ts';
import { isOre, ORE_GLOW_M } from './ore.ts';
import type { Flat, Triple } from '../../types/place.ts';

export const LANTERN = BLOCK_ID.lantern;
type Beside = readonly [dx: number, dz: number];
const ROUND: readonly Beside[] = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
const SIDES: readonly Triple[] = [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]];
const NONE: readonly Beside[] = [];

/** The chunk's cell (x, y, z) went from `was` to `now`. `grew`: it was ore of the land's own, or is; a block of it that a player set down does not shine.
 *  `waits`: a lantern's light stays as it was for now. `oreAt(x, y, z)`: whether such ore is at a cell, which may lie over the chunk's edge.
 *  `rooted()`: where the lamps hang of the fungi that hold on to this one. */
export function litAgain(x: number, y: number, z: number, was: number, now: number, grew: boolean, waits: boolean, oreAt: (x: number, y: number, z: number) => boolean, rooted: () => readonly Flat[]): readonly Beside[] {
  const shine: [x: number, z: number, far: number][] = [];
  if (!waits && (was === LANTERN || now === LANTERN)) shine.push([x, z, LANTERN_M]);
  if (grew && (isOre(was) || isOre(now))) shine.push([x, z, ORE_GLOW_M]);
  // Ore shines out of the first side of it that is open: what opens or shuts one moves its light.
  if (isOpen(was) !== isOpen(now)) {
    for (const [dx, dy, dz] of SIDES) if (oreAt(x + dx, y + dy, z + dz)) shine.push([x + dx, z + dz, ORE_GLOW_M]);
    for (const lamp of rooted()) shine.push([lamp.x, lamp.z, FUNGUS_GLOW_M]);
  }
  if (shine.length === 0) return NONE;
  const reaches = (at: number, far: number) => at > -far && at < CHUNK_SIZE + far;
  return ROUND.filter(([dx, dz]) => shine.some(([sx, sz, far]) => reaches(sx - dx * CHUNK_SIZE, far) && reaches(sz - dz * CHUNK_SIZE, far)));
}
