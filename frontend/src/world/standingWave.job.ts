// standingWave.job.ts: finds the place of the wave that never fell in a world, and shapes it (standingWave.ts): a third of a second, off the page.
import { climateNoise, seedClimate } from './climate.ts';
import type { Tell } from '../utils/helper.worker.ts';
import { columnSurface } from './columnSurface.ts';
import { waveOf } from './heightAt.ts';
import { inWave, waveShape, type Wave, type WaveShape } from './standingWave.ts';
import { trailMeets } from './treeless.ts';
import { isFrozen } from './worldNoise.ts';

export interface AskedWave { seed: number }
/** `wave`: null too where it has a place but the lost pup's trail runs through it: no land moves and no tree for that, and the story's compass does not point into ice. `old`: of a world from before there was one. */
export type FoundWave = AskedWave & { wave: Wave | null; shape: WaveShape | null; old: boolean };

export const job = (data: AskedWave, tell: Tell) => {
  seedClimate(data.seed);
  const noise2D = climateNoise(), place = waveOf(noise2D), iced = (x: number, z: number) => place !== null && inWave(place, x, columnSurface(noise2D, Math.round(x), Math.round(z)).groundY + 0.5, z);
  const wave = place && !trailMeets(noise2D, iced) ? place : null, shape = wave && waveShape();
  tell({ ...data, wave, shape, old: !isFrozen(noise2D) } satisfies FoundWave, shape ? [shape.position, shape.normal, shape.ice, shape.index, shape.far, shape.solid].map((a) => a.buffer as ArrayBuffer) : []);
};
