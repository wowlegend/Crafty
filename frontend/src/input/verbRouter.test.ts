// What a click must never do: dig the wall behind a monster, break a chest with things in it, or put a block where a spell was meant.
import { expect, it } from 'vitest';
import { routeMouseVerb, type ClickAim } from './verbRouter.ts';

const nothing: ClickAim = { meleeHit: false, aimedMobDist: Infinity, terrainDist: Infinity, chestTargeted: false, chestHasItems: false, forcePlace: false, building: true };
const both = (aim: Partial<ClickAim>) => [routeMouseVerb(0, { ...nothing, ...aim }), routeMouseVerb(2, { ...nothing, ...aim })];

it.each<[string, Partial<ClickAim>, [string, string]]>([
  ['the air', {}, ['attack', 'cast']],
  ['a wall', { terrainDist: 5 }, ['mine', 'place']],
  ['a wall, with no block in hand', { terrainDist: 5, building: false }, ['mine', 'cast']],
  ['a monster behind a wall, with no block in hand', { terrainDist: 4, aimedMobDist: 9, building: false }, ['mine', 'cast']],
  ['a monster in reach of the blade, a wall at arm\'s length', { meleeHit: true, aimedMobDist: 2, terrainDist: 3 }, ['attack', 'cast']],
  ['a monster before a wall', { aimedMobDist: 6, terrainDist: 7 }, ['attack', 'cast']],
  ['a monster at the wall', { aimedMobDist: 5, terrainDist: 5 }, ['attack', 'cast']],
  ['a monster behind a wall', { aimedMobDist: 9, terrainDist: 4 }, ['mine', 'place']],
  ['an empty chest', { chestTargeted: true, terrainDist: 4 }, ['mine', 'interact']],
  ['a full chest', { chestTargeted: true, chestHasItems: true, terrainDist: 4 }, ['interact', 'interact']],
  ['a monster before a full chest', { chestTargeted: true, chestHasItems: true, terrainDist: 6, aimedMobDist: 3 }, ['attack', 'cast']],
  ['a full chest with a fight close by', { chestTargeted: true, chestHasItems: true, terrainDist: 4, fighting: true }, ['attack', 'interact']],
  ['a wall with a fight close by', { terrainDist: 3, fighting: true }, ['attack', 'place']],
  ['ore with a fight close by', { terrainDist: 3, fighting: true, ore: true }, ['mine', 'place']],
  ['a wall with a friend on the shoulders', { terrainDist: 3, loaded: true }, ['attack', 'place']],
  ['with C held, a chest', { chestTargeted: true, terrainDist: 4, forcePlace: true }, ['mine', 'place']],
  ['with C held, a monster before a wall', { terrainDist: 6, aimedMobDist: 3, forcePlace: true }, ['attack', 'place']],
  ['with C held, the air', { forcePlace: true }, ['attack', 'cast']],
  ['a distance gone bad', { terrainDist: NaN, aimedMobDist: 3, forcePlace: true }, ['attack', 'cast']],
])('%s', (_at, aim, verbs) => { expect(both(aim)).toEqual(verbs); });

it('the middle button does nothing', () => { expect(routeMouseVerb(1, { ...nothing, terrainDist: 2 })).toBe('none'); });
