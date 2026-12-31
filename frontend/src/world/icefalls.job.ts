// icefalls.job.ts: looks for the frozen waterfall of a square of land and shapes its ice (icefalls.ts), a few hundredths of a second for one.
import { climateNoise, seedClimate } from './climate.ts';
import type { Tell } from '../utils/helper.worker.ts';
import { iceOf, type IceShape } from './icefallShape.ts';
import { groundOf, icefallIn, type Icefall } from './icefalls.ts';
import { takenAt } from './treeless.ts';

export interface AskedIce { seed: number; cx: number; cz: number }
export type FoundIce = AskedIce & { fall: { icefall: Icefall; shape: IceShape } | null };

export const job = (data: AskedIce, tell: Tell) => {
  const { seed, cx, cz } = data;
  seedClimate(seed);
  const icefall = icefallIn(climateNoise(), cx, cz, takenAt), shape = icefall && iceOf(icefall, groundOf(climateNoise()));
  tell({ ...data, fall: shape && { icefall, shape } } as FoundIce, shape ? [shape.position, shape.normal, shape.ice, shape.index, shape.far, shape.solid.position, shape.solid.index].map((a) => a.buffer as ArrayBuffer) : []);
};
