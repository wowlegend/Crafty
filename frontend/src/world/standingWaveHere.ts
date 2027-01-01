// standingWaveHere.ts: where the wave that never fell stands in the world one is in, for the page (render/StandingWave.tsx says so once it is found and nobody built there).
import { underWave, type Wave } from './standingWave.ts';

let here: Wave | null = null;
export const waveStands = (w: Wave | null) => { here = w; };
export const waveHere = () => here;
/** Whether its ice stands out of the water there: no ship sails through it. */
export const onWave = (x: number, z: number) => !!here && underWave(here, x, z, -4);
/** Whether it lies over a place, its rims under the water and all: what is set down there goes through it. */
export const waveOver = (x: number, z: number) => !!here && underWave(here, x, z, 1);
