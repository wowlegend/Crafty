// grottoHere.ts: the blue grotto that stands nearest (grottos.ts), for the page: who draws it, who takes its pearl and what swims past it ask here.
import { SEA_LEVEL } from './oceanProfile.ts';
import { GROTTO_SQUARE_M, grottoIn, type Grotto } from './grottos.ts';
import { climateNoise, lawHere } from './climate.ts';
import { nearest } from './nearest.ts';
import { iceInSea } from './standingWaveHere.ts';

/** How far off its rock is drawn, metres. */
export const GROTTO_SEEN_M = 520;
const it = nearest<Grotto>(GROTTO_SQUARE_M, GROTTO_SEEN_M, (i, j, bed) => grottoIn(i, j, bed, climateNoise(), iceInSea()), () => 16);
/** None under a winter whose ice shuts the way in (law.ts). */
export const grottoNear = (x: number, z: number) => (lawHere() === 'winter' ? null : it.near(x, z));
/** How far (x, z) is from its middle; Infinity with none in sight. */
const off = (x: number, z: number) => { const g = it.here(); return g ? Math.hypot(g.x - x, g.z - z) : Infinity; };
/** Whether a place under the sea's face is in or about it, and so in the water though its rock is over it. What is dug under its bed is as dry as anywhere. */
export const poolHolds = (x: number, y: number, z: number) => y < SEA_LEVEL && y > (it.here()?.y ?? 0) - 1 && off(x, z) < 16;
/** Whether what swims and leaps within `wide` metres of (x, z) would come to its rock, the pool in it included. */
export const byRock = (x: number, z: number, wide: number) => off(x, z) - wide < 15;
/** Whether what goes round within `wide` metres of (x, z) would go through its rock. */
export const rockInTheWay = (x: number, z: number, wide: number) => { const d = off(x, z); return d < Infinity && d + wide > 8 && d - wide < 15; };
