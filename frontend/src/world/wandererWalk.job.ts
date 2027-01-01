// wandererWalk.job.ts: lays the Wanderer's way round the valley (wanderer.ts), off the page: it looks at the land in ten thousand places.
import type { Tell } from '../utils/helper.worker.ts';
import { climateNoise, seedClimate, surfaceBlockAt } from './climate.ts';
import { fieldsAbout, waveOf } from './heightAt.ts';
import { underWave } from './standingWave.ts';
import { takenAt } from './treeless.ts';
import { layWalk } from './wanderer.ts';

/** The ground it walks on, at a place. */
export const groundUnder = (x: number, z: number) => surfaceBlockAt(Math.floor(x), Math.floor(z)).groundY + 0.5;
/** Whether a ruin, a mission, a cave's mouth, a terraced field or the like is there, for it not to lie down on. */
export const standsUnder = (x: number, z: number) => takenAt(climateNoise(), x, z) || fieldsAbout(climateNoise(), x, z) !== null;
/** Its way round the valley of the world one is in: between the village and the wave that never fell, or behind that, never through it. */
export function walkHere() {
  const ice = waveOf(climateNoise());
  return layWalk(groundUnder, standsUnder, ice && Math.hypot(ice.x, ice.z) < 520 ? (x, z) => underWave(ice, x, z, 24) : undefined);
}
export const job = (seed: number, tell: Tell) => {
  seedClimate(seed);
  const { long, path, rests } = walkHere();
  tell({ seed, long, path, rests }, [path.buffer]);
};
