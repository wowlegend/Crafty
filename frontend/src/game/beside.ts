// beside.ts: the ground beside the player, for whoever follows them (game/squadAI.ts, pets/petBrain.ts) and has lost the way: a friend up on the
// grass cannot walk down a shaft the player dug.
import type { GameState } from '../store/gameState.ts';
import type { Point } from '../types/place.ts';
import { blowLands } from '../combat/blowPath.ts';

/** Someone this far over or under the player, metres, is on another floor. */
export const APART_M = 4;
/** And the player must have kept to theirs this long, ms: one who falls, glides or climbs is over their friends every second. */
const SETTLED_MS = 1000;
const RINGS = [3.5, 2.4, 1.4];

/** Asked every tick with the player's height, whether they have settled on it. */
export function settledAt() {
  let height = NaN, since = 0;
  return (y: number, now: number) => {
    if (!(Math.abs(y - height) <= 1)) { height = y; since = now; }
    return now - since >= SETTLED_MS;
  };
}

/** A place to stand near the player's `feet`, on their floor and with no wall between, `rings` metres off and the nearest way to `angle` first; null when there is no room. */
export function besidePlayer(floorAt: GameState['getMobFloor'], feet: Point, angle: number, rings: readonly number[] = RINGS): Point | null {
  for (const r of rings) {
    for (let i = 0; i < 8; i++) {
      const a = angle + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * (Math.PI / 4);
      const at = { x: feet.x + Math.sin(a) * r, y: feet.y, z: feet.z + Math.cos(a) * r };
      if (floorAt) {
        const y = floorAt(at.x, at.z, feet.y + 0.5);
        if (y === null || !(Math.abs(y - feet.y) <= 2)) continue;
        at.y = y;
      }
      if (blowLands(floorAt, feet, feet.y, at, at.y)) return at;
    }
  }
  return null;
}

/** Whether somebody `at` a place is on the player's floor, with no wall between them and the player's `feet`. */
export function standsClear(floorAt: GameState['getMobFloor'], feet: Point, at: { x: number; z: number }): boolean {
  const y = floorAt ? floorAt(at.x, at.z, feet.y + 0.5) : feet.y;
  return y !== null && Math.abs(y - feet.y) <= 2.5 && blowLands(floorAt, feet, feet.y, at, y);
}
