// makers.ts — what is made for the missions' halls, and of the Ember Rift, ahead of time, by name: what halls.worker.ts runs, and quarry.ts where there is no worker.
import { BLOCK_ID } from '../../world/blockIds.js';
import { BELL_LIGHT, bellHall, chain, greatBell } from '../bell/hall.ts';
import { COURT_LIGHT, MIRROR_LIGHT, mirrorDoor, mirrorFront, mirrorRing, mirrorRoom, mirrorStand, mirrorWays } from '../mirror/hall.ts';
import { BOWL_H, GREAT_BELL, bellPlan } from '../bell/plan.ts';
import { mirrorPlan } from '../mirror/plan.ts';
import { bake, type Hall } from './bake.ts';
import type { Light } from './mason.ts';
import { outlook, type Outlook } from './sight.ts';
import { riftShapes, type RiftShapes } from '../rift/rock.ts';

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
/** From where in a mission's rooms the country can be seen. */
export const SIGHTS = {
  bellSight: () => outlook(bellPlan(), BOWL_H + 1, [BLOCK_ID.sand, BLOCK_ID.crackstone]),
  mirrorSight: () => outlook(mirrorPlan(), 0),
} satisfies Record<string, () => Outlook>;
export type HallName = keyof typeof HALLS;
export type SightName = keyof typeof SIGHTS;
export type WorkName = HallName | SightName | 'rift';
export type Work<N extends WorkName> = N extends HallName ? Hall : N extends SightName ? Outlook : RiftShapes;
export const WORKS: { [N in WorkName]: () => Work<N> } = { ...HALLS, ...SIGHTS, rift: riftShapes };
