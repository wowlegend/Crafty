// atHand.ts: whether something small in the village is what the player's hand is held out to.
import { chestInReach } from '../game/chestBoard.ts';
import { villagerMeant } from '../input/talk.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Flat, Point } from '../types/place.ts';
import { playerFeet } from './petBrain.ts';

/** Near the middle of the view, as the cosine of an angle on the ground; what is underfoot is ahead anyway. */
const AHEAD = 0.72, UNDERFOOT_M = 0.7, BEHIND_M = 0.7;

/** A chest beside them or a new player's first fight comes first, and a neighbour who is nearer the middle of their view: but one who stands farther off behind something as `small` as a cat
 *  is not who they mean (a player asked for the cat three times and had Old Pike each time). What is as tall as a neighbour is looked at as they are. */
export function atHand(it: Point, reach: number, small = false): boolean {
  if (!Number.isFinite(it.y)) return false;
  const p = playerFeet(), d = Math.hypot(it.x - p.x, it.z - p.z), s = useGameStore.getState();
  if (!p.alive || d > reach || Math.abs(it.y - p.y) > 1.4 || s.coach || chestInReach(s.treasureChestsList, s.playerPosition)) return false;
  const c = s.gameCamera;
  if (!c) return true;
  const m = c.matrixWorld.elements, flat = Math.hypot(m[8], m[10]) || 1;
  /** How near the middle of the view it stands. */
  const ahead = (to: Flat) => (-m[8] * (to.x - p.x) - m[10] * (to.z - p.z)) / flat / (Math.hypot(to.x - p.x, to.z - p.z) || 1);
  const villager = villagerMeant(s);
  if (d >= UNDERFOOT_M && ahead(it) < AHEAD) return false;
  return !villager || ahead(villager.position) < ahead(it) || (small && d + BEHIND_M < Math.hypot(villager.position.x - p.x, villager.position.z - p.z));
}
