// What a crate is made like, by where it turns up (spoils.ts, render/CrateModel.tsx).
import { afterEach, expect, it } from 'vitest';
import { cratesQuery, ecs } from '../ecs/world.ts';
import { skyWeather } from '../render/skyWeather.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { dropCrate } from './spoils.ts';

const fell = (...args: Parameters<typeof dropCrate>) => {
  dropCrate(...args);
  const [crate] = [...cratesQuery];
  ecs.remove(crate);
  return crate.made;
};
afterEach(() => { skyWeather.lightning = 0; });

it('is of the place it came from', () => {
  expect(fell([0, SEA_LEVEL + 20, 0])).toBe('oak');
  expect(fell([0, SEA_LEVEL + 1, 0])).toBe('sea');
  skyWeather.lightning = 1;
  expect(fell([0, SEA_LEVEL + 20, 0])).toBe('storm');
  expect(fell([0, SEA_LEVEL + 20, 0], null, 0, 'lord')).toBe('lord');
});
