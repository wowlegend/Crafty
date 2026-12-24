import { describe, it, expect } from 'vitest';
import { findPupSite, pupSite } from '../../src/missions/pup/where.ts';
import { makeWorldNoise } from '../../src/world/worldNoise.js';

describe("the Lost Pup's trail", () => {
  it('is the same found between frames as found at once', async () => {
    const { noise2D } = makeWorldNoise(12345), same = makeWorldNoise(12345).noise2D;
    let turns = 0;
    const count = setInterval(() => { turns += 1; }, 0);
    await findPupSite(noise2D, () => 1);
    clearInterval(count);
    expect(turns, 'the page had its turns').toBeGreaterThan(3);
    const a = pupSite(noise2D)!, b = pupSite(same)!;
    expect([a.x, a.z, a.points, a.cost]).toEqual([b.x, b.z, b.points, b.cost]);
  });
});
