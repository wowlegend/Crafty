// simRandom.js — the simulation's randomness, from one seed per run (QUEUE:Q45). With Math.random, two runs of the same
// code meet different day hostiles, siege placements and loot, so a played night's verdict moves with the draw more
// than with the change under test (REVIEW:first-night:j1-engaged-spread). Each system draws
// from its own named stream: a stream's sequence depends on the seed and its name only, so an extra crit roll in combat
// never shifts where the siege places its next marcher. Looks (particles, weather, voices) keep Math.random: they
// change nothing a later frame reads.
//
// The seed is the page's `?seed=<n>` (0 to 4294967295), else a fresh random one, so a player's runs still differ.
import { makeSeededRandom } from './seededRandom.js';
import { registerTestHook } from '../devtest/testBridge.js';

const MAX_SEED = 0xffffffff;

/** PURE. The `seed` parameter of a query string as an integer 0..2^32-1, or null when absent or not one. */
export function parseSeedParam(search) {
  if (typeof search !== 'string') return null;
  const raw = new URLSearchParams(search).get('seed');
  if (raw === null || !/^\d{1,10}$/.test(raw)) return null;
  const n = Number(raw);
  return n <= MAX_SEED ? n : null;
}

function freshSeed() {
  if (globalThis.crypto?.getRandomValues) return globalThis.crypto.getRandomValues(new Uint32Array(1))[0];
  return Math.floor(Math.random() * MAX_SEED);
}

let generation = 0;
let seed = parseSeedParam(typeof location === 'undefined' ? null : location.search) ?? freshSeed();

/** The run's seed: what `?seed=` replays. */
export const simSeed = () => seed;

/** Set the run's seed (a test, or a replay chosen in play); every stream restarts from its first draw. */
export function setSimSeed(n) {
  if (!Number.isInteger(n) || n < 0 || n > MAX_SEED) throw new Error(`a seed is an integer 0..${MAX_SEED}; got ${n}`);
  seed = n;
  generation += 1;
}

const streams = new Map();
let pinned = null;

/**
 * Every stream returns `roll` until it is released with null: the seam an e2e spec uses to rule out a crit (0.999)
 * while it measures one swing, as it once pinned Math.random. A pinned run draws nothing from its streams, so their
 * sequences resume where they stood.
 */
export function pinSimRolls(roll) {
  if (roll !== null && !(typeof roll === 'number' && roll >= 0 && roll < 1)) throw new Error(`a pinned roll is in [0, 1) or null; got ${roll}`);
  pinned = roll;
}
registerTestHook('pinSimRolls', pinSimRolls);

/**
 * A [0, 1) stream for one system, `name` naming it ('siege', 'spawn', 'loot' ...). Two callers that name the same
 * stream share it (two copies would replay each other's draws). Take it once and keep the function: its draws follow
 * the seed and the name alone, and it starts over when the seed is set.
 */
export function simStream(name) {
  const known = streams.get(name);
  if (known) return known;
  const fresh = () => makeSeededRandom(`sim:${seed}:${name}`);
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
