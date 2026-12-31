import { expect, it } from 'vitest';
import { normalizeInventoryKeys } from './invNormalize.ts';

const FIRE_CRYSTAL = '\u{1F525} Crystal', DAGGER = '\u{1F5E1}\u{FE0F} Sword';

it('an early save\'s names lose their pictures, and what is then one thing is counted as one', () => {
  const saved = { blocks: { [FIRE_CRYSTAL]: 2, Crystal: 3, stone: 5 }, tools: { [DAGGER]: 1 }, magic: null };
  expect(normalizeInventoryKeys(saved)).toEqual({ blocks: { Crystal: 5, stone: 5 }, tools: { Sword: 1 }, magic: null });
  expect(saved.blocks).toEqual({ [FIRE_CRYSTAL]: 2, Crystal: 3, stone: 5 });
});

it('what is no bag passes through', () => {
  for (const bad of [null, undefined, 42]) expect(normalizeInventoryKeys(bad)).toBe(bad);
});
