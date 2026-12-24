/**
 * chestBoard.ts — which quest chests hold a slot on the board, and which are let go (pure).
 *
 * The periodic spawner keeps the board to CHEST_CAP unopened chests so the loot and XP loop is paced, not farmed. It used to
 * count every unopened chest wherever it stood, so five the player had walked away from held every slot for the session and
 * no periodic chest spawned again (AUDIT:leaks:chest-board-slots-never-reclaimed: 0 in 30 minutes at 600 m). Now a chest
 * holds a slot only while it is within reach, and one far behind is retired:
 *   - CHEST_COUNT_RADIUS (120 m): the chests the cap counts. The compass shows chests to 80 m; the spawner places a new one
 *     20-60 m from the player, so a board of five in reach is a board the player can see.
 *   - CHEST_RETIRE_RADIUS (240 m, twice the count radius): an unopened periodic chest past it leaves the board. Between the
 *     two a chest no longer holds a slot but the player can still turn back to it, so one at the edge does not vanish as they
 *     step toward it.
 *   - CHEST_BOARD_MAX (10): the most unopened periodic chests the board holds, wherever they stand. The count radius lets a
 *     player who loops through the ring between 120 m and 240 m keep adding chests where they no longer count and the retire
 *     radius does not yet reach, so without a maximum the board creeps (measured 17 chests within the first hour on a 125 m
 *     circle and 21 by the sixth hour on a 140 m one, still rising). Past the maximum the farthest give way. Five in reach
 *     and five the player can still turn back to.
 * A SHRINE chest is never retired: it is the once-per-shrine reward, and the shrine's own record would not respawn it. It
 * still counts toward the cap while in reach, as it always has, and not toward the maximum. An OPENED chest is not touched:
 * its own 5 s timer owns it.
 *
 * Distances are along the ground (x, z): a chest's height is its column's, and the cap is a question of where the player is.
 */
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
