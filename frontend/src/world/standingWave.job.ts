// standingWave.job.ts: finds the place of the wave that never fell in a world, and shapes it (standingWave.ts): a third of a second, off the page.
import { climateNoise, seedClimate } from './climate.ts';
import type { Tell } from '../utils/helper.worker.ts';
import { waveOf } from './heightAt.ts';
import { waveShape, type Wave, type WaveShape } from './standingWave.ts';
import { isFrozen } from './worldNoise.ts';

export interface AskedWave { seed: number }
/** `old`: of a world from before there was one. */
export type FoundWave = AskedWave & { wave: Wave | null; shape: WaveShape | null; old: boolean };

export const job = (data: AskedWave, tell: Tell) => {
  seedClimate(data.seed);
  const wave = waveOf(climateNoise()), shape = wave && waveShape();
  tell({ ...data, wave, shape, old: !isFrozen(climateNoise()) } satisfies FoundWave, shape ? [shape.position, shape.normal, shape.ice, shape.index, shape.far, shape.solid].map((a) => a.buffer as ArrayBuffer) : []);
};
