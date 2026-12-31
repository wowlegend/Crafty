/**
 * A world's terrain seed. Every save before the field existed was played on 12345, so an absent or unusable seed is
 * 12345: a seed is a whole number in the 32-bit unsigned range, the domain the terrain's LCG and vegetation hash take.
 * One of 2^32 more is the same world with its mountains carved (carve.ts): a world made before that keeps its ground.
 * One of 2^33 more again is a later game's word on the same land. It is kept as it is: a game that is taken back must not give somebody's houses another land.
 */
export const DEFAULT_WORLD_SEED = 12345;
export const CARVED = 0x100000000;
/** The world a first visit plays: the one the opening was tuned on. */
export const FIRST_WORLD_SEED = DEFAULT_WORLD_SEED + CARVED;

export function resolveWorldSeed(seed: unknown): number {
  return typeof seed === 'number' && Number.isInteger(seed) && seed >= 0 && (seed < 2 * CARVED || (seed >= 3 * CARVED && seed < 4 * CARVED)) ? seed : DEFAULT_WORLD_SEED;
}
