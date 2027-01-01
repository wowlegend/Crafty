// standingWaveHere.ts: where the wave that never fell stands in the world one is in, for the page (render/StandingWave.tsx says so once it is found and nobody built there).
import { surfaceBlockAt } from './climate.ts';
import { inWave, underWave, type Wave } from './standingWave.ts';

let here: Wave | null = null;
export const waveStands = (w: Wave | null) => { here = w; };
export const waveHere = () => here;
/** Whether its ice stands out of the water there: no ship sails through it. */
export const onWave = (x: number, z: number) => !!here && underWave(here, x, z, -4);

/** Whether the ground of a column lies under its ice, as far as that was asked. */
const shut = new Map<string, boolean>();
let of: Wave | null = null;
/** Whether a cell is the ice's: in it, or over or under ground that it covers. What is set down there goes through it, and what is there nobody comes to. Land that rises out of the ice is not. */
export function iceHolds(w: Wave, x: number, y: number, z: number) {
  if (!underWave(w, x + 0.5, z + 0.5, 1)) return false;
  if (of !== w) { of = w; shut.clear(); }
  const column = `${x}_${z}`;
  let covered = shut.get(column);
  if (covered === undefined) shut.set(column, covered = inWave(w, x + 0.5, surfaceBlockAt(x, z).groundY + 0.5, z + 0.5));
  return covered || inWave(w, x + 0.5, y + 0.5, z + 0.5);
}
/** The same of the one that stands here. */
export const waveOver = (x: number, y: number, z: number) => !!here && iceHolds(here, x, y, z);
