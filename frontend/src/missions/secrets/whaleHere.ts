// whaleHere.ts: where the sky whales' bones lie (whale.ts). They are great landmarks, one to a square of the land at most, so this is cheap to ask.
import { GREAT_CELL, greatLandmarkOf, landmarkStanding } from '../../world/landmarkField.ts';
import type { Statue } from './statues.ts';

const CELL_M = GREAT_CELL * 16;
/** Nothing that hunts comes up this near a heart that still beats, metres. */
const CALM_M = 60;

export function whalesNear(x: number, z: number, reach: number): Statue[] {
  const out: Statue[] = [], cell = (v: number) => Math.floor(v / CELL_M);
  for (let i = cell(x - reach); i <= cell(x + reach); i++) for (let k = cell(z - reach); k <= cell(z + reach); k++) {
    const site = greatLandmarkOf(i, k);
    if (!site || Math.hypot(site.worldX - x, site.worldZ - z) > reach) continue;
    const { kind, y, yaw } = landmarkStanding(site);
    if (kind === 'whale') out.push({ key: `${site.cx}_${site.cz}`, kind, x: site.worldX, z: site.worldZ, y, yaw });
  }
  return out;
}
export const whaleCalm = (x: number, z: number) => whalesNear(x, z, CALM_M).length > 0;
