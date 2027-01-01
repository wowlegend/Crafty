// The seeded noise a world's terrain is built from: the terrain worker and the main-thread climate sampler both take it
// from here, so the surface the player walks on and the one the sampler reports cannot be seeded apart.
import { createNoise2D, createNoise3D } from 'simplex-noise';
import { tellLaw } from './law.ts';
import { CARVED, FROZEN, STACKED, TERRACED, resolveWorldSeed, says } from './worldSeed.ts';

/** A world's own noise in the plane, which is what tells one world from another. */
export type Noise = (x: number, z: number) => number;
export type Noise3 = (x: number, y: number, z: number) => number;
/** A land's height at a column: before any mission or sea shapes it, wherever a place is being chosen (heightAt.ts landBeforeMissions). */
export type LandAt = (x: number, z: number) => number;
/** A world's `vegRandom`, its seed already in it. */
export type ColumnHash = (x: number, z: number, salt: number) => number;

const lcg = (seed: number) => () => (seed = Math.imul(1664525, seed) + 1013904223 | 0) / 4294967296 + 0.5;

const carved = new WeakSet<Noise>(), stacked = new WeakSet<Noise>(), frozen = new WeakSet<Noise>(), terraced = new WeakSet<Noise>();
/** Whether this world's mountains are carved (carve.ts). */
export const isCarved = (noise2D: Noise) => carved.has(noise2D);
/** Whether rocks stand in this world's seas (seaStacks.ts). */
export const isStacked = (noise2D: Noise) => stacked.has(noise2D);
/** Whether they leave room for the wave that never fell (standingWave.ts). */
export const isFrozen = (noise2D: Noise) => frozen.has(noise2D);
/** Whether hillsides in it are cut into fields (terraces.ts). */
export const isTerraced = (noise2D: Noise) => terraced.has(noise2D);

/** `{ noise2D, noise3D }` for a seed. Both draw from one LCG stream, 2D first: the order the terrain was built in. */
export function makeWorldNoise(seed?: unknown): { noise2D: Noise; noise3D: Noise3 } {
  const from = resolveWorldSeed(seed), rng = lcg(from >>> 0), noise2D = createNoise2D(rng);
  if (says(from, CARVED)) carved.add(noise2D);
  if (says(from, STACKED)) stacked.add(noise2D);
  if (says(from, FROZEN)) frozen.add(noise2D);
  if (says(from, TERRACED)) terraced.add(noise2D);
  tellLaw(noise2D, from);
  const noise3D = createNoise3D(rng);
  return { noise2D, noise3D };
}

/** A stable [0, 1) value per world column and salt, for placing vegetation independent of chunk order. */
export function vegRandom(seed: number, worldX: number, worldZ: number, salt: number) {
  let h = (seed ^ Math.imul(worldX | 0, 0x27d4eb2d) ^ Math.imul(worldZ | 0, 0x165667b1) ^ Math.imul(salt | 0, 0x9e3779b9)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
