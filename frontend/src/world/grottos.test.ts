import { expect, it } from 'vitest';
import { grottoRock, stoneAt } from '../missions/secrets/grottoRock.ts';
import { climateNoise, seedClimate, surfaceBlockUnderfoot } from './climate.ts';
import { FIRST_WORLD_SEED } from './worldSeed.ts';
import { grottoIn, PEARL_AT, SKYLIGHT, WAY_IN } from './grottos.ts';
import { SEA_LEVEL } from './oceanProfile.ts';

it('one stands within a swim of the shore near the first village, in water deep enough for its way in', () => {
  seedClimate(FIRST_WORLD_SEED);
  const all = [];
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const g = grottoIn(i, j, surfaceBlockUnderfoot, climateNoise()); if (g) all.push(g); }
  expect(all.length).toBeGreaterThan(2);
  expect(Math.min(...all.map((g) => Math.hypot(g.x, g.z)))).toBeLessThan(600);
  for (const g of all) expect(SEA_LEVEL - g.y).toBeGreaterThan(-WAY_IN.y + WAY_IN.high);
});
it('its rock is hollow: a swimmer gets in under the water, up to the air, out on the shore, and sees the sky', () => {
  for (let x = 20; x > 2; x -= 0.5) expect(stoneAt(x, WAY_IN.y, WAY_IN.z), `the way in at ${x}`).toBeGreaterThan(0.9);
  for (let y = WAY_IN.y; y < 2.5; y += 0.5) expect(stoneAt(2, y, 0), `the pool at ${y}`).toBeGreaterThan(0.9);
  for (let y = 7; y < 16; y += 0.5) expect(stoneAt(SKYLIGHT.x, y, SKYLIGHT.z), `the hole in its crown at ${y}`).toBeGreaterThan(0.7);
  for (const x of [PEARL_AT.x + 1.4, PEARL_AT.x]) { expect(stoneAt(x, 1.9, PEARL_AT.z)).toBeGreaterThan(0.6); expect(stoneAt(x, -1.1, PEARL_AT.z)).toBeLessThan(0); }
  expect(stoneAt(0, 2, 10.5)).toBeLessThan(0);
});
it('its net is whole: every edge has a face on both sides, but at its foot in the sand', () => {
  const { position, index } = grottoRock(), edges = new Map<string, number>();
  for (let i = 0; i < index.length; i += 3) for (let k = 0; k < 3; k++) { const a = index[i + k]!, b = index[i + ((k + 1) % 3)]!, key = a < b ? `${a} ${b}` : `${b} ${a}`; edges.set(key, (edges.get(key) ?? 0) + 1); }
  const open = [...edges].filter(([, n]) => n === 1).map(([k]) => k.split(' ').map((v) => position[Number(v) * 3 + 1]!));
  expect(open.filter(([a, b]) => a! > -12.5 || b! > -12.5)).toEqual([]);
});
