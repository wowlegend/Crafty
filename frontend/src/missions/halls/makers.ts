// makers.ts — the masons of the missions' halls, by name: what halls.worker.ts runs, and quarry.ts where there is no worker.
import { BELL_LIGHT, bellHall, chain, greatBell } from '../bell/hall.ts';
import { GREAT_BELL } from '../bell/plan.ts';
import { bake, type Hall } from './bake.ts';
import type { Light } from './mason.ts';

/** What hangs free and turns: no light is laid on it beforehand. */
const LOOSE: Light = { lamps: [], solid: () => false, sky: Infinity };
export const HALLS = {
  bell: () => bake(bellHall(), BELL_LIGHT),
  greatBell: () => bake(greatBell(GREAT_BELL.radius, GREAT_BELL.height), LOOSE),
  bellChain: () => bake(chain(17 - GREAT_BELL.at.h - GREAT_BELL.height), LOOSE),
} satisfies Record<string, () => Hall>;
export type HallName = keyof typeof HALLS;
