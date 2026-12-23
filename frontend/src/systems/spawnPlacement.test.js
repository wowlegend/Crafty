import { describe, it, expect } from 'vitest';
import { runSpawnPlacement, spawnPick, spawnCandidates } from './spawnPlacement.ts';

// A cycling deterministic rng driving a fixed pick pattern. Each spawn iteration consumes three rng
// values: [chunk-pick, x-fraction, z-fraction]. With candidateChunks ['3_2', '0_0'] and the player at
// the origin:
//   chunk '3_2' -> x in [48,64), z in [32,48) -> dist in [~57, ~80]  => ALWAYS in-range
//   chunk '0_0' -> x in [0,16),  z in [0,16)  -> dist < ~23           => ALWAYS out-of-range (too close)
// pick 0.9 selects index 1? No — Math.floor(0.9*2)=1 -> '0_0' (out); 0.1 -> index 0 -> '3_2' (in).
const cyclingRng = (seq) => {
  let i = 0;
  return () => seq[i++ % seq.length];
};

describe('runSpawnPlacement — maxAttempts bounds TOTAL picks, not just in-range ones', () => {
  const CHUNKS = ['3_2', '0_0']; // index 0 = in-range, index 1 = out-of-range

  it('with alternating in/out picks, maxAttempts bounds the loop so only the in-range subset spawns', () => {
    // Pattern per iteration: IN, OUT, IN, OUT, ...  (chunk-pick 0.1 -> '3_2' in; 0.9 -> '0_0' out)
    const rng = cyclingRng([0.1, 0.5, 0.5, /* IN  */ 0.9, 0.5, 0.5 /* OUT */]);
    let calls = 0;
    const spawned = runSpawnPlacement({
      candidateChunks: CHUNKS, spawnCount: 99, maxAttempts: 4,
      playerX: 0, playerZ: 0, rng, trySpawn: () => { calls++; return true; },
    });
    // Fixed: 4 iterations (IN,OUT,IN,OUT) -> 2 in-range spawns.
    // Buggy (attempts++ inside the guard): attempts advances only on IN, so it runs 7 iterations
    // (IN,OUT,IN,OUT,IN,OUT,IN) -> 4 spawns. So 2 vs 4 cleanly distinguishes the fix.
    expect(spawned).toBe(2);
    expect(calls).toBe(2);
  });

  it('an all-out-of-range candidate set terminates at maxAttempts and spawns nothing', () => {
    // Only the too-close chunk: every pick is out of range. The fixed loop still terminates (attempts
    // advances every iteration); the buggy loop would spin forever here.
    let calls = 0;
    const spawned = runSpawnPlacement({
      candidateChunks: ['0_0'], spawnCount: 5, maxAttempts: 6,
      playerX: 0, playerZ: 0, rng: () => 0.5, trySpawn: () => { calls++; return true; },
    });
    expect(spawned).toBe(0);
    expect(calls).toBe(0);
  });

  it('a successful in-range run spawns up to spawnCount and stops early', () => {
    // Always in-range; spawnCount 2 reached before maxAttempts 6.
    let calls = 0;
    const spawned = runSpawnPlacement({
      candidateChunks: ['3_2'], spawnCount: 2, maxAttempts: 6,
      playerX: 0, playerZ: 0, rng: () => 0.5, trySpawn: () => { calls++; return true; },
    });
    expect(spawned).toBe(2);
    expect(calls).toBe(2);
  });

  it('empty candidate set is a no-op', () => {
    expect(runSpawnPlacement({
      candidateChunks: [], spawnCount: 3, maxAttempts: 6,
      playerX: 0, playerZ: 0, rng: () => 0.5, trySpawn: () => true,
    })).toBe(0);
  });

  it('counts a placement by its id, even an id of 0, and a refusal (null) not at all', () => {
    const answers = [null, 0, null, 7];
    let k = 0;
    expect(runSpawnPlacement({
      candidateChunks: ['3_2'], spawnCount: 2, maxAttempts: 10,
      playerX: 0, playerZ: 0, rng: () => 0.5, trySpawn: () => answers[k++],
    })).toBe(2);
    expect(k).toBe(4);
  });
});

describe('spawnPick and spawnCandidates: the refill\'s pick, which the DEV hook ambientAttempts makes too', () => {
  it('picks a point in the chosen chunk and keeps it only in the band [28, 85] m from the player', () => {
    expect(spawnPick(['3_2'], 0, 0, () => 0.5)).toEqual({ x: 56, z: 40 });
    expect(spawnPick(['0_0'], 0, 0, () => 0.5), 'too near is seen popping in').toBeNull();
    expect(spawnPick(['10_10'], 0, 0, () => 0.5), 'too far is culled').toBeNull();
  });
  it('picks among the loaded chunks 20 to 90 m off, or every loaded one when none is', () => {
    expect(spawnCandidates(['0_0', '3_2', '10_10'], 0, 0)).toEqual(['3_2']);
    expect(spawnCandidates(['0_0', '10_10'], 0, 0)).toEqual(['0_0', '10_10']);
  });
});
