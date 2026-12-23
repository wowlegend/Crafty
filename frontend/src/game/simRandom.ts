// simRandom.js — the simulation's randomness, from one seed per run (QUEUE:Q45). With Math.random, two runs of the same
// code meet different day hostiles, siege placements and loot, so a played night's verdict moves with the draw more
// than with the change under test (REVIEW:first-night:j1-engaged-spread). Each system draws
// from its own named stream: a stream's sequence depends on the seed and its name only, so an extra crit roll in combat
// never shifts where the siege places its next marcher. Looks (particles, weather, voices) keep Math.random: they
// change nothing a later frame reads.
//
// The seed is the page's `?seed=<n>` (0 to 4294967295), else a fresh random one, so a player's runs still differ.
import { makeSeededRandom } from './seededRandom.ts';

const MAX_SEED = 0xffffffff;

/** PURE. The `seed` parameter of a query string as an integer 0..2^32-1, or null when absent or not one. */
export function parseSeedParam(search: string): number | null {
  const m = /[?&]seed=(\d{1,10})(?:&|$)/.exec(search);
  return m && +m[1] <= MAX_SEED ? +m[1] : null;
}

let generation = 0;
// A fresh seed needs no crypto: it only has to differ between a player's runs.
let seed = parseSeedParam(globalThis.location?.search ?? '') ?? Math.floor(Math.random() * MAX_SEED);

/** The run's seed: what `?seed=` replays. */
export const simSeed = () => seed;

/** @internal Set the run's seed (a test, for now); every stream restarts from its first draw. */
export function setSimSeed(n: number) {
  if (!Number.isInteger(n) || n < 0 || n > MAX_SEED) throw new Error(`a seed is an integer 0..${MAX_SEED}; got ${n}`);
  seed = n;
  generation += 1;
}

export type Rng = () => number;
const streams = new Map<string, Rng>();
let pinned: number | null = null;

/**
 * Every stream returns `roll` until it is released with null: the seam an e2e spec uses to rule out a crit (0.999)
 * while it measures one swing, through the `pinSimRolls` test hook (systems/SpawnerSystem.jsx). A pinned run draws
 * nothing from its streams, so their sequences resume where they stood.
 */
export function pinSimRolls(roll: number | null) {
  if (roll !== null && !(typeof roll === 'number' && roll >= 0 && roll < 1)) throw new Error(`a pinned roll is in [0, 1) or null; got ${roll}`);
  pinned = roll;
}

/**
 * A [0, 1) stream for one system, `name` naming it ('siege', 'spawn', 'loot' ...). Two callers that name the same
 * stream share it (two copies would replay each other's draws). Take it once and keep the function: its draws follow
 * the seed and the name alone, and it starts over when the seed is set.
 */
export function simStream(name: string): Rng {
  const known = streams.get(name);
  if (known) return known;
  const fresh = (): Rng => makeSeededRandom(`sim:${seed}:${name}`);
  let at = generation;
  let next = fresh();
  const draw = () => {
    if (pinned !== null) return pinned;
    if (at !== generation) {
      at = generation;
      next = fresh();
    }
    return next();
  };
  streams.set(name, draw);
  return draw;
}
