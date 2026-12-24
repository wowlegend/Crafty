// The ground of a world that a server leads, where a cave opens in the hill: every page carves it, and the server's monsters walk by the server's ground.
import { expect, it } from 'vitest';
import { makeWorldNoise } from '../../src/world/worldNoise.ts';
import { seedClimate } from '../../src/world/climate.ts';
import { cavesNear, floorAt, insideOf } from '../../src/world/caves/where.ts';
import { makeLand } from '../../src/open/land.ts';

it('has a floor in the caves that every page has', () => {
  const seed = 12345, { noise2D } = makeWorldNoise(seed);
  seedClimate(seed);
  const land = makeLand(seed), caves = cavesNear(noise2D, 0, 0, 340), said: string[] = [];
  for (const c of caves) for (const [what, i] of [['mouth', c.roof], ['gallery', c.gallery], ['hall', c.hall]] as const) {
    const n = c.nodes[i]!, y = floorAt(c, n.x, n.y + 1.5, n.z);
    expect(insideOf(c, n.x, y + 1, n.z)).toBeGreaterThan(0); // air on every page, a metre over its floor
    const got = land.floor(n.x, n.z, y + 0.2, 2, 3);
    if (got === null || Math.abs(got - y) > 1.5) said.push(`${c.id} ${what}: a page has a floor at ${y.toFixed(1)}, the server ${got === null ? 'none' : got.toFixed(1)}; its top ${land.top(n.x, n.z)?.toFixed(1)}`);
  }
  expect(said).toEqual([]);
});
