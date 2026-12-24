// chestBoard.ts: which of the chests out in the world hold a slot on the board, and which are let go. A new one comes only while fewer than CHEST_CAP
// unopened ones are within CHEST_COUNT_RADIUS, so that loot is paced and not farmed. One the player has left CHEST_RETIRE_RADIUS behind goes: twice as
// far, so that none vanishes as they turn back to it. CHEST_BOARD_MAX is for who walks round and round between the two; past it the farthest go.
// A shrine's chest is never let go, since its shrine gives it once, and an opened one has a timer of its own. Distances are across the ground.
import type { Flat, Point } from '../types/place.ts';

export const CHEST_CAP = 5;
export const CHEST_COUNT_RADIUS = 120;
export const CHEST_RETIRE_RADIUS = 240;
export const CHEST_BOARD_MAX = 10;
/** How near one is opened from, metres across the ground; and up or down, since a shrine's stands on its stone, over the head of whoever stands
 *  before it. */
export const CHEST_REACH_M = 4.5;
const CHEST_UP_M = 6;

interface QuestChest { id: number; position: readonly number[]; shrine?: boolean }

const groundDist = (chest: QuestChest, pos: Flat) => Math.hypot(chest.position[0] - pos.x, chest.position[2] - pos.z);

/** Whether a press of Talk by a player at `pos` would open one of these. */
export const chestInReach = (chests: readonly Pick<QuestChest, 'position'>[] | undefined, pos: Point | null | undefined): boolean =>
  !!pos && !!chests?.some(({ position: q }) => Math.hypot(q[0] - pos.x, q[2] - pos.z) < CHEST_REACH_M && Math.abs(q[1] - pos.y) < CHEST_UP_M);
/** And whether they look at one of those: the second button opens it then, and puts no block on it. */
export const chestAhead = (chests: readonly Pick<QuestChest, 'position'>[] | undefined, pos: Point | null | undefined, way: Flat): boolean =>
  !!pos && !!chests?.some((c) => { const x = c.position[0] - pos.x, z = c.position[2] - pos.z, d = Math.hypot(x, z); return chestInReach([c], pos) && (d < 1 || (x * way.x + z * way.z) / (d * (Math.hypot(way.x, way.z) || 1)) > 0.6); });

/** The nearest of them within reach of `pos`, or null. */
export function nearestChest<C extends Pick<QuestChest, 'position'>>(chests: readonly C[] | undefined, pos: Point | null | undefined): C | null {
  let best: C | null = null, near = CHEST_REACH_M;
  for (const c of chests ?? []) {
    const far = pos ? Math.hypot(c.position[0] - pos.x, c.position[1] - pos.y, c.position[2] - pos.z) : Infinity;
    if (far < near) { near = far; best = c; }
  }
  return best;
}

/**
 * How many unopened chests hold a slot: those within `radius` of the player at `pos`.
 */
export function countNearChests(chests: readonly QuestChest[], openedIds: ReadonlySet<number>, pos: Flat, radius = CHEST_COUNT_RADIUS): number {
  let n = 0;
  for (const c of chests) if (!openedIds.has(c.id) && groundDist(c, pos) <= radius) n += 1;
  return n;
}

/**
 * The board without the unopened periodic chests past `radius`, and without the farthest of the rest while more than `max`
 * remain. The SAME array when none is retired, so a quiet sweep mints no new state and re-renders nothing.
 */
export function retireFarChests<C extends QuestChest>(chests: C[], openedIds: ReadonlySet<number>, pos: Flat, radius = CHEST_RETIRE_RADIUS, max = CHEST_BOARD_MAX): C[] {
  let kept = chests.filter((c) => c.shrine || openedIds.has(c.id) || groundDist(c, pos) <= radius);
  const unopened = kept.filter((c) => !c.shrine && !openedIds.has(c.id));
  if (unopened.length > max) {
    const go = new Set(unopened.sort((a, b) => groundDist(b, pos) - groundDist(a, pos)).slice(0, unopened.length - max));
    kept = kept.filter((c) => !go.has(c));
  }
  return kept.length === chests.length ? chests : kept;
}
