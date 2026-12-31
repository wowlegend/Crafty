// wandererWalk.job.ts: lays the Wanderer's way round the valley (wanderer.ts), off the page: it looks at the land in ten thousand places.
import type { Tell } from '../utils/helper.worker.ts';
import { seedClimate, surfaceBlockAt } from './climate.ts';
import { layWalk } from './wanderer.ts';

/** The ground it walks on, at a place. */
export const groundUnder = (x: number, z: number) => surfaceBlockAt(Math.floor(x), Math.floor(z)).groundY + 0.5;
export const job = (seed: number, tell: Tell) => {
  seedClimate(seed);
  const { long, path, rests } = layWalk(groundUnder);
  tell({ seed, long, path, rests }, [path.buffer]);
};
