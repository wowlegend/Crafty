import { expect, it } from 'vitest';
import { mapFor } from './askedOfLand.ts';
import { seedClimate } from './climate.ts';
import type { FromLand } from './landMessages.ts';
import { makeTile } from './mapTile.ts';
import { SEA_LEVEL } from './oceanProfile.ts';

it('the small map comes from the land\'s worker as the page would have drawn it', async () => {
  seedClimate(4711);
  const told = await new Promise<FromLand>((go) => { mapFor({ mx: 130, mz: -70 }, 4711, go); });
  const here = makeTile(130, -70, SEA_LEVEL);
  while (!here.fill(28));
  expect(told).toMatchObject({ type: 'map_is', payload: { mx: 130, mz: -70, seed: 4711 } });
  expect(told.type === 'map_is' && told.payload.data).toEqual(here.data);
});
