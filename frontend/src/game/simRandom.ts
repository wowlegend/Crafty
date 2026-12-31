// simRandom.ts: the simulation's chance, from one seed a run, so that a run can be played again. Each system draws from a stream of its own name: one more
// crit in a fight never moves where the siege comes from. Looks keep Math.random: nothing reads them later.
// The seed is the page's `?seed=<n>` (0 to 4294967295), else a fresh one.
import { makeSeededRandom } from './seededRandom.ts';

const MAX_SEED = 0xffffffff;

/** The `seed` of a query string, or null. */
export function parseSeedParam(search: string): number | null {
  const m = /[?&]seed=(\d{1,10})(?:&|$)/.exec(search);
  return m && +m[1] <= MAX_SEED ? +m[1] : null;
}

let generation = 0;
let seed = parseSeedParam(globalThis.location?.search ?? '') ?? Math.floor(Math.random() * MAX_SEED);

/** The run's seed: what `?seed=` replays. */
export const simSeed = () => seed;

/** Every stream starts over (the scenes of scripts/play). */
export function setSimSeed(n: number) {
  if (!Number.isInteger(n) || n < 0 || n > MAX_SEED) throw new Error(`a seed is an integer 0..${MAX_SEED}; got ${n}`);
  seed = n;
  generation += 1;
}

export type Rng = () => number;
const streams = new Map<string, Rng>();
let pinned: number | null = null;

/** Every stream returns `roll` until it is let go with null: how a play spec rules out a crit while it measures one swing. */
export function pinSimRolls(roll: number | null) {
  if (roll !== null && !(typeof roll === 'number' && roll >= 0 && roll < 1)) throw new Error(`a pinned roll is in [0, 1) or null; got ${roll}`);
  pinned = roll;
}

/** A [0, 1) stream for one system, by its name. Take it once and keep the function; two that ask for the same name share it. */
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
