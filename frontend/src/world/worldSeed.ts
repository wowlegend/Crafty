/**
 * A world's terrain seed. Every save before the field existed was played on 12345, so an absent or unusable seed is
 * 12345: a seed is a whole number in the 32-bit unsigned range, the domain the terrain's LCG and vegetation hash take.
 * One of 2^32 more is the same world with its mountains carved (carve.ts): a world made before that keeps its ground.
 * And one of 2^33 more again has warm springs among its great ruins: in a world from before, what stood there stays, with all that was built round it.
 */
export const DEFAULT_WORLD_SEED = 12345;
export const CARVED = 0x100000000;
export const SPRINGS = 2 * CARVED;
/** The world a first visit plays: the one the opening was tuned on. */
export const FIRST_WORLD_SEED = DEFAULT_WORLD_SEED + CARVED + SPRINGS;

export function resolveWorldSeed(seed: unknown): number {
  return typeof seed === 'number' && Number.isInteger(seed) && seed >= 0 && (seed < SPRINGS || (seed >= SPRINGS + CARVED && seed < 2 * SPRINGS)) ? seed : DEFAULT_WORLD_SEED;
}
