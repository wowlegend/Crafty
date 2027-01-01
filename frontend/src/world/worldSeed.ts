/**
 * A world's terrain seed. Every save before the field existed was played on 12345, so an absent or unusable seed is
 * 12345: a seed is a whole number in the 32-bit unsigned range, the domain the terrain's LCG and vegetation hash take.
 * Over that stand its words, each twice the one before, for what a later game made of the same land:
 * CARVED, its mountains are carved (carve.ts): a world made before that keeps its ground;
 * SPRINGS, warm springs are among its great ruins: in a world from before, what stood there stays, with all that was built round it;
 * STACKED, rocks stand in its seas (seaStacks.ts). The game before this one read the word already and showed the land without them.
 * FROZEN, its seas leave room for the great wave that froze as it broke (standingWave.ts); a world from before has it where there is room.
 * TERRACED, hillsides in it are cut into fields (terraces.ts): a new world's alone, for they move what stands about them.
 * No game says the rest yet: this one reads them and shows the land without. GROVED, woods of bamboo grow in it; HOLLOWED, an island with a ring of waterfalls lies in its seas.
 * And over all its words, by steps of 2^40, stands the law it is under, a winter that never ends for one (law.ts): a later game's too. Under a law it does not know this one shows the land as it is without.
 */
export const DEFAULT_WORLD_SEED = 12345;
export const CARVED = 0x100000000;
export const SPRINGS = 2 * CARVED;
export const STACKED = 4 * CARVED;
export const FROZEN = 8 * CARVED;
export const GROVED = 16 * CARVED;
export const TERRACED = 32 * CARVED;
export const HOLLOWED = 64 * CARVED;
/** Every world had the warm springs for some hours, and those made in them keep theirs, which their seeds do not say. Asked once, too (`springsAsked`). */
export const SPRINGS_CAME = Date.parse('2026-12-31T02:40:00Z');
/** What one law more adds to a seed, and how many there may be. */
export const LAW_STEP = 2 ** 40, LAWS_MOST = 1000;
/** The world a first visit plays: the one the opening was tuned on. */
export const FIRST_WORLD_SEED = DEFAULT_WORLD_SEED + CARVED + SPRINGS + STACKED + FROZEN + TERRACED;

/** The seed with only the words that lots were drawn by before there were more: what is drawn by lot from a seed is drawn from this, or a word more would move it. */
export const landOf = (seed: number) => seed % STACKED;
/** Whether a seed says that word. */
export const says = (seed: number, word: number) => Math.floor(seed / word) % 2 === 1;

export function resolveWorldSeed(seed: unknown): number {
  if (typeof seed !== 'number' || !Number.isInteger(seed) || seed < 0 || seed >= LAWS_MOST * LAW_STEP) return DEFAULT_WORLD_SEED;
  const land = seed % LAW_STEP;
  return land < 2 * HOLLOWED && (land < CARVED || says(land, CARVED)) ? seed : DEFAULT_WORLD_SEED;
}
