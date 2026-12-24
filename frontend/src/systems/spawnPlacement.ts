// spawnPlacement.ts: where the refill tries to place a mob: random points in the loaded chunks, 28 to 85 m from the player.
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
    attempts++; // a pick outside the band counts too, or a set of chunks with no place in it would hold the frame for good
    const at = spawnPick(candidateChunks, playerX, playerZ, rng);
    if (at && trySpawn(at.x, at.z) != null) spawned++;
  }
  return spawned;
}

/** A random point in a random chunk, or null outside the band: nearer is seen popping in, farther is culled. */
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
