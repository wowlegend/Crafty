// makers.ts — the masons of the missions' halls, by name: what halls.worker.ts runs, and quarry.ts where there is no worker.
import { BELL_LIGHT, bellHall, chain, greatBell } from '../bell/hall.ts';
import { COURT_LIGHT, MIRROR_LIGHT, mirrorDoor, mirrorFront, mirrorRing, mirrorRoom, mirrorStand, mirrorWays } from '../mirror/hall.ts';
import { GREAT_BELL } from '../bell/plan.ts';
import { bake, type Hall } from './bake.ts';
import type { Light } from './mason.ts';

/** What hangs free and turns: no light is laid on it beforehand. */
const LOOSE: Light = { lamps: [], solid: () => false, sky: Infinity };
export const HALLS = {
  bell: () => bake(bellHall(), BELL_LIGHT),
  greatBell: () => bake(greatBell(GREAT_BELL.radius, GREAT_BELL.height), LOOSE),
  bellChain: () => bake(chain(17 - GREAT_BELL.at.h - GREAT_BELL.height), LOOSE),
  mirrorFront: () => bake(mirrorFront(), MIRROR_LIGHT),
  mirrorWays: () => bake(mirrorWays(), MIRROR_LIGHT),
  mirrorFirst: () => bake(mirrorRoom('first'), MIRROR_LIGHT),
  mirrorLong: () => bake(mirrorRoom('long'), MIRROR_LIGHT),
  mirrorHand: () => bake(mirrorRoom('hand'), MIRROR_LIGHT),
  mirrorCourt: () => bake(mirrorRoom('court'), COURT_LIGHT),
  mirrorLast: () => bake(mirrorRoom('last'), MIRROR_LIGHT),
  mirrorDoor: () => bake(mirrorDoor(3, 4), LOOSE),
  mirrorStand: () => bake(mirrorStand(), LOOSE),
  mirrorRing: () => bake(mirrorRing(), LOOSE),
} satisfies Record<string, () => Hall>;
export type HallName = keyof typeof HALLS;
