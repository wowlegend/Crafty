// law.ts: a law is written over a land and holds everywhere in it: a winter that never ends, whose water bears you. It is part of the land's seed, so that whoever knows
// the seed knows it: the threads that make the ground, every friend's page, the far hills and the map. What a law does to the ground is asked here by the land's own
// noise; what it does to the sky and the water, by `lawHere` (climate.ts). A land without one is as it always was. Pure.
import { smoothstep } from '../utils/maths.ts';
import { LAIR_SITE } from './wilds.ts';
import { isSeaColumn, SEA_LEVEL } from './oceanProfile.ts';
import type { Noise } from './worldNoise.ts';
import { LAW_STEP } from './worldSeed.ts';

export const LAWS = ['none', 'winter', 'moon', 'bloom', 'ash', 'ember', 'flood', 'mirror', 'night', 'wind', 'caps', 'deep', 'above'] as const;
export type Law = (typeof LAWS)[number];
/** One that changes the land. */
export type Land = Exclude<Law, 'none'>;
export const LANDS = LAWS.filter((law): law is Land => law !== 'none');
/** How hard the ground pulls under each, of 1: under a moon that has come near one leaps three times as high, and comes down softly; so in the sea that stands over the land, and where another land overhead pulls too. */
export const PULL: Readonly<Record<Law, number>> = { none: 1, winter: 1, moon: 0.34, bloom: 1, ash: 1, ember: 1, flood: 1, mirror: 1, night: 1, wind: 1, caps: 1, deep: 0.4, above: 0.6 };

export const lawOf = (seed: number): Law => LAWS[Math.floor(seed / LAW_STEP)] ?? 'none';
/** The same land under another law. */
export const underLaw = (seed: number, law: Law): number => (seed % LAW_STEP) + LAWS.indexOf(law) * LAW_STEP;

const laws = new WeakMap<Noise, Law>();
/** worldNoise.ts tells whose noise it has made. */
export const tellLaw = (noise2D: Noise, seed: number) => { const law = lawOf(seed); if (law !== 'none') laws.set(noise2D, law); };
export const lawAt = (noise2D: Noise): Law => laws.get(noise2D) ?? 'none';

/** THE DROWNED YEAR: how far the land has gone down into the sea at a column, metres. The village's own hill stands where it stood, an island now, and so does the
 *  last dragon's: what is fought there needs ground. */
export const sunkBy = (noise2D: Noise, x: number, z: number) => (lawAt(noise2D) === 'flood' ? SUNK_M * smoothstep(36, 120, Math.hypot(x, z)) * smoothstep(60, 180, Math.hypot(x - LAIR_SITE.x, z - LAIR_SITE.z)) : 0);
const SUNK_M = 27;
/** In the sea that stands over the land each press of the jump is a stroke that carries a swimmer up, weaker the higher they are over the ground, m/s; none to one who rises already.
 *  They sink no faster than `SINKS`. */
export const strokeAt = (over: number, vy: number) => (vy > 2.4 ? 0 : 6.4 * Math.min(1, Math.max(0, (46 - over) / 14)));
export const SINKS = -4.2;
/** A drowned wood still stands where its water is no deeper than this. */
export const WADES_M = 8;

/** THE MIRROR LAND: all but the village's hill has worn down to one level floor of salt a hand under the water, as far as one sees; what stood high stands out of it still.
 *  `y` is a column's own height. */
export const wornTo = (noise2D: Noise, x: number, z: number, y: number) => {
  if (lawAt(noise2D) !== 'mirror') return y;
  const k = smoothstep(52, 190, Math.hypot(x, z));
  return y + (PAN_Y + Math.max(0, y - PEAKS_Y) * 1.25 - y) * k;
};
const PAN_Y = SEA_LEVEL - 0.8, PEAKS_Y = 62;

/** Whether a column whose top cell is at `surfaceY` is water to whoever walks there. Not the mirror's floor: it lies a hand under, and one wades it. */
export const isDeep = (law: Law, surfaceY: number) => isSeaColumn(surfaceY) && !(law === 'mirror' && surfaceY >= SEA_LEVEL - 1);

/** What a land's climate comes to under its law, `out` in place. */
export function bend<T extends { temperature: number; moisture: number }>(law: Law, out: T): T {
  // Snow over nearly all of it; only what was hottest keeps firs with green on them.
  if (law === 'winter') { out.temperature = Math.min(0.4, 0.44 * out.temperature - 0.06); if (out.temperature > 0.29) out.moisture = Math.max(out.moisture, 0.42); }
  return out;
}
