// law.ts: a law is written over a land and holds everywhere in it: a winter that never ends, whose water bears you. It is part of the land's seed, so that whoever knows
// the seed knows it: the threads that make the ground, every friend's page, the far hills and the map. What a law does to the ground is asked here by the land's own
// noise; what it does to the sky and the water, by `lawHere` (climate.ts). A land without one is as it always was. Pure.
import { smoothstep } from '../utils/maths.ts';
import { LAIR_SITE } from './wilds.ts';
import type { Noise } from './worldNoise.ts';
import { LAW_STEP } from './worldSeed.ts';

export const LAWS = ['none', 'winter', 'moon', 'bloom', 'ash', 'ember', 'flood'] as const;
export type Law = (typeof LAWS)[number];
/** How hard the ground pulls under each, of 1: under a moon that has come near one leaps three times as high, and comes down softly. */
export const PULL: Readonly<Record<Law, number>> = { none: 1, winter: 1, moon: 0.34, bloom: 1, ash: 1, ember: 1, flood: 1 };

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
/** A drowned wood still stands where its water is no deeper than this. */
export const WADES_M = 8;

/** What a land's climate comes to under its law, `out` in place. */
export function bend<T extends { temperature: number; moisture: number }>(law: Law, out: T): T {
  // Snow over nearly all of it; only what was hottest keeps firs with green on them.
  if (law === 'winter') { out.temperature = Math.min(0.4, 0.44 * out.temperature - 0.06); if (out.temperature > 0.29) out.moisture = Math.max(out.moisture, 0.42); }
  return out;
}
