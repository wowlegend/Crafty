// chestSpot.ts: where a chest that lies about stands: the one answer for the picture of it (drops/Chests.tsx) and for the hand that opens it
// (drops/useTreasureChests.ts). They had one each, and under the Ember Rift's hanging rock the hand's was the top of the rock: the reward of the
// shrine below it lay on its altar for all to see, fifty metres under where a press looked for it.
import type { ShrineKey } from '../store/gameState.ts';
import { surfaceBlockAt, surfaceBlockUnderfoot } from './climate.ts';
import { LANDMARK_DESIGNS } from './landmarkDesigns.ts';
import { landmarkStanding } from './landmarkField.ts';
import { SEA_LEVEL } from './oceanProfile.ts';
import { landmarkAt } from './shrines.ts';

/** Over the land by more than this is no ground a chest was put on: a rock in the sky, metres. */
const HANGS_M = 9;
/** Up in a tree by more than this is no place for one, metres. */
const CROWN_M = 1.5;

/** The altar a shrine's chest stands on and the way it faces, or null for a chest of the open land. */
export function altarOf(key: ShrineKey | null | undefined): { y: number; yaw: number } | null {
  if (!key) return null;
  const [cx, cz] = key.split('_').map(Number), site = landmarkAt(cx, cz);
  if (!site) return null;
  const s = landmarkStanding(site) as { kind: keyof typeof LANDMARK_DESIGNS; y: number; yaw: number };
  return { y: s.y + LANDMARK_DESIGNS[s.kind].altar, yaw: s.yaw };
}

/** The height of the land's own face there. */
export const landFace = (x: number, z: number): number => surfaceBlockAt(x - 0.5, z - 0.5).groundY + 0.45;

/** What a chest at (x, z) stands on, given the `top` of that column, or null while its ground is still to come: a roof or a hill, but no rock that
 *  hangs in the sky over it. */
export function chestFloor(x: number, z: number, top: number | null | undefined): number | null {
  if (typeof top !== 'number' || !Number.isFinite(top) || top <= 0) return null;
  const land = landFace(x, z);
  return top - land > HANGS_M ? land : top;
}

/** Whether nobody could stand beside one there: on the bed of the sea or of a river, on a rock that stands in the sea, or in a tree's crown (`land` is what the tree grows on). A column
 *  whose ground is still to come answers for the water alone. */
export function outOfReach(x: number, z: number, top: number | null | undefined, land: number | null | undefined): boolean {
  if (typeof top === 'number' && typeof land === 'number' && top - land > CROWN_M) return true;
  const { isWater, stack } = surfaceBlockUnderfoot(x, z);
  return stack || (isWater && !(typeof top === 'number' && top >= SEA_LEVEL));
}
