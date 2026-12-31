// inHand.ts: what the second button is for: the spell in hand, or the block. A block is in hand once the player takes one (the wheel, the belt, C,
// the Build page) and goes back by itself: in a fight a few seconds after the last one placed, else when they have walked off or stopped building.
// It was always in hand before, and a grass block went down on chests, in fights and in a brute's face.
import { useGameStore } from '../store/useGameStore.tsx';
import { playNow } from '../game/clock.ts';
import type { Flat } from '../types/place.ts';

/** How long a block stays in hand with nothing placed, ms: long enough to stand back and look at a wall. In a fight it is a thing to be quick about. */
const IDLE_MS = 90_000, FIGHT_MS = 5000;
/** This far from where they last built, metres, the player is going somewhere. */
const AWAY_M = 30;

const last = { stamp: 0, x: 0, z: 0 };

/** C is down, since when, and whether letting it go puts back a block that was in hand before. */
let downAt = 0, puts = false;
/** Take the block in hand, or go on holding it: every block placed says so. */
export const holdBlock = () => { puts = false; useGameStore.setState({ building: playNow() || 1 }); };
/** Put it back on the belt: the second button casts again. */
export const stowBlock = () => { if (useGameStore.getState().building) useGameStore.setState({ building: 0 }); };

/** PURE. Whether a block taken up or placed `sinceMs` ago is still what the hand is about. */
export const stillBuilding = (sinceMs: number, wentM: number, fight: boolean): boolean => sinceMs < (fight ? FIGHT_MS : IDLE_MS) && wentM < AWAY_M;

/** Asked a few times a second in play (player/mirror.ts). A fight takes the block out of the hand and leaves its shape (a wall, a cube, the Remove tool),
 *  which goes back to one block when the building is over: a wall stood up, or nothing could be dug, an hour after the page was closed. */
export function minHand(at: Flat, fight: boolean) {
  const { building, buildingMode } = useGameStore.getState();
  if (!building && buildingMode === 'single') return;
  if (building && building !== last.stamp) { last.stamp = building; last.x = at.x; last.z = at.z; }
  const since = playNow() - last.stamp, went = Math.hypot(at.x - last.x, at.z - last.z);
  if (!stillBuilding(since, went, fight)) stowBlock();
  if (buildingMode !== 'single' && !stillBuilding(since, went, false)) useGameStore.setState({ buildingMode: 'single' });
}

/** C, let go: a tap takes the block in hand or puts it back; held through a click it only placed one (input/verbRouter.ts forcePlace). */
export function buildKeyDown() { downAt = playNow(); if (useGameStore.getState().building) puts = true; else holdBlock(); }
export function buildKeyUp() { if (puts && playNow() - downAt < 260) stowBlock(); }
