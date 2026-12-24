// chestBoard.ts: how many quest chests stand in the world. A new one comes only while fewer than CHEST_CAP unopened ones are near, and those left far
// behind go, or five the player walked away from would hold the board for good. A shrine's chest never goes: it comes once.
import type { Flat, Point } from '../types/place.ts';

/** Unopened chests within CHEST_COUNT_RADIUS, metres, that keep a new one from coming. */
export const CHEST_CAP = 5;
const CHEST_COUNT_RADIUS = 120;
/** Past this an unopened one goes. Between the two the player may still turn back to it. */
const CHEST_RETIRE_RADIUS = 240;
/** And never more than these, the farthest first: a player who walks in rings would leave more and more just inside the other line. */
const CHEST_BOARD_MAX = 10;
/** How near one is opened from, metres. */
export const CHEST_REACH_M = 4.5;

interface QuestChest { id: number; position: readonly number[]; shrine?: boolean }

const groundDist = (chest: QuestChest, pos: Flat) => Math.hypot(chest.position[0] - pos.x, chest.position[2] - pos.z);

/** Whether a press of Talk by a player at `pos` would open one of these. */
export const chestInReach = (chests: readonly Pick<QuestChest, 'position'>[] | undefined, pos: Point | null | undefined): boolean =>
  !!pos && !!chests?.some(({ position: q }) => Math.hypot(q[0] - pos.x, q[1] - pos.y, q[2] - pos.z) < CHEST_REACH_M);

/** How many unopened chests are near. */
export function countNearChests(chests: readonly QuestChest[], openedIds: ReadonlySet<number>, pos: Flat): number {
  let n = 0;
  for (const c of chests) if (!openedIds.has(c.id) && groundDist(c, pos) <= CHEST_COUNT_RADIUS) n += 1;
  return n;
}

/** The board without those that go; the SAME array when none does, so that nothing is drawn anew. */
export function retireFarChests<C extends QuestChest>(chests: C[], openedIds: ReadonlySet<number>, pos: Flat): C[] {
  let kept = chests.filter((c) => c.shrine || openedIds.has(c.id) || groundDist(c, pos) <= CHEST_RETIRE_RADIUS);
  const unopened = kept.filter((c) => !c.shrine && !openedIds.has(c.id));
  if (unopened.length > CHEST_BOARD_MAX) {
    const go = new Set(unopened.sort((a, b) => groundDist(b, pos) - groundDist(a, pos)).slice(0, unopened.length - CHEST_BOARD_MAX));
    kept = kept.filter((c) => !go.has(c));
  }
  return kept.length === chests.length ? chests : kept;
}
