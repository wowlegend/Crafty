import { expect, it } from 'vitest';
import { creatureLoot, LOOT_TABLES } from '../../src/data/lootTables.ts';
import { CREATURES } from '../../src/game/creatures.ts';
import { MOB_TYPES } from '../../src/game/mobTypes.ts';

it('whatever fights the player leaves something: four kinds once left nothing, the hardest to kill among them', () => {
  const hostile = Object.keys(MOB_TYPES).filter((kind) => !MOB_TYPES[kind].passive);
  expect(hostile.length).toBeGreaterThan(4);
  expect(hostile.filter((kind) => !LOOT_TABLES[kind]?.length)).toEqual([]);
});

it('a wild creature\'s last stage leaves far more than its first, and a legend far more than that', () => {
  const [first, last, legend] = [1, 3, 0].map((stage) => creatureLoot(Object.values(CREATURES).find((c) => c.stage === stage).xp).reduce((sum, row) => sum + row.chance * row.xp, 0));
  expect(last).toBeGreaterThan(first * 4);
  expect(legend).toBeGreaterThan(last * 4);
});
