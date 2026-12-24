import { it, expect } from 'vitest';
import { runSpawnPlacement, spawnPick, spawnCandidates } from './spawnPlacement.ts';

// From the origin: every point of chunk 3_2 is inside the band, every point of 0_0 is too near.
const refill = (over, trySpawn = () => 1) => runSpawnPlacement({ candidateChunks: ['3_2'], spawnCount: 2, maxAttempts: 6, playerX: 0, playerZ: 0, rng: () => 0.5, trySpawn, ...over });

it('the refill ends, whatever its picks come to: each of them counts, one outside the band too', () => {
  const inOut = [0.1, 0.5, 0.5, 0.9, 0.5, 0.5];
  let i = 0;
  expect(refill({ candidateChunks: ['3_2', '0_0'], spawnCount: 99, maxAttempts: 4, rng: () => inOut[i++ % 6] })).toBe(2);
  expect(refill({ candidateChunks: ['0_0'] })).toBe(0);
  expect(refill({ candidateChunks: [] })).toBe(0);
});

it('it stops at what it was asked for; an id of 0 is a mob, and null is none', () => {
  const answers = [null, 0, null, 7, 8];
  expect(refill({}, () => answers.shift())).toBe(2);
  expect(answers).toEqual([8]);
});

it('it picks where nobody sees the mob appear and it is not culled at once', () => {
  expect([['3_2'], ['0_0'], ['10_10']].map((chunks) => spawnPick(chunks, 0, 0, () => 0.5))).toEqual([{ x: 56, z: 40 }, null, null]);
  expect(spawnCandidates(['0_0', '3_2', '10_10'], 0, 0)).toEqual(['3_2']);
  expect(spawnCandidates(['0_0', '10_10'], 0, 0), 'none is near enough: any will do').toEqual(['0_0', '10_10']);
});
