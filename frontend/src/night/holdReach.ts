// holdReach.ts: whether the Blight can get at whoever holds a shrine's light. What walks in cannot climb or break a wall, so
// from up a tower, on a kite or in a box of stones the light would be won with no fight: it reaches only those who stand to it.
import { EYE_HEIGHT_M } from '../combat/swingOrigin.ts';
import type { ShrineHold } from '../store/gameState.ts';
import type { Flat, Point } from '../types/place.ts';

export interface Ground {
  /** The land's own height, whatever is built or dug there. */
  landAt(x: number, z: number): number;
  /** Metres to the first solid thing, or null for none within `far`. */
  cast(from: Point, dir: Point, far: number): number | null;
  /** Whether a player set a block down in the cell at a point. */
  built(x: number, y: number, z: number): boolean;
}

/** Feet this far over the land are out of a blow's way, and this far under it are in a hole, metres. */
const UP_M = 3, DOWN_M = 2.5;
const CHEST_M = 1.2, ROUND = 12;

/** What keeps the light from the player whose eye is at `eye`: up too high, or shut in by a hole or by what players built; null in
 *  the open. Nature shuts nobody in. */
export function outOfReach(eye: Point, light: Flat, ring: number, { landAt, cast, built }: Ground): Exclude<ShrineHold['away'], 'ring' | undefined> {
  const feet = eye.y - EYE_HEIGHT_M - 0.9, over = feet - landAt(eye.x, eye.z);
  if (over > UP_M) return 'high';
  if (over < -DOWN_M) return 'shut';
  const from = { x: eye.x, y: feet + CHEST_M, z: eye.z }, ox = eye.x - light.x, oz = eye.z - light.z;
  let walls = 0;
  for (let i = 0; i < ROUND; i++) {
    const a = (i / ROUND) * Math.PI * 2, dir = { x: Math.sin(a), y: 0, z: Math.cos(a) };
    // As far as the ring's edge that way.
    const along = ox * dir.x + oz * dir.z, far = -along + Math.sqrt(Math.max(0, along * along + ring * ring - ox * ox - oz * oz));
    const toi = cast(from, dir, Math.max(1, far));
    if (toi === null) return null;
    if (built(from.x + dir.x * (toi + 0.1), from.y, from.z + dir.z * (toi + 0.1))) walls += 1;
  }
  return walls ? 'shut' : null;
}
