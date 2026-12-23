// spawnPlacement.ts — the mob spawn-placement loop, extracted from SpawnerSystem as a pure seam so
// its termination bound is testable. Picks random points inside the loaded candidate chunks and asks
// `trySpawn(x, z)` (an id, or null) to place a mob, keeping only points in the visible-safe distance band [28, 85] from
// the player. Bounded by maxAttempts so a single tick can never stall the frame.
//
// attempts counts EVERY pick (in-range or not). An earlier version incremented attempts only after an
// in-range pick, so a candidate set skewed entirely too-near or too-far produced only out-of-range
// picks that were free retries — attempts never advanced and the while-loop spun unbounded (a frame
// hang). spawnedThisTick still advances only on a successful in-range spawn, so behaviour under normal,
// mixed candidate sets is unchanged; only the pathological unbounded case is fixed.
//
// MUTATION-PROOF: move `attempts++` back inside the `dist >= 28 && dist <= 85` guard and the placement
// gate test goes RED (it spawns maxAttempts mobs instead of the in-range subset).
import type { Flat } from '../types/place.ts';
import { CHUNK_SIZE } from '../world/chunkLayout.js';

export interface Refill {
  /** Chunk keys, 'x_z'. */
  candidateChunks: readonly string[] | null | undefined;
  spawnCount: number;
  maxAttempts: number;
  playerX: number;
  playerZ: number;
  rng: () => number;
  trySpawn: (x: number, z: number) => unknown;
}

export function runSpawnPlacement({ candidateChunks, spawnCount, maxAttempts, playerX, playerZ, rng, trySpawn }: Refill) {
  if (!candidateChunks || candidateChunks.length === 0) return 0;
  let spawned = 0;
  let attempts = 0;
  while (spawned < spawnCount && attempts < maxAttempts) {
    attempts++; // count EVERY pick so the loop is bounded even when all picks land out of range
    const at = spawnPick(candidateChunks, playerX, playerZ, rng);
    if (at && trySpawn(at.x, at.z) != null) spawned++;
  }
  return spawned;
}

/** One pick of the refill: a random point in a random candidate chunk, or null when it lands outside the band
 *  [28, 85] m from the player (too near is seen popping in; too far is culled). The DEV hook ambientAttempts makes the
 *  same pick (systems/SpawnerSystem.jsx). */
export function spawnPick(candidateChunks: readonly string[], playerX: number, playerZ: number, rng: () => number): Flat | null {
  const randomKey = candidateChunks[Math.floor(rng() * candidateChunks.length)];
  const [cx, cz] = randomKey.split('_').map(Number);
  const x = cx * CHUNK_SIZE + rng() * CHUNK_SIZE;
  const z = cz * CHUNK_SIZE + rng() * CHUNK_SIZE;
  const dist = Math.sqrt((x - playerX) ** 2 + (z - playerZ) ** 2);
  return dist >= 28 && dist <= 85 ? { x, z } : null;
}

/** The chunks the refill picks in: the loaded ones whose centre is 20 to 90 m from the player, or every loaded one
 *  when none is. */
export function spawnCandidates(loadedChunkKeys: readonly string[], playerX: number, playerZ: number): readonly string[] {
  const near = loadedChunkKeys.filter((key) => {
    const [cx, cz] = key.split('_').map(Number);
    const d = Math.hypot(cx * CHUNK_SIZE + CHUNK_SIZE / 2 - playerX, cz * CHUNK_SIZE + CHUNK_SIZE / 2 - playerZ);
    return d >= 20 && d <= 90;
  });
  return near.length ? near : loadedChunkKeys;
}
